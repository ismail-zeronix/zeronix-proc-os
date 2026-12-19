/**
 * The words printed on papers, in English and Arabic. Screens are in English; a paper is in the language the customer
 * reads: English, both, or Arabic. What differs by country (the tax number, the regions, the tax codes, the currency in
 * words) comes from lib/countries, lib/tax and lib/words. Pure: the form's live paper uses it too.
 */
import { countryPack, isCountry } from "@/lib/countries";
import { longDay } from "@/lib/quotation";

export type PaperLang = "en" | "both" | "ar";
export const PAPER_LANGS: readonly { value: PaperLang; label: string }[] = [
  { value: "en", label: "English" },
  { value: "both", label: "Arabic and English" },
  { value: "ar", label: "Arabic" },
];
export const isPaperLang = (v: unknown): v is PaperLang => PAPER_LANGS.some((l) => l.value === v);
/** The first of these that is a language: what was asked for now, the customer's own, the company's. */
export const paperLang = (...from: unknown[]): PaperLang => from.find(isPaperLang) ?? "en";

/** The same words in both languages. */
export interface Bi {
  en: string;
  ar: string;
}
/** What stands beside a label: something typed, words, or a day (YYYY-MM-DD) written in the paper's language. */
export type Val = string | Bi | { day: string };

const bi = (en: string, ar: string): Bi => ({ en, ar });

