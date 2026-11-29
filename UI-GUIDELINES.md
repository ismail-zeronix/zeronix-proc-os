# UI guidelines

How screens in the Zeronix portal are built. They come from the owner's review of the Sales app (October 2026) and apply to **every** app. All apps follow them since the October 2026 UI pass.

## 1. Use the space for the work

- **No big page headers.** No 3-line title + description + chip row + search box above the content. One compact toolbar row (about 36 px) holds the view toggle, a scope toggle, tabs and a short summary. The page title lives in the sidebar and the browser tab.
- **List first, board second.** A list is the default view. Switch views with an **icon toggle** (list icon, kanban icon), never with text buttons.
- **Prefer tabs, icon buttons, toggles and popovers to stacked cards.** If a page has more than two cards in a column, put them behind tabs. Secondary forms go into a tab, a dialog or a popover.
- **Add with "+", not with a big button.** A "+" icon on the column header or toolbar opens a dialog; the dialog is the same compact form as the full page. The global search is Ctrl K, so list pages do not carry their own search box unless the list is long.
- **Dense rows.** Tables use `py-1.5` rows with the title and a muted second line in one cell. On phones a table becomes a list of small cards (never sideways scrolling).
- **Content scrolls inside its panel** (a board column, a timeline), so the page does not grow past the screen.

## 2. Shell

- **One shell for every app with a sidebar:** `components/app-shell.tsx` (used by Sales, Procurement and Admin). New apps use it too.
- **Page top:** `components/page-toolbar.tsx` (small title, muted summary, controls on the right). Detail pages: back arrow, avatar or icon, title, badges on one row.
- **Tabs that survive a reload:** `components/url-tabs.tsx` keeps the open tab in `?tab=`.

- **Sidebar starts collapsed** to icons; the existing trigger expands it and the choice is remembered (`sidebar_state` cookie).
- **No "All apps" row** in the sidebar: the header Apps switcher does that.
- **First sidebar item is an Overview dashboard** for the app.

## 3. People

- **Always show people as avatars** (`components/user-avatar.tsx`, initials avatars by DiceBear with a palette that keeps white text readable). More than one person is shown as an **overlapping stack**, main owner on top, `+N` after three. The tooltip lists everybody.
- **Assigning is a popover on the avatars** (`assign-popover.tsx`) that saves on click. Forms use the avatar picker (`avatar-picker.tsx`). A person can only be assigned to something they are allowed to open.

## 4. Tables and filters

- **One table, not many cards.** When a page lists groups of rows (Compare: products with their supplier offers) use one table with one sticky header and a heading row per group; the table scrolls inside its panel.
- **Lists with pages and bulk actions** use `components/data-table.tsx` inside a `LIST_PAGE` root (`components/list-page.ts`): tick boxes, a bar stuck to the bottom with the selection's actions on the left and the `Pager` (`components/pager.tsx`, 50 a page, loaded with SQL `limit/offset`) on the right. Bulk actions run the single-record action per row so its checks still apply. Boards never load every card: columns load a first batch and a "Show more".
- **Filters:** the search box and the two or three things used most stay on the toolbar; everything else lives in a **Filters** popover with a count badge, and active filters show as removable chips. Yes/no filters are small on/off pills.
- **Detail pages:** a one-row header (back arrow, title, badges, icon buttons), a slim stat strip (`components/stat-strip.tsx`), then tabs for the lists and forms.

## 5. Charts and numbers

- **Recharts** for charts (`components/charts/`), following the `dataviz` skill: one axis, thin marks, hairline solid grid, legend for two or more series, selective labels, tooltip lists every series, `--series-N` colour tokens (light and dark), a chart / table switch on every chart.
- **KPI tiles** (`components/kpi-tile.tsx`): label, number, change against the previous period (arrow, sign and percentage, never colour alone), optional trend line. One hero number per view.
- Single-measure bars use one colour. Do not colour bars by value.
- **Attendance** (`components/attendance/`): one look everywhere from `status-cell.tsx`. Filled square = at work (present green, late amber), outlined + tint = away (absent red, medical blue, other magenta), grey = day off. The fill/outline split is the second cue next to colour; the colours are `--att-*` tokens checked with the dataviz validator.

## 6. Colour, type and the two looks

The same code wears two looks: Zeronix's own install (`src/app/globals.css`) and the SaaS product (`src/app/theme-saas.css`, on when `MULTI_TENANT=true`: `lib/edition.ts` `saasLook()` puts `data-theme="saas"` on `<html>`). Screens never pick a look; they use **tokens**, and each look gives the tokens their values. The SaaS look is browsable at `/design-system` (admins), with screen previews.

