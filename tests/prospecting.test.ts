import { afterAll, describe, expect, it, vi } from "vitest";
import { domainOf, isGenericEmail } from "@/lib/prospecting/constants";
import { guessMapping, parseCsv, rowToProspect, toIsoDate } from "@/lib/prospecting/import";
import { capOn, HARD_MAX_PER_DAY, isTime, weeksToTarget } from "@/lib/prospecting/sending";
import { fitScore, reachScore, scoreProspect, signalScore } from "@/lib/prospecting/score";

vi.mock("server-only", () => ({}));

describe("domainOf", () => {
  it("reduces websites and emails to the bare domain", () => {
    expect(domainOf("https://www.Example.ae/about?x=1")).toBe("example.ae");
    expect(domainOf("www2.example.co.ae")).toBe("example.co.ae");
    expect(domainOf("sam@Example.ae")).toBe("example.ae");
    expect(domainOf("example.ae:8080")).toBe("example.ae");
  });

  it("ignores free mail, IPs and junk", () => {
    expect(domainOf("someone@gmail.com")).toBe("");
    expect(domainOf("hotmail.com")).toBe("");
    expect(domainOf("192.168.1.1")).toBe("");
    expect(domainOf("not a site")).toBe("");
    expect(domainOf("")).toBe("");
  });

  it("spots shared inboxes", () => {
    expect(isGenericEmail("info@x.ae")).toBe(true);
    expect(isGenericEmail("Sales@x.ae")).toBe(true);
    expect(isGenericEmail("ahmed.ali@x.ae")).toBe(false);
  });
});

describe("parseCsv", () => {
  it("reads quotes, doubled quotes and newlines inside quotes", () => {
    const rows = parseCsv('﻿Name,Notes\r\n"Acme, LLC","said ""hi""\nthen left"\r\nBeta,\r\n\r\n');
    expect(rows).toEqual([
      ["Name", "Notes"],
      ["Acme, LLC", 'said "hi"\nthen left'],
      ["Beta", ""],
    ]);
  });

  it("detects semicolon and tab files", () => {
    expect(parseCsv("a;b\n1;2")).toEqual([
      ["a", "b"],
      ["1", "2"],
    ]);
    expect(parseCsv("a\tb\n1\t2")[1]).toEqual(["1", "2"]);
  });
});

describe("guessMapping", () => {
  it("maps common header names, exact names first", () => {
    const m = guessMapping(["Company Name", "Web Site", "E-mail", "Contact Person", "Designation", "License Issue Date", "Activity"]);
    expect(m.name).toBe(0);
    expect(m.website).toBe(1);
    expect(m.email).toBe(2);
    expect(m.personName).toBe(3);
    expect(m.personTitle).toBe(4);
    expect(m.activity).toBe(6);
    expect(m.licenseDate).toBe(5);
  });

  it("never maps one column to two fields", () => {
    const m = guessMapping(["Name"]);
    expect(m.name).toBe(0);
    expect(m.personName).toBeUndefined();
  });
});

describe("toIsoDate", () => {
  it("reads UAE day-first dates, ISO dates, Excel serials and month names", () => {
    expect(toIsoDate("05/10/2026")).toBe("2026-10-05");
    expect(toIsoDate("2026-10-05T00:00:00Z")).toBe("2026-10-05");
    expect(toIsoDate("46300")).toBe("2026-10-05");
    expect(toIsoDate("12 Oct 2026")).toBe("2026-10-12");
  });

  it("rejects impossible dates", () => {
    expect(toIsoDate("31/02/2026")).toBe("");
    expect(toIsoDate("soon")).toBe("");
  });
});

