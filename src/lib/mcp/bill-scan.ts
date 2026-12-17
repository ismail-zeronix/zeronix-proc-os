import "server-only";
import { and, eq, gt } from "drizzle-orm";
import { db, schema } from "@/db";
import { audit } from "@/lib/audit";
import { allowedApps } from "@/lib/apps";
import { ALLOWED_TYPES } from "@/lib/file-folders";
import { removeStoredFile, saveFile } from "@/lib/files-store";
import { currentOrgId, setTxOrg } from "@/lib/org";
import { newSecret, sha256 } from "./oauth-rules";

/**
 * The one-time link create_draft_bill returns for the scan of a bill: Claude cannot send a file through a tool, so it is
 * posted here. The link works once, for an hour, only for that draft and only as long as the person who made it has Accounts.
 */

const D = schema.docDrafts;
const U = schema.users;
const HOUR = 3600_000;
export const MAX_SCANS = 5;

export const newUploadKey = () => {
  const token = newSecret();
  return { token, uploadKey: sha256(token), uploadUntil: new Date(Date.now() + HOUR) };
};
export const uploadLink = (base: string, token: string) => `${base}/api/mcp/bill-scan?token=${token}`;

/** The type of a scan by its first bytes, whatever its name says. Null: not a PDF or a picture we keep. */
export function scanType(b: Uint8Array): "pdf" | "png" | "jpg" | "webp" | null {
  const at = (from: number, text: string) => [...text].every((c, i) => b[from + i] === c.charCodeAt(0));
  if (at(0, "%PDF-")) return "pdf";
  if (b[0] === 0x89 && at(1, "PNG\r\n\x1a\n")) return "png";
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpg";
  if (at(0, "RIFF") && at(8, "WEBP")) return "webp";
  return null;
}

const open = (token: string) => and(eq(D.uploadKey, sha256(token)), eq(D.docType, "bill"), gt(D.uploadUntil, new Date()));
const fields = { draftId: D.id, title: D.title, orgId: D.organizationId, userId: U.id, role: U.role, apps: U.apps, founder: U.isFounder, active: U.isActive };
const mayUpload = (r: { role: "admin" | "sales"; apps: string[] | null; founder: boolean; active: boolean }) => r.active && allowedApps(r).includes("accounts");

/** Is the link good? Checked before the body is read. */
export async function scanLinkOpen(token: string): Promise<boolean> {
  if (!/^[\w-]{43}$/.test(token)) return false;
  const [r] = await db.select(fields).from(D).innerJoin(U, eq(U.id, D.userId)).where(open(token));
  return !!r && mayUpload(r);
}

export interface Scan {
  name: string;
  data: Buffer;
  ext: "pdf" | "png" | "jpg" | "webp";
}

/** Keeps the scans with the draft and uses the link up. False: the link was used, ran out or its draft is gone. */
export async function keepScans(token: string, scans: readonly Scan[]): Promise<boolean> {
  const stored: string[] = [];
  let kept = false;
  try {
    kept = await db.transaction(async (tx) => {
      await setTxOrg(tx, await currentOrgId());
      const [r] = await tx.select(fields).from(D).innerJoin(U, eq(U.id, D.userId)).where(open(token)).for("update", { of: D });
      if (!r || !mayUpload(r)) return false;
      for (const s of scans) stored.push(await saveFile(s.data, s.ext));
      await tx.insert(schema.files).values(
        scans.map((s, i) => ({
          name: `${s.name.replace(/\.[^.]*$/, "").replace(/[/\\\r\n]/g, "_").slice(0, 190) || "Scan"}.${s.ext}`,
          storedName: stored[i],
          mime: ALLOWED_TYPES[s.ext],
          size: s.data.length,
          folder: "suppliers",
          notes: "",
          relatedType: "bill_draft",
          relatedId: r.draftId,
          uploadedBy: r.userId,
        })),
      );
      await tx.update(D).set({ uploadKey: "", uploadUntil: null }).where(eq(D.id, r.draftId));
      await audit(tx, { userId: r.userId, action: "claude.add_bill_scan", entity: "bill_draft", entityId: r.draftId, summary: `via Claude: ${scans.length} scan${scans.length === 1 ? "" : "s"} for draft bill ${r.title}`, orgId: r.orgId });
      return true;
    });
    return kept;
  } finally {
    if (!kept) await Promise.all(stored.map((n) => removeStoredFile(n).catch((e) => console.error("[bill-scan] file not removed", e))));
  }
}
