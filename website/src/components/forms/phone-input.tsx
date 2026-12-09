"use client";

import { ChevronDown } from "lucide-react";
import { COUNTRIES, type Country } from "@/lib/countries";
import { invalidProps } from "@/lib/validate";
import { cn } from "@/lib/utils";

/**
 * A phone number with its country: a compact calling-code picker (flag and "+971") and the number. The picker is a native
 * select, so phones show their own searchable list. Without onCountry the code is fixed (the checkout: UAE numbers
 * only) and shows as a plain "+971". Store the result with fullPhone(country, number).
 */
export function PhoneInput({
  name,
  country,
  onCountry,
  value,
  onChange,
  onBlur,
  error,
  inputClass,
  placeholder,
  required,
  disabled,
}: {
  name: string;
  country: Country;
  onCountry?: (c: Country) => void;
  value: string;
  onChange: (v: string) => void;
  onBlur?: () => void;
  error?: string;
  inputClass: string;
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
}) {
  if (!onCountry)
    return (
      <div className="flex gap-1.5">
        <span className={cn(inputClass, "flex w-auto shrink-0 items-center px-3 text-sm tabular-nums text-muted-ink", disabled && "opacity-60")}>+{country.dial}</span>
        <NumberInput name={name} country={country} value={value} onChange={onChange} onBlur={onBlur} error={error} inputClass={inputClass} placeholder={placeholder} required={required} disabled={disabled} />
      </div>
    );
  return (
    <div className="flex gap-1.5">
      {/* the native list opens on tap (searchable on phones); closed, it shows the flag and "+971" */}
      <label className={cn(inputClass, "relative flex w-[6.5rem] shrink-0 items-center justify-between gap-1 px-2.5 tabular-nums", disabled && "opacity-60")}>
        <span className="flex items-center gap-1.5 text-sm">
          {/* an SVG: Windows draws emoji flags as two letters */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`/flags/${country.code}.svg`} alt={country.name} width={20} height={15} className="h-[15px] w-5 shrink-0 rounded-[2px] object-cover ring-1 ring-line" />+{country.dial}
        </span>
        <ChevronDown className="size-3.5 text-muted-ink" aria-hidden />
        <select
          name={`${name}-country`}
          aria-label="Country code"
          value={country.code}
          disabled={disabled}
          onChange={(e) => onCountry(COUNTRIES.find((c) => c.code === e.target.value) ?? country)}
          className="absolute inset-0 cursor-pointer opacity-0"
        >
          {COUNTRIES.map((c) => (
            <option key={c.code} value={c.code}>
              {c.name} (+{c.dial})
            </option>
          ))}
        </select>
      </label>
      <NumberInput name={name} country={country} value={value} onChange={onChange} onBlur={onBlur} error={error} inputClass={inputClass} placeholder={placeholder} required={required} disabled={disabled} />
    </div>
  );
}

function NumberInput({ name, country, value, onChange, onBlur, error, inputClass, placeholder, required, disabled }: { name: string; country: Country; value: string; onChange: (v: string) => void; onBlur?: () => void; error?: string; inputClass: string; placeholder?: string; required?: boolean; disabled?: boolean }) {
  return (
    <input
      name={name}
      type="tel"
      inputMode="tel"
      autoComplete="tel-national"
      required={required}
      disabled={disabled}
      placeholder={placeholder ?? (country.code === "AE" ? "50 123 4567" : "Number")}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onBlur={onBlur}
      className={cn(inputClass, "min-w-0 flex-1")}
      {...invalidProps(name, error)}
    />
  );
}
