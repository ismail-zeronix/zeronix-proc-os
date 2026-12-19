import { Fragment } from "react";
import { amt, cell, DocFooter, DocHeader, DocSheet, Label, LinesTable, MetaStrip, NumberedList, Parties, Party, type QuoteBrand, rowClass, safeColor, SignOff, styleOf, tint, TotalsBlock, withNumbers, zebra } from "@/components/doc-parts";
import { dubaiToday } from "@/lib/dates";
import { lineTotal, longDay } from "@/lib/quotation";
import { amountInWords } from "@/lib/words";
import { regionAddress, wordsOf } from "@/lib/countries/words";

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
  company: { name: string; emirate: string; address: string; trn: string; phone: string };
  contact: { name: string; jobTitle: string; email: string; phone: string } | null;
  author: { name: string; email: string; jobTitle: string; phone: string; mobile: string } | null;
}

/**
 * The quotation as the customer sees it: one document, no cost or margin anywhere. Used on the quote page and the
 * print page, in the same layout as the invoices (see doc-parts), styled by the document template.
 */
export function QuoteDocument({ q, brand }: { q: QuoteDocData; brand: QuoteBrand }) {
  const s = styleOf(brand);
  const accent = s.accent;
  const terms = q.terms.split(/\r?\n/).map((t) => t.trim()).filter(Boolean);
  const author = s.showPreparedBy ? q.author : null;
  const authorPhone = author ? author.mobile || author.phone : "";
  const head = withNumbers(s, [
    { label: "#", className: "w-9" },
    { label: "Item & description" },
    { label: "Qty", className: "w-16 text-right" },
    { label: `Rate (${brand.book.code})`, className: "w-28 text-right" },
    { label: `Amount (${brand.book.code})`, className: "w-28 text-right" },
  ]);
  return (
    <DocSheet label={`Quotation ${q.number}`} brand={brand}>
      <DocHeader brand={brand} title="QUOTATION" number={q.number} />

      <MetaStrip
        items={[
          ["Quotation no.", q.number],
          ["Date", longDay(dubaiToday(q.createdAt))],
          ["Valid until", longDay(q.validUntil)],
          ["Sales contact", q.author?.name ?? brand.company],
        ]}
      />

      <Parties count={q.contact ? 2 : 1}>
        <Party
          primary
          s={s}
          label="Quotation for"
          name={q.company.name}
          lines={[
            q.company.address || regionAddress(q.company.emirate, wordsOf(brand.book)),
            q.company.phone && `Tel: ${q.company.phone}`,
            q.company.trn && `${wordsOf(brand.book).taxId}: ${q.company.trn}`,
          ]}
        />
        {q.contact && <Party s={s} label="Attention" name={q.contact.name} lines={[q.contact.jobTitle, q.contact.email, q.contact.phone]} />}
      </Parties>

      <LinesTable head={head}>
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
                    {section}
                  </td>
                  <td className="border-b px-2.5 pt-3 pb-1.5 text-right font-bold tabular-nums" style={{ borderColor: tint(accent, 35) }}>
                    {amt(sectionTotal, brand.book)}
                  </td>
                </tr>
              )}
              <tr className={rowClass} style={zebra(n)}>
                {s.showNumbers && <td className={`${cell} text-neutral-400 tabular-nums`}>{String(n + 1).padStart(2, "0")}</td>}
                <td className={`${cell} whitespace-pre-line text-neutral-900`}>{i.description}</td>
                <td className={`${cell} text-right whitespace-nowrap tabular-nums`}>
                  {i.qty}
                  {i.unit ? <span className="text-neutral-500"> {i.unit}</span> : null}
                </td>
                <td className={`${cell} text-right tabular-nums`}>{amt(i.unitPrice, brand.book)}</td>
                <td className={`${cell} text-right font-semibold text-neutral-900 tabular-nums`}>{amt(lineTotal({ qty: i.qty, unitPrice: i.unitPrice }, brand.book.decimals), brand.book)}</td>
              </tr>
            </Fragment>
          );
        })}
      </LinesTable>

      <TotalsBlock
        s={s}
        code={brand.book.code}
        words={amountInWords(q.total, brand.book)}
        total={amt(q.total, brand.book)}
        rows={q.noVat ? [] : [
          ["Subtotal", amt(q.subtotal, brand.book)],
          // a zero-rated supply still says so on the document
          [q.vatPct > 0 ? `VAT (${q.vatPct}%)` : "VAT 0% (zero-rated)", amt(q.vatAmount, brand.book)],
        ]}
      />

      {(terms.length > 0 || author) && (
        <section className={`mt-6 grid gap-6 ${author ? "grid-cols-[1fr_13rem]" : "grid-cols-1"}`}>
          {terms.length > 0 ? <NumberedList label="Terms & conditions" items={terms} s={s} /> : <div />}
          {author && (
            <div className="text-[10.5px] leading-relaxed text-neutral-600">
              <Label>Prepared by</Label>
              <div className="mt-1.5 text-[12px] font-bold text-neutral-900">{author.name}</div>
              {author.jobTitle && <div>{author.jobTitle}</div>}
              {author.email && <div>{author.email}</div>}
              {authorPhone && <div>{authorPhone}</div>}
            </div>
          )}
        </section>
      )}

      <SignOff brand={brand} />

      <DocFooter brand={brand} left="Thank you for your business." />
    </DocSheet>
  );
}
