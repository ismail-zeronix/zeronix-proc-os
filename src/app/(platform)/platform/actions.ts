"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { UserError } from "@/lib/user-error";
import { ROLE_KEYS, type RoleKey } from "@/modules/role-keys";
import { copyAccess, setAccess, whatItHides, type AccessInput } from "@/platform/access";
import { deletePackage, movePackage, savePackage, type PackageInput } from "@/platform/packages";
import { saveCountry, type CountryInput } from "@/platform/countries";
import { assertPlatform } from "@/platform/session";
import { createTenant, enterTenant, newInvite, recordPayment, setTenantBilling, setTenantStatus } from "@/platform/tenants";
import { declineTrialRequest, markTrialApproved } from "@/platform/trials";
import { cancelDeletion, deleteTenantNow, scheduleDeletion } from "@/platform/close";

/** What a console form gets back: production builds hide thrown messages, so they come back as `error`. */
export type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string };

async function run<T extends object>(fn: () => Promise<T>): Promise<Result<T>> {
  try {
    return { ok: true, ...(await fn()) };
  } catch (e) {
    if (e instanceof UserError) return { ok: false, error: e.message };
    console.error("[platform]", e);
    // a redirect (Next) must go through; anything else unexpected stays in the server log
    if (typeof (e as { digest?: unknown })?.digest === "string" && String((e as { digest: string }).digest).startsWith("NEXT_")) throw e;
    return { ok: false, error: "Something went wrong. The details are in the server log." };
  }
}

const id = z.number().int().positive();
const newTenantSchema = z.object({
  name: z.string().trim().min(2, "Enter the company name").max(160),
  legalName: z.string().trim().max(200).default(""),
  /** The country decides the currency, the tax and the time zone (lib/countries); it is locked once the books start. */
  country: z.enum(["AE", "OM"], "Pick the country"),
  trn: z.string().trim().max(30).default(""),
  vatRegistered: z.boolean().default(true),
  region: z.string().trim().max(40).default(""),
  adminName: z.string().trim().min(2, "Enter the owner's name").max(120),
  adminEmail: z.string().trim().toLowerCase().email("Enter the owner's email"),
  package: z.string().max(60).optional(),
  userLimit: z.number().int().min(1).max(10_000).nullable().optional(),
  /** The trial request it was made from (the form was filled from it), marked approved once the organisation exists. */
  requestId: z.number().int().positive().nullable().default(null),
});

export async function createTenantAction(input: z.input<typeof newTenantSchema>) {
  return run(async () => {
    const admin = await assertPlatform();
    const d = newTenantSchema.safeParse(input);
    if (!d.success) throw new UserError(d.error.issues[0]?.message ?? "Check the form.");
    const { requestId, ...tenant } = d.data;
    const r = await createTenant(admin, tenant);
    if (requestId) await markTrialApproved(admin, requestId, r.id);
    revalidatePath("/platform");
    return r;
  });
}

export async function scheduleDeletionAction(orgId: number, typedName: string, reason: string) {
  return run(async () => {
    const admin = await assertPlatform();
    const r = await scheduleDeletion(admin, id.parse(orgId), z.string().max(200).parse(typedName), z.string().max(500).parse(reason));
    revalidatePath(`/platform/tenants/${orgId}`);
    return r;
  });
}

export async function cancelDeletionAction(orgId: number) {
  return run(async () => {
    const admin = await assertPlatform();
    await cancelDeletion(admin, id.parse(orgId));
    revalidatePath(`/platform/tenants/${orgId}`);
    return {};
  });
}

/** Deletes the organisation for good; on success the browser goes back to the list. */
export async function deleteTenantAction(orgId: number, typedName: string) {
  const r = await run(async () => {
    const admin = await assertPlatform();
    return deleteTenantNow(admin, id.parse(orgId), z.string().max(200).parse(typedName));
  });
  if (r.ok) {
    revalidatePath("/platform");
    redirect("/platform");
  }
  return r;
}

export async function declineTrialAction(requestId: number, reason: string) {
  return run(async () => {
    const admin = await assertPlatform();
    await declineTrialRequest(admin, id.parse(requestId), z.string().max(300).parse(reason));
    revalidatePath("/platform");
    return {};
  });
}

export async function setStatusAction(orgId: number, status: "active" | "suspended", reason: string) {
  return run(async () => {
    const admin = await assertPlatform();
    await setTenantStatus(admin, id.parse(orgId), z.enum(["active", "suspended"]).parse(status), z.string().max(500).parse(reason));
    revalidatePath(`/platform/tenants/${orgId}`);
    revalidatePath("/platform");
    return {};
  });
}

const limit = z.number().int().min(1).max(10_000_000).nullable();
const accessSchema = z.object({
  package: z.string().min(1, "Choose a package").max(60).optional(),
  exceptions: z.record(z.string().max(60), z.unknown()).optional(),
  locks: z.record(z.string().max(60), z.unknown()).optional(),
  showMore: z.boolean().optional(),
  userLimit: limit.optional(),
  storageMb: limit.optional(),
  emailsPerDay: limit.optional(),
  reason: z.string().max(500),
});
const hidesSchema = z.object({ package: z.string().min(1, "Choose a package").max(60), exceptions: z.record(z.string().max(60), z.unknown()) });
const parsed = <T,>(schema: z.ZodType<T>, input: unknown): T => {
  const d = schema.safeParse(input);
  if (!d.success) throw new UserError(d.error.issues[0]?.message ?? "Check the form.");
  return d.data;
};

