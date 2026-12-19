import { DOC_FONTS, type DocStyle, docStyleVars, LOGO_SIZE, onColor, PRESETS, safeColor, tint, withAccent } from "@/lib/doc-style";
import type { Book } from "@/lib/book";
import { formatAmount, type CurrencyFormat } from "@/lib/money";
import { type Bi, isPaperLang, nameWords, oneOf, type PaperLang, SAYS, taxIdWords, type Val, W } from "@/lib/paper-words";

/**
 * The building blocks every customer document shares (quotation, proforma, delivery note, tax invoice, credit note), so
 * they all read as one family: same header, brand bar, info strip, address panels, table head, totals and footer.
 * Their look follows the document template (lib/doc-style.ts): colours and lines through CSS variables on the sheet
 * (the .zx-doc rules in globals.css), layout switches through `brand.style`. Fixed light colours: it is paper, also in
 * dark mode.
 */

export interface QuoteBrand {
  company: string;
  tagline: string;
  address: string;
  website: string;
  mainPhone: string;
  color: string;
  trn: string;
  /** The company's currency and tax: every amount on its papers is written in it. */
  book: Book;
  logoSrc: string | null;
  /** The document template with its accent filled in; missing = Classic in the brand colour. */
  style?: DocStyle;
  /** The white logo, for the Bold template's colour band. */
  logoDarkSrc?: string | null;
  /** Shown under the totals when the template asks for them. */
  signatureSrc?: string | null;
  stampSrc?: string | null;
  /** Printed without any of our details (no logo, address, TRN, footer or signature): the plain delivery note. */
  plain?: boolean;
  /** The language of the paper; missing = English. */
  lang?: PaperLang;
  /** Our name and address in Arabic, for a paper that carries it. */
  companyAr?: string;
  addressAr?: string;
}

export { safeColor, tint };
/** Amounts on paper always carry every decimal of the currency, so the columns line up. */
export const amt = (n: number, c: Pick<CurrencyFormat, "decimals">) => formatAmount(n, c);

/** The style a document draws with. */
export const styleOf = (brand: QuoteBrand): DocStyle => brand.style ?? withAccent(PRESETS.classic, brand.color);

/** The language a paper is drawn in. */
export const langOf = (brand: QuoteBrand): PaperLang => (isPaperLang(brand.lang) ? brand.lang : "en");

/** Words in the language of the paper; both: the English, then the Arabic, side by side where there is room. */
export function Say({ t, lang }: { t: Val; lang: PaperLang }) {
  if (lang !== "both" || typeof t === "string" || "day" in t || t.en === t.ar) {
    const text = oneOf(t, lang);
    return lang === "ar" ? <bdi>{text}</bdi> : <>{text}</>;
  }
  return (
    <>
      {t.en} <Ar className="ms-1">{t.ar}</Ar>
    </>
  );
}

/** Arabic inside a paper that runs from the left. */
export function Ar({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <span lang="ar" dir="rtl" className={`inline-block ${className ?? ""}`}>
      {children}
    </span>
  );
}

/** The small words over a value. In both languages they stand at the two ends of the line. */
export function Label({ t, lang }: { t: Bi | string; lang: PaperLang }) {
  return (
    <div className={`text-[9.5px] font-semibold tracking-[0.12em] text-neutral-500 uppercase ${lang === "both" ? "flex flex-wrap justify-between gap-x-2" : ""}`}>
      {lang === "both" && typeof t !== "string" ? (
        <>
          <span>{t.en}</span>
          <Ar>{t.ar}</Ar>
        </>
      ) : (
        <Say t={t} lang={lang} />
      )}
    </div>
  );
}

/** The sheet itself. On screen it has its own padding; on paper the @page margins of PrintPage are the only white space. */
export function DocSheet({ label, stamp, brand, children }: { label: string; stamp?: Bi; brand: QuoteBrand; children: React.ReactNode }) {
  const s = styleOf(brand);
  const lang = langOf(brand);
  return (
    <article
      dir={lang === "ar" ? "rtl" : "ltr"}
      lang={lang === "ar" ? "ar" : "en"}
      className={`${DOC_FONTS[s.font]} zx-doc relative bg-white px-6 py-7 text-[12px] leading-normal text-neutral-800 [-webkit-print-color-adjust:exact] [print-color-adjust:exact] sm:px-10 sm:py-9 print:p-0`}
      style={docStyleVars(s)}
      data-lines={s.rowLines}
      data-head={s.headFill}
      data-border={s.tableBorder}
      aria-label={label}
    >
      {stamp && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden" aria-hidden>
          <span className="-rotate-30 rounded-xl border-8 border-red-600/30 px-8 py-2 text-7xl font-black tracking-widest text-red-600/25">{oneOf(stamp, lang)}</span>
        </div>
      )}
      {children}
    </article>
  );
}

