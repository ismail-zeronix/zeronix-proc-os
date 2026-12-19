"use client";

import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import type { taxCodeOptions } from "@/lib/tax/doc-tax";

let nextKey = 1;
/** A key for a new line on a form. */
export const newKey = () => nextKey++;

/** A typed number, or null when it is empty or not one. */
export const readNum = (s: string): number | null => {
  const t = s.replace(/,/g, "").trim();
  const n = t === "" ? NaN : Number(t);
  return Number.isFinite(n) ? n : null;
};
export const num = (s: string) => readNum(s) ?? 0;

/** The VAT code of a line, from the codes of the company's country. */
export function TaxCodeSelect({ value, onChange, options, id }: { value: string; onChange: (v: string) => void; options: ReturnType<typeof taxCodeOptions>; id?: string }) {
  return (
    <NativeSelect className="w-full" id={id} aria-label="VAT code" title={options.find((o) => o.code === value)?.hint} value={value} onChange={(e) => onChange(e.target.value)}>
      {options.map((o) => (
        <NativeSelectOption key={o.code} value={o.code}>
          {o.label}
        </NativeSelectOption>
      ))}
    </NativeSelect>
  );
}

/** Two or three answers side by side. */
export function Choice<T extends string>({ value, onChange, options, label, big }: { value: T; onChange: (v: T) => void; options: readonly (readonly [T, string])[]; label: string; big?: boolean }) {
  return (
    <span role="radiogroup" aria-label={label} className="inline-flex w-fit rounded-lg border bg-muted/50 p-0.5">
      {options.map(([k, text]) => (
        <button key={k} type="button" role="radio" aria-checked={value === k} onClick={() => onChange(k)} className={`rounded-md font-medium ${big ? "h-[1.625rem] px-3 text-xs" : "h-4 px-1.5 text-[11px] leading-none"} ${value === k ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"}`}>
          {text}
        </button>
      ))}
    </span>
  );
}
