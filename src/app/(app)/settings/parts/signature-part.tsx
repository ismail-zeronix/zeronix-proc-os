"use client";

import { useState } from "react";
import { saveSignature } from "@/app/(app)/settings/actions";
import { Block } from "@/components/app/page";
import { useSave } from "@/components/app/use-save";
import { SignaturePreview } from "@/components/signature-preview";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { type Brand, type BrandStyle, FONTS, type FontKey, LAYOUT_LABELS, type Layout, LIMITS, LINE_STYLE_LABELS, type LineStyle, STYLE_KEYS, TEMPLATE_LABELS, type Template } from "@/lib/signature";

type Form = BrandStyle & Pick<Brand, "layout" | "disclaimer">;

/**
 * The signature under every email: its lines and its look, beside a live sample. The company's name, address, phone and
 * colour come from Settings › Company, each person's own lines from their account page.
 */
export function SignaturePart({ title, hint, brand, logoSrc, sample, edit }: { title: string; hint?: string; brand: Brand; logoSrc: string; sample: { name: string; email: string }; edit: boolean }) {
  const first = Object.fromEntries([...STYLE_KEYS, "layout", "disclaimer"].map((k) => [k, brand[k as keyof Brand]])) as unknown as Form;
  const [f, setF] = useState(first);
  const [pending, save] = useSave();
  const changed = JSON.stringify(f) !== JSON.stringify(first);
  const corporate = f.template === "corporate";
  const put = <K extends keyof Form>(k: K, v: Form[K]) => setF((p) => ({ ...p, [k]: v }));

  const text = (k: "services" | "partners" | "contactHeading" | "emails" | "slogan" | "greenNote", label: string, example?: string) => (
    <div className="grid gap-1">
      <Label htmlFor={`sg-${k}`}>{label}</Label>
      <Input id={`sg-${k}`} value={f[k]} onChange={(e) => put(k, e.target.value)} placeholder={example} />
    </div>
  );
  const choice = <T extends string>(k: "template" | "layout" | "lineStyle" | "font", label: string, options: Record<T, string>) => (
    <div className="grid gap-1">
      <Label htmlFor={`sg-${k}`}>{label}</Label>
      <NativeSelect id={`sg-${k}`} value={f[k]} onChange={(e) => put(k, e.target.value as never)} className="w-full">
        {(Object.keys(options) as T[]).map((o) => (
          <NativeSelectOption key={o} value={o}>
            {options[o]}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    </div>
  );
  const size = (k: "lineWeight" | "fontSize" | "logoWidth", label: string, none?: string) => (
    <div className="grid gap-1">
      <Label htmlFor={`sg-${k}`} className="flex justify-between">
        {label} <span className="text-xs font-normal text-muted-foreground">{f[k] === 0 && none ? none : `${f[k]} px`}</span>
      </Label>
      <input id={`sg-${k}`} type="range" min={LIMITS[k][0]} max={LIMITS[k][1]} value={f[k]} onChange={(e) => put(k, Number(e.target.value))} className="h-8 w-full cursor-pointer accent-primary" />
    </div>
  );
  const colour = (k: "textColor" | "mutedColor" | "noteColor" | "lineColor", label: string, fallback: string) => (
    <div className="flex items-center gap-2 text-sm">
      <input type="color" aria-label={label} value={/^#[0-9a-f]{6}$/i.test(f[k]) ? f[k] : fallback} onChange={(e) => put(k, e.target.value)} className="h-7 w-9 shrink-0 cursor-pointer rounded-md border bg-transparent p-0.5" />
      {label}
    </div>
  );
  const tick = (k: "showPerson" | "footerLine", label: string) => (
    <label className="flex items-center gap-2 text-sm">
      <Checkbox checked={f[k]} onCheckedChange={(v) => put(k, !!v)} /> {label}
    </label>
  );

  return (
    <Block title={title} hint={hint}>
      <div className="grid gap-3">
        <SignaturePreview brand={{ ...brand, ...f }} person={{ name: sample.name, jobTitle: "Sales Manager", phone: "", mobile: "+971 50 000 0000", email: sample.email }} logoSrc={logoSrc} />
        {edit && (
          <fieldset disabled={pending} className="grid min-w-0 gap-3">
            <Tabs defaultValue="words">
              <TabsList>
                <TabsTrigger value="words">Words</TabsTrigger>
                <TabsTrigger value="look">Look</TabsTrigger>
              </TabsList>
              <TabsContent value="words" className="grid gap-3 pt-2">
                {choice<Template>("template", "Kind", TEMPLATE_LABELS)}
                {corporate && (
                  <>
                    {text("services", "What you do", "Building materials | Tools | Delivery")}
                    {text("partners", "Partners", "Authorised partners: Makita • Bosch")}
                    <div className="grid grid-cols-2 gap-3">
                      {text("contactHeading", "Heading above the address", "Contact us")}
                      {text("emails", "Company emails", "sales@company.com")}
                    </div>
                  </>
                )}
                {text("slogan", "Closing line")}
                <div className="grid gap-1">
                  <Label htmlFor="sg-disclaimer">Confidentiality notice</Label>
                  <Textarea id="sg-disclaimer" rows={2} maxLength={600} value={f.disclaimer} onChange={(e) => put("disclaimer", e.target.value)} />
                </div>
                {text("greenNote", "Note at the bottom", "Please consider the environment before printing this email.")}
                {corporate && tick("showPerson", "Show the sender's name, title and numbers")}
              </TabsContent>
              <TabsContent value="look" className="grid gap-3 pt-2">
                <div className="grid grid-cols-2 gap-3">
                  {choice<FontKey>("font", "Font", Object.fromEntries(Object.entries(FONTS).map(([k, v]) => [k, v.label])) as Record<FontKey, string>)}
                  {size("fontSize", "Text size")}
                  {choice<Layout>("layout", "Logo", LAYOUT_LABELS)}
                  {size("logoWidth", "Logo width")}
                  {choice<LineStyle>("lineStyle", "Dividing line", LINE_STYLE_LABELS)}
                  {size("lineWeight", "Line thickness", "No line")}
                  {colour("textColor", "Text", "#333333")}
                  {colour("mutedColor", "Quiet text", "#666666")}
                  {colour("lineColor", "Line", brand.color)}
                  {colour("noteColor", "Bottom note", "#2e7d32")}
                </div>
                {corporate && tick("footerLine", "A second line above the notice")}
              </TabsContent>
            </Tabs>
            {changed && (
              <div className="flex justify-end gap-2">
                <Button variant="ghost" onClick={() => setF(first)}>
                  Discard
                </Button>
                <Button
                  pending={pending}
                  onClick={() => {
                    const { layout, disclaimer, ...style } = f;
                    save(() => saveSignature({ layout, disclaimer, style }), "Email signature saved");
                  }}
                >
                  Save
                </Button>
              </div>
            )}
          </fieldset>
        )}
      </div>
    </Block>
  );
}