export const W = {
  // what a paper is called
  taxInvoice: bi("TAX INVOICE", "فاتورة ضريبية"),
  invoice: bi("INVOICE", "فاتورة"),
  proforma: bi("PROFORMA INVOICE", "فاتورة مبدئية"),
  quotation: bi("QUOTATION", "عرض سعر"),
  deliveryNote: bi("DELIVERY NOTE", "إشعار تسليم"),
  taxCreditNote: bi("TAX CREDIT NOTE", "إشعار دائن ضريبي"),
  creditNote: bi("CREDIT NOTE", "إشعار دائن"),
  debitNote: bi("DEBIT NOTE", "إشعار مدين"),
  purchaseOrder: bi("PURCHASE ORDER", "أمر شراء"),
  refundVoucher: bi("REFUND VOUCHER", "سند رد مبلغ"),
  refundReceived: bi("REFUND RECEIVED", "سند استلام مبلغ مسترد"),
  receiptVoucher: bi("RECEIPT VOUCHER", "سند قبض"),
  statement: bi("STATEMENT OF ACCOUNT", "كشف حساب"),
  cancelled: bi("CANCELLED", "ملغى"),
  void: bi("VOID", "لاغٍ"),
  // who
  billTo: bi("Bill to", "فاتورة إلى"),
  customer: bi("Customer", "العميل"),
  supplier: bi("Supplier", "المورد"),
  quotationFor: bi("Quotation for", "عرض السعر إلى"),
  attention: bi("Attention", "عناية"),
  deliverTo: bi("Deliver to", "التسليم إلى"),
  deliveredTo: bi("Delivered to", "تم التسليم إلى"),
  paidTo: bi("Paid to", "دفعنا إلى"),
  receivedFrom: bi("Received from", "استلمنا من"),
  tel: bi("Tel", "هاتف"),
  taxNumber: bi("Tax number", "الرقم الضريبي"),
  // numbers, days and terms
  date: bi("Date", "التاريخ"),
  invoiceDate: bi("Invoice date", "تاريخ الفاتورة"),
  supplyDate: bi("Date of supply", "تاريخ التوريد"),
  dueDate: bi("Due date", "تاريخ الاستحقاق"),
  terms: bi("Terms", "شروط الدفع"),
  yourPo: bi("Your PO", "أمر الشراء"),
  deliveryNoteNo: bi("Delivery note", "إشعار التسليم"),
  quotationNo: bi("Quotation no.", "رقم العرض"),
  validUntil: bi("Valid until", "صالح حتى"),
  salesContact: bi("Sales contact", "مسؤول المبيعات"),
  order: bi("Order", "أمر البيع"),
  invoiceNo: bi("Invoice", "رقم الفاتورة"),
  invoiceValue: bi("Invoice value", "قيمة الفاتورة"),
  valueAfter: bi("Value after this note", "القيمة بعد هذا الإشعار"),
  yourInvoice: bi("Your invoice", "فاتورتكم"),
  yourQuotation: bi("Your quotation", "عرض السعر منكم"),
  expectedOn: bi("Deliver by", "التسليم قبل"),
  yourCreditNote: bi("Your credit note", "إشعاركم الدائن"),
  advance: bi("Advance", "الدفعة المقدمة"),
  reference: bi("Reference", "المرجع"),
  from: bi("From", "من"),
  to: bi("To", "إلى"),
  // the lines
  item: bi("Item & description", "الصنف والوصف"),
  qty: bi("Qty", "الكمية"),
  rate: bi("Rate", "سعر الوحدة"),
  amount: bi("Amount", "المبلغ"),
  taxable: bi("Taxable", "الخاضع للضريبة"),
  vatPct: bi("VAT %", "نسبة الضريبة"),
  vat: bi("VAT", "الضريبة"),
  exempt: bi("Exempt", "معفى"),
  notApplicable: bi("N/A", "لا ينطبق"),
  noLines: bi("No lines.", "لا توجد أصناف."),
  // totals
  inWords: bi("Amount in words", "المبلغ كتابةً"),
  subtotal: bi("Subtotal", "المجموع الفرعي"),
  beforeVat: bi("Total excluding VAT", "الإجمالي قبل الضريبة"),
  total: bi("Total", "الإجمالي"),
  vatExempt: bi("Exempt from VAT", "معفى من ضريبة القيمة المضافة"),
  vatOutside: bi("Outside the scope of VAT", "خارج نطاق ضريبة القيمة المضافة"),
  vatZero: bi("VAT 0% (zero-rated)", "ضريبة القيمة المضافة 0% (نسبة الصفر)"),
  // under the totals
  notes: bi("Notes", "ملاحظات"),
  conditions: bi("Terms & conditions", "الشروط والأحكام"),
  bankTransfer: bi("Payment by bank transfer", "الدفع بتحويل بنكي"),
  accountName: bi("Account name", "اسم الحساب"),
  bank: bi("Bank", "البنك"),
  accountNo: bi("Account no.", "رقم الحساب"),
  iban: bi("IBAN", "رقم الآيبان"),
  swift: bi("SWIFT", "رمز السويفت"),
  preparedBy: bi("Prepared by", "إعداد"),
  computerMade: bi("This is a computer-generated document.", "هذا المستند صادر إلكترونياً."),
  thankYou: bi("Thank you for your business.", "شكراً لتعاملكم معنا."),
  signatory: bi("Authorised signatory", "المفوض بالتوقيع"),
  signBox: bi("Name, date and company stamp", "الاسم والتاريخ وختم الشركة"),
  deliveredBy: bi("Delivered by", "سلّمها"),
  receivedGood: bi("Received in good condition by", "استلمها بحالة جيدة"),
  receivedGoodCustomer: bi("Received in good condition by (customer)", "استلمها بحالة جيدة (العميل)"),
  paidBySign: bi("Paid by", "دفعها"),
  receivedBySign: bi("Received by", "استلمها"),
  companyStamp: bi("Company stamp", "ختم الشركة"),
  // receipts
  theSum: bi("The sum of", "مبلغ وقدره"),
  paidBy: bi("Paid by", "طريقة الدفع"),
  against: bi("Against", "مقابل"),
  againstInvoice: bi("Against invoice", "عن الفاتورة"),
  invoiceBalance: bi("Balance on the invoice", "المتبقي من الفاتورة"),
  fullyPaid: bi("Fully paid", "مسددة بالكامل"),
  paidNow: bi("Paid now", "المدفوع الآن"),
  stillOpen: bi("Still open", "المتبقي"),
  keptAdvance: bi("Kept as an advance", "محفوظ كدفعة مقدمة"),
  note: bi("Note", "ملاحظة"),
  voided: bi("Voided", "ملغى"),
  cash: bi("Cash", "نقداً"),
  bankMethod: bi("Bank transfer", "تحويل بنكي"),
  cardMethod: bi("Card", "بطاقة"),
  chequeMethod: bi("Cheque", "شيك"),
  // statements
  document: bi("Document", "المستند"),
  details: bi("Details", "البيان"),
  invoiced: bi("Invoiced", "الفواتير"),
  paidCredited: bi("Paid / credited", "المدفوع / الدائن"),
  balance: bi("Balance", "الرصيد"),
  brought: bi("Balance brought forward", "الرصيد السابق"),
  balanceDue: bi("Balance due", "الرصيد المستحق"),
  anInvoice: bi("Invoice", "فاتورة"),
  aPayment: bi("Payment", "دفعة"),
  aRefund: bi("Refund", "مبلغ مسترد"),
  aCreditNote: bi("Credit note", "إشعار دائن"),
  statementEnd: bi("Please tell us within 7 days if anything on this statement does not match your records.", "يرجى إبلاغنا خلال 7 أيام إذا كان أي بند في هذا الكشف لا يطابق سجلاتكم."),
} satisfies Record<string, Bi>;

