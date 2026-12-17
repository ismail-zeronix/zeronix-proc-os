import type { Access } from "@/lib/auth/session";
import { myDrafts } from "@/lib/doc-drafts";
import { currentOrgId } from "@/lib/org";
import type { SalesBase } from "@/lib/sales-base";
import { DraftsMenu } from "./drafts-menu";
import { TYPES } from "./types";
import type { DocType } from "./state";

/** "Drafts (2)" on a list: the person's own unsaved documents (and bills Claude entered), to open or delete. Nothing when there are none. */
export async function Drafts({ access, type, base }: { access: Access; type: DocType; base: SalesBase }) {
  const rows = await myDrafts(await currentOrgId(), access.user.id, type, access.finance);
  return rows.length ? <DraftsMenu rows={rows} path={`${base}/${TYPES[type].list}`} /> : null;
}
