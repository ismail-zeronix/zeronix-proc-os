"use client";

import { useEffect, useSyncExternalStore } from "react";
import { CHANGELOG_SEEN_KEY, LATEST_RELEASE } from "@/lib/changelog-version";

const SEEN_EVENT = "zx-changelog-seen";

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(SEEN_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(SEEN_EVENT, onChange);
  };
}

function unseenNow(): boolean {
  try {
    return localStorage.getItem(CHANGELOG_SEEN_KEY) !== LATEST_RELEASE;
  } catch {
    return false;
  }
}

/** True while this browser has not opened "What's new" since the latest release. False on the server, so nothing jumps. */
export function useChangelogUnseen(): boolean {
  return useSyncExternalStore(subscribe, unseenNow, () => false);
}

/** On /changelog: remember that the latest release has been seen, which clears the dot in the header. */
export function MarkChangelogSeen() {
  useEffect(() => {
    try {
      localStorage.setItem(CHANGELOG_SEEN_KEY, LATEST_RELEASE);
    } catch {
      return;
    }
    window.dispatchEvent(new Event(SEEN_EVENT));
  }, []);
  return null;
}

/** The small dot beside "What's new" (and on the avatar) while there is a release this browser has not seen. */
export function ChangelogDot({ className = "" }: { className?: string }) {
  const unseen = useChangelogUnseen();
  if (!unseen) return null;
  return <span aria-label="New updates" className={`size-2 shrink-0 rounded-full bg-primary-solid ${className}`} />;
}
