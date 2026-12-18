import type { CurrencyFormat } from "@/lib/currency";

export type { CurrencyFormat };

export const formatAmount = (n: number, c: CurrencyFormat) => n.toLocaleString("en-US", { minimumFractionDigits: c.decimals, maximumFractionDigits: c.decimals });

/** An amount as it is shown everywhere: the code quiet, the figure clear, digits under each other. */
export function Money({ value, currency, className = "" }: { value: number; currency: CurrencyFormat; className?: string }) {
  return (
    <span className={`whitespace-nowrap tabular-nums ${className}`}>
      <span className="text-[0.85em] text-muted-foreground">{currency.code}</span> {formatAmount(value, currency)}
    </span>
  );
}

/** An amount without its small change, for the key figures of a home: "AED 18,420". */
export function MoneyWhole({ value, currency, className = "" }: { value: number; currency: CurrencyFormat; className?: string }) {
  return (
    <span className={`whitespace-nowrap tabular-nums ${className}`}>
      <span className="text-[0.85em] text-muted-foreground">{currency.code}</span> {Math.round(value).toLocaleString("en-US")}
    </span>
  );
}
