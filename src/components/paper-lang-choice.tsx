"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { PAPER_LANGS, type PaperLang } from "@/lib/paper-words";

/** In the bar over a paper: this one time in another language. What a customer usually gets is set on their contact. */
export function PaperLangChoice({ lang }: { lang: PaperLang }) {
  const router = useRouter();
  const path = usePathname();
  const sp = useSearchParams();
  return (
    <NativeSelect
      size="sm"
      className="max-sm:min-w-28 max-sm:flex-1"
      aria-label="Language of this paper"
      value={lang}
      onChange={(e) => {
        const q = new URLSearchParams(sp);
        q.set("lang", e.target.value);
        router.replace(`${path}?${q}`);
      }}
    >
      {PAPER_LANGS.map((l) => (
        <NativeSelectOption key={l.value} value={l.value}>
          {l.label}
        </NativeSelectOption>
      ))}
    </NativeSelect>
  );
}
