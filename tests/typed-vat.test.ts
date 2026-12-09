import { describe, expect, it } from "vitest";
import { typedVatProblem } from "@/lib/purchases";

describe("VAT typed over ours on a supplier bill", () => {
  const lines = [{ qty: 1, unitCost: 3500, taxCode: "SR" }];
  it("allows rounding up to AED 1 and refuses a slip", () => {
    expect(typedVatProblem(lines, null)).toBeNull();
    expect(typedVatProblem(lines, 175.02)).toBeNull();
    expect(typedVatProblem(lines, 176)).toBeNull();
    expect(typedVatProblem(lines, 176.01)).toMatch(/does not fit the lines: 5% comes to 175.00/);
    expect(typedVatProblem(lines, 1750)).toMatch(/does not fit/);
    expect(typedVatProblem(lines, 0)).toMatch(/does not fit/);
  });
  it("says nothing when no line carries VAT, where the typed amount is ignored", () => {
    expect(typedVatProblem([{ qty: 1, unitCost: 100, taxCode: "OS" }], 5)).toBeNull();
  });
});
