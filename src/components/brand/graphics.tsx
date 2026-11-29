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

/** The mark: a three-quarter ring with an emerald segment closing it and a node at the centre. */
export function BrandMark(props: Props) {
  return (
    <svg viewBox="0 0 32 32" fill="none" {...base(props)}>
      <path d={arc(16, 16, 11, 58, 274)} stroke="currentColor" strokeWidth={4.5} strokeLinecap="round" />
      <path d={arc(16, 16, 11, 304, 388)} stroke={accentOf(props.accent)} strokeWidth={4.5} strokeLinecap="round" />
      <circle cx={16} cy={16} r={3.2} fill={accentOf(props.accent)} />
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
