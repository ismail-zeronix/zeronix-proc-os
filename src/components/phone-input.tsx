"use client";

import { Check, ChevronDown } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { countryOf, flagUrl, HOME_COUNTRY, searchCountries, type Country } from "@/lib/countries";
import { nationalPart, parsePhone, typeAhead } from "@/lib/phone";

/**
 * The country picker and the phone field, used wherever a customer, supplier or contact is entered. Countries, dial
 * codes and flags come from lib/countries.ts; checking and the stored form (+971501234567) from lib/phone.ts.
 */

export function Flag({ code, className = "" }: { code: string; className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element -- tiny static SVG, no optimisation needed
  return <img src={flagUrl(code)} alt="" width={20} height={14} loading="lazy" className={`inline-block h-3.5 w-5 shrink-0 rounded-[2px] object-cover ring-1 ring-black/10 ${className}`} />;
}

/** The searchable list of countries (name, code or +dial code), shared by both pickers. */
function CountryList({ value, onPick, showDial }: { value: string; onPick: (c: Country) => void; showDial: boolean }) {
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const list = useMemo(() => searchCountries(q), [q]);
  const box = useRef<HTMLDivElement>(null);
  const move = (to: number) => {
    const i = Math.max(0, Math.min(list.length - 1, to));
    setActive(i);
    box.current?.querySelectorAll("button")[i]?.scrollIntoView({ block: "nearest" });
  };
  return (
    <div className="grid gap-1.5">
      <Input
        autoFocus
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setActive(0);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            move(active + 1);
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            move(active - 1);
          } else if (e.key === "Enter" && list[active]) {
            e.preventDefault();
            onPick(list[active]);
          }
        }}
        placeholder="Search country or +code"
        aria-label="Search country"
        className="h-8"
      />
      <div ref={box} role="listbox" className="max-h-64 overflow-y-auto overscroll-contain">
        {list.map((c, i) => (
          <button
            key={c.code}
            type="button"
            role="option"
            aria-selected={c.code === value}
            onMouseEnter={() => setActive(i)}
            onClick={() => onPick(c)}
            className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm ${i === active ? "bg-muted" : ""}`}
          >
            <Flag code={c.code} />
            <span className="min-w-0 flex-1 truncate">{c.name}</span>
            {showDial && <span className="text-xs text-muted-foreground tabular-nums">+{c.dial}</span>}
            {c.code === value && <Check className="size-3.5 text-primary" />}
          </button>
        ))}
        {!list.length && <p className="px-2 py-3 text-center text-xs text-muted-foreground">No country matches.</p>}
      </div>
    </div>
  );
}

/** Pick a country by typing its name. */
export function CountryPicker({ id, value, onChange, disabled = false }: { id?: string; value: string; onChange: (code: string) => void; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const c = countryOf(value);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        id={id}
        disabled={disabled}
        render={<button type="button" className="flex h-9 w-full items-center gap-2 rounded-md border bg-transparent px-2.5 text-left text-sm shadow-xs outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-50 dark:bg-input/30" />}
      >
        {c ? <Flag code={c.code} /> : null}
        <span className={`min-w-0 flex-1 truncate ${c ? "" : "text-muted-foreground"}`}>{c?.name ?? "Pick the country"}</span>
        <ChevronDown className="size-4 text-muted-foreground" />
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 p-2">
        <CountryList
          value={value}
          showDial={false}
          onPick={(x) => {
            onChange(x.code);
            setOpen(false);
          }}
        />
      </PopoverContent>
    </Popover>
  );
}

export interface PhoneValue {
  /** The country whose code is in front of the number. */
  country: string;
  /** What was typed after the code ("50 123 4567"). */
  national: string;
}

/** A stored number (or nothing) as the phone field wants it. */
export function phoneValue(stored: string | null | undefined, country: string | null | undefined): PhoneValue {
  const p = parsePhone(stored, country || HOME_COUNTRY);
  const c = p.country ?? (country || HOME_COUNTRY);
  return { country: c, national: stored ? nationalPart(stored, c) : "" };
}

/** The full number to send to the server: "+971 50 123 4567". The server checks it again. */
export const phoneText = (v: PhoneValue) => {
  const c = countryOf(v.country);
  const n = v.national.trim();
  if (!n) return "";
  return n.startsWith("+") || n.startsWith("00") || !c ? n : `+${c.dial} ${n.replace(/^0+/, "")}`;
};

/** Whether the typed number is a real number for its country (for disabling Save). */
export const phoneOk = (v: PhoneValue) => parsePhone(phoneText(v), v.country).valid;

/**
 * The phone field: flag and +code (opens the country list), then the number, formatted while typed and checked
 * against the country's numbering rules. `required` shows "Enter the phone number" once touched.
 */
export function PhoneInput({ id, value, onChange, required = false, placeholder }: { id?: string; value: PhoneValue; onChange: (v: PhoneValue) => void; required?: boolean; placeholder?: string }) {
  const [open, setOpen] = useState(false);
  const [touched, setTouched] = useState(false);
  const c = countryOf(value.country) ?? countryOf(HOME_COUNTRY)!;
  const full = phoneText(value);
  const parsed = full ? parsePhone(full, c.code) : null;
  const message = parsed && !parsed.valid ? parsed.problem : !full && required && touched ? "Enter the phone number." : "";
  return (
    <div className="grid min-w-0 gap-1">
      <div className={`flex h-9 min-w-0 items-center rounded-md border shadow-xs focus-within:ring-[3px] focus-within:ring-ring/50 dark:bg-input/30 ${message && touched ? "border-destructive" : ""}`}>
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger
            render={<button type="button" className="flex h-full shrink-0 items-center gap-1.5 rounded-l-md border-r px-2 text-sm hover:bg-muted" aria-label={`Country code: ${c.name} +${c.dial}`} title={c.name} />}
          >
            <Flag code={c.code} />
            <span className="tabular-nums">+{c.dial}</span>
            <ChevronDown className="size-3.5 text-muted-foreground" />
          </PopoverTrigger>
          <PopoverContent align="start" className="w-80 p-2">
            <CountryList
              value={c.code}
              showDial
              onPick={(x) => {
                onChange({ country: x.code, national: value.national });
                setOpen(false);
              }}
            />
          </PopoverContent>
        </Popover>
        <input
          id={id}
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          value={value.national}
          onChange={(e) => {
            const typed = e.target.value;
            // a full international number pasted in: take its country and keep the rest
            if (/^(\+|00)/.test(typed.trim())) {
              const p = parsePhone(typed, c.code);
              if (p.country) return onChange({ country: p.country, national: nationalPart(typed, p.country) });
              return onChange({ country: c.code, national: typed });
            }
            onChange({ country: c.code, national: typed.length > value.national.length ? typeAhead(typed, c.code) : typed });
          }}
          onBlur={() => setTouched(true)}
          placeholder={placeholder ?? (c.code === "AE" ? "50 123 4567" : "Phone number")}
          aria-invalid={!!message && touched}
          className="h-full w-0 min-w-0 flex-1 rounded-r-md bg-transparent px-2.5 text-sm outline-none placeholder:text-muted-foreground"
        />
      </div>
      {touched && message ? <p className="text-xs text-destructive">{message}</p> : parsed?.valid ? <p className="text-xs text-muted-foreground">{parsed.international}</p> : null}
    </div>
  );
}
