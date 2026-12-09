import { z } from "zod";

/** How the document editor behaves for everyone (Accounts › Settings › Transactions): one JSON setting, `doc_editor`. */
const schema = z.object({
  /** Keep what is typed as a draft. */
  autoSave: z.boolean(),
  /** Ask before leaving a document that was changed. */
  askLeave: z.boolean(),
  /** Columns shown to someone who has not chosen their own. */
  discount: z.boolean(),
  costs: z.boolean(),
  /** Boxes of the right column and the customer's balance. */
  checks: z.boolean(),
  profit: z.boolean(),
  balance: z.boolean(),
  /** Warn when a document keeps less than this, in % of its sales. 0 = never. */
  targetMargin: z.number().min(0).max(90),
  invoiceKind: z.enum(["product", "project"]),
});
export type DocEditorSettings = z.infer<typeof schema>;
export const docEditorSchema = schema;

export const DOC_EDITOR_DEFAULTS: DocEditorSettings = { autoSave: true, askLeave: true, discount: false, costs: true, checks: true, profit: true, balance: true, targetMargin: 15, invoiceKind: "product" };

export function parseDocEditor(json: string): DocEditorSettings {
  try {
    const r = schema.safeParse({ ...DOC_EDITOR_DEFAULTS, ...JSON.parse(json || "{}") });
    return r.success ? r.data : DOC_EDITOR_DEFAULTS;
  } catch {
    return DOC_EDITOR_DEFAULTS;
  }
}
