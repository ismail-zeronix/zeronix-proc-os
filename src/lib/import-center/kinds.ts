/**
 * The import centre: the files a company brings from its old system, in the order they are brought in, and the fields each
 * one can have. No database here: the screen, the template and the checks read the same list.
 *
 * `is`: headings other systems use for the field (Zoho Books, QuickBooks, Tally, Odoo, Excel lists in English and
 * Arabic), best one first, written as headingKey() writes them.
 */
import type { FeatureKey, Right } from "@/modules";

export const IMPORT_KINDS = ["customers", "suppliers", "items", "stock", "receivables", "payables", "trial_balance"] as const;
export type ImportKind = (typeof IMPORT_KINDS)[number];
export const isImportKind = (k: unknown): k is ImportKind => IMPORT_KINDS.includes(k as ImportKind);

export interface ImportField {
  key: string;
  label: string;
  /** What goes in it, for the template and the column choice. */
  hint?: string;
  required?: boolean;
  type?: "amount" | "date" | "yesno" | "account";
  is?: readonly string[];
  /** Left out for somebody who does not see prices or costs, or a company without the feature. */
  only?: "prices" | "costs" | "stock" | "serials";
}

export interface KindDef {
  label: string;
  /** One row of the file, in words: "customer", "unpaid invoice". */
  one: string;
  many: string;
  hint: string;
  right: Right;
  feature?: FeatureKey;
  /** Needs the day the books start: these are balances of the evening before it. */
  books?: boolean;
  fields: readonly ImportField[];
}

const contactFields = (who: "customer" | "supplier"): ImportField[] => [
  { key: "name", label: "Name", required: true, is: who === "customer" ? ["displayname", "customername", "companyname", "company", "customer", "name", "accountname", "partyname", "contactname", "اسمالعميل", "العميل", "الاسم"] : ["displayname", "vendorname", "suppliername", "companyname", "company", "vendor", "supplier", "name", "accountname", "partyname", "contactname", "اسمالمورد", "المورد", "الاسم"] },
  { key: "nameAr", label: "Name in Arabic", is: ["nameinarabic", "arabicname", "namear", "الاسمبالعربية", "الاسمالعربي"] },
  { key: "taxNumber", label: "Tax number", is: ["taxnumber", "taxregistrationnumber", "trn", "vatin", "vatnumber", "vatno", "taxid", "vatregistrationnumber", "gstinuin", "vattinno", "الرقمالضريبي"] },
  { key: "registrationNo", label: "Registration number", hint: "Trade licence or commercial registration", is: ["registrationnumber", "tradelicence", "tradelicense", "tradelicensenumber", "companyid", "crnumber", "crno", "commercialregistration", "السجلالتجاري"] },
  { key: "phone", label: "Phone", is: ["phone", "phonenumber", "workphone", "mainphone", "telephone", "tel", "billingphone", "mobile", "mobilephone", "الهاتف", "الجوال"] },
  { key: "email", label: "Email", is: ["email", "emailid", "emailaddress", "mainemail", "البريدالالكتروني"] },
  { key: "person", label: "Contact person", is: ["contactperson", "primarycontact", "primarycontactname", "attention", "billingattention", "attn"] },
  { key: "personPhone", label: "Their phone", is: ["contactpersonphone", "personphone", "theirphone", "contactphone", "altphone", "mobile", "mobilephone"] },
  { key: "personEmail", label: "Their email", is: ["contactpersonemail", "personemail", "theiremail", "contactemail"] },
  { key: "street", label: "Street and building", is: ["street", "streetandbuilding", "billingaddress", "billingstreet", "address", "address1", "addressline1", "billto1", "العنوان"] },
  { key: "area", label: "Area", is: ["area", "billingstreet2", "street2", "address2", "addressline2", "billto2"] },
  { key: "city", label: "City", is: ["city", "billingcity", "town", "المدينة"] },
  { key: "region", label: "Emirate, governorate or state", is: ["region", "emirategovernorateorstate", "emirate", "governorate", "state", "billingstate", "placeofsupply", "province", "المحافظة", "الامارة"] }, // country-ok
  { key: "postcode", label: "Postcode or PO box", is: ["postcode", "postcodeorpobox", "zip", "zipcode", "billingcode", "postalcode", "pobox"] },
  { key: "country", label: "Country", hint: "Empty means your own country", is: ["country", "billingcountry", "countryregion", "الدولة", "البلد"] },
  { key: "terms", label: "Days to pay", hint: "0 for cash, 30 for 30 days", is: ["daystopay", "paymentterms", "terms", "creditdays", "creditperiod", "paymenttermslabel", "customerpaymentterms", "vendorpaymentterms"] },
  ...(who === "customer"
    ? ([{ key: "limit", label: "Credit limit", type: "amount", is: ["creditlimit", "credit"] }, { key: "owner", label: "Looked after by", hint: "Name or email of one of your team", is: ["lookedafterby", "salesperson", "salespersonname", "rep", "owner", "accountmanager"] }] satisfies ImportField[])
    : ([{ key: "bankName", label: "Bank", is: ["bank", "bankname", "beneficiarybank"] }, { key: "iban", label: "IBAN or account number", is: ["iban", "ibanoraccountnumber", "bankaccountnumber", "accountnumber", "beneficiaryiban"] }] satisfies ImportField[])),
  { key: "notes", label: "Notes", is: ["notes", "remarks", "comment", "comments", "ملاحظات"] },
];

