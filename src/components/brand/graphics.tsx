/**
 * The product's graphic language: partial rings and arcs, modular blocks, repeating dots, layered growth curves and
 * connected nodes. Plain SVG: the main colour is currentColor, the second one `--brand-accent` (emerald by default),
 * so a parent sets them with text-* and a style. For login, onboarding, empty states, the changelog and marketing
 * pages only: never inside operational pages or data tables (UI-GUIDELINES.md).
 */
import type { CSSProperties, SVGProps } from "react";

type Props = SVGProps<SVGSVGElement> & { accent?: string };

const accentOf = (accent?: string) => accent ?? "var(--brand-accent, #23b27d)";
/** The props an <svg> takes: ours (accent and the shape options) left out, hidden from screen readers. */
const base = (p: object, ...omit: string[]) => {
  const rest: Record<string, unknown> = { ...p };
  for (const k of ["accent", ...omit]) delete rest[k];
  return { "aria-hidden": true, focusable: "false", ...rest } as SVGProps<SVGSVGElement>;
};

/** An arc of a circle from `from` to `to` degrees (0 = top, clockwise), as an SVG path. */
function arc(cx: number, cy: number, r: number, from: number, to: number): string {
  const pt = (deg: number) => {
    const a = ((deg - 90) * Math.PI) / 180;
    return `${(cx + r * Math.cos(a)).toFixed(2)} ${(cy + r * Math.sin(a)).toFixed(2)}`;
  };
  const large = (to - from) % 360 > 180 ? 1 : 0;
  return `M ${pt(from)} A ${r} ${r} 0 ${large} 1 ${pt(to)}`;
}

/* The Zidran logo (the owner's files, public/brand): "zi" whose dot is the i, on a 0..134 x -41.5..100 grid. */
const ZI = "M5 0H90V9Q90 20 82 29L39 77H74C95 77 105 68 105 47V0H132V100H106V84C98 95 87 100 70 100H0V91Q0 80 8 71L51 23H5Z";
const ZI_DOT = "M103 -26a15.5 15.5 0 1 0 31 0a15.5 15.5 0 1 0 -31 0";
const DRAN: [number, string][] = [
  [147, "M78 -39H105V100H79V87C72 97 61 102 47 102C20 102 0 81 0 50C0 19 20 -2 47 -2C60 -2 71 3 78 12ZM27 50C27 67 38 78 53 78C68 78 79 67 79 50S68 22 53 22C38 22 27 33 27 50Z"],
  [270, "M0 0H26V18C32 5 43 -2 60 -1V26C39 24 27 33 27 55V100H0Z"],
  [336, "M4 15C16 4 31 -2 49 -2C77 -2 92 12 92 39V100H67V88C60 97 49 102 34 102C14 102 0 91 0 72C0 52 15 41 43 40L66 39V37C66 25 59 19 46 19C35 19 25 23 16 31ZM66 56L47 57C33 58 26 62 26 70C26 78 32 82 42 82C56 82 66 74 66 61Z"],
  [445, "M0 0H26V13C33 3 44 -2 58 -2C82 -2 96 13 96 40V100H69V45C69 30 63 22 50 22C36 22 27 32 27 48V100H0Z"],
];

/** The mark: "zi" in currentColor, in a square box so it sits centred in a tile. */
export function BrandMark(props: Props) {
  return (
    <svg viewBox="-4.5 -42 143 143" fill="currentColor" {...base(props)}>
      <path d={ZI} fillRule="evenodd" />
      <path d={ZI_DOT} />
    </svg>
  );
}

/**
 * The full "zidran" logo. `tone`: "brand" (cobalt zi, ink dran: on light backgrounds), "current" (all currentColor, for
 * white on cobalt or ink on light). Give it a height; the width follows (about 3.7 times the height).
 */
export function BrandLogo({ tone = "brand", ...props }: Props & { tone?: "brand" | "current" }) {
  const zi = tone === "brand" ? "var(--brand-cobalt, #245BFF)" : "currentColor";
  const rest = tone === "brand" ? "var(--brand-ink, #0B1531)" : "currentColor";
  return (
    <svg viewBox="0 -42 541 145" role="img" aria-label="Zidran" {...base(props, "tone")} aria-hidden={undefined}>
      <path d={ZI} fill={zi} fillRule="evenodd" />
      <path d={ZI_DOT} fill={zi} />
      {DRAN.map(([x, d]) => (
        <path key={x} d={d} transform={`translate(${x} 0)`} fill={rest} fillRule="evenodd" />
      ))}
    </svg>
  );
}

/** The brand pattern: rows of "zi" marks, offset every other row, in currentColor (on cobalt: a lighter cobalt). `scale`: 1 for a tall panel, about a third for a low band. */
export function ZiPattern({ scale = 1, ...props }: Props & { scale?: number }) {
  const id = `zi-pattern-${String(scale).replace(".", "_")}`;
  return (
    <svg width="100%" height="100%" fill="currentColor" {...base(props)}>
      <defs>
        <pattern id={id} width="160" height="316" patternUnits="userSpaceOnUse" patternTransform={scale === 1 ? undefined : `scale(${scale})`}>
          <g transform="translate(0 50)">
            <path d={ZI} fillRule="evenodd" />
            <path d={ZI_DOT} />
          </g>
          <g transform="translate(80 208)">
            <path d={ZI} fillRule="evenodd" />
            <path d={ZI_DOT} />
          </g>
          <g transform="translate(-80 208)">
            <path d={ZI} fillRule="evenodd" />
            <path d={ZI_DOT} />
          </g>
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#${id})`} />
    </svg>
  );
}

