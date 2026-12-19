import { Ar, langOf, Say, type QuoteBrand } from "@/components/doc-parts";
import { methodLabel, type StatementLine } from "@/lib/invoicing";
import { type Bi, nameWords, oneOf, type PaperLang, taxIdWords, type Val, W } from "@/lib/paper-words";
import { longDay } from "@/lib/quotation";
import { amountInWords, amountInWordsAr } from "@/lib/words";
import { money as moneyIn, type CurrencyFormat } from "@/lib/money";
import { wordsOf } from "@/lib/countries/words";

const safeColor = (c: string) => (/^#[0-9a-f]{6}$/i.test(c) ? c : "#2a78d6");

/** The sheet of a receipt, voucher or statement: its language, and the word across it when it is void. */
function Sheet({ lang, label, stamp, children }: { lang: PaperLang; label: string; stamp?: Bi | null; children: React.ReactNode }) {
  return (
    <article dir={lang === "ar" ? "rtl" : "ltr"} lang={lang === "ar" ? "ar" : "en"} className={`zx-paper relative bg-white p-6 text-[13px] leading-relaxed text-neutral-800 sm:p-10 print:p-0 ${lang === "en" ? "" : "zx-font-arabic"}`} aria-label={label}>
      {stamp && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center" aria-hidden>
          <span className="-rotate-30 rounded-xl border-8 border-red-600/30 px-8 py-2 text-7xl font-black tracking-widest text-red-600/25">{oneOf(stamp, lang)}</span>
        </div>
      )}
      {children}
    </article>
  );
}

