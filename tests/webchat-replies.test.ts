import { describe, expect, it } from "vitest";
import { pageTopic, quickReplies, type ReplyContext } from "@/lib/webchat/replies";

const agent = { name: "Ismail Thasreef", title: "Sales Manager", email: "ismail@example.com", phone: "+971 50 000 0000", company: "Zeronix", companyPhone: "+971 4 000 0000", website: "https://www.zeronix.ae" };
const ctx = (over: Partial<ReplyContext> = {}): ReplyContext => ({ visitor: null, returning: false, page: "", agent, hour: 10, ...over });
const find = (groups: ReturnType<typeof quickReplies>, label: string) => groups.flatMap((g) => g.replies).find((r) => r.label === label);

describe("website chat quick replies", () => {
  it("greets by time of day, with the visitor's name when known", () => {
    expect(find(quickReplies(ctx(), false), "Greeting")?.text).toMatch(/^Good morning! 👋 This is Ismail from Zeronix/);
    expect(find(quickReplies(ctx({ visitor: "Ahmed", hour: 19 }), false), "Greeting")?.text).toMatch(/^Good evening Ahmed!/);
  });

  it("welcomes a returning visitor back instead", () => {
    const g = quickReplies(ctx({ returning: true, visitor: "Sara" }), false);
    expect(find(g, "Greeting")).toBeUndefined();
    expect(find(g, "Welcome back")?.text).toMatch(/^Welcome back Sara!/);
  });

  it("shares the agent's own contact details", () => {
    const text = find(quickReplies(ctx(), false), "Share my contact")?.text ?? "";
    expect(text).toContain("Ismail Thasreef, Sales Manager · Zeronix");
    expect(text).toContain("ismail@example.com");
    expect(text).toContain("+971 50 000 0000");
    expect(text).toContain("Office: +971 4 000 0000");
    expect(text).toContain("www.zeronix.ae");
  });

  it("offers the details card only while chatting without the form", () => {
    expect(find(quickReplies(ctx(), false), "Ask their details")).toBeUndefined();
    expect(find(quickReplies(ctx(), true), "Ask their details")?.askDetails).toBe(true);
  });

  it("mentions the page they are on, without the site name", () => {
    expect(pageTopic("HP ProBook 450 G10 | Zeronix")).toBe("HP ProBook 450 G10");
    expect(pageTopic("Zeronix - IT Solutions Dubai")).toBe("");
    expect(find(quickReplies(ctx({ page: "HP ProBook 450 G10" }), false), "About this page")?.text).toContain("HP ProBook 450 G10");
  });
});
