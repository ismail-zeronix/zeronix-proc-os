import { describe, expect, it } from "vitest";
import { addMonths, dayChoices, dayText, readDay } from "@/lib/day-input";

const T = "2026-12-21";

describe("readDay: what people type in a date field", () => {
  it.each([
    ["", ""],
    ["t", T],
    ["today", T],
    ["y", "2026-12-20"],
    ["tm", "2026-12-22"],
    ["+30", "2027-01-20"],
    ["-7", "2026-12-14"],
    ["+2w", "2027-01-04"],
    ["+1m", "2027-01-21"],
    ["19", "2026-12-19"],
    ["19/12", "2026-12-19"],
    ["5.1.27", "2027-01-05"],
    ["19-12-2026", "2026-12-19"],
    ["2026-12-19", "2026-12-19"],
    ["19 dec", "2026-12-19"],
    ["3 March 2027", "2027-03-03"],
    ["dec 19 2026", "2026-12-19"],
  ])("%s → %s", (typed, day) => expect(readDay(typed, T)).toBe(day));

  it.each(["31/02/2026", "32", "13/13", "hello", "2026-02-30", "19 foo"])("%s cannot be read", (typed) => expect(readDay(typed, T)).toBeNull());
});

describe("day helpers", () => {
  it("writes days the Gulf way", () => expect(dayText("2026-12-19")).toBe("19/12/2026"));
  it("keeps a month move inside the month", () => expect(addMonths("2027-01-31", 1)).toBe("2027-02-28"));
  it("offers past choices for a document date", () => expect(dayChoices(T, "past").map((c) => c.day)).toEqual([T, "2026-12-20", "2026-12-01", "2026-11-30"]));
  it("offers future choices for a due date", () => expect(dayChoices(T, "future").at(-1)?.day).toBe("2027-01-31"));
});