describe("rowToProspect", () => {
  it("cleans a row and takes the domain from the website or the email", () => {
    const p = rowToProspect(["  Acme  Trading LLC ", "", "Sam@Acme.ae", "Dubai"], { name: 0, website: 1, email: 2, emirate: 3 });
    expect(p).toMatchObject({ name: "Acme Trading LLC", domain: "acme.ae", email: "sam@acme.ae", emirate: "Dubai" });
  });

  it("skips rows without a company name and drops bad emails", () => {
    expect(rowToProspect(["", "x"], { name: 0 })).toBeNull();
    expect(rowToProspect(["Beta", "not-an-email"], { name: 0, email: 1 })?.email).toBe("");
  });
});

describe("score", () => {
  const today = "2026-10-30";

  it("weights fit 40%, signal 40%, reach 20%", () => {
    const s = scoreProspect(
      {
        segmentKey: "new_company",
        domain: "acme.ae",
        emirate: "Dubai",
        sizeBand: "1-10",
        email: "",
        phone: "",
        signals: [{ kind: "new_license", observedOn: "2026-10-01" }],
        people: [{ roleKind: "decision", email: "sam@acme.ae", emailStatus: "verified", phone: "" }],
      },
      today,
    );
    expect(s).toEqual({ fit: 10, signal: 10, reach: 8, total: 9.6 });
  });

  it("makes old signals worth less and gives 2 for no signal", () => {
    expect(signalScore([], today)).toBe(2);
    expect(signalScore([{ kind: "hiring", observedOn: "2026-06-01" }], today)).toBe(6);
    expect(signalScore([{ kind: "hiring", observedOn: "2026-01-01" }], today)).toBe(4);
  });

  it("scores reach by who we can get to", () => {
    expect(reachScore({ people: [], email: "", phone: "" })).toBe(1);
    expect(reachScore({ people: [], email: "info@x.ae", phone: "" })).toBe(3);
    expect(reachScore({ people: [{ roleKind: "decision", email: "a@x.ae", emailStatus: "guess", phone: "" }], email: "", phone: "" })).toBe(6);
    expect(reachScore({ people: [{ roleKind: "influencer", email: "a@x.ae", emailStatus: "verified", phone: "" }], email: "", phone: "" })).toBe(4);
  });

  it("gives a company without segment or website a low fit", () => {
    expect(fitScore({ segmentKey: null, domain: null, emirate: "", sizeBand: "" })).toBe(3);
  });
});

describe("sending limits", () => {
  const m = { startCap: 15, dailyCap: 40, rampPerWeek: 5, warmupStartedOn: "2026-10-01" };

  it("starts low and adds the weekly step for each full week", () => {
    expect(capOn({ ...m, warmupStartedOn: null }, "2026-10-30")).toBe(15);
    expect(capOn(m, "2026-10-07")).toBe(15);
    expect(capOn(m, "2026-10-08")).toBe(20);
    expect(capOn(m, "2026-10-30")).toBe(35);
    expect(weeksToTarget(m, "2026-10-30")).toBe(1);
  });

  it("never goes above the target or the hard maximum", () => {
    expect(capOn(m, "2027-06-01")).toBe(40);
    expect(capOn({ ...m, dailyCap: 500, startCap: 500 }, "2026-10-30")).toBe(HARD_MAX_PER_DAY);
    expect(weeksToTarget(m, "2027-06-01")).toBe(0);
  });

  it("checks times", () => {
    expect(isTime("09:00")).toBe(true);
    expect(isTime("24:00")).toBe(false);
    expect(isTime("9:00")).toBe(false);
  });
});

