/**
 * One thin line above the frame, on every page and always in sight: a support visit, a trial that ends. `--frame-top` (on
 * the root element, because side panels are drawn outside the frame) keeps the menu, the bar and the panels below it.
 */
export function FrameStrip({ tone, children }: { tone: "danger" | "warning"; children: React.ReactNode }) {
  return (
    <>
      <style>{":root{--frame-top:2rem}"}</style>
      <div role="status" className={`sticky top-0 z-[60] flex h-8 items-center justify-center gap-3 overflow-hidden px-3 text-xs font-medium whitespace-nowrap ${tone === "danger" ? "bg-danger text-white" : "bg-warning-subtle text-warning-fg"}`}>
        {children}
      </div>
    </>
  );
}