export function Head({ brand, title, number, meta, lang = langOf(brand) }: { brand: QuoteBrand; title: Bi | string; number: string; meta: [Bi | string, Val][]; lang?: PaperLang }) {
  const address = lang === "ar" && brand.addressAr ? brand.addressAr : brand.address;
  return (
    <header className="flex flex-wrap items-start justify-between gap-4 border-b-2 pb-4" style={{ borderColor: safeColor(brand.color) }}>
      <div>
        {brand.logoSrc ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={brand.logoSrc} alt={brand.company} className="max-h-14 max-w-56 object-contain" />
        ) : (
          <div className="text-2xl font-bold tracking-tight text-neutral-900">{oneOf(nameWords(brand.company, brand.companyAr), lang)}</div>
        )}
        {/* a logo carries the English name; the Arabic one stands under it */}
        {lang !== "en" && brand.companyAr && (lang === "both" || brand.logoSrc) && (
          <div className="mt-1 text-sm font-semibold text-neutral-900">
            <Ar>{brand.companyAr}</Ar>
          </div>
        )}
        <div className="mt-1 text-xs text-neutral-500">
          {address && (
            <div className="whitespace-pre-line">
              <bdi>{address}</bdi>
            </div>
          )}
          {brand.mainPhone && (
            <div>
              {oneOf(W.tel, lang)}: <bdi>{brand.mainPhone}</bdi>
            </div>
          )}
          {brand.trn && (
            <div>
              <Say t={taxIdWords(brand.book.country)} lang={lang} />: <bdi>{brand.trn}</bdi>
            </div>
          )}
        </div>
      </div>
      <div className="text-end">
        <div className="text-xl font-semibold tracking-wide text-neutral-900">{oneOf(title, lang)}</div>
        {lang === "both" && typeof title !== "string" && (
          <div className="text-lg font-semibold text-neutral-900">
            <Ar>{title.ar}</Ar>
          </div>
        )}
        {number && (
          <div className="font-mono text-sm font-medium">
            <bdi>{number}</bdi>
          </div>
        )}
        <dl className="mt-1 grid grid-cols-[auto_auto] justify-end gap-x-2 text-xs text-neutral-600">
          {meta.map(([k, v]) => (
            <div key={typeof k === "string" ? k : k.en} className="contents">
              <dt>
                <Say t={k} lang={lang} />:
              </dt>
              <dd className="text-start font-medium text-neutral-800">
                <Say t={v} lang={lang} />
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </header>
  );
}

/** What a receipt or voucher paid when it is more than one document, or part of it is an advance. */
function PaidTable({ first, rows, advance, c, lang }: { first: Bi | string; rows: { label: string; total: number; amount: number; balanceAfter: number }[]; advance: number; c: CurrencyFormat; lang: PaperLang }) {
  const money = (n: number) => moneyIn(n, c);
  const num = "py-1 pe-2 text-end tabular-nums";
  return (
    <table className="w-full border-collapse text-xs">
      <thead>
        <tr className="border-b text-neutral-500">
          <th className="py-1 pe-2 text-start font-medium">
            <Say t={first} lang={lang} />
          </th>
          {[W.total, W.paidNow, W.stillOpen].map((t) => (
            <th key={t.en} className="py-1 pe-2 text-end font-medium">
              <Say t={t} lang={lang} />
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.label} className="border-b border-neutral-200">
            <td className="py-1 pe-2">
              <bdi>{r.label}</bdi>
            </td>
            <td className={num}>{money(r.total)}</td>
            <td className={num}>{money(r.amount)}</td>
            <td className={num}>{r.balanceAfter > 0 ? money(r.balanceAfter) : <Say t={W.fullyPaid} lang={lang} />}</td>
          </tr>
        ))}
        {advance > 0 && (
          <tr>
            <td className="py-1 pe-2" colSpan={2}>
              <Say t={W.keptAdvance} lang={lang} />
            </td>
            <td className={num}>{money(advance)}</td>
            <td />
          </tr>
        )}
      </tbody>
    </table>
  );
}

export interface ReceiptData {
  number: string;
  paidOn: string;
  amount: number;
  method: string;
  reference: string;
  notes: string;
  customerName: string;
  customerNameAr?: string;
  /** The invoices it paid, with what was still owed on each right after. */
  documents: { number: string; total: number; amount: number; balanceAfter: number }[];
  /** What is left of it, kept for a later invoice. */
  advance: number;
  byName: string | null;
  voided: string | null;
}

const METHOD_WORDS: Record<string, Bi> = { cash: W.cash, bank: W.bankMethod, card: W.cardMethod, cheque: W.chequeMethod };
const methodWords = (m: string): Bi | string => METHOD_WORDS[m] ?? methodLabel(m);

/** Receipt voucher for money received. */
export function ReceiptDocument({ r, brand }: { r: ReceiptData; brand: QuoteBrand }) {
  const lang = langOf(brand);
  const money = (n: number) => moneyIn(n, brand.book);
  const name = nameWords(r.customerName, r.customerNameAr);
  const line = (k: Bi, v: React.ReactNode, className = "") => (
    <div key={k.en} className="contents">
      <dt className="text-neutral-500">
        <Say t={k} lang={lang} />
      </dt>
      <dd className={className}>{v}</dd>
    </div>
  );
  const one = r.documents.length === 1 && r.advance <= 0 ? r.documents[0] : null;
  return (
    <Sheet lang={lang} label={`Receipt ${r.number}`} stamp={r.voided ? W.void : null}>
      <Head brand={brand} title={W.receiptVoucher} number={r.number} meta={[[W.date, { day: r.paidOn }]]} />
      <dl className={`mt-6 grid gap-x-4 gap-y-2.5 ${lang === "both" ? "grid-cols-[14rem_1fr]" : "grid-cols-[10rem_1fr]"}`}>
        {line(W.receivedFrom, <Say t={name} lang={lang} />, "font-semibold")}
        {line(
          W.theSum,
          <>
            <bdi className="text-lg font-semibold tabular-nums">{money(r.amount)}</bdi>
            {lang !== "ar" && <div className="text-xs text-neutral-600 italic">{amountInWords(r.amount, brand.book)}</div>}
            {lang !== "en" && (
              <div className="text-xs text-neutral-600">
                <Ar>{amountInWordsAr(r.amount, brand.book)}</Ar>
              </div>
            )}
          </>,
        )}
        {line(
          W.paidBy,
          <>
            <Say t={methodWords(r.method)} lang={lang} />
            {r.reference ? (
              <>
                {" · "}
                {lang === "ar" ? W.reference.ar : "Ref."} <bdi>{r.reference}</bdi>
              </>
            ) : null}
          </>,
        )}
        {one ? (
          <>
            {line(
              W.againstInvoice,
              <>
                <bdi>{one.number}</bdi> · <bdi>{money(one.total)}</bdi>
              </>,
            )}
            {line(W.invoiceBalance, one.balanceAfter > 0 ? <bdi>{money(one.balanceAfter)}</bdi> : <Say t={W.fullyPaid} lang={lang} />, "font-medium")}
          </>
        ) : (
          line(W.against, <PaidTable lang={lang} c={brand.book} first={W.anInvoice} rows={r.documents.map((d) => ({ label: d.number, total: d.total, amount: d.amount, balanceAfter: d.balanceAfter }))} advance={r.advance} />)
        )}
        {r.notes && line(W.note, <bdi>{r.notes}</bdi>)}
        {r.voided && line(W.voided, <bdi>{r.voided}</bdi>, "text-red-700")}
      </dl>
      <section className="mt-14 grid grid-cols-2 gap-10 text-xs text-neutral-600">
        <div>
          <div className="h-10 border-b border-neutral-400" />
          <div className="mt-1">
            <Say t={W.receivedBySign} lang={lang} />
            {r.byName ? (
              <>
                : <bdi>{r.byName}</bdi>
              </>
            ) : null}
          </div>
        </div>
        <div>
          <div className="h-10 border-b border-neutral-400" />
          <div className="mt-1">
            <Say t={W.companyStamp} lang={lang} />
          </div>
        </div>
      </section>
    </Sheet>
  );
}

export interface VoucherData {
  number: string;
  paidOn: string;
  amount: number;
  method: string;
  reference: string;
  notes: string;
  payee: string;
  payeeTrn: string | null;
  /** The bills or expense it paid, with what was still to pay on each right after. */
  documents: { number: string; total: number; amount: number; balanceAfter: number; category: string; supplierRef: string }[];
  /** What is left of it, kept for a later bill. */
  advance: number;
  byName: string | null;
  voided: string | null;
}

/** Payment voucher for money paid out (a supplier bill or an expense), signed by whoever received it. Our own paper: always in English. */
export function VoucherDocument({ v, brand }: { v: VoucherData; brand: QuoteBrand }) {
  const money = (n: number) => moneyIn(n, brand.book);
  return (
    <article className="relative bg-white p-6 text-[13px] leading-relaxed text-neutral-800 sm:p-10 print:p-0" aria-label={`Payment voucher ${v.number}`}>
      {v.voided && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center" aria-hidden>
          <span className="-rotate-30 rounded-xl border-8 border-red-600/30 px-8 py-2 text-7xl font-black tracking-widest text-red-600/25">VOID</span>
        </div>
      )}
      <Head lang="en" brand={brand} title="PAYMENT VOUCHER" number={v.number} meta={[["Date", longDay(v.paidOn)]]} />
      <dl className="mt-6 grid grid-cols-[10rem_1fr] gap-x-4 gap-y-2.5">
        <dt className="text-neutral-500">Paid to</dt>
        <dd className="font-semibold">
          {v.payee}
          {v.payeeTrn && (
            <span className="ml-2 text-xs font-normal text-neutral-500">
              {wordsOf(brand.book).taxId} {v.payeeTrn}
            </span>
          )}
        </dd>
        <dt className="text-neutral-500">The sum of</dt>
        <dd>
          <span className="text-lg font-semibold tabular-nums">{money(v.amount)}</span>
          <div className="text-xs text-neutral-600 italic">{amountInWords(v.amount, brand.book)}</div>
        </dd>
        <dt className="text-neutral-500">Paid by</dt>
        <dd>
          {methodLabel(v.method)}
          {v.reference ? ` · Ref. ${v.reference}` : ""}
        </dd>
        {v.documents.length === 1 && v.advance <= 0 ? (
          <>
            <dt className="text-neutral-500">For</dt>
            <dd>
              {v.documents[0].category} · {v.documents[0].number}
              {v.documents[0].supplierRef ? ` (their invoice ${v.documents[0].supplierRef})` : ""} · {money(v.documents[0].total)}
            </dd>
            <dt className="text-neutral-500">Still to pay</dt>
            <dd className="font-medium">{v.documents[0].balanceAfter > 0 ? money(v.documents[0].balanceAfter) : "Fully paid"}</dd>
          </>
        ) : (
          <>
            <dt className="text-neutral-500">For</dt>
            <dd>
              <PaidTable lang="en" c={brand.book} first="Bill" rows={v.documents.map((d) => ({ label: d.supplierRef ? `${d.number} (their invoice ${d.supplierRef})` : d.number, total: d.total, amount: d.amount, balanceAfter: d.balanceAfter }))} advance={v.advance} />
            </dd>
          </>
        )}
        {v.notes && (
          <>
            <dt className="text-neutral-500">Note</dt>
            <dd>{v.notes}</dd>
          </>
        )}
        {v.voided && (
          <>
            <dt className="text-red-700">Voided</dt>
            <dd className="text-red-700">{v.voided}</dd>
          </>
        )}
      </dl>
      <section className="mt-14 grid grid-cols-3 gap-8 text-xs text-neutral-600">
        <div>
          <div className="h-10 border-b border-neutral-400" />
          <div className="mt-1">Prepared by{v.byName ? `: ${v.byName}` : ""}</div>
        </div>
        <div>
          <div className="h-10 border-b border-neutral-400" />
          <div className="mt-1">Approved by</div>
        </div>
        <div>
          <div className="h-10 border-b border-neutral-400" />
          <div className="mt-1">Received by (name and signature)</div>
        </div>
      </section>
    </article>
  );
}

