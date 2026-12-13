import { describe, expect, it } from "vitest";
import { phoneOk, trnOk, uaeMobileOk } from "@/lib/website/store-core";
import { readRecoveryToken, recoveryToken } from "@/lib/website/carts-token";
import { COUNTRIES, splitPhone, UAE } from "../website/src/lib/countries";
import { fullPhone, rules, validate } from "../website/src/lib/validate";

const country = (code: string) => COUNTRIES.find((c) => c.code === code)!;

describe("site form rules (website/src/lib/validate.ts)", () => {
  it("names", () => {
    expect(rules.name("")).toBe("Please enter your name");
    expect(rules.name("A")).toBe("Please enter your full name");
    expect(rules.name("12345")).toBe("Please enter your full name");
    expect(rules.name("visit www.spam.com")).toBe("Please enter just your name");
    expect(rules.name("Sara Khan")).toBeUndefined();
    expect(rules.name("محمد علي")).toBeUndefined();
  });
  it("emails, with the usual slips caught", () => {
    expect(rules.email("")).toBe("Please enter your email address");
    expect(rules.email("sara@")).toMatch(/valid email/);
    expect(rules.email("sara khan@x.com")).toBe("An email address has no spaces");
    expect(rules.email("sara@gmial.com")).toBe("Did you mean sara@gmail.com?");
    expect(rules.email("sara@company.con")).toMatch(/\.com\?/);
    expect(rules.email("sara..k@company.com")).toMatch(/valid email/);
    expect(rules.email("Sara.Khan+orders@company.co.ae")).toBeUndefined();
  });
  it("UAE phones: mobile or landline, typed any usual way", () => {
    for (const ok of ["050 123 4567", "0501234567", "50-123-4567", "+971 50 123 4567", "00971501234567", "971501234567", "04 123 4567"]) expect(rules.phone(UAE)(ok)).toBeUndefined();
    expect(rules.phone(UAE)("05012345")).toMatch(/9 digits after \+971/);
    expect(rules.phone(UAE)("abc")).toBe("A phone number has digits only");
    expect(rules.phone(UAE)("123")).toBe("A UAE number has 9 digits after +971, like 50 123 4567");
    expect(rules.phone(UAE)("050 000 0000")).toBe("Please enter a real number we can call");
    expect(rules.phone(UAE, true)("")).toBeUndefined();
    expect(rules.phone(UAE)("")).toBe("Please enter a phone number we can call");
  });
  it("other countries, by the picked code or the typed one", () => {
    expect(rules.phone(country("SA"))("55 123 4567")).toBeUndefined();
    expect(rules.phone(UAE)("+44 7700 900123")).toBeUndefined();
    expect(rules.phone(country("KE"))("0712 345678")).toBeUndefined();
    expect(rules.phone(country("KE"))("12")).toBe("This number is too short");
    expect(rules.phone(UAE)("+1234567890123456")).toBe("This number is too long");
  });
  it("stores phones in one shape", () => {
    expect(fullPhone(UAE, "050 123 4567")).toBe("+971 501234567");
    expect(fullPhone(country("SA"), "055 123 4567")).toBe("+966 551234567");
    expect(fullPhone(UAE, "+44 7700 900123")).toBe("+447700900123");
    expect(fullPhone(UAE, "")).toBe("");
    expect(splitPhone("+966 551234567")).toEqual({ country: country("SA"), national: "551234567" });
    expect(splitPhone("+971 501234567").country.code).toBe("AE");
    expect(splitPhone("0501234567")).toEqual({ country: UAE, national: "0501234567" });
  });
  it("what the browser stores, the portal accepts", () => {
    for (const typed of ["050 123 4567", "04 123 4567", "+44 7700 900123"]) expect(phoneOk(fullPhone(UAE, typed))).toBe(true);
    expect(phoneOk(fullPhone(country("SA"), "55 123 4567"))).toBe(true);
    expect(phoneOk("+971 12345")).toBe(false);
    expect(phoneOk("call me")).toBe(false);
  });
  it("TRNs", () => {
    expect(rules.trn("")).toBeUndefined();
    expect(rules.trn("100 1234 5678 9003")).toBeUndefined();
    expect(rules.trn("12345")).toMatch(/15 digits \(this has 5\)/);
    expect(rules.trn("200123456789003")).toBe("A UAE TRN starts with 100");
    expect(trnOk("100123456789003")).toBe(true);
    expect(trnOk("200123456789003")).toBe(false);
  });
  it("counts and lengths, first failing rule per field", () => {
    expect(rules.count("the quantity", 1, 100)("abc")).toBe("The quantity must be a whole number");
    expect(rules.count("the quantity", 1, 100)("0")).toBe("At least 1");
    expect(rules.text("your requirements", 5, 50)("hi")).toBe("Please write a little more about your requirements");
    expect(validate({ name: "", email: "x" }, { name: rules.name, email: rules.email })).toEqual({ name: "Please enter your name", email: expect.stringMatching(/valid email/) });
  });
});

describe("the stop link", () => {
  it("a stop link never works as a recover link, nor the reverse", () => {
    const secret = "test-secret-long-enough";
    const stop = recoveryToken(7, Date.now() + 60_000, secret, "stop");
    const recover = recoveryToken(7, Date.now() + 60_000, secret);
    expect(readRecoveryToken(stop, secret, Date.now(), "stop")?.cartId).toBe(7);
    expect(readRecoveryToken(stop, secret)).toBeNull();
    expect(readRecoveryToken(recover, secret, Date.now(), "stop")).toBeNull();
  });
});

describe("checkout mobile (UAE only, 2026-12-13)", () => {
  it("says the same as the portal", () => {
    for (const v of ["050 482 7316", "+971 55 482 7316", "0501234567", "+971 50 000 0000", "+971 51 482 7316", "04 123 4567", "+254 712345678", ""]) {
      expect(rules.uaeMobile(v) === undefined).toBe(v !== "" && uaeMobileOk(fullPhone(UAE, v)));
    }
    expect(rules.uaeMobile("+254 712345678")).toMatch(/Outside the UAE/);
  });
});