/** Whole notes, with what they name. */
export const SAYS = {
  payBy: (day: string, number: string) => bi(`Please pay by ${longDay(day)} and quote ${number} with your payment.`, `يرجى السداد قبل ${arDay(day)} مع ذكر الرقم ${number} عند الدفع.`),
  paid: bi("Paid in full. Thank you.", "تم السداد بالكامل. شكراً لكم."),
  proformaPlain: bi("This is a proforma invoice. The invoice follows on delivery.", "هذه فاتورة مبدئية. تصدر الفاتورة عند التسليم."),
  proformaTax: bi("This is a proforma invoice, not a tax invoice. The tax invoice follows on delivery.", "هذه فاتورة مبدئية وليست فاتورة ضريبية. تصدر الفاتورة الضريبية عند التسليم."),
  checkGoods: bi("Please check the goods on delivery. Report anything missing or damaged within 2 working days.", "يرجى فحص البضاعة عند الاستلام، والإبلاغ عن أي نقص أو تلف خلال يومي عمل."),
  receivedBy: (name: string) => bi(`Received by: ${name}`, `المستلم: ${name}`),
  reason: (r: string) => bi(`Reason: ${r}`, `السبب: ${r}`),
  returnedOn: (day: string) => bi(`Goods returned or price agreed on ${longDay(day)}.`, `تاريخ إرجاع البضاعة أو الاتفاق على السعر: ${arDay(day)}.`),
  cancels: (n: string) => bi(`This credit note cancels invoice ${n} in full.`, `يلغي هذا الإشعار الفاتورة ${n} بالكامل.`),
  adjusts: (n: string) => bi(`This credit note adjusts invoice ${n}.`, `يعدّل هذا الإشعار الفاتورة ${n}.`),
  quotePo: (n: string) => bi(`Please write ${n} on your delivery note and your invoice.`, `يرجى ذكر الرقم ${n} على إشعار التسليم وعلى فاتورتكم.`),
  refundOf: (n: string) => bi(`Refund of advance ${n}`, `رد الدفعة المقدمة ${n}`),
  vat: (pct: number) => bi(`VAT (${pct}%)`, `ضريبة القيمة المضافة (${pct}%)`),
  codeOn: (code: Bi, amount: string) => bi(`${code.en} on ${amount}`, `${code.ar} على ${amount}`),
  forCompany: (name: Bi) => bi(`For ${name.en}`, `عن ${name.ar}`),
};

const MONTHS_AR = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];

/** "19 ديسمبر 2026": the month names of the Gulf, with the same figures as the English. */
export const arDay = (ymd: string): string => {
  const [y, m, d] = ymd.split("-").map(Number);
  return `${d} ${MONTHS_AR[m - 1] ?? ""} ${y}`;
};

/** How days are counted: يوم، يومان، 5 أيام، 30 يوماً، 100 يوم. */
const daysAr = (n: number) => (n === 1 ? "يوم واحد" : n === 2 ? "يومان" : n % 100 >= 3 && n % 100 <= 10 ? `${n} أيام` : n % 100 >= 11 ? `${n} يوماً` : `${n} يوم`);

export const termsWords = (days: number): Bi => (days === 0 ? bi("Cash / on delivery", "نقداً / عند التسليم") : bi(`${days} days credit`, `آجل ${daysAr(days)}`));

/** What the tax number of a country is called; a country without a pack has a plain "Tax number". */
export function taxIdWords(country: string): Bi {
  if (!isCountry(country)) return W.taxNumber;
  const p = countryPack(country);
  return bi(p.taxIdLabel, p.taxIdLabelAr);
}

/** One value in one language (for both languages: the English). */
export const oneOf = (v: Val, lang: PaperLang): string => (typeof v === "string" ? v : "day" in v ? (lang === "ar" ? arDay(v.day) : longDay(v.day)) : lang === "ar" ? v.ar : v.en);

/** Someone's name on a paper: the Arabic one where there is one. Without it the English name stands on an Arabic paper. */
export const nameWords = (en: string, ar: string | null | undefined): Bi => bi(en, ar?.trim() || en);