/** Concentric partial rings, each a little more open: the hero shape of the login panel. */
export function ArcRings(props: Props & { rings?: number }) {
  const n = props.rings ?? 5;
  return (
    <svg viewBox="0 0 400 400" fill="none" {...base(props, "rings")}>
      {Array.from({ length: n }, (_, i) => {
        const r = 60 + i * 34;
        const from = 200 + i * 18;
        const to = from + 210 - i * 22;
        return <path key={i} d={arc(200, 200, r, from, to)} stroke={i === 1 ? accentOf(props.accent) : "currentColor"} strokeOpacity={i === 1 ? 1 : 0.55 - i * 0.07} strokeWidth={i === 1 ? 10 : 2} strokeLinecap="round" />;
      })}
      <circle cx={200} cy={200} r={22} fill="currentColor" fillOpacity={0.12} />
      <circle cx={200} cy={200} r={8} fill={accentOf(props.accent)} />
    </svg>
  );
}

/** One partial ring as a progress-like accent (empty states, onboarding steps). `value` 0 to 1. */
export function PartialRing({ value = 0.72, ...props }: Props & { value?: number }) {
  const v = Math.max(0.02, Math.min(0.98, value));
  return (
    <svg viewBox="0 0 48 48" fill="none" {...base(props)}>
      <circle cx={24} cy={24} r={18} stroke="currentColor" strokeOpacity={0.15} strokeWidth={5} />
      <path d={arc(24, 24, 18, 0, v * 360)} stroke={accentOf(props.accent)} strokeWidth={5} strokeLinecap="round" />
    </svg>
  );
}

/** Connected nodes: the "everything works together" picture (integrations, onboarding). */
export function NodeNetwork(props: Props) {
  const nodes: [number, number, number][] = [
    [60, 70, 7], [160, 40, 5], [250, 90, 9], [330, 50, 5], [110, 160, 5], [210, 180, 12], [320, 170, 6], [70, 250, 6], [170, 270, 5], [280, 260, 8], [350, 300, 5],
  ];
  const links: [number, number][] = [[0, 1], [1, 2], [2, 3], [0, 4], [4, 5], [2, 5], [5, 6], [3, 6], [4, 7], [5, 8], [5, 9], [6, 9], [9, 10], [7, 8]];
  return (
    <svg viewBox="0 0 400 330" fill="none" {...base(props)}>
      {links.map(([a, b]) => (
        <line key={`${a}-${b}`} x1={nodes[a][0]} y1={nodes[a][1]} x2={nodes[b][0]} y2={nodes[b][1]} stroke="currentColor" strokeOpacity={0.3} strokeWidth={1.5} />
      ))}
      {nodes.map(([x, y, r], i) => (
        <circle key={i} cx={x} cy={y} r={r} fill={i === 5 || i === 2 ? accentOf(props.accent) : "currentColor"} fillOpacity={i === 5 || i === 2 ? 1 : 0.7} />
      ))}
    </svg>
  );
}

/** Modular blocks on a grid, a few filled: structure and modules (the apps). */
export function BlockGrid(props: Props & { cols?: number; rows?: number }) {
  const cols = props.cols ?? 6;
  const rows = props.rows ?? 4;
  const filled = new Set([1, 4, 8, 9, 15, 20, 22]);
  const accent = new Set([9, 20]);
  return (
    <svg viewBox={`0 0 ${cols * 40} ${rows * 40}`} fill="none" {...base(props, "cols", "rows")}>
      {Array.from({ length: cols * rows }, (_, i) => {
        const x = (i % cols) * 40 + 4;
        const y = Math.floor(i / cols) * 40 + 4;
        return accent.has(i) ? (
          <rect key={i} x={x} y={y} width={32} height={32} rx={6} fill={accentOf(props.accent)} />
        ) : filled.has(i) ? (
          <rect key={i} x={x} y={y} width={32} height={32} rx={6} fill="currentColor" fillOpacity={0.55} />
        ) : (
          <rect key={i} x={x + 0.75} y={y + 0.75} width={30.5} height={30.5} rx={6} stroke="currentColor" strokeOpacity={0.22} strokeWidth={1.5} />
        );
      })}
    </svg>
  );
}

/** Layered curves rising to the right: growth (reports, upgrade and trial pages). */
export function GrowthCurves(props: Props) {
  return (
    <svg viewBox="0 0 400 200" fill="none" preserveAspectRatio="none" {...base(props)}>
      <path d="M0 180 C 90 175, 150 150, 220 120 S 340 50, 400 30 L 400 200 L 0 200 Z" fill="currentColor" fillOpacity={0.08} />
      <path d="M0 190 C 110 185, 170 165, 240 140 S 350 80, 400 62 L 400 200 L 0 200 Z" fill="currentColor" fillOpacity={0.12} />
      <path d="M0 180 C 90 175, 150 150, 220 120 S 340 50, 400 30" stroke={accentOf(props.accent)} strokeWidth={3} strokeLinecap="round" />
      <circle cx={392} cy={33} r={6} fill={accentOf(props.accent)} />
    </svg>
  );
}

/** A quiet field of repeating dots behind a panel. */
export function DotPattern({ gap = 18, ...props }: Props & { gap?: number }) {
  const id = `dots-${gap}`;
  return (
    <svg width="100%" height="100%" {...base(props)}>
      <defs>
        <pattern id={id} width={gap} height={gap} patternUnits="userSpaceOnUse">
          <circle cx={2} cy={2} r={1.2} fill="currentColor" fillOpacity={0.35} />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#${id})`} />
    </svg>
  );
}

/** Sets the accent for the graphics inside (e.g. a lighter emerald on the dark indigo panel). */
export const accentStyle = (accent: string) => ({ "--brand-accent": accent }) as CSSProperties;
