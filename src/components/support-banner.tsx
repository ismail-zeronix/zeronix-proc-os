import { FrameStrip } from "@/components/frame/strip";

/**
 * Shown on every page while a platform admin is on a support visit (platform console "Enter"): who, whether it is read
 * only, and the way out. It stays on top of everything, so a support visit can never be mistaken for a normal sign-in.
 */
export function SupportBanner({ adminName, orgName, readOnly }: { adminName: string; orgName: string; readOnly: boolean }) {
  return (
    <FrameStrip tone="danger">
      <span className="truncate">
        Support view of {orgName} by {adminName}: {readOnly ? "read only" : "changes are ON and recorded"}
      </span>
      {/* a plain link: the exit route clears the visit cookie and goes back to the console */}
      <a href="/platform/exit" className="shrink-0 rounded bg-white/20 px-2 py-0.5 hover:bg-white/30">
        Exit
      </a>
    </FrameStrip>
  );
}
