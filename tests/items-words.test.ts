import { describe, expect, it } from "vitest";
import { anchorWord, compareWords, looksSame, numberWords } from "@/lib/items-words";

const A = "DELL LAPTOP 14250 16GB 512SSD WIN11 1YR";
const B = "DELL LAP 14250 16GB 512GB SSD WIN11 OS 1 YEAR WARRANTY";

describe("number words: the same product typed two ways", () => {
  it("keeps the words with a number, unit words joined in one spelling", () => {
    expect(numberWords(A)).toEqual(["14250", "16gb", "512ssd", "win11", "1yr"]);
    expect(numberWords(B)).toEqual(["14250", "16gb", "512gb", "win11", "1yr"]);
    expect(numberWords('Monitor 27" 165 Hz')).toEqual(["27in", "165hz"]);
    expect(anchorWord(numberWords(A))).toBe("14250");
  });
  it("the owner's two Dell spellings are the same item", () => {
    expect(compareWords(numberWords(A), numberWords(B))).toEqual({ shared: 5, conflict: false });
    expect(looksSame(numberWords(B), numberWords(A))).toBe(true);
  });
  it("another number of the same kind is another product", () => {
    expect(looksSame(numberWords(A), numberWords("DELL LAPTOP 14250 32GB 512GB SSD WIN11 1YR"))).toBe(false);
    expect(looksSame(numberWords("HP 840 G10 i7 16GB"), numberWords("HP 840 G10 i5 16GB"))).toBe(false);
    expect(looksSame(numberWords(A), numberWords("DELL LAPTOP 14250 16GB 512SSD WIN10 1YR"))).toBe(false);
  });
  it("one shared number is not enough", () => {
    expect(looksSame(numberWords("Cable 2m"), numberWords("Charger 2m"))).toBe(false);
  });
});
