"use server";

import { dayString } from "@/lib/validation";
import { revalidatePath } from "next/cache";
import { audit } from "@/lib/audit";
import { assertCan, assertSees } from "@/lib/access/guard";
import { postExistingDocuments, type BackfillResult } from "@/lib/ledger/documents";
import { startBooksTx } from "@/lib/ledger/start-books";
import { currentOrgId, withOrg } from "@/lib/org";
import { longDay } from "@/lib/quotation";
import { parseInput } from "@/lib/user-error";

const day = dayString("Pick a valid date");

function refresh() {
  revalidatePath("/journals/opening");
  revalidatePath("/settings/accounting");
  revalidatePath("/journals");
  revalidatePath("/chart-of-accounts");
}

/**
 * The day the ledger starts: documents from that day on post to it, older balances come as one opening entry. It can only move
 * while no documents or opening balances are live in the ledger, and hand journals must still fall on or after it.
 */
export async function setCutover(date: string) {
  const me = await assertCan("books.edit");
  const orgId = await currentOrgId();
  await withOrg(orgId, (tx) => startBooksTx(tx, orgId, me.id, parseInput(day, date)));
  refresh();
}

/** What "Post existing documents" would do, without doing it. */
export async function previewExistingDocuments(): Promise<BackfillResult> {
  const { user, orgId } = await assertSees("books.edit");
  return withOrg(orgId, (tx) => postExistingDocuments(tx, orgId, user.id, true));
}

/** Posts every invoice, credit note, payment, bill and expense since the books started that is not booked yet. */
export async function postExisting(): Promise<BackfillResult> {
  const me = await assertCan("books.edit");
  const orgId = await currentOrgId();
  const r = await withOrg(orgId, async (tx) => {
    const res = await postExistingDocuments(tx, orgId, me.id);
    await audit(tx, { userId: me.id, orgId, action: "ledger.backfill", entity: "accounting_settings", entityId: orgId, summary: `${res.posted} entries posted for documents since ${longDay(res.start)}`, after: res });
    return res;
  });
  refresh();
  return r;
}
