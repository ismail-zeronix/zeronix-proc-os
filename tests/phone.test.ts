import { describe, expect, it } from "vitest";
import { countries, countryOf, searchCountries } from "@/lib/countries";
import { formatPhone, nationalPart, parsePhone } from "@/lib/phone";

describe("countries", () => {
  it("lists every country once, home and the Gulf first", () => {
    const all = countries();
    expect(all.length).toBeGreaterThan(200);
    expect(new Set(all.map((c) => c.code)).size).toBe(all.length);
    expect(all.slice(0, 3).map((c) => c.code)).toEqual(["AE", "SA", "OM"]);
    expect(countryOf("ae")).toMatchObject({ name: "United Arab Emirates", dial: "971", flag: "/flags/AE.svg" });
  });

  it("finds a country by name, code, dial code or a common short name", () => {
    expect(searchCountries("+971")[0].code).toBe("AE");
    expect(searchCountries("uae").map((c) => c.code)).toContain("AE");
    expect(searchCountries("ksa").map((c) => c.code)).toContain("SA");
    expect(searchCountries("niger").map((c) => c.code)).toEqual(expect.arrayContaining(["NG", "NE"]));
  });
});

describe("phone numbers", () => {
  it("reads one UAE mobile typed four ways as the same number", () => {
    for (const typed of ["050 123 4567", "0501234567", "+971 50 123 4567", "00971501234567"]) {
      expect(parsePhone(typed, "AE")).toMatchObject({ e164: "+971501234567", valid: true, country: "AE" });
    }
    expect(formatPhone("0501234567")).toBe("+971 50 123 4567");
    expect(nationalPart("+971501234567")).toBe("50 123 4567");
  });

  it("takes a UAE landline and numbers from other countries", () => {
    expect(parsePhone("04 300 0000", "AE").e164).toBe("+97143000000");
    expect(parsePhone("0551234567", "SA").e164).toBe("+966551234567");
    expect(parsePhone("0803 123 4567", "NG").e164).toBe("+2348031234567");
    // a + number keeps its own country whatever was picked
    expect(parsePhone("+964 770 123 4567", "AE").country).toBe("IQ");
  });

  it("says why a number is refused", () => {
    expect(parsePhone("", "AE").problem).toMatch(/Enter the phone/);
    expect(parsePhone("050 123", "AE").problem).toMatch(/Too short for a United Arab Emirates number/);
    expect(parsePhone("050 123 4567 890", "AE").problem).toMatch(/Too long/);
    expect(parsePhone("call me", "AE").problem).toMatch(/digits only/);
  });
});