function Logo({ brand, src, light }: { brand: QuoteBrand; src: string | null | undefined; light?: boolean }) {
  const s = styleOf(brand);
  const lang = langOf(brand);
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={brand.company} className={`${LOGO_SIZE[s.logoSize]} object-contain`} />
  ) : (
    <div className={`text-xl font-extrabold tracking-tight ${light ? "" : "text-neutral-900"}`}>{oneOf(nameWords(brand.company, brand.companyAr), lang)}</div>
  );
}

/** Our name, address, phone, website and tax number, in the language of the paper. */
function OurDetails({ brand, light, center }: { brand: QuoteBrand; light?: boolean; center?: boolean }) {
  const lang = langOf(brand);
  const name = `font-semibold ${light ? "" : "text-neutral-900"}`;
  const ar = lang !== "en";
  return (
    <div className={`mt-2.5 text-[10.5px] leading-relaxed ${light ? "opacity-85" : "text-neutral-600"} ${center ? "text-center" : ""}`}>
      {(lang !== "ar" || !brand.companyAr) && <div className={name}>{brand.company}</div>}
      {brand.address && (lang !== "ar" || !brand.addressAr) && <div className="whitespace-pre-line">{brand.address}</div>}
      {ar && brand.companyAr && (
        <div className={name}>
          <Ar>{brand.companyAr}</Ar>
        </div>
      )}
      {ar && brand.addressAr && (
        <div>
          <Ar className="whitespace-pre-line">{brand.addressAr}</Ar>
        </div>
      )}
      <div>
        <bdi>{[brand.mainPhone, brand.website].filter(Boolean).join("  ·  ")}</bdi>
      </div>
      {brand.trn && (
        <div className={`font-medium ${light ? "" : "text-neutral-800"}`}>
          <Say t={taxIdWords(brand.book.country)} lang={lang} />: <bdi>{brand.trn}</bdi>
        </div>
      )}
    </div>
  );
}

/** The rule under the header: a strong start that fades into a hairline, a solid line, or nothing. */
function BrandBar({ s, lang }: { s: DocStyle; lang: PaperLang }) {
  if (s.bar === "none" || s.barWidth <= 0) return null;
  const background = s.bar === "solid" ? s.accent : `linear-gradient(${lang === "ar" ? 270 : 90}deg, ${s.accent} 0%, ${s.accent} 22%, ${tint(s.accent, 18)} 22%, #eef1ee 100%)`;
  return <div className="mt-4 rounded-full" style={{ height: s.barWidth, background }} />;
}

