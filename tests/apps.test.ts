import { describe, expect, it } from "vitest";
import { allowedApps, APPS, canOpen, GRANTABLE_APPS, isAppKey } from "@/lib/apps";

describe("allowedApps", () => {
  it("gives admins every app, whatever list is saved", () => {
    expect(allowedApps({ role: "admin" })).toEqual(APPS.map((a) => a.key));
    expect(allowedApps({ role: "admin", apps: ["tasks"] })).toEqual(APPS.map((a) => a.key));
  });

  it("gives sales the role defaults when no list is saved", () => {
    const keys = allowedApps({ role: "sales", apps: null });
    expect(keys).toContain("procurement");
    expect(keys).toContain("crm");
    expect(keys).not.toContain("admin");
    expect(keys).toContain("sales");
    expect(keys).not.toContain("accounts"); // the money: only when an admin gives it
  });

  it("uses the admin's explicit list for a sales user, in registry order (Chat is always there)", () => {
    expect(allowedApps({ role: "sales", apps: ["tasks", "procurement"] })).toEqual(["procurement", "tasks", "chat"]);
    expect(allowedApps({ role: "sales", apps: [] })).toEqual(["chat"]);
  });

  it("gives everyone Chat and does not offer it as a per-user toggle", () => {
    expect(allowedApps({ role: "sales", apps: ["mail"] })).toContain("chat");
    expect(GRANTABLE_APPS.map((a) => a.key)).not.toContain("chat");
  });

  it("never lets a sales user into admin, even if the list says so", () => {
    expect(allowedApps({ role: "sales", apps: ["admin", "procurement"] })).toEqual(["procurement", "chat"]);
    expect(canOpen({ role: "sales", apps: ["admin"] }, "admin")).toBe(false);
  });

  it("ignores unknown keys", () => {
    expect(allowedApps({ role: "sales", apps: ["nope", "tasks"] })).toEqual(["tasks", "chat"]);
    expect(isAppKey("nope")).toBe(false);
    expect(isAppKey("crm")).toBe(true);
    expect(isAppKey("sales")).toBe(true);
  });

  it("does not offer the admin app as a per-user toggle", () => {
    expect(GRANTABLE_APPS.map((a) => a.key)).not.toContain("admin");
  });
});

describe("Strategy (founders only)", () => {
  it("is for admins only: never offered per user, never given to sales even if their list names it", () => {
    expect(allowedApps({ role: "admin" })).toContain("strategy");
    expect(GRANTABLE_APPS.map((a) => a.key)).not.toContain("strategy");
    expect(allowedApps({ role: "sales", apps: ["strategy", "tasks"] })).toEqual(["tasks", "chat"]);
    expect(allowedApps({ role: "sales" })).not.toContain("strategy");
  });

  it("a founder keeps their own apps and gets Strategy on top, nothing else", () => {
    const plain = allowedApps({ role: "sales" });
    const founder = allowedApps({ role: "sales", founder: true });
    expect(founder).toContain("strategy");
    expect(founder.filter((a) => a !== "strategy")).toEqual(plain);
    expect(founder).not.toContain("admin");
    expect(new Set(allowedApps({ role: "sales", apps: ["tasks"], founder: true }))).toEqual(new Set(["tasks", "chat", "strategy"]));
  });

  it("does not exist in the SaaS install, not even for its admins", () => {
    const before = process.env.MULTI_TENANT;
    process.env.MULTI_TENANT = "true";
    try {
      expect(allowedApps({ role: "sales", founder: true })).not.toContain("strategy");
      expect(allowedApps({ role: "admin" })).not.toContain("strategy");
      expect(allowedApps({ role: "admin" })).toContain("crm");
    } finally {
      if (before === undefined) delete process.env.MULTI_TENANT;
      else process.env.MULTI_TENANT = before;
    }
  });
});