const openFields = (who: "customer" | "supplier"): ImportField[] => [
  {
    key: "party",
    label: who === "customer" ? "Customer" : "Supplier",
    required: true,
    is: who === "customer" ? ["customer", "customername", "partysname", "partyname", "companyname", "name", "partner", "invoicepartnerdisplayname", "العميل", "اسمالعميل"] : ["supplier", "suppliername", "vendor", "vendorname", "partysname", "partyname", "companyname", "name", "partner", "invoicepartnerdisplayname", "المورد", "اسمالمورد"],
  },
  {
    key: "number",
    label: who === "customer" ? "Invoice number" : "Their invoice number",
    hint: "Empty for an advance",
    is: who === "customer" ? ["invoicenumber", "invoiceno", "invoice", "transaction", "transactionno", "transactionnumber", "refno", "num", "number", "documentnumber", "voucherno", "رقمالفاتورة"] : ["theirinvoicenumber", "billnumber", "billno", "invoicenumber", "invoiceno", "bill", "transaction", "transactionno", "transactionnumber", "refno", "num", "number", "reference", "documentnumber", "voucherno", "رقمالفاتورة"],
  },
  { key: "date", label: "Invoice date", hint: "Before the day your books start", type: "date", is: ["invoicedate", "billdate", "date", "transactiondate", "invoicebilldate", "documentdate", "تاريخالفاتورة", "التاريخ"] },
  { key: "due", label: "Due date", hint: "Or leave empty and use their days to pay", type: "date", is: ["duedate", "dueon", "due", "تاريخالاستحقاق"] },
  {
    key: "amount",
    label: "Still owed",
    hint: "With VAT, in your own currency. An advance is a minus amount",
    required: true,
    type: "amount",
    is: ["stillowed", "balancedue", "openbalance", "openamount", "amountdue", "dueamount", "outstanding", "outstandingamount", "pendingamount", "pending", "unpaidamount", "balance", "amountresidualsigned", "amountresidual", "balancebcy", "amountbcy", "amount", "total", "المبلغالمستحق", "الرصيد"],
  },
  { key: "currency", label: "Currency", hint: "Only your own currency can be brought in", is: ["currency", "currencycode", "العملة"] },
  { key: "reference", label: who === "customer" ? "Their PO" : "Reference", is: who === "customer" ? ["theirpo", "ponumber", "purchaseorder", "customerreference", "reference", "ponumbers"] : ["ordernumber", "ponumber"] },
];

