/**
 * Moving decoration over a campaign's top banner: falling snow (Christmas) or twinkling sparkles. Plain CSS (globals.css
 * cp-*), drawn on the server with fixed positions so the page needs no script for it; it sits behind nothing clickable
 * and stands still (not hidden) for visitors who ask for less motion.
 */

/** The same "random" numbers on the server and in the browser. */
function seeded(n: number) {
  let s = n * 9301 + 49297;
  return () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
}

export function Snow({ count = 42 }: { count?: number }) {
  const r = seeded(7);
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 z-[1] overflow-hidden">
      {Array.from({ length: count }, (_, i) => {
        const size = 3 + r() * 6;
        const fall = 7 + r() * 9;
        const y = r() * 92;
        return (
          <span
            key={i}
            // every other flake only from sm up: fewer on a small phone screen
            className={`cp-flake${i % 2 ? " max-sm:hidden" : ""}`}
            style={{ left: `${(r() * 100).toFixed(2)}%`, width: `${size.toFixed(1)}px`, animationDuration: `${fall.toFixed(1)}s`, animationDelay: `-${(r() * fall).toFixed(1)}s`, ...({ opacity: 0.55 + r() * 0.4, "--cp-y": `${y.toFixed(1)}%` } as React.CSSProperties) }}
          >
            <i style={{ animationDuration: `${(2.5 + r() * 3).toFixed(1)}s` }} />
          </span>
        );
      })}
    </div>
  );
}

export function Sparkles({ count = 26 }: { count?: number }) {
  const r = seeded(11);
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 z-[1] overflow-hidden">
      {Array.from({ length: count }, (_, i) => (
        <span
          key={i}
          className="cp-sparkle"
          style={{ left: `${(r() * 100).toFixed(2)}%`, top: `${(r() * 100).toFixed(2)}%`, width: `${(4 + r() * 6).toFixed(1)}px`, animationDuration: `${(2 + r() * 3).toFixed(1)}s`, animationDelay: `-${(r() * 4).toFixed(1)}s` }}
        />
      ))}
    </div>
  );
}