/** Logo and our details, the document title and number, then the brand bar; laid out as the template says. */
export function DocHeader({ brand, title: words, number }: { brand: QuoteBrand; title: Bi; number: string }) {
  const s = styleOf(brand);
  const lang = langOf(brand);
  const title = (
    <>
      <div>{oneOf(words, lang)}</div>
      {lang === "both" && (
        <div lang="ar" dir="rtl" className="mt-1.5 text-start text-[22px]">
          {words.ar}
        </div>
      )}
    </>
  );
  const accent = s.accent;
  if (brand.plain) {
    return (
      <div className="break-inside-avoid break-after-avoid">
        <header className="text-end">
          <div className="text-[26px] leading-none font-extrabold tracking-tight text-neutral-900">{title}</div>
          <div className="mt-2 inline-block rounded-md bg-neutral-100 px-2.5 py-1 text-[12px] font-bold tracking-wide text-neutral-900">{number}</div>
        </header>
      </div>
    );
  }
  if (s.header === "band") {
    const fg = onColor(accent);
    const dark = fg === "#ffffff";
    // on a dark band: the white logo when there is one, else the normal logo on a white chip
    const logo = dark && brand.logoDarkSrc ? <Logo brand={brand} src={brand.logoDarkSrc} light /> : brand.logoSrc ? (
      <div className={`inline-block ${dark ? "rounded-md bg-white px-2.5 py-1.5" : ""}`}>
        <Logo brand={brand} src={brand.logoSrc} />
      </div>
    ) : (
      <Logo brand={brand} src={null} light />
    );
    return (
      <div className="break-inside-avoid break-after-avoid">
        <header className="flex items-start justify-between gap-6 px-5 py-4" style={{ background: accent, color: fg, borderRadius: s.radius + 2 }}>
          <div className="min-w-0">
            {logo}
            <OurDetails brand={brand} light />
          </div>
          <div className="shrink-0 text-end">
            <div className="text-[26px] leading-none font-extrabold tracking-tight">{title}</div>
            <div className="mt-2 inline-block rounded-md px-2.5 py-1 text-[12px] font-bold tracking-wide" style={{ background: dark ? "rgb(255 255 255 / 0.18)" : "rgb(0 0 0 / 0.08)" }}>
              {number}
            </div>
          </div>
        </header>
        <BrandBar s={s} lang={lang} />
      </div>
    );
  }
  const titleBlock = (
    <>
      <div className="text-[26px] leading-none font-extrabold tracking-tight" style={{ color: accent }}>
        {title}
      </div>
      <div className="mt-2 inline-block rounded-md px-2.5 py-1 text-[12px] font-bold tracking-wide text-neutral-900" style={{ background: tint(accent, 10) }}>
        {number}
      </div>
    </>
  );
  if (s.header === "centered") {
    return (
      <div className="break-inside-avoid break-after-avoid">
        <header className="grid justify-items-center">
          <Logo brand={brand} src={brand.logoSrc} />
          <OurDetails brand={brand} center />
        </header>
        <BrandBar s={s} lang={lang} />
        <div className="mt-4 text-center">{titleBlock}</div>
      </div>
    );
  }
  return (
    <div className="break-inside-avoid break-after-avoid">
      <header className="flex items-start justify-between gap-6">
        <div className="min-w-0">
          <Logo brand={brand} src={brand.logoSrc} />
          <OurDetails brand={brand} />
        </div>
        <div className="shrink-0 text-end">{titleBlock}</div>
      </header>
      <BrandBar s={s} lang={lang} />
    </div>
  );
}

/** Dates, references and terms in one ruled strip; more than six wrap onto a second row. */
export function MetaStrip({ items, lang }: { items: [Bi, Val][]; lang: PaperLang }) {
  const cols = items.length <= 6 ? items.length : Math.ceil(items.length / 2);
  return (
    // two beside each other where the sheet itself is narrow (the print page on a phone), one row on an A4
    <div className="@container mt-4 break-inside-avoid break-after-avoid">
      <section
        className="zx-meta grid grid-cols-2 gap-px overflow-hidden @lg:[grid-template-columns:repeat(var(--zx-cols),minmax(0,1fr))]"
        style={{ "--zx-cols": cols } as React.CSSProperties}
      >
        {items.map(([k, v]) => (
          <div key={k.en} className="bg-white px-3 py-2 last:odd:col-span-2 @lg:last:odd:col-span-1">
            <Label t={k} lang={lang} />
            <div className={`mt-0.5 text-[12px] font-semibold text-neutral-900 ${lang === "both" && typeof v !== "string" ? "" : "truncate"}`}>
              <Say t={v} lang={lang} />
            </div>
          </div>
        ))}
      </section>
    </div>
  );
}

