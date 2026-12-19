/** Words and rules of the Bank and cash pages, with no database: shared by the forms, the actions and the tests. */

export const MOVE_KINDS = ["transfer", "owner_in", "owner_out", "interest"] as const;
export type MoveKind = (typeof MOVE_KINDS)[number];

export const MOVE_LABELS: Record<MoveKind, string> = {
  transfer: "Transfer between accounts",
  owner_in: "Owner puts money in",
  owner_out: "Owner takes money out",
  interest: "Interest from the bank",
};

/** Where owner money stands in the books (system keys of the chart of accounts). */
export const OWNER_ACCOUNTS = ["owner_current", "owner_loan", "share_capital"] as const;
export type OwnerAccount = (typeof OWNER_ACCOUNTS)[number];
export const OWNER_LABELS: Record<OwnerAccount, string> = {
  owner_current: "Owner's current account",
  owner_loan: "Loan from the owner",
  share_capital: "Share capital",
};

export type ChequeStatus = "held" | "cleared" | "returned" | "cancelled";

/** What a cheque is called where it stands, seen from us. */
export function chequeState(c: { direction: "in" | "out"; status: ChequeStatus; dueOn: string }, today: string): { key: "wait" | "due" | "done" | "returned" | "cancelled"; label: string } {
  if (c.status === "cancelled") return { key: "cancelled", label: "Cancelled" };
  if (c.status === "returned") return { key: "returned", label: "Returned" };
  if (c.status === "cleared") return { key: "done", label: c.direction === "in" ? "Deposited" : "Paid by the bank" };
  if (c.dueOn <= today) return { key: "due", label: c.direction === "in" ? "Deposit now" : "Due now" };
  return { key: "wait", label: c.direction === "in" ? "In hand" : "Not due yet" };
}