- **Tokens only, no fixed palette colours.** Write `text-success-fg`, `bg-warning-subtle`, `text-muted-foreground`, `bg-primary-solid`, never `text-emerald-700 dark:text-emerald-400` or `bg-[#…]`. Tokens carry their dark-mode value, so there are no `dark:` colour pairs. `npm run check:colors` fails on fixed palette classes outside the allowed places (paper documents, Zeronix-only apps, a short list in the script).
- **Status colours mean status, in every app and for every company:** success, warning, danger, info, pending, ai (AI and automation), analytics, neutral (draft, closed). Each has `solid` (dots, bars, fills: `bg-success`), `subtle` (tinted background: `bg-success-subtle`) and `fg` (text and icons: `text-success-fg`). Badges: `<Badge variant="success">` and friends. Banners: `<Alert tone="warning">` (`components/ui/alert.tsx`). The word always says the status too.
- **Text-safe shades.** Bright brand colours fail as text on white (emerald `#23B27D` is 2.7:1). Text and icons use the `-fg` shades; the bright ones are for fills, bars, dots and charts. `tests/theme-contrast.test.ts` checks every text and background pair of the SaaS look against WCAG AA (4.5:1 text, 3:1 icons and focus rings); run it after changing a value.
- **Main action vs. brand accent.** A filled main button or chip uses `bg-primary-solid text-primary-solid-foreground` (vivid indigo with white text in both modes). `text-primary` is for links, rings and accents (a light indigo on the dark page). On Zeronix both are the same blue.
- **Surfaces, lowest to highest:** `background` (page) < `surface-sunken` (table headers, wells) < `card` < `popover` (menus, dialogs). Dark mode separates them by getting lighter, never by tinting them purple. `selected` is the selected-row colour.
- **App colours** come from `--app-<key>` and `--app-<key>-tint` (`lib/apps.ts`); show an app's icon with `<AppIcon>` (`components/app-icon.tsx`), never a hand-made tile.
- **Colour families** (SaaS brand, 50 to 950, Tailwind names): royal (indigo), jade (emerald), lagoon (deep teal), ocean, coral, saffron, iris, aqua, plus slate. They feed the themes, charts and illustrations; screens use the semantic tokens.
- **Type.** The app UI is Inter (SaaS) or Geist (Zeronix) at the compact sizes of section 1; money and counts in tables are tabular figures. Plus Jakarta Sans (`.brand-heading`) only for brand headings: sign-in and other signed-out pages, onboarding, the changelog.
- **Brand graphics** (`components/brand/graphics.tsx`: arcs and rings, node networks, modular blocks, growth curves, dot fields, the mark) belong on signed-out pages, onboarding, empty states (`components/empty-state.tsx`), the changelog and marketing. Never inside data screens or tables.
- **Shape and depth.** 4 px spacing grid. Corners 6 to 12 px (the SaaS scale stops at 12). Borders first; one soft shadow only for things above the page (menus, dialogs, the main button).
- **The product's name** comes from `lib/product.ts` (`PRODUCT`), read on the server; a client component gets it as a prop. Icons and the installed app's colours come from `lib/pwa.ts` per install.

## 7. Phones and the installed app

The portal installs as an app (Zeronix OS) on phones and desktops: `src/app/manifest.ts`, the service worker at `src/app/sw.js/route.ts`, the icons from `scripts/make-app-icons.mjs` and `components/pwa/`.

- **Below `md` (768 px) the bottom bar** (`components/mobile-nav.tsx`: Home, Chat, Tasks, Alerts, Menu) replaces the sidebar drawer, the apps switcher and the round chat button. The Menu sheet (`components/mobile-menu.tsx`) lists the current app's pages from `lib/app-nav.ts`, so a new sidebar page shows up there by itself.
- **Nothing pinned to the bottom of the screen without the bar's height.** Use `bottom-(--mobile-nav-h)` for sticky or fixed bars, and subtract `var(--mobile-nav-h)` from any `100svh` height (`max-h-[calc(100svh-var(--mobile-nav-h)-8rem)]`). The variable is 0 on desktop, so desktop is unchanged. The header is `var(--header-h)` tall.
- **Safe areas:** the installed iPhone app draws under the status bar, so anything fixed to the very top or bottom pads itself with `env(safe-area-inset-top)` / `env(safe-area-inset-bottom)` (the header and bottom bar already do).
- **Form controls are 16 px on phones**; smaller text makes iPhone zoom in on focus. A global rule in `globals.css` enforces it for every input, select, textarea and rich-text editor below `md` (even over `text-sm`/`text-xs`); write new controls as `text-base md:text-sm` anyway. Pinch zoom stays on (never `maximum-scale` or `user-scalable=no`).
- **List tables become cards on phones** with `<Table cards>` (or `<PhoneCards>` around a plain `<table>`): the first named column is the card title, the other columns show as "label value" lines with labels taken from the header, and unnamed columns (tick boxes, action buttons) sit on the title line. `DataTable` does it by itself unless a row gives its own `card`. Editing grids, matrices and documents are not cards.
- **Paper documents on phones** (quote, invoice) are wrapped in `FitWidth` (`components/fit-width.tsx`): laid out at A4 width and scaled down like a PDF preview.
- **Dialogs scroll** (the base `DialogContent` has a max height); keep long forms in one.
- **Touch targets** on phone-only controls are at least 44 px (`min-h-11`, `size-10`/`size-11`).
- **No business data in the browser cache.** The service worker only caches build files, icons and the offline page. Never add API routes, pages or PDFs to it.

## 8. Checks before shipping a screen

1. Does it fit a laptop screen without scrolling the page?
2. Is any text bigger or heavier than it needs to be? Is any card only there to hold a heading?
3. Phone width (390 px): no sideways scroll, one pane at a time. Tablet (1024 px) with the sidebar open: no sideways scroll.
4. Dark mode, in both looks (the SaaS look: `/design-system` and an install with `MULTI_TENANT=true`). `npm run check:colors` passes.
5. Keyboard and screen reader: icon buttons have `aria-label` and `title`; the state of toggles is exposed.
6. Look at it. Headless Edge with `puppeteer-core` can screenshot every page (install with `npm install --no-save puppeteer-core`).
