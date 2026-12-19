/**
 * What a new password must be: long enough, and not one of those tried first by anyone guessing (the well-known ones, one
 * letter again and again, a run like 12345678, or the person's own email). Returns what is wrong in plain words, or null.
 */
const KNOWN = new Set(
  "password passw0rd qwertyui qwerty123 qwertyuiop 1q2w3e4r 1qaz2wsx iloveyou sunshine princess football baseball superman welcome1 welcome123 admin123 admin1234 administrator letmein1 abc12345 abcd1234 a1b2c3d4 trustno1 dubai123 dubai2026 muscat123 oman1234 zidran123 company123 changeme test1234".split(" "),
);
const RUNS = ["01234567890123456789", "98765432109876543210", "abcdefghijklmnopqrstuvwxyz", "qwertyuiopasdfghjklzxcvbnm"];

export function passwordProblem(password: string, email = ""): string | null {
  if (password.length < 8) return "Use at least 8 characters for the password.";
  if (password.length > 200) return "That password is too long.";
  const p = password.toLowerCase();
  const bare = p.replace(/[^a-z0-9]+$/, "");
  const mail = email.trim().toLowerCase();
  const guessed = KNOWN.has(p) || KNOWN.has(bare) || /^password\d*$/.test(bare) || new Set(p).size < 3 || RUNS.some((r) => r.includes(p));
  if (guessed) return "That password is too easy to guess. Choose another one.";
  if (mail && (p === mail || p === mail.split("@")[0])) return "Do not use your email as the password.";
  return null;
}