/** What the change would hide, to show before it is saved. */
export async function hidesAction(orgId: number, input: z.input<typeof hidesSchema>) {
  return run(async () => {
    await assertPlatform();
    return { hides: await whatItHides(id.parse(orgId), parsed(hidesSchema, input)) };
  });
}

export async function setAccessAction(orgId: number, input: AccessInput) {
  return run(async () => {
    const admin = await assertPlatform();
    await setAccess(admin, id.parse(orgId), parsed(accessSchema, input));
    revalidatePath("/platform", "layout");
    return {};
  });
}

export async function copyAccessAction(orgId: number, fromId: number, reason: string) {
  return run(async () => {
    const admin = await assertPlatform();
    await copyAccess(admin, id.parse(orgId), id.parse(fromId), z.string().max(500).parse(reason));
    revalidatePath("/platform", "layout");
    return {};
  });
}

const packageSchema = z.object({
  key: z.string().max(60),
  name: z.string().max(60),
  hint: z.string().max(200),
  price: z.number(),
  features: z.array(z.string().max(60)).max(60),
  userLimit: limit,
  storageMb: limit,
  emailsPerDay: limit,
  isActive: z.boolean(),
  forAll: z.boolean(),
});

export async function savePackageAction(input: PackageInput) {
  return run(async () => {
    const admin = await assertPlatform();
    const r = await savePackage(admin, parsed(packageSchema, input));
    revalidatePath("/platform", "layout");
    return r;
  });
}

const countrySchema = z.object({
  code: z.enum(["AE", "OM"]),
  isOffered: z.boolean(),
  checkedBy: z.string().max(120),
  checkedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick the day").nullable(),
});

export async function saveCountryAction(input: CountryInput) {
  return run(async () => {
    const admin = await assertPlatform();
    await saveCountry(admin, parsed(countrySchema, input));
    revalidatePath("/platform", "layout");
    return {};
  });
}

export async function deletePackageAction(key: string) {
  return run(async () => {
    const admin = await assertPlatform();
    await deletePackage(admin, z.string().max(60).parse(key));
    revalidatePath("/platform", "layout");
    return {};
  });
}

/** Another package for several companies at once. */
export async function movePackageAction(orgIds: number[], key: string, reason: string) {
  return run(async () => {
    const admin = await assertPlatform();
    const moved = await movePackage(admin, z.array(id).max(1000).parse(orgIds), z.string().max(60).parse(key), z.string().max(500).parse(reason));
    revalidatePath("/platform", "layout");
    return { moved };
  });
}

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date like 2026-12-31").nullable();
const billingSchema = z.object({
  plan: z.enum(["trial", "paid", "free"]),
  trialEndsOn: day,
  paidUntil: day,
  priceMonthly: z.number().min(0).max(1_000_000).nullable(),
  note: z.string().max(500).default(""),
});

export async function setBillingAction(orgId: number, input: z.input<typeof billingSchema>) {
  return run(async () => {
    const admin = await assertPlatform();
    const d = billingSchema.safeParse(input);
    if (!d.success) throw new UserError(d.error.issues[0]?.message ?? "Check the form.");
    await setTenantBilling(admin, id.parse(orgId), d.data);
    revalidatePath(`/platform/tenants/${orgId}`);
    revalidatePath("/platform");
    return {};
  });
}

export async function recordPaymentAction(orgId: number, months: number, reference: string) {
  return run(async () => {
    const admin = await assertPlatform();
    const r = await recordPayment(admin, id.parse(orgId), z.number().int().parse(months), z.string().max(200).parse(reference));
    revalidatePath(`/platform/tenants/${orgId}`);
    revalidatePath("/platform");
    return r;
  });
}

export async function inviteAction(orgId: number, input: { email: string; name: string; role: RoleKey }) {
  return run(async () => {
    const admin = await assertPlatform();
    const r = await newInvite(admin, id.parse(orgId), { email: z.string().max(200).parse(input.email), name: z.string().max(120).parse(input.name), role: z.enum(ROLE_KEYS).parse(input.role) });
    revalidatePath(`/platform/tenants/${orgId}`);
    return { url: r.url, expiresAt: r.expiresAt.toISOString(), emailed: r.emailed };
  });
}

/** Opens the organisation in this browser (support visit); on success the browser goes to its home page. */
export async function enterAction(orgId: number, readOnly: boolean, reason: string) {
  const r = await run(async () => {
    const admin = await assertPlatform();
    await enterTenant(admin, id.parse(orgId), { readOnly: z.boolean().parse(readOnly), reason: z.string().max(500).parse(reason) });
    return {};
  });
  if (r.ok) redirect("/");
  return r;
}
