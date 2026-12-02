/**
 * Google Consent Mode v2 (owner 2026-12-02). Every Google storage type starts "denied"; the visitor's choice in the
 * cookie banner (components/layout/consent-banner.tsx) updates it and is kept in localStorage. Tags still load
 * ("advanced" consent mode): until consent they send cookieless pings only, so GA4 and Google Ads can model visits and
 * conversions. Microsoft Clarity records sessions, so it loads only after analytics consent. The site's own visitor
 * counter (lib/track.ts) uses no cookies and is not affected.
 */

export const CONSENT_KEY = "zx-consent";
export const CONSENT_VERSION = 1;
/** Fired on window to open the banner again (the footer's "Cookie settings"). */
export const OPEN_CONSENT_EVENT = "zx-consent:open";

export type Consent = { v: number; analytics: boolean; marketing: boolean; at: string };

/** The Google consent fields for a choice (functionality and security storage are always needed). */
export function googleConsent(c: Pick<Consent, "analytics" | "marketing">) {
  const g = (on: boolean) => (on ? "granted" : "denied");
  return {
    analytics_storage: g(c.analytics),
    ad_storage: g(c.marketing),
    ad_user_data: g(c.marketing),
    ad_personalization: g(c.marketing),
  };
}

/**
 * Runs in <head> before Google Tag Manager or gtag: defines gtag, sets the defaults to denied, then applies a choice
 * the visitor already made on an earlier visit. Plain ES5 inside a string, so it needs no bundle.
 */
export const CONSENT_DEFAULT_SCRIPT = `
window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}window.gtag=window.gtag||gtag;
gtag('consent','default',{ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied',analytics_storage:'denied',functionality_storage:'granted',security_storage:'granted',wait_for_update:500});
gtag('set','ads_data_redaction',true);gtag('set','url_passthrough',true);
try{var c=JSON.parse(localStorage.getItem('${CONSENT_KEY}')||'null');if(c&&c.v===${CONSENT_VERSION}){var g=function(b){return b?'granted':'denied'};gtag('consent','update',{analytics_storage:g(c.analytics),ad_storage:g(c.marketing),ad_user_data:g(c.marketing),ad_personalization:g(c.marketing)});}}catch(e){}
`.trim();

export function readConsent(): Consent | null {
  try {
    const c = JSON.parse(localStorage.getItem(CONSENT_KEY) ?? "null") as Consent | null;
    return c && c.v === CONSENT_VERSION ? c : null;
  } catch {
    return null;
  }
}