/** One address panel: the customer's is the template's panel (tinted with the brand edge, outlined or plain), any second one is outlined. */
export function Party({ label, name, lines, s, primary, lang }: { label: Bi | string; name?: Bi | string; lines: React.ReactNode[]; s: DocStyle; primary?: boolean; lang: PaperLang }) {
  const plain = s.panel === "plain";
  const tinted = primary && s.panel === "tinted";
  return (
    <div
      className={`py-2.5 pe-3 ${plain ? "" : "ps-3.5"} ${tinted || plain ? "" : "zx-outline"}`}
      style={{ borderRadius: plain ? undefined : s.radius + 2, ...(tinted ? { background: tint(s.accent, 5), boxShadow: `inset ${lang === "ar" ? -3 : 3}px 0 0 ${s.accent}` } : undefined) }}
    >
      <Label t={label} lang={lang} />
      {name && (
        <div className={`mt-1 text-[13px] font-bold text-neutral-900 ${lang === "both" ? "flex flex-wrap justify-between gap-x-4" : ""}`}>
          {typeof name === "string" ? <bdi>{name}</bdi> : lang === "both" && name.ar !== name.en ? (
            <>
              <span>{name.en}</span>
              <Ar>{name.ar}</Ar>
            </>
          ) : (
            <bdi>{oneOf(name, lang)}</bdi>
          )}
        </div>
      )}
      <div className="mt-0.5 text-[11px] leading-relaxed text-neutral-600">
        {lines.filter(Boolean).map((l, i) => (
          <div key={i} className="whitespace-pre-line">
            {typeof l === "string" ? <bdi>{l}</bdi> : l}
          </div>
        ))}
      </div>
    </div>
  );
}

/** The row of address panels under the strip. */
export function Parties({ children, count }: { children: React.ReactNode; count: number }) {
  const cols = count >= 3 ? "grid-cols-3" : count === 2 ? "grid-cols-2" : "grid-cols-1";
  return <section className={`mt-4 grid gap-3 break-inside-avoid break-after-avoid ${cols}`}>{children}</section>;
}

/**
 * The lines table. The head repeats at the top of every printed page, a row is never cut in half, and the scroll
 * wrapper (for phones) is switched off on paper so the table can run across pages. Fill, lines and corners come from
 * the template's CSS variables.
 */
