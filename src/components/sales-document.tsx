import { amt, Ar, cell, DocFooter, DocHeader, DocSheet, Label, langOf, LinesTable, MetaStrip, NumberedList, Parties, Party, type QuoteBrand, rowClass, SignOff, styleOf, TotalsBlock, withNumbers, Say, zebra } from "@/components/doc-parts";
import { exact } from "@/lib/money";
import { lineTotal } from "@/lib/quotation";
import { chargedRate, lineVats, taxCodeWords } from "@/lib/tax/doc-tax";
import { type Bi, nameWords, type PaperLang, SAYS, taxIdWords, type Val, W } from "@/lib/paper-words";
import { amountInWords, amountInWordsAr } from "@/lib/words";

export interface BankDetails {
  name: string;
  accountName: string;
  accountNumber: string;
  iban: string;
  swift: string;
}

export interface SalesDocData {
  /** Tax invoice, proforma invoice, delivery note, tax credit note (lib/paper-words.ts). */
  title: Bi;
  /** Who it is addressed to, when not "Bill to". */
  partyLabel?: Bi;
  number: string;
  /** Label / value pairs under the number: dates, PO, terms... */
  meta: [Bi, Val][];
  to: { name: string; nameAr?: string; lines: string[]; trn?: string };
  /** Second address block, e.g. "Deliver to". */
  shipTo?: { label: Bi; lines: string[] };
  /** `unit`: printed after the quantity ("10 carton"); empty on a line typed by hand. */
  items: { id: number; description: string; qty: number; unit?: string; unitPrice: number; taxCode?: string }[];
  /** Delivery notes show quantities only. */
  showPrices: boolean;
  /** Tax invoices and credit notes show the VAT rate and amount on every line. */
  vatPerLine?: boolean;
  vatPct: number;
  subtotal: number;
  vatAmount: number;
  total: number;
  /** A money document with no VAT on it: leaves the VAT row out. */
  noVat?: boolean;
  /** Printed under the totals in words. */
  amountInWords?: boolean;
  notes?: (Bi | string)[];
  bank?: BankDetails | null;
  /** Signature boxes at the bottom (delivery note). */
  signatures?: [Bi, Bi];
  /** Big diagonal word over the page, e.g. CANCELLED. */
  stamp?: Bi;
  preparedBy?: string;
}

/**
 * The paper documents after a quote: proforma, delivery note, tax invoice, credit note. Never any cost or margin.
 * Same parts and layout as the quotation (see doc-parts).
 */
