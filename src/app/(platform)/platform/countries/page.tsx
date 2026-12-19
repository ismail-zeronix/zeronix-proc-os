import { Page, PageHead } from "@/components/app/page";
import { currencyFormat } from "@/lib/currency";
import { dubaiToday } from "@/lib/dates";
import { money } from "@/lib/money";
import { longDay } from "@/lib/quotation";
import { standardRate } from "@/lib/tax/doc-tax";
import { regimeFor } from "@/lib/tax/regime";
import { listCountries } from "@/platform/countries";
import { requirePlatform } from "@/platform/session";
import { CountriesEditor } from "./countries-editor";

export const metadata = { title: "Countries" };

/** Where companies can be made, and what each country brings: money, time, tax. Which accountant checked it is kept here. */
export default async function CountriesPage() {
  await requirePlatform();
  const list = await listCountries();
  return (
    <Page>
      <PageHead title="Countries" hint="A company gets its country's money, time zone and tax when it is made. One currency per company." />
      <CountriesEditor
        today={dubaiToday()}
        rows={list.map(({ pack, ...c }) => {
          const tax = regimeFor(pack.tax);
          const cur = currencyFormat(pack.currency);
          return {
            ...c,
            code: pack.code,
            name: pack.name,
            currency: `${pack.currency}, ${cur.decimals} decimals`,
            example: money(1250.5, cur),
            timezone: pack.timezone,
            taxLine: `${tax.taxName} ${standardRate({ tax: pack.tax })}% since ${longDay(pack.vatSince)}`,
            facts: [
              ["Return", `${tax.returnName}, to the ${tax.authority}, due ${tax.returnDays} days after the period`],
              ["Tax number", `${pack.taxIdLabel}. ${pack.taxIdHint}`],
              ["Must register above", `${money(pack.vatMustRegister, cur)} a year (may from ${money(pack.vatMayRegister, cur)})`],
              ["Codes on sales", tax.salesCodes.map((k) => tax.code(k).label).join(" · ")],
              ["Codes on purchases", tax.purchaseCodes.map((k) => tax.code(k).label).join(" · ")],
              [`${pack.regionLabel}s`, pack.regions.map((r) => r.name).join(", ")],
            ] as [string, string][],
          };
        })}
      />
    </Page>
  );
}
