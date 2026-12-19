import type { SaveContactInput } from "@/app/(app)/contacts/actions";

/** Adds a contact the way the app does, as the person signed in now, and gives back its id. */
export async function newContact(contact: SaveContactInput["contact"], role?: "customer" | "supplier"): Promise<number> {
  const { saveContact } = await import("@/app/(app)/contacts/actions");
  const r = await saveContact({ contact, customer: role === "customer" ? {} : undefined, supplier: role === "supplier" ? {} : undefined, anyway: true });
  if (!("saved" in r)) throw new Error("asked about a similar contact although told not to");
  return r.saved.id;
}
