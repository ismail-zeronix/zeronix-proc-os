import { Pane, RolesPane, Scales } from "./board";

export const metadata = { title: "Colour sheet" };

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="grid gap-3">
      <div>
        <h2 className="text-base font-semibold text-heading">{title}</h2>
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      </div>
      {children}
    </section>
  );
}

/** The colour sheet (theme-saas.css): the scales, the roles and every element, light and dark side by side. */
export default function ColourSheetPage() {
  return (
    <div className="mx-auto grid w-full max-w-[1500px] gap-8">
      <header>
        <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">The colours in use</p>
        <h1 className="text-xl font-semibold text-heading">Colour sheet from the logo</h1>
        <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
          Two logo colours, cobalt and ink, make every blue and grey. Five status colours each mean one thing: green paid, amber check, red late, teal information, violet waiting. Light and dark are planned
          together.
        </p>
      </header>

      <Section title="1. Colour scales" hint="The only place a colour value is written. ★ is the logo's own colour.">
        <Scales />
      </Section>

      <Section title="2. Roles" hint="What each colour is for, with the contrast of its text (4.5:1 or more is readable for everyone).">
        <div className="grid gap-4 lg:grid-cols-2">
          <RolesPane />
          <RolesPane dark />
        </div>
      </Section>

      <Section title="3. Every element" hint="The real buttons, fields, tables and lists of the app, drawn with the new sheet.">
        <div className="grid gap-4 lg:grid-cols-2">
          <Pane />
          <Pane dark />
        </div>
      </Section>
    </div>
  );
}
