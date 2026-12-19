import { Fragment } from "react";
import { amt, cell, DocFooter, DocHeader, DocSheet, Label, langOf, LinesTable, MetaStrip, NumberedList, Parties, Party, type QuoteBrand, rowClass, safeColor, Say, SignOff, styleOf, tint, TotalsBlock, withNumbers, zebra } from "@/components/doc-parts";
import { TaxIdLine } from "@/components/sales-document";
import { dubaiToday } from "@/lib/dates";
import { type Bi, nameWords, SAYS, taxIdWords, W } from "@/lib/paper-words";
import { lineTotal } from "@/lib/quotation";
import { amountInWords, amountInWordsAr } from "@/lib/words";

export { type QuoteBrand, safeColor, tint };

export interface QuoteDocData {
  number: string;
  createdAt: Date;
  validUntil: string;
  vatPct: number;
  subtotal: number;
  vatAmount: number;
  total: number;
  terms: string;
  /** `section` and `unit` come from a project BOQ; product quotes leave them empty. */
  /** Made while the company is not registered for VAT: the totals say nothing about VAT. */
  noVat?: boolean;
  items: { id: number; description: string; qty: number; unitPrice: number; section?: string; unit?: string }[];
  /** `country`: whose name the tax number goes by. */
  company: { name: string; nameAr?: string; address: string; trn: string; country: string; phone: string };
  contact: { name: string; jobTitle: string; email: string; phone: string } | null;
  author: { name: string; email: string; jobTitle: string; phone: string; mobile: string } | null;
}

/**
 * The quotation as the customer sees it: one document, no cost or margin anywhere. Used on the quote page and the
 * print page, in the same layout as the invoices (see doc-parts), styled by the document template.
 */
export function QuoteDocument({ q, brand }: { q: QuoteDocData; brand: QuoteBrand }) {
  const s = styleOf(brand);
  const lang = langOf(brand);
  const accent = s.accent;
  const terms = q.terms.split(/\r?\n/).map((t) => t.trim()).filter(Boolean);
  const author = s.showPreparedBy ? q.author : null;
  const authorPhone = author ? author.mobile || author.phone : "";
  const head = withNumbers(s, [
    { label: "#", className: "w-9" },
    { label: W.item },
    { label: W.qty, className: "w-16 text-end" },
    { label: W.rate, unit: brand.book.code, className: "w-28 text-end" },
    { label: W.amount, unit: brand.book.code, className: "w-28 text-end" },
  ]);
  return (
    <DocSheet label={`Quotation ${q.number}`} brand={brand}>
      <DocHeader brand={brand} title={W.quotation} number={q.number} />

      <MetaStrip
        lang={lang}
        items={[
          [W.quotationNo, q.number],
          [W.date, { day: dubaiToday(q.createdAt) }],
          [W.validUntil, { day: q.validUntil }],
          [W.salesContact, q.author?.name ?? brand.company],
        ]}
      />

      <Parties count={q.contact ? 2 : 1}>
        <Party
          primary
          s={s}
          lang={lang}
          label={W.quotationFor}
          name={nameWords(q.company.name, q.company.nameAr)}
          lines={[
            q.company.address,
            q.company.phone && (
              <span key="tel">
                <Say t={W.tel} lang={lang === "both" ? "en" : lang} />: <bdi>{q.company.phone}</bdi>
              </span>
            ),
            q.company.trn && <TaxIdLine key="trn" of={taxIdWords(q.company.country)} number={q.company.trn} lang={lang} />,
          ]}
        />
        {q.contact && <Party s={s} lang={lang} label={W.attention} name={q.contact.name} lines={[q.contact.jobTitle, q.contact.email, q.contact.phone]} />}
      </Parties>

      <LinesTable head={head} lang={lang}>
        {q.items.map((i, n) => {
          const section = i.section ?? "";
          // a project quote is grouped: a heading row each time the section changes, with that section's subtotal
          const heading = section && section !== (q.items[n - 1]?.section ?? "");
          const sectionTotal = heading ? q.items.filter((x) => x.section === section).reduce((s, x) => s + lineTotal({ qty: x.qty, unitPrice: x.unitPrice }, brand.book.decimals), 0) : 0;
          return (
            <Fragment key={i.id}>
              {heading && (
                // a section heading never ends a page on its own
                <tr className="break-inside-avoid break-after-avoid">
                  <td colSpan={head.length - 1} className="border-b px-2.5 pt-3 pb-1.5 text-[11.5px] font-bold" style={{ color: accent, borderColor: tint(accent, 35) }}>
                    <bdi>{section}</bdi>
                  </td>
                  <td className="border-b px-2.5 pt-3 pb-1.5 text-end font-bold tabular-nums" style={{ borderColor: tint(accent, 35) }}>
                    {amt(sectionTotal, brand.book)}
                  </td>
                </tr>
              )}
              <tr className={rowClass} style={zebra(n)}>
                {s.showNumbers && <td className={`${cell} text-neutral-400 tabular-nums`}>{String(n + 1).padStart(2, "0")}</td>}
                <td className={`${cell} whitespace-pre-line text-neutral-900`}>
                  <bdi>{i.description}</bdi>
                </td>
                <td className={`${cell} text-end whitespace-nowrap tabular-nums`}>
                  {i.qty}
                  {i.unit ? <span className="text-neutral-500"> {i.unit}</span> : null}
                </td>
                <td className={`${cell} text-end tabular-nums`}>{amt(i.unitPrice, brand.book)}</td>
                <td className={`${cell} text-end font-semibold text-neutral-900 tabular-nums`}>{amt(lineTotal({ qty: i.qty, unitPrice: i.unitPrice }, brand.book.decimals), brand.book)}</td>
              </tr>
            </Fragment>
          );
        })}
      </LinesTable>

      <TotalsBlock
        s={s}
        code={brand.book.code}
        lang={lang}
        words={{ en: amountInWords(q.total, brand.book), ar: lang === "en" ? "" : amountInWordsAr(q.total, brand.book) }}
        total={amt(q.total, brand.book)}
        rows={q.noVat ? [] : [
          [W.subtotal, amt(q.subtotal, brand.book)] as [Bi, string],
          // a zero-rated supply still says so on the document
          [q.vatPct > 0 ? SAYS.vat(q.vatPct) : W.vatZero, amt(q.vatAmount, brand.book)] as [Bi, string],
        ]}
      />

      {(terms.length > 0 || author) && (
        <section className={`mt-6 grid gap-6 ${author ? "grid-cols-[1fr_13rem]" : "grid-cols-1"}`}>
          {terms.length > 0 ? <NumberedList label={W.conditions} items={terms} s={s} lang={lang} /> : <div />}
          {author && (
            <div className="text-[10.5px] leading-relaxed text-neutral-600">
              <Label t={W.preparedBy} lang={lang} />
              <div className="mt-1.5 text-[12px] font-bold text-neutral-900">{author.name}</div>
              {author.jobTitle && <div>{author.jobTitle}</div>}
              {author.email && <div>{author.email}</div>}
              {authorPhone && <div>{authorPhone}</div>}
            </div>
          )}
        </section>
      )}

      <SignOff brand={brand} />

      <DocFooter brand={brand} left={<Say t={W.thankYou} lang={lang} />} />
    </DocSheet>
  );
}
