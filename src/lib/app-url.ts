/** The address people open the portal at, for links in emails sent by background jobs (no request to read it from). */
export function appUrl(): string {
  return (process.env.APP_PUBLIC_URL || "http://localhost:3100").replace(/\/$/, "");
}
