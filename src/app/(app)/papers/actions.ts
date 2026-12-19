"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { z } from "zod";
import { setQuoteStatus } from "@/app/(app)/quotes/actions";
import { assertAccess, assertSees } from "@/lib/access/guard";
import { SESSION_COOKIE } from "@/lib/auth/token";
import { sendCompanyMail } from "@/lib/company-mail";
import { SEND_KINDS, type PaperRef } from "@/lib/paper-message";
import { lastSent, paperPdf, paperToSend, sendersOf, type LastSent } from "@/lib/paper-send";
import { PAPER_LANGS, type PaperLang } from "@/lib/paper-words";
import { MAX_RECIPIENTS, parseRecipients } from "@/lib/recipients";
import { logEmailOnDeal } from "@/lib/sales-log";
import { parseInput } from "@/lib/user-error";

/** Sending a paper to a customer or supplier. Problems come back as text, so the person reads the real reason. */

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const paper = z.object({
  kind: z.enum(SEND_KINDS),
  id: z.number().int().positive(),
  cn: z.number().int().positive().optional(),
  lang: z.enum(PAPER_LANGS.map((l) => l.value) as [PaperLang, ...PaperLang[]]).optional(),
  from: day.optional(),
  to: day.optional(),
  plain: z.boolean().optional(),
});
const mail = z.object({
  to: z.string().max(4000),
  cc: z.string().max(4000).default(""),
  subject: z.string().trim().min(1, "Add a subject").max(300, "The subject is too long (300 characters at most)."),
  body: z.string().max(20_000, "The message is too long."),
  attachPdf: z.boolean().default(true),
});

const GONE = "This paper cannot be sent: it is not there any more, or you may not open it.";
const problem = (e: unknown): { ok: false; error: string } => ({ ok: false, error: (e instanceof z.ZodError ? e.issues[0]?.message : (e as Error).message) || "That did not work. Please try again." });

/** What the Send window starts with. */
export async function openSend(raw: PaperRef) {
  try {
    const ref = parseInput(paper, raw);
    const p = await paperToSend(await assertSees(...sendersOf(ref.kind)), ref);
    if (!p) return { ok: false as const, error: GONE };
    const { number, name, partyName, email, phone, prefix, messages, whatsapp, pdfName, pdfHref, mailReady, draft, log } = p;
    const last: LastSent | null = await lastSent(log.docType, log.docId);
    return { ok: true as const, data: { number, name, partyName, email, phone, prefix, messages, whatsapp, pdfName, pdfHref, mailReady, draft, last } };
  } catch (e) {
    return problem(e);
  }
}
export type SendForm = Extract<Awaited<ReturnType<typeof openSend>>, { ok: true }>["data"];

/**
 * Emails a paper with its PDF: the sender's signature is added, the send is kept with the paper, and a quote that was a
 * draft is marked Sent and noted on its deal.
 */
export async function sendPaper(rawRef: PaperRef, rawMail: z.input<typeof mail>): Promise<{ ok: true; markedSent: boolean } | { ok: false; error: string }> {
  try {
    const ref = parseInput(paper, rawRef);
    const access = await assertAccess(...sendersOf(ref.kind));
    const d = parseInput(mail, rawMail);
    const to = parseRecipients(d.to);
    const cc = parseRecipients(d.cc);
    const wrong = [...to.bad, ...cc.bad];
    if (wrong.length) return { ok: false, error: `These addresses do not look right: ${wrong.join(", ")}` };
    if (!to.ok.length) return { ok: false, error: "Add an email address in To." };
    if (to.ok.length + cc.ok.length > MAX_RECIPIENTS) return { ok: false, error: `An email can go to at most ${MAX_RECIPIENTS} people at once.` };

    const p = await paperToSend(access, ref);
    if (!p) return { ok: false, error: GONE };
    const session = (await cookies()).get(SESSION_COOKIE)?.value;
    if (!session) return { ok: false, error: "Your session ended. Sign in again." };
    const files = d.attachPdf ? [{ filename: p.pdfName, content: await paperPdf(p, session), contentType: "application/pdf" }] : [];
    const me = access.user;
    await sendCompanyMail({ sender: { id: me.id, name: me.name, email: me.email }, to: to.ok, cc: cc.ok, subject: d.subject, body: d.body, files, about: p.log });

    let markedSent = false;
    if (ref.kind === "quote") {
      if (p.dealId) await logEmailOnDeal(p.dealId, me.id, d.subject, [...to.ok, ...cc.ok].map((r) => r.email).join(", ")).catch(() => {});
      // the customer has it now; if the quote cannot move (another quote is open) the email still went
      if (p.draft)
        markedSent = await setQuoteStatus(ref.id, "sent").then(
          () => true,
          () => false,
        );
      revalidatePath(`/quotes/${ref.id}`);
      if (p.dealId) revalidatePath(`/crm/deals/${p.dealId}`);
    }
    if (ref.kind === "invoice") revalidatePath(`/invoices/${ref.id}`);
    return { ok: true, markedSent };
  } catch (e) {
    return problem(e);
  }
}
