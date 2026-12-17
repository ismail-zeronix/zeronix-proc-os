/** Email addresses typed in a form, and typed text as email HTML. Pure. */

export interface Recipient {
  name: string;
  email: string;
}

/** The most people one email may go to. */
export const MAX_RECIPIENTS = 50;

const EMAIL = /^[^\s@<>(),;:"[\]\\]+@[^\s@<>(),;:"[\]\\]+\.[^\s@<>(),;:"[\]\\]{2,}$/;
export const isEmail = (s: string) => s.length <= 254 && EMAIL.test(s);

/**
 * Splits "a@x.com, Bob <b@x.com>; c@x.com" into addresses. Returns the valid ones and the text of any that are not,
 * so the form can say exactly which one is wrong.
 */
export function parseRecipients(input: string): { ok: Recipient[]; bad: string[] } {
  const ok: Recipient[] = [];
  const bad: string[] = [];
  const seen = new Set<string>();
  // commas inside quoted names ("Khan, Ahmed" <a@x.com>) must not split
  const parts = input.match(/(?:"[^"]*"|[^,;\n])+/g) ?? [];
  for (const raw of parts) {
    const part = raw.trim();
    if (!part) continue;
    const m = /^(.*?)<\s*([^<>]+?)\s*>$/.exec(part);
    const email = (m ? m[2] : part).trim();
    const name = m ? m[1].trim().replace(/^"|"$/g, "").trim() : "";
    if (!isEmail(email)) {
      bad.push(part);
      continue;
    }
    if (seen.has(email.toLowerCase())) continue;
    seen.add(email.toLowerCase());
    ok.push({ name, email });
  }
  return { ok, bad };
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

/** Escapes typed text and keeps its line breaks. */
export const textToHtml = (text: string) => text.replace(/\r\n/g, "\n").split("\n").map(esc).join("<br>");