export interface StatementData {
  /** `country`: whose name the tax number goes by. */
  customer: { name: string; nameAr?: string; address: string; trn: string; country: string };
  from: string;
  to: string;
  opening: number;
  lines: StatementLine[];
  closing: number;
}

const KIND: Record<StatementLine["kind"], Bi> = { invoice: W.anInvoice, payment: W.aPayment, refund: W.aRefund, credit: W.aCreditNote };

/** Statement of account: balance brought forward, every invoice, credit note and payment, running balance. */
export function StatementDocument({ s, brand }: { s: StatementData; brand: QuoteBrand }) {
  const lang = langOf(brand);
  const money = (n: number) => moneyIn(n, brand.book);
  const accent = safeColor(brand.color);
  const cell = "px-2 py-1.5";
  const num = `${cell} text-end whitespace-nowrap tabular-nums`;
  return (
    <Sheet lang={lang} label={`Statement for ${s.customer.name}`}>
      <Head
        brand={brand}
        title={W.statement}
        number=""
        meta={[
          [W.from, { day: s.from }],
          [W.to, { day: s.to }],
        ]}
      />
      <section className="mt-4">
        <div className="text-[11px] font-semibold tracking-wider text-neutral-500 uppercase">
          <Say t={W.customer} lang={lang} />
        </div>
        <div className="font-semibold">
          <Say t={nameWords(s.customer.name, s.customer.nameAr)} lang={lang} />
        </div>
        {s.customer.address && (
          <div className="whitespace-pre-line">
            <bdi>{s.customer.address}</bdi>
          </div>
        )}
        {s.customer.trn && (
          <div>
            <Say t={taxIdWords(s.customer.country)} lang={lang} />: <bdi>{s.customer.trn}</bdi>
          </div>
        )}
      </section>
      <table className="mt-5 w-full border-collapse text-[13px]">
        <thead>
          <tr className="border-b-2 bg-neutral-100 text-[11px] tracking-wider text-neutral-700 uppercase" style={{ borderColor: accent }}>
            {[W.date, W.document, W.details, W.invoiced, W.paidCredited, W.balance].map((t, n) => (
              <th key={t.en} className={`${cell} font-medium ${n > 2 ? "text-end" : "text-start"}`}>
                <Say t={t} lang={lang} />
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr className="border-b border-neutral-200">
            <td className={cell}>{oneOf({ day: s.from }, lang)}</td>
            <td className={cell} colSpan={4}>
              <Say t={W.brought} lang={lang} />
            </td>
            <td className={`${num} font-medium`}>{money(s.opening)}</td>
          </tr>
          {s.lines.map((l, i) => (
            <tr key={i} className="border-b border-neutral-200">
              <td className={`${cell} whitespace-nowrap`}>{oneOf({ day: l.date }, lang)}</td>
              <td className={`${cell} font-mono text-xs whitespace-nowrap`}>
                <bdi>{l.number}</bdi>
              </td>
              <td className={`${cell} text-xs text-neutral-600`}>
                <Say t={KIND[l.kind]} lang={lang} />
                {l.note ? (
                  <>
                    {" · "}
                    <bdi>{oneOf(l.note, lang)}</bdi>
                  </>
                ) : null}
              </td>
              <td className={num}>{l.debit ? money(l.debit) : ""}</td>
              <td className={num}>{l.credit ? money(l.credit) : ""}</td>
              <td className={num}>{money(l.balance)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="ms-auto mt-3 flex w-full max-w-80 items-baseline justify-between gap-3 border-t-2 pt-1.5 text-base font-semibold" style={{ borderColor: accent }}>
        <span>
          <Say t={W.balanceDue} lang={lang} />
        </span>
        <bdi className="whitespace-nowrap tabular-nums">{money(s.closing)}</bdi>
      </div>
      <div className="mt-6 grid gap-1 text-xs text-neutral-500">
        {lang !== "ar" && (
          <p>
            {W.statementEnd.en} {W.computerMade.en}
          </p>
        )}
        {lang !== "en" && (
          <p lang="ar" dir="rtl">
            {W.statementEnd.ar} {W.computerMade.ar}
          </p>
        )}
      </div>
    </Sheet>
  );
}