export const KINDS: Record<ImportKind, KindDef> = {
  customers: { label: "Customers", one: "customer", many: "customers", hint: "Names, tax numbers, addresses, days to pay", right: "customers.make", fields: contactFields("customer") },
  suppliers: { label: "Suppliers", one: "supplier", many: "suppliers", hint: "The same, with their bank", right: "suppliers.make", fields: contactFields("supplier") },
  items: {
    label: "Items",
    one: "item",
    many: "items",
    hint: "What you sell and buy, with units, categories and prices",
    right: "items.make",
    fields: [
      { key: "name", label: "Name", required: true, is: ["itemname", "name", "productname", "product", "productservice", "productservicename", "item", "stockitem", "displayname", "اسمالصنف", "الصنف"] },
      { key: "sku", label: "Code (SKU)", hint: "Empty gets the next item code", is: ["sku", "codesku", "itemcode", "productcode", "code", "internalreference", "defaultcode", "itemno", "رمزالصنف"] },
      { key: "category", label: "Category", hint: "A new one is added", is: ["category", "categoryname", "productcategory", "itemgroup", "stockgroup", "group", "الفئة"] },
      { key: "kind", label: "Goods or service", is: ["goodsorservice", "producttype", "kind", "type"] },
      { key: "unit", label: "Unit", is: ["unit", "usageunit", "unitname", "uom", "unitofmeasure", "units", "baseunit", "الوحدة"] },
      { key: "salePrice", label: "Selling price", hint: "Before VAT", type: "amount", only: "prices", is: ["sellingprice", "rate", "saleprice", "salesprice", "salesrate", "price", "unitprice", "listprice", "سعرالبيع"] },
      { key: "purchasePrice", label: "Buying price", hint: "Before VAT", type: "amount", only: "costs", is: ["buyingprice", "purchaserate", "purchaseprice", "costprice", "cost", "purchasecost", "standardprice", "سعرالشراء"] },
      { key: "vat", label: "VAT", hint: "5%, zero, exempt; empty is the standard rate", is: ["vat", "vatcode", "taxname", "tax", "taxpercentage", "vatrate", "taxrate", "taxcode", "customertaxes"] },
      { key: "trackStock", label: "Keep stock", hint: "Yes or no", type: "yesno", only: "stock", is: ["keepstock", "trackstock", "trackinventory", "itemtype", "isstorable"] },
      { key: "trackSerials", label: "Serial numbers", hint: "Yes or no", type: "yesno", only: "serials", is: ["serialnumbers", "serials", "trackserials", "trackserialnumber", "isserialnumbertrackingenabled"] },
      { key: "reorder", label: "Warn below", hint: "How many", type: "amount", only: "stock", is: ["warnbelow", "reorderlevel", "reorderpoint", "minimumstock", "minstock"] },
      { key: "brand", label: "Brand", is: ["brand", "manufacturer", "make", "العلامةالتجارية"] },
      { key: "barcode", label: "Barcode", is: ["barcode", "ean", "ean13", "upc", "gtin", "isbn", "الباركود"] },
      { key: "bigUnit", label: "Bigger unit", hint: "Such as carton", is: ["biggerunit", "bigunit", "secondunit", "alternateunit", "packunit", "packagingunit"] },
      { key: "bigPer", label: "How many in it", hint: "24 pieces in a carton: 24", type: "amount", is: ["howmanyinit", "packsize", "conversion", "conversionfactor", "qtyperpack", "unitspercarton", "pcspercarton", "perbigunit"] },
      { key: "bigPrice", label: "Its selling price", hint: "Empty: the item's own price, times as many", type: "amount", only: "prices", is: ["itssellingprice", "packprice", "cartonprice", "biggerunitprice"] },
      { key: "bigBarcode", label: "Its barcode", is: ["itsbarcode", "packbarcode", "cartonbarcode", "biggerunitbarcode"] },
      { key: "partNumber", label: "Part number", is: ["partnumber", "mpn", "partno", "manufacturerpartnumber", "model"] },
      { key: "description", label: "Description", is: ["description", "salesdescription", "purchasedescription", "الوصف"] },
    ],
  },
  stock: {
    label: "Stock on hand",
    one: "line",
    many: "lines",
    hint: "How many of each item, and what they cost you",
    right: "books.edit",
    feature: "stock",
    books: true,
    fields: [
      { key: "item", label: "Item", hint: "Its code or its name", required: true, is: ["sku", "itemcode", "code", "item", "itemname", "internalreference", "productcode", "product", "productname", "name", "stockitem", "رمزالصنف", "الصنف"] },
      { key: "itemName", label: "Item name", hint: "Used when the code is not found", is: ["itemname", "productname", "name", "stockitem", "description", "اسمالصنف"] },
      { key: "qty", label: "Quantity", required: true, type: "amount", is: ["quantity", "qty", "stockonhand", "quantityonhand", "qtyonhand", "onhand", "quantityavailable", "closingstock", "openingstock", "closingquantity", "closingbalance", "balance", "الكمية"] },
      { key: "cost", label: "Cost of one", hint: "Before VAT. Or give the total value", type: "amount", is: ["costofone", "unitcost", "averagecost", "avgcost", "costprice", "cost", "openingstockrate", "openingstockvalue", "purchaserate", "rate", "التكلفة"] },
      { key: "value", label: "Total value", type: "amount", is: ["totalvalue", "inventoryassetvalue", "assetvalue", "stockvalue", "inventoryvalue", "closingvalue", "value", "amount", "القيمة"] },
      { key: "serials", label: "Serial numbers", hint: "With commas between them", only: "serials", is: ["serialnumbers", "serials", "serialnumber", "serialno"] },
    ],
  },
  receivables: { label: "What customers owe you", one: "unpaid invoice", many: "unpaid invoices", hint: "Each unpaid invoice, and money paid in advance", right: "books.edit", books: true, fields: openFields("customer") },
  payables: { label: "What you owe suppliers", one: "unpaid bill", many: "unpaid bills", hint: "Each unpaid bill, and advances you paid", right: "books.edit", books: true, fields: openFields("supplier") },
  trial_balance: {
    label: "Trial balance",
    one: "account",
    many: "accounts",
    hint: "Every account of your old system on the evening before",
    right: "books.edit",
    books: true,
    fields: [
      { key: "account", label: "Account", required: true, is: ["account", "accountname", "particulars", "ledger", "ledgername", "name", "اسمالحساب", "الحساب"] },
      { key: "code", label: "Account number", is: ["accountcode", "accountnumber", "accountno", "code", "رقمالحساب"] },
      { key: "debit", label: "Debit", type: "amount", is: ["netdebit", "closingdebit", "closingbalancedebit", "debit", "debits", "dr", "مدين"] },
      { key: "credit", label: "Credit", type: "amount", is: ["netcredit", "closingcredit", "closingbalancecredit", "credit", "credits", "cr", "دائن"] },
      { key: "balance", label: "Balance", hint: "Instead of debit and credit: a minus or Cr is a credit", type: "amount", is: ["balance", "closingbalance", "netbalance", "amount", "الرصيد"] },
      { key: "goesTo", label: "Goes to", type: "account" },
    ],
  },
};

/** What a person may fill in, in this company: prices, costs and stock only for who has them. */
export interface FieldsFor {
  prices: boolean;
  costs: boolean;
  stock: boolean;
  serials: boolean;
}
export const fieldsOf = (kind: ImportKind, may: FieldsFor): ImportField[] => KINDS[kind].fields.filter((f) => !f.only || may[f.only]);
/** The fields a column of the file can be. */
export const columnFields = (fields: readonly ImportField[]): ImportField[] => fields.filter((f) => f.type !== "account");

/** Rows read from one file. More than this is a job for several files. */
export const MAX_IMPORT_ROWS = 5000;
export const MAX_IMPORT_BYTES = 10_000_000;