describe("campaign-builder audience picking", async () => {
  const { db, schema } = await import("@/db");
  const D = await import("drizzle-orm");
  const { pickedIds, industryCounts } = await import("@/lib/prospecting/campaign-builder");
  const industry = `Audience Test ${Date.now()}`;
  const companyIds: number[] = [];

  const newCompany = async (tag: string, extra: Partial<typeof schema.prospectCompanies.$inferInsert> = {}) => {
    const [c] = await db
      .insert(schema.prospectCompanies)
      .values({ name: `Audience Test ${tag}`, nameNorm: `audiencetest${tag}`, domain: `audience-test-${tag}-${Date.now()}.example`, email: `info@audience-test-${tag}-${Date.now()}.example`, status: "ready", industry, ...extra })
      .returning({ id: schema.prospectCompanies.id });
    companyIds.push(c.id);
    return c.id;
  };

  afterAll(async () => {
    if (companyIds.length) {
      await db.delete(schema.prospectSignals).where(D.inArray(schema.prospectSignals.companyId, companyIds));
      await db.delete(schema.prospectCompanies).where(D.inArray(schema.prospectCompanies.id, companyIds));
    }
  });

  it("only returns prospects with a personal line or a recorded signal when onlyPersonalized is set", async () => {
    const withLineId = await newCompany("with-line", { personalLine: "They just opened a second branch" });
    const withoutDataId = await newCompany("without-data");
    const withSignalId = await newCompany("with-signal");
    await db.insert(schema.prospectSignals).values({ companyId: withSignalId, kind: "hiring", detail: "Hiring on their careers page", observedOn: "2026-12-01" });

    const personalizedOnly = await pickedIds({ industry, take: 0, onlyReady: false, onlyPersonalized: true });
    expect(new Set(personalizedOnly)).toEqual(new Set([withLineId, withSignalId]));

    const everyone = await pickedIds({ industry, take: 0, onlyReady: false, onlyPersonalized: false });
    expect(new Set(everyone)).toEqual(new Set([withLineId, withSignalId, withoutDataId]));
  });

  it("reports how many prospects in each industry have a personal line or signal", async () => {
    const rows = await industryCounts();
    const row = rows.find((r) => r.industry === industry);
    expect(row?.total).toBe(3);
    expect(row?.personalized).toBe(2);
  });
});

describe("customerAudience", async () => {
  const { db, schema } = await import("@/db");
  const D = await import("drizzle-orm");
  const { customerAudience } = await import("@/lib/prospecting/campaign-builder");
  const companyIds: number[] = [];
  const tag = `Customer Audience Test ${Date.now()}`;

  afterAll(async () => {
    if (companyIds.length) {
      await db.delete(schema.contacts).where(D.inArray(schema.contacts.companyId, companyIds));
      await db.delete(schema.companies).where(D.inArray(schema.companies.id, companyIds));
    }
  });

  it("lists customers with who they'd be emailed at, and flags who has no usable email", async () => {
    const [withCompanyEmail] = await db.insert(schema.companies).values({ name: `${tag} A`, nameNorm: `${tag} A`.toLowerCase(), email: "a@ctest.example", isCustomer: true }).returning({ id: schema.companies.id });
    const [withContactEmail] = await db.insert(schema.companies).values({ name: `${tag} B`, nameNorm: `${tag} B`.toLowerCase(), isCustomer: true }).returning({ id: schema.companies.id });
    const [noEmail] = await db.insert(schema.companies).values({ name: `${tag} C`, nameNorm: `${tag} C`.toLowerCase(), isCustomer: true }).returning({ id: schema.companies.id });
    const [notACustomer] = await db.insert(schema.companies).values({ name: `${tag} D`, nameNorm: `${tag} D`.toLowerCase(), email: "d@ctest.example", isCustomer: false }).returning({ id: schema.companies.id });
    companyIds.push(withCompanyEmail.id, withContactEmail.id, noEmail.id, notACustomer.id);
    await db.insert(schema.contacts).values({ companyId: withContactEmail.id, name: "Sara", email: "sara@ctest.example", isDecisionMaker: true });

    const rows = await customerAudience();
    const byName = new Map(rows.map((r) => [r.name, r]));
    expect(byName.get(`${tag} A`)).toMatchObject({ to: "a@ctest.example", hasEmail: true });
    expect(byName.get(`${tag} B`)).toMatchObject({ to: "sara@ctest.example", hasEmail: true });
    expect(byName.get(`${tag} C`)).toMatchObject({ to: "", hasEmail: false });
    expect(byName.has(`${tag} D`)).toBe(false);
  });
});