export function LinesTable({ head, lang, children }: { head: { label: Bi | string; /** Said after it: the currency. */ unit?: string; className?: string }[]; lang: PaperLang; children: React.ReactNode }) {
  return (
    <div className="mt-5 overflow-x-auto print:overflow-visible">
      <table className="zx-table w-full min-w-120 border-separate border-spacing-0 text-[11.5px] print:min-w-0">
        <thead className="table-header-group">
          <tr className="text-start text-[9.5px] tracking-widest uppercase">
            {head.map((h) => (
              <th key={typeof h.label === "string" ? h.label : h.label.en} className={`zx-th px-2.5 py-2 font-semibold ${h.className ?? ""} ${h.className?.includes("text-end") ? "" : "text-start"}`}>
                {oneOf(h.label, lang)}
                {h.unit && (
                  <>
                    {" "}
                    <bdi>({h.unit})</bdi>
                  </>
                )}
                {lang === "both" && typeof h.label !== "string" && (
                  <div lang="ar" dir="rtl" className={h.className?.includes("text-end") ? "text-start" : "text-end"}>
                    {h.label.ar}
                  </div>
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

/** Class of a lines-table cell (padding and row line from the template). */
export const cell = "zx-cell";
/**
 * Class of a line row: never cut in half. (Keeping the last rows with the totals via break-after made Chromium split
 * the totals block instead, so the totals simply move to the next page whole when they do not fit.)
 */
export const rowClass = "break-inside-avoid align-top";
/** Every other line gets a faint fill (when the template has zebra rows). */
export const zebra = (n: number) => (n % 2 ? { background: "var(--doc-zebra)" } : undefined);

/**
 * Amount in words (and anything else passed in, such as bank details) on the left, subtotal / VAT / total on the
 * right; kept together on one page.
 */
export function TotalsBlock({ s, rows, total, code, words, lang, children }: { s: DocStyle; rows: [Bi, string][]; total: string; /** The currency's code, printed before the total. */ code: string; words?: Bi; lang: PaperLang; children?: React.ReactNode }) {
  const shown = s.showWords ? words : undefined;
  const totalStyle =
    s.total === "filled"
      ? { background: s.accent, color: onColor(s.accent), borderRadius: s.radius }
      : s.total === "outlined"
        ? { border: `1.5px solid ${s.accent}`, color: s.accent, borderRadius: s.radius }
        : { borderTop: `2px solid ${s.text}`, color: s.text, borderRadius: 0 };
  return (
    <section className="mt-4 flex items-start justify-between gap-6 break-inside-avoid">
      <div className="grid min-w-0 flex-1 gap-3 pt-1">
        {shown && (
          <div>
            <Label t={W.inWords} lang={lang} />
            {lang !== "ar" && <div className="mt-1 text-[11px] font-medium text-neutral-700 italic">{shown.en}</div>}
            {lang !== "en" && (
              <div lang="ar" dir="rtl" className="mt-1 text-[11.5px] font-medium text-neutral-700">
                {shown.ar}
              </div>
            )}
          </div>
        )}
        {children}
      </div>
      <div className={`${lang === "both" ? "w-80" : "w-64"} shrink-0 text-[12px]`}>
        {rows.map(([k, v]) => (
          <div key={k.en} className="flex items-baseline justify-between gap-3 px-3 py-1">
            <span className="text-neutral-600">
              <Say t={k} lang={lang} />
            </span>
            <bdi className="tabular-nums">{v}</bdi>
          </div>
        ))}
        <div className="mt-1.5 flex items-baseline justify-between px-3 py-2" style={totalStyle}>
          <span className="text-[11px] font-semibold tracking-wide uppercase">
            <Say t={W.total} lang={lang} />
          </span>
          <bdi className="text-[15px] font-extrabold tabular-nums">
            {code} {total}
          </bdi>
        </div>
      </div>
    </section>
  );
}

/** A numbered list such as terms or notes; lines are never split between pages. */
export function NumberedList({ label, items, s, lang }: { label: Bi; items: (Bi | string)[]; s: DocStyle; lang: PaperLang }) {
  return (
    <div>
      <div className="break-after-avoid">
        <Label t={label} lang={lang} />
      </div>
      <ol className="mt-1.5 grid gap-0.5 text-[10.5px] leading-relaxed text-neutral-600">
        {items.map((t, n) => (
          <li key={n} className="flex gap-2 break-inside-avoid">
            <span className="font-semibold tabular-nums" style={{ color: s.accent }}>
              {n + 1}.
            </span>
            <span className="min-w-0 flex-1 whitespace-pre-line">
              {typeof t === "string" ? <bdi>{t}</bdi> : oneOf(t, lang)}
              {lang === "both" && typeof t !== "string" && (
                <span lang="ar" dir="rtl" className="block">
                  {t.ar}
                </span>
              )}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** The uploaded signature and company stamp, when the template shows them and they are uploaded (Letterhead). */
export function SignOff({ brand }: { brand: QuoteBrand }) {
  const s = styleOf(brand);
  const lang = langOf(brand);
  if (brand.plain || !s.showSignature || !(brand.signatureSrc || brand.stampSrc)) return null;
  return (
    <section className="mt-6 flex justify-end break-inside-avoid">
      <div className="grid w-56 justify-items-center text-center text-[10.5px] text-neutral-600">
        <div className="text-[9.5px] font-semibold tracking-[0.12em] text-neutral-500 uppercase">
          <Say t={SAYS.forCompany(nameWords(brand.company, brand.companyAr))} lang={lang === "both" ? "en" : lang} />
        </div>
        <div className="relative mt-1 flex h-20 w-full items-center justify-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {brand.stampSrc && <img src={brand.stampSrc} alt="" className="absolute right-2 max-h-20 opacity-90" />}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {brand.signatureSrc && <img src={brand.signatureSrc} alt="Signature" className="relative max-h-16 max-w-40" />}
        </div>
        <div className="zx-rule w-full pt-1 font-semibold text-neutral-800">
          <Say t={W.signatory} lang={lang} />
        </div>
      </div>
    </section>
  );
}

/** Columns of the lines table without the # column when the template hides item numbers. */
export const withNumbers = <T,>(s: DocStyle, head: T[]): T[] => (s.showNumbers ? head : head.slice(1));

export function DocFooter({ left, brand }: { left: React.ReactNode; brand: QuoteBrand }) {
  const s = styleOf(brand);
  if (brand.plain) return null;
  return (
    <footer className="zx-rule mt-6 flex items-center justify-between gap-4 pt-2.5 text-[9.5px] text-neutral-500 break-inside-avoid">
      <span>{s.footerText ? <bdi>{s.footerText}</bdi> : left}</span>
      <span>{[oneOf(nameWords(brand.company, brand.companyAr), langOf(brand)), brand.website].filter(Boolean).join("  ·  ")}</span>
    </footer>
  );
}