export function SalesDocument({ d, brand }: { d: SalesDocData; brand: QuoteBrand }) {
  const s = styleOf(brand);
  const lang = langOf(brand);
  // every amount in the company's currency and its decimals
  const b = brand.book;
  const money = (n: number) => amt(n, b);
  const bank = d.bank && (d.bank.iban || d.bank.accountNumber) ? d.bank : null;
  const head = withNumbers(s, [
    { label: "#", className: "w-9" },
    { label: W.item },
    { label: W.qty, className: d.showPrices ? (d.items.some((i) => i.unit) ? "w-18 text-end" : "w-12 text-end") : "w-24 text-end" },
    ...(d.showPrices ? [{ label: W.rate, unit: b.code, className: "w-22 text-end" }, { label: d.vatPerLine ? W.taxable : W.amount, unit: b.code, className: "w-26 text-end" }] : []),
    ...(d.showPrices && d.vatPerLine ? [{ label: W.vatPct, className: "w-14 text-end" }, { label: W.vat, unit: b.code, className: "w-22 text-end" }] : []),
  ]);
  // documents saved before line codes, and order documents, carry one rate
  const rateOf = (i: SalesDocData["items"][number]) => (i.taxCode ? chargedRate(i.taxCode, b) : d.vatPct);
  const codes = [...new Set(d.items.map((i) => i.taxCode).filter((c): c is string => !!c))];
  // more than one VAT code: the amount under each, as a tax invoice must show
  const byCode: [Bi, string][] =
    codes.length > 1 && !d.noVat ? codes.map((c) => [SAYS.codeOn(taxCodeWords(c, b), money(exact(d.items.filter((i) => i.taxCode === c).reduce((s, i) => s + lineTotal(i, b.decimals), 0)))), money(c === "SR" ? d.vatAmount : 0)]) : [];
  const single = codes.length === 1 ? codes[0] : null;
  // the document's VAT shared over its lines, so the line column adds up to the VAT in the totals
  const lineVat = d.vatPerLine ? lineVats(d.items.map((i) => ({ net: lineTotal(i, b.decimals), ratePct: rateOf(i) })), d.vatAmount, b.decimals) : [];
  const vatLabel = single === "EX" ? W.vatExempt : single === "OS" ? W.vatOutside : d.vatPct > 0 ? SAYS.vat(d.vatPct) : W.vatZero;
  const notes = d.notes && d.notes.length > 0 ? <NumberedList label={W.notes} items={d.notes} s={s} lang={lang} /> : null;
  const bankBox = bank && (
    <div className="zx-outline rounded-lg px-3.5 py-2.5 break-inside-avoid">
      <Label t={W.bankTransfer} lang={lang} />
      <dl className="mt-1.5 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-[10.5px] text-neutral-600">
        {(
          [
            [W.accountName, bank.accountName],
            [W.bank, bank.name],
            [W.accountNo, bank.accountNumber],
            [W.iban, bank.iban],
            [W.swift, bank.swift],
          ] as const
        )
          .filter(([, v]) => v)
          .map(([k, v]) => (
            <div key={k.en} className="contents">
              <dt>
                <Say t={k} lang={lang} />
              </dt>
              <dd className="font-semibold text-neutral-900 tabular-nums">
                <bdi>{v}</bdi>
              </dd>
            </div>
          ))}
      </dl>
    </div>
  );
  return (
    <DocSheet label={`${d.title.en} ${d.number}`} stamp={d.stamp} brand={brand}>
      <DocHeader brand={brand} title={d.title} number={d.number} />

      <MetaStrip items={d.meta} lang={lang} />

      <Parties count={d.shipTo ? 2 : 1}>
        <Party primary s={s} lang={lang} label={d.partyLabel ?? W.billTo} name={nameWords(d.to.name, d.to.nameAr)} lines={[...d.to.lines, d.to.trn ? <TaxIdLine key="trn" of={taxIdWords(b.country)} number={d.to.trn} lang={lang} /> : ""]} />
        {d.shipTo && <Party s={s} lang={lang} label={d.shipTo.label} lines={d.shipTo.lines} />}
      </Parties>

      <LinesTable head={head} lang={lang}>
        {d.items.map((i, n) => {
          const amount = lineTotal(i, b.decimals);
          return (
            <tr key={i.id} className={rowClass} style={zebra(n)}>
              {s.showNumbers && <td className={`${cell} text-neutral-400 tabular-nums`}>{String(n + 1).padStart(2, "0")}</td>}
              <td className={`${cell} whitespace-pre-line text-neutral-900`}>
                <bdi>{i.description}</bdi>
              </td>
              <td className={`${cell} text-end whitespace-nowrap tabular-nums`}>
                {i.qty}
                {i.unit ? <bdi className="text-neutral-500"> {i.unit}</bdi> : null}
              </td>
              {d.showPrices && <td className={`${cell} text-end tabular-nums`}>{money(i.unitPrice)}</td>}
              {d.showPrices && <td className={`${cell} text-end font-semibold text-neutral-900 tabular-nums`}>{money(amount)}</td>}
              {d.showPrices && d.vatPerLine && <td className={`${cell} text-end tabular-nums`}>{i.taxCode === "EX" ? <Say t={W.exempt} lang={lang} /> : i.taxCode === "OS" ? <Say t={W.notApplicable} lang={lang} /> : `${rateOf(i)}%`}</td>}
              {d.showPrices && d.vatPerLine && <td className={`${cell} text-end tabular-nums`}>{money(lineVat[n] ?? 0)}</td>}
            </tr>
          );
        })}
        {!d.items.length && (
          <tr>
            <td colSpan={head.length} className={`${cell} text-neutral-500`}>
              <Say t={W.noLines} lang={lang} />
            </td>
          </tr>
        )}
      </LinesTable>

      {d.showPrices && (
        <TotalsBlock
          s={s}
          code={b.code}
          lang={lang}
          words={d.amountInWords ? { en: amountInWords(d.total, b), ar: lang === "en" ? "" : amountInWordsAr(d.total, b) } : undefined}
          total={money(d.total)}
          rows={[
            ...(d.noVat ? [] : [[W.beforeVat, money(d.subtotal)] as [Bi, string]]),
            ...(d.noVat ? [] : byCode.length ? byCode : [[vatLabel, money(d.vatAmount)] as [Bi, string]]),
          ]}
        >
          {/* notes and bank details sit beside the totals, where the customer looks when paying */}
          {notes}
          {bankBox && <div className="max-w-80">{bankBox}</div>}
        </TotalsBlock>
      )}

      {/* a delivery note has no totals: its notes stand on their own */}
      {!d.showPrices && notes && <section className="mt-5">{notes}</section>}

      {d.signatures && (
        <section className="mt-10 grid grid-cols-2 gap-10 text-[10.5px] text-neutral-600 break-inside-avoid">
          {d.signatures.map((s) => (
            <div key={s.en}>
              <div className="h-12 border-b border-neutral-400" />
              <div className="mt-1 font-semibold text-neutral-800">
                <Say t={s} lang={lang} />
              </div>
              <div className="mt-1 text-neutral-400">
                <Say t={W.signBox} lang={lang} />
              </div>
            </div>
          ))}
        </section>
      )}

      <SignOff brand={brand} />

      <DocFooter
        brand={brand}
        left={
          <>
            {d.preparedBy && s.showPreparedBy && (
              <>
                <Say t={W.preparedBy} lang={lang === "both" ? "en" : lang} /> <strong className="text-neutral-700">{d.preparedBy}</strong> ·{" "}
              </>
            )}
            {lang === "both" ? (
              <>
                {W.computerMade.en} · <Ar>{W.computerMade.ar}</Ar>
              </>
            ) : (
              <Say t={W.computerMade} lang={lang} />
            )}
          </>
        }
      />
    </DocSheet>
  );
}

/** "TRN: 100...", under the name of whoever the paper is for. */
export function TaxIdLine({ of, number, lang }: { of: Bi; number: string; lang: PaperLang }) {
  return (
    <>
      <Say t={of} lang={lang} />: <bdi>{number}</bdi>
    </>
  );
}
