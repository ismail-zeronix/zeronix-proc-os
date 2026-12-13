/**
 * One set of form rules for the whole site (checkout, sign-in, account, quote forms, the wholesale popup), so every
 * form says the same thing about the same mistake. A rule takes the field's text and returns the message to show, or
 * undefined when it is fine. The portal checks everything again when the form arrives (it never trusts the browser);
 * these rules only make sure people hear about a mistake next to the field, before they send.
 *
 *   const errors = validate(values, { name: rules.name, email: rules.email, phone: rules.phone(country) });
 *   if (hasErrors(errors)) return focusFirst(form, errors);
 */

import { type Country, UAE } from "./countries";

export type Rule = (value: string) => string | undefined;
export type Errors<K extends string = string> = Partial<Record<K, string>>;

const clean = (v: string) => v.trim();

/** Common slips in email domains, and what was meant. */
const DOMAIN_FIX: Record<string, string> = {
  "gmial.com": "gmail.com",
  "gamil.com": "gmail.com",
  "gmai.com": "gmail.com",
  "gmail.co": "gmail.com",
  "gmail.con": "gmail.com",
  "gmail.cm": "gmail.com",
  "gmal.com": "gmail.com",
  "hotmial.com": "hotmail.com",
  "hotmail.co": "hotmail.com",
  "hotmail.con": "hotmail.com",
  "hotmal.com": "hotmail.com",
  "outlok.com": "outlook.com",
  "outlook.co": "outlook.com",
  "outlook.con": "outlook.com",
  "yaho.com": "yahoo.com",
  "yahoo.co": "yahoo.com",
  "yahoo.con": "yahoo.com",
  "icloud.co": "icloud.com",
  "iclod.com": "icloud.com",
};

/** A UAE number without the country code: mobile 5X XXX XXXX, or a landline with its area code (4 XXX XXXX). */
const UAE_NATIONAL = /^(5[0-9]\d{7}|[234679]\d{7})$/;

/**
 * The phone as we store it: "+971 501234567". `typed` may already carry its own country code (+44…, 0044…); otherwise
 * the country picked beside the field is used, and a leading 0 (trunk prefix: 050…) is dropped.
 */
export function fullPhone(country: Country, typed: string): string {
  const t = clean(typed);
  if (!t) return "";
  if (t.startsWith("+") || t.startsWith("00")) {
    const digits = t.replace(/^00/, "").replace(/\D/g, "");
    return digits ? `+${digits}` : "";
  }
  const national = t.replace(/\D/g, "").replace(/^0+/, "");
  // someone typed the code without "+" (971501234567)
  if (national.startsWith(country.dial) && national.length > country.dial.length + 7) return `+${country.dial} ${national.slice(country.dial.length)}`;
  return `+${country.dial} ${national}`;
}

function phoneProblem(country: Country, typed: string): string | undefined {
  const t = clean(typed);
  if (/[a-z]/i.test(t)) return "A phone number has digits only";
  if (/[^\d\s()+.-]/.test(t)) return "Please use digits, spaces or dashes only";
  const full = fullPhone(country, t).replace(/\D/g, "");
  if (full.length < 11 && country.code === UAE.code) return "A UAE number has 9 digits after +971, like 50 123 4567";
  if (full.length < 8) return "This number is too short";
  if (full.length > 15) return "This number is too long";
  if (full.startsWith(UAE.dial)) {
    if (!UAE_NATIONAL.test(full.slice(UAE.dial.length))) return "A UAE number has 9 digits after +971, like 50 123 4567";
  } else if (full.length - country.dial.length < 6 && full.startsWith(country.dial)) {
    return "This number is too short";
  }
  if (/^(\d)\1+$/.test(full.slice(-7))) return "Please enter a real number we can call";
  return undefined;
}

