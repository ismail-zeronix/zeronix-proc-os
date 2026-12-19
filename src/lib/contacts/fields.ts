import { z } from "zod";
import { isEmail } from "@/lib/recipients";
import { isCountryCode } from "./country";

/** What can be saved about a contact: one set of rules for the form, quick-add and every import. Only what is sent changes. */
const text = (max: number) => z.string().trim().max(max).optional();
const terms = z.number().int().min(0, "Days cannot be negative").max(365).nullable().optional();

export const contactSchema = z.object({
  name: z.string().trim().min(2, "Enter the name").max(200),
  nameAr: text(200),
  /** The language of their papers; empty = the company's usual one. */
  paperLang: z.union([z.literal(""), z.enum(["en", "both", "ar"])]).optional(),
  industry: text(60),
  taxNumber: text(30),
  registrationNo: text(60),
  country: z
    .string()
    .trim()
    .refine((v) => v === "" || isCountryCode(v), "Pick a country from the list")
    .optional(),
  street: text(500),
  area: text(120),
  city: text(120),
  region: text(120),
  postcode: text(20),
  website: text(200),
  phone: text(60),
  email: z
    .string()
    .trim()
    .max(200)
    .refine((v) => v === "" || isEmail(v), "That email address does not look right")
    .optional(),
  source: text(60),
  notes: text(4000),
});
export type ContactFields = z.output<typeof contactSchema>;

export const customerSchema = z.object({
  termsDays: terms,
  creditLimit: z.number().min(0, "The credit limit cannot be negative").max(1e10).nullable().optional(),
});
export type CustomerFields = z.output<typeof customerSchema>;

export const supplierSchema = z.object({ termsDays: terms, bankName: text(120), iban: text(40) });
export type SupplierFields = z.output<typeof supplierSchema>;

/** An existing contact that looks like the one being saved. */
export interface Similar {
  id: number;
  name: string;
  /** "Same tax number", "Same phone", "Same name", "Similar name". */
  why: string;
  isCustomer: boolean;
  isSupplier: boolean;
  /** Who looks after it; all that is said about one the person may not open. */
  owner: string;
  mine: boolean;
}
