/**
 * The newest release in the changelog (lib/changelog.ts). Kept in its own tiny file so the header, a client component,
 * can show the "What's new" dot without the whole changelog in the browser bundle. tests/changelog.test.ts checks it
 * matches the first release.
 */
export const LATEST_RELEASE = "2026.48";

/** Where the browser remembers the last release a person opened /changelog for. */
export const CHANGELOG_SEEN_KEY = "zx-changelog-seen";
