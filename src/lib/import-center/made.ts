/** One thing an imported row made or changed: what "Undo this import" takes back (run.ts). */
export type ImportMade =
  | { t: "contact" | "customer" | "supplier" | "invoice" | "bill" | "receipt" | "voucher" | "item"; id: number }
  /** An item that was here already: what it was before, and when the import changed it. */
  | { t: "changed"; id: number; at: string; was: Record<string, string | number | boolean | null> };