export const rules = {
  required:
    (message: string): Rule =>
    (v) =>
      clean(v) ? undefined : message,

  /** A person's name: two letters or more, no links or email addresses. */
  name: ((v) => {
    const t = clean(v);
    if (!t) return "Please enter your name";
    if (t.length < 2 || !/\p{L}.*\p{L}/u.test(t)) return "Please enter your full name";
    if (t.length > 120) return "Please shorten your name (120 characters at most)";
    if (/https?:|www\.|@|<|>/i.test(t)) return "Please enter just your name";
    if ((t.match(/\d/g) ?? []).length > 2) return "A name should not have numbers";
    return undefined;
  }) as Rule,

  /** An email address we can reply to, with a hint for the usual slips (gmail.con, hotmial.com). */
  email: ((v) => {
    const t = clean(v).toLowerCase();
    if (!t) return "Please enter your email address";
    if (t.length > 200) return "This email address is too long";
    if (/\s/.test(t)) return "An email address has no spaces";
    if (!/^[a-z0-9._%+'-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/i.test(t) || /\.\.|^\.|\.@|@-/.test(t)) return "Please enter a valid email address, like name@company.com";
    const domain = t.split("@")[1];
    if (DOMAIN_FIX[domain]) return `Did you mean ${t.split("@")[0]}@${DOMAIN_FIX[domain]}?`;
    if (/\.(con|cmo|comm|om)$/.test(domain)) return "Please check the end of the email address (.com?)";
    return undefined;
  }) as Rule,

  /** A number we can call, checked for the country picked beside it (or the code typed in it). */
  phone:
    (country: Country = UAE, optional = false): Rule =>
    (v) => {
      if (!clean(v)) return optional ? undefined : "Please enter a phone number we can call";
      return phoneProblem(country, v);
    },

  /**
   * A UAE mobile for the checkout (owner 2026-12-13: the shop sells online in the UAE only): 05X XXX XXXX with a real
   * mobile prefix, not a made-up 0501234567 or 0500000000. The portal checks the same (store-core uaeMobileOk).
   */
  uaeMobile: ((v) => {
    if (!clean(v)) return "Please enter your mobile number";
    const bad = phoneProblem(UAE, v);
    const full = fullPhone(UAE, v).replace(/\D/g, "");
    if (!full.startsWith(UAE.dial)) return "Please enter a UAE mobile number. Outside the UAE? Order on WhatsApp";
    if (bad) return bad;
    const local = full.slice(UAE.dial.length);
    if (!/^5[024568]\d{7}$/.test(local)) return "Please enter a UAE mobile number, like 50 123 4567";
    if (/^(\d)\1+$/.test(local.slice(2)) || ["1234567", "7654321"].includes(local.slice(2))) return "Please enter a real number we can call";
    return undefined;
  }) as Rule,

  /** A UAE Tax Registration Number: 15 digits (spaces allowed). Optional. */
  trn: ((v) => {
    const d = clean(v).replace(/[\s-]/g, "");
    if (!d) return undefined;
    if (!/^\d+$/.test(d)) return "A TRN has digits only";
    if (d.length !== 15) return `A UAE TRN has 15 digits (this has ${d.length})`;
    if (!d.startsWith("100")) return "A UAE TRN starts with 100";
    return undefined;
  }) as Rule,

  /** Free text with a minimum and maximum length; `label` names it in the message. */
  text:
    (label: string, min: number, max: number): Rule =>
    (v) => {
      const t = clean(v);
      if (min > 0 && !t) return `Please enter ${label}`;
      if (t && t.length < min) return `Please write a little more about ${label}`;
      if (t.length > max) return `Please shorten ${label} (${max} characters at most)`;
      return undefined;
    },

  /** A whole number between min and max (empty is fine unless min > 0 and `required`). */
  count:
    (label: string, min: number, max: number, required = false): Rule =>
    (v) => {
      const t = clean(v);
      if (!t) return required ? `Please enter ${label}` : undefined;
      if (!/^\d+$/.test(t)) return `${label[0].toUpperCase()}${label.slice(1)} must be a whole number`;
      const n = Number(t);
      if (n < min) return `At least ${min}`;
      if (n > max) return `At most ${max.toLocaleString("en-US")}`;
      return undefined;
    },

  /** One of a fixed list (a select). */
  oneOf:
    (list: readonly string[], message: string): Rule =>
    (v) =>
      list.includes(v) ? undefined : message,
};

/** Runs the rules (the first failing rule of each field wins) and returns the messages by field. */
export function validate<K extends string>(values: Record<K, string>, fieldRules: Partial<Record<K, Rule | Rule[]>>): Errors<K> {
  const errors: Errors<K> = {};
  for (const key of Object.keys(fieldRules) as K[]) {
    const list = fieldRules[key];
    for (const rule of Array.isArray(list) ? list : list ? [list] : []) {
      const message = rule(values[key] ?? "");
      if (message) {
        errors[key] = message;
        break;
      }
    }
  }
  return errors;
}

export const hasErrors = (e: Errors) => Object.values(e).some(Boolean);

/** Moves the cursor to the first field with a message (by `name`, in the form's own order) and scrolls it into view. */
export function focusFirst(form: HTMLFormElement | null, errors: Errors) {
  if (!form) return;
  const el = [...form.querySelectorAll<HTMLElement>("[name]")].find((x) => errors[(x as HTMLInputElement).name]);
  el?.focus({ preventScroll: true });
  el?.scrollIntoView({ block: "center", behavior: "smooth" });
}

/** The props an input gets for its message: aria-invalid, the message's id, and the red border class. */
export function invalidProps(name: string, error: string | undefined) {
  return error ? { "aria-invalid": true as const, "aria-describedby": `${name}-error`, "data-invalid": "" } : {};
}
