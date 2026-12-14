# EventHub — Rebrand & Structural Redesign
## Stage 1: Codebase Audit, Design Analysis and Implementation Blueprint

**Status:** Audit complete; product decisions locked (§13.1). No application source code has been changed.
**Target:** `F:\Eventhub\webapp` (React 18 + TypeScript + Vite + Tailwind 3 + Dexie).
**Date:** 12 December 2026.
**Scope:** All 53 route patterns, 50 screen modules, 19 shared component modules, the theme/token layer, app shell, navigation, overlays and form/card primitives.

---

## 0. Reference screenshots

The brief referenced two screenshots, neither of which was attached in the session. Both were located on disk and confirmed by the product owner: a third-party events homepage (benchmark) and EventHub's own current landing page (baseline). They are measured and applied in §0.1.

The visual direction below uses them as a **benchmark, not a template**: professional composition, disciplined widths, a violet-forward brand identity, structured card grids, restrained decoration, clear hierarchy. The concrete numbers (container widths, radii, spacing, palette) are an EventHub-native system, not a copy of the reference interface.

### 0.1 Reference calibration

| Reference | File | What it is |
|---|---|---|
| #1 | `Screenshot 2026-12-12 130238.png` (1918×842) | Ticketmaster-style events homepage: photographic hero, circular category rail, square destination cards, deep-violet footer |
| #2 | `Screenshot 2026-12-12 105608.png` (1912×838) | EventHub's **current** landing page — the baseline being redesigned |

**Method.** Reference #1 was captured at ~20% browser zoom (its container measures 318 device px and is known to be 1600 CSS px, giving a scale of 5.03). All numbers below are divided/multiplied by that scale, then rounded. Reference #2 was measured at 100%, so its values are direct.

| Measurement | Reference #1 (scaled) | Reference #2 (EventHub today) | Calibrated target |
|---|---|---|---|
| Content container | 1600px | 1680px shell | **`page` 1600** |
| Header height | 75px | 84px | **76px** |
| Landing hero | 493px tall at 1600 → **3.24:1** | 545px at 1912 → 3.47:1 | **3.24:1**, i.e. ~496px at 1600 |
| Destination/category tiles | **1:1 square media**, label below | 52px icon cards | **1:1** category tiles; event cards stay 16:9 |
| Card rail | 4 full cards + a peeking 5th, fixed ~320px cards, ~32px gaps | 4-up grid, 12px gaps, no peek | Rails fixed 320 + peek; **grids** 4-up 24px |
| Footer ground | `#1E0A3C` deep violet | near-black `bg-textprimary` | **`violetDeep` `#2A1454`** (same idea, not the same hex) |
| Section header | 20px heading, right-aligned "See all" on one baseline | 13px caption, inconsistent link | **22px H2 + right link**, one baseline |

**Two corrections to my earlier read of reference #1:** the destination cards are **square, not portrait 3:4**, and the hero is **3.24:1, not ~4:1**. At 1600px, 4:1 would be a 400px band, which cannot hold EventHub's search field + category chips + two CTAs (that stack needs ≈470px). The plan therefore uses **3.24:1 (≈496px)** and keeps the hero content intact; a strict 400px band is only possible if the category chips move below the hero.

**What this changed:** `page` 1440→1600, `wide` 1320→1440, `content` 1160→1200, header 68→76, landing hero now specified as 3.24:1, category tiles 1:1. Everything else in the blueprint stands.

---

## 1. Executive summary

EventHub is functionally complete and visually coherent enough to rebrand rather than rebuild. The problems are **system-level**, not isolated page defects. Five root causes explain almost every visual symptom:

1. **There is no content-width system.**
   The shell is `max-width: 1680px` (`src/theme/global.css:55-62`) and most screens add no inner column. Booking rows, settings forms, admin lists and organizer details therefore stretch to ~1616px on a 1920px display, while a few screens cap themselves at 720–900px. The product has at least five unofficial page widths.

2. **Radius and elevation are fragmented.**
   `rounded-lg` is redefined to **24px** (`src/theme/tokens.ts:154`), `rounded-base` is 16px, `rounded-[20px]` is used 11 times, `rounded-[24px]` twice, and `Button size="md"` has **no radius at all** (`src/components/ui/Button.tsx:17`). 102 elements declare `shadow-card`, but some screens use shadowed cards beside border-only cards; several use `hover:shadow-card` on an element that already has `shadow-card` (a no-op hover).

3. **The background strategy is inverted.**
   `PageBackdrop` paints a dark violet photographic overlay at up to 88% opacity on data-heavy pages (`src/components/ui/PageBackdrop.tsx:88-95`). Only `PageHeader`'s H1 receives a light-on-dark override (`src/layouts/PageHeader.tsx:42`; `src/theme/global.css:65-77`). As a result, hub section headings such as “Your tickets”, “Getting started” and “Community” render **dark text on a dark violet background**. This was reproduced live at 800px: “Happening this week” on `/` is effectively unreadable.

4. **Shared primitives have forked.**
   There are four section-header implementations, three status-chip implementations, two stat-card languages, two follow buttons, two empty states, five copies of the brand mark, and three loading-row designs. Each fork widens every time a screen is touched.

5. **Desktop layouts are still mobile layouts.**
   Checkout cards stay 900px wide around a 196px QR code; settings inputs reach 1560px; organizer detail renders a 9:1 hero strip; admin report action buttons become 800px wide; three-column profile mosaics become 536×402 tiles with 3px gutters.

**The fix is a design system, not a homepage pass.** The proposed direction keeps Plus Jakarta Sans, Iconsax, the cobalt-to-violet brand lineage, the card-based language and the existing information architecture. It replaces the *ground*, *width*, *radius*, *elevation* and *rhythm* rules, then applies them through shared primitives.

---

## 2. Application inventory

| Module | Screens / routes | Layout | Current visual signature |
|---|---|---|---|
| Public | `/`, `/landing`, `/explore`, `/event/:id`, `/u/:uid`, `/u/:uid/followers`, `/u/:uid/following`, `/help`, `/help/:slug` | default | Rich photo/violet backdrop, full-bleed grids |
| Auth | `/login`, `/signup` | focused (no shell) | Centered 440px glass card on dark photo |
| Home / social | `/home`, `/profile`, `/notifications`, `/chats`, `/chats/:chatId` | default / bare | Post feed, rails, list cards |
| Tickets | `/tickets`, `/bookings`, `/saved`, `/booking/:id`, `/event/:id/pay/:id`, `/event/:id/register`, `/event/:id/photos`, `/event/:id/rate` | default / focused | Hub tiles, wide booking rows, 900px checkout |
| Host / organizer | `/host`, `/organizer/events`, `/organizer/events/new`, `/organizer/events/:id`, `…/edit`, `…/analytics`, `…/discounts`, `…/refunds`, `…/boost`, `…/guests`, `…/invite`, `…/scan`, `/organizer/payouts` | default / focused / bare | `OrgKit` cards, mostly single column |
| Community | `/community` | default | Four hub tiles |
| Account / settings | `/settings`, `/settings/account`, `/settings/security`, `/settings/notifications`, `/settings/blocked`, `/settings/payment-methods` | default | 24px `SectionCard`s on a wide canvas |
| Admin | `/admin`, `/admin/overview`, `/admin/events`, `/admin/events/:id/review`, `/admin/users`, `/admin/reports`, `/admin/settings` | default | Stat tiles, card lists, one table |
| Help | `/help`, `/help/:slug` | default | Hub groups, 720px article column |
| Utility | `*` not found | default | Shared empty state |

**Reusable primitives audited:** `AppShell`, `PageHeader`, `Footer`, `PageBackdrop`, `TopNav`, `NavMenu`, `NavDrawer`, `MobileChrome`, `ListDropdown`, `SearchOverlay`, `Button`, `IconButton`, `Form` (Field/Input/Select/Textarea/SearchField/Segmented/Tabs/Toggle), `cards` (EventFeedCard/EventCard/EventGridTile), `Display` (Avatar/StatusTag/PriceTag/SectionHeader/Skeleton/EmptyState/Progress/Chip), `Overlay` (Sheet/ConfirmDialog), `hub`, `OrgKit`, `settingsKit`, `SocialProfile`, `SuggestedUsers`, `PostFrame`, `Composer`, `CommentsPanel`.

---

## 3. Design architecture audit

### 3.1 Theme tokens — `src/theme/tokens.ts`

| Observation | Detail | Impact |
|---|---|---|
| Brand palette | primary cobalt `#2B5FFF`, accent neon pink `#FF2E93`, background `#FAFAFA` | Violet exists only as a derived accent (`deepViolet = blend(accent, primary, .55)`), never as the page identity |
| Background tint | `backgroundTinted = blend(primary, surface, .06)` ≈ pale blue `#F2F5FF` | Tinted surfaces read blue, not violet |
| Radius scale | `sm 8 / md 12 / base 16 / lg 24 / pill 100` | `lg` is unusually large and is the default card radius on attendee/settings screens |
| Spacing scale | `xs 4 / sm 8 / md 12 / lg 16 / xl 24 / xxl 32` | Sound, but not enforced; 10/14/20/28/40 are common |
| Type scale | display 28/800, title 20/700, subtitle 16/700, body 14/500 | Slightly compressed for desktop; hero only reaches 38px |
| Shadows | cobalt-tinted `rgba(43,95,255,.07)` / `.14` | Coloured shadows date the UI; they should be neutral violet-ink shadows |
| Reserved accent uses | documented list of 7 | Good discipline; keep the concept, adjust the hue for text contrast |
| Tailwind colours | exported as a flat map and spread into `theme.colors` | Replaces Tailwind’s default palette entirely. Safe only because the project consistently uses named tokens |

**Critical token-level gotcha:** because Tailwind’s `borderRadius` is *extended*, `rounded-sm/md/lg` are remapped (`lg` = 24px), but `rounded-xl` is **not** remapped and silently resolves to Tailwind’s 12px. `rounded-2xl` resolves to 16px. The codebase uses both, so visually identical classes produce different radii.

### 3.2 CSS variables and global CSS — `src/theme/cssVars.ts`, `src/theme/global.css`

- `applyCssVariables()` is a clean single bridge from tokens to CSS. Keep it.
- `global.css` sets `.page-container` to **1680px** with gutters 16/24/32. This is the single largest layout decision in the app and the origin of most width defects.
- `body` uses `#FAFAFA`; the shell uses `bg-transparent`; the actual ground is painted by `PageBackdrop`.
- Only `.on-backdrop-title` / `.on-backdrop-muted` adapt text to the rich backdrop. No shared content surface exists.
- `TILE_GRADIENT` (`cssVars.ts:4`) is the cobalt→violet gradient used by brand marks and featured tiles. It is a good brand asset; keep it, restrict it to brand/featured contexts.

### 3.3 Tailwind configuration — `tailwind.config.ts`

| Area | Finding |
|---|---|
| Colours | Default palette replaced by EventHub tokens; good discipline but no `ink`, `canvas`, `surface-raised` semantic names |
| Radius | `sm/md/base/lg/pill`; `xl/2xl` leak through as 12/16px |
| Shadows | `card`, `popover`, `dark`; no `resting` or `hover` distinction |
| Gradients | `explore-gradient`, `profile-duotone`, `profile-wash`, `feed-scrim`, `tinted-page` — several contain hard-coded `rgba(43,95,255,…)` instead of reading the primary token |
| Screens | `tablet 768`, `desktop 1024`, `nav 1100`, `compactCreate 1180`, `wide 1280`, `ultrawide 1536` — plus Tailwind’s default `sm 640`, used inconsistently |
| Fonts | Plus Jakarta Sans only; correct |

**Architectural risk:** changing `--eh-primary` will **not** update the gradients in `tailwind.config.ts:56-60` or the inline gradients in `PageBackdrop.tsx:49-53`, `LandingScreen.tsx:130-137`, and `AuthLayout`/brand marks. These must be tokenised in Stage 2.

### 3.4 App shell and layouts — `src/layouts/AppShell.tsx`

| Layout | Behaviour | Visual problem |
|---|---|---|
| `default` | TopNav + CompactTopBar + `main.page-container` + PageHeader + Outlet + Footer + BottomTabs | 1680px canvas, no inner content width, dark backdrop under dark text |
| `focused` | 56px back header + centered `max-w-[900px]` | 900px is used for both forms and checkout; QR/ticket cards float in huge empty space; no masthead or brand field |
| `bare` | 56px back header + `max-w-[900px]` + `overflow-hidden` | QR scanner content can be clipped on short viewports (`AppShell.tsx:72,92`) |

`PageHeader` is nested inside the same 1680px shell. `Footer` is capped at **1280px** (`Footer.tsx:46`). So navigation (1680), page header (1680), content (varies), and footer (1280) have **four different alignment axes**.

### 3.5 Background layer — `src/components/ui/PageBackdrop.tsx`

- Fixed photo + two radial gradients + a `linear-gradient(160deg, rgba(43,95,255,.78), rgba(27,0,85,.88))` overlay.
- `routeMeta.backdropFor()` gives `rich` to `/`, `/explore`, `/tickets`, `/host`, `/community`, `/help`; `soft` to every other default route; `none` to focused routes.
- The `soft` mode is a 92%-opaque background wash over the same photo. It produces a lavender-grey haze but no clear surface hierarchy.
- The `rich` mode is the source of the dark-on-dark heading bug and makes white cards feel pasted onto a poster.
- The photo asset is 63KB at 1920 and adds a large paint surface on every page. It is beautiful on a hero, not on an admin dashboard.

### 3.6 Shared component duplication matrix

| Concept | Implementations | Consequence |
|---|---|---|
| Brand mark | `AppShell.tsx:26`, `TopNav.tsx:41`, `MobileChrome.tsx:17`, `Footer.tsx:15`, `AuthLayout.tsx:10` | Five copies; any logo change is a five-file edit |
| Section header | `Display.tsx:261` (20px), `OrgKit.tsx:84` (16px), `settingsKit.tsx:10` (13px muted), `RegistrationScreen.tsx:86` (uppercase 13px) | Four heading scales for one role |
| Status chip | `Display.tsx:163` (`StatusTag`, pill), `RefundRequestsScreen.tsx:29` (rounded-md), `AdminReportsScreen.tsx:136` (pill + uppercase) | Same status looks different across modules |
| Stat card | `OrgKit.tsx:101` (bordered, centred), `SocialProfile.tsx:42` (flat tint), inline admin tiles | Two visual languages |
| Follow control | `SocialProfile.tsx:108` (44px `rounded-base`), `SocialProfile.tsx:151` (32px `rounded-md`) | Two controls for the same intent |
| Empty state | `Display.tsx:309`, `NotificationsScreen.tsx:103` | Two illustrations/scales |
| Loading rows | `ChatListScreen.tsx:157`, `NotificationsScreen.tsx:75`, `FollowListScreen.tsx:20` | Three skeleton shapes |
| Intro/feature card | `AccountHub.tsx:75`, `HelpHub.tsx:16`, `TicketsHub.tsx:50` | Three paddings/radius for one pattern |
| Section card | `settingsKit.tsx:23` (24px), `OrgKit.tsx:66` (16px), hand-rolled cards | No single card primitive |
| Primary button bypass | `EventPickerSheet.tsx:78`, `BookingsScreen.tsx:133`, `MyEventsScreen.tsx:176/244`, `HelpArticleScreen.tsx:22`, `ChatListScreen.tsx:186` | Heights 36/44/48 and radii 12/16/none |

### 3.7 Responsive breakpoints in use

| Breakpoint | Width | Used for |
|---|---|---|
| default | 0 | phone |
| `sm` | 640 | organizer stat grids, discount forms |
| `tablet` | 768 | app-wide tablet, bottom tabs hidden above |
| `desktop` | 1024 | top nav, home rails, event detail sidebar |
| `nav` | 1100 | defined but barely used |
| `compactCreate` | 1180 | Create event pill only |
| `wide` | 1280 | 4-column event grids, inline search |
| `ultrawide` | 1536 | rarely used |

The same intent (“2 → 4 columns”) uses `sm:` in organizer screens, `tablet:` in admin/create screens, and `desktop:` in the dashboard. This produces cramped 4-up rows at 640px and inconsistent card sizes.

### 3.8 Hard-coded visual values that bypass tokens

- `PageBackdrop.tsx:49-53, 92-94` — `rgba(43,95,255,…)` and `rgba(27,0,85,…)`.
- `LandingScreen.tsx:130-137` — `rgba(43,95,255,.88)` → `rgba(95,59,126,.94)`.
- `tailwind.config.ts:56-60` — cobalt RGBA baked into gradients.
- `Display.tsx:102` — avatar ring gradient built from `COLORS.primary/accent` (acceptable, token-driven).
- `AuthLayout.tsx:41` — `rounded-[24px]`.
- `ChatThreadScreen.tsx:210,260,414,436` — raw `rounded-[16px]`, `px-[14px] py-[10px]`, `calc(100vh-160px)`.
- `SocialProfile.tsx:178` — `gap-[3px]` mosaic.
- `AdminEventsScreen.tsx:97` — inline `style={{ width: 52, height: 52 }}`.

---

## 4. Screen audit — module findings

### 4.1 Public and auth

| Screen | Findings |
|---|---|
| `LandingScreen.tsx` | Hero is a full-bleed dark photo panel with 24px radius and negative margins (`:120`); at tablet width it reads as a purple wall and the section heading below it is unreadable. Hero content is centred in a 760px column, while event sections use a 2/3/4 grid with 12px gaps (`:235,283`) and category cards use `rounded-[20px]` with a 52px icon (`:320`). Quick links use a negative-margin scroller (`:205`). Six different vertical gaps (`space-y-12`, `mb-3`, `mb-4`, `mt-8`, `mt-4`, `pb-4`). |
| `LoginScreen.tsx` / `SignUpScreen.tsx` | Shared 440px `rounded-[24px]` card over a dark photo; inner demo panel uses a third radius (12) and 8px rows; form-to-demo gap is `mt-5` (20) while fields use 16. Screen height jumps between login and signup. |
| `AuthLayout.tsx` | Brand mark 44px + 28px wordmark; centred composition is generic; no desktop split layout; card floats with no supporting brand panel. |
| `HelpHub.tsx` / `HelpArticleScreen.tsx` | Five tiny hub groups with 2–3 tiles each leave large empty cells; contact-support link appears both in the intro card and as a tile. Article is the only screen with a 720px reading column — correct, but it makes every other long-form page look unbounded. |

### 4.2 Home, discovery and event detail

| Screen | Findings |
|---|---|
| `HomeScreen.tsx` | Strongest existing layout: 3-column rails at ≥1280, 760px feed cap, sticky comments. Problems: greeting is the only element using `on-backdrop-title`; shortcuts strip duplicates the left rail; the feed sits on a dark backdrop with white cards; rail headings are 13px muted on dark violet; gaps are 24/32/16 mixed. |
| `ExploreScreen.tsx` | Sticky filter bar uses negative margins and hard-coded `top-14`/`tablet:top-[72px]` (`:244,252`). Search field sits outside the sticky bar, so the filter bar occludes content differently. Grid is 2/3/4 with 12px gaps; card ratio 4:3. List rows are 84×112 thumbnails. `SectionTitle` is a 12px caption. |
| `EventDetailScreen.tsx` | Good 8/4 split, but the hero is inside a 24px card; sections are all collapsed 24px cards; the mobile ticket panel is inserted above About, duplicating the sticky CTA; sticky offsets `top-[88px]` and `bottom-[68px]` are hard-coded; section headers use 16px while the page H1 uses 28px. |
| `RegistrationScreen.tsx` | Eight full-width cards at 900px; name/phone and emergency contact are stacked instead of 2-up; `mt-4` once then `mt-6` for every later card; some cards use `shadow-card`, some only a border; a 900px sticky bar is 32px wider than the card column because of `-mx-4` (`:616`). |
| `PaymentScreen.tsx` | Two 900px cards; summary and form stacked instead of a 2-column checkout; terminal states are 900px cards with a 320px button; “MoMo number” label is repeated twice (`:244,246`); form card has no shadow. |
| `BookingScreen.tsx` | One 900px card with a 196px QR and ~85% empty space; four equal-width CTAs including a destructive “Cancel/refund” directly below “Print ticket”; three different radii in one stack. |
| `BookingsScreen.tsx` | No inner width cap inside 1680px → ~1648px rows; status tag ~1000px from title; 24px row radius; tabs underline spans the full width; skeleton height differs from real rows. |
| `SavedScreen.tsx` | Uses large `EventCard` 3-up in a 1680px canvas → ~540px-wide cards; no 4-up step; different gap (16) from Explore (12); no empty-state action. |
| `EventPhotosScreen.tsx` | Header count and actions sit ~1600px apart; 6-column grid at 1024px gives 158px tiles; duplicate “Add photo” CTA in header and empty state; two 40px icon buttons beside a 36px text button. |
| `RateOrganizerScreen.tsx` | 900px card with an 850×110px grey star slab; three stacked headings; success state 900px card with a 320px button. |

### 4.3 Social, messaging and profile

| Screen | Findings |
|---|---|
| `ProfileScreen.tsx` | Banner uses `-mx-4 tablet:-mx-6` but the desktop gutter is 32px → 8px inset; name has `px-6`, stats `px-5`, mosaic `0`; mosaic is `grid-cols-3 gap-[3px]` at every breakpoint; segmented control is full width. |
| `UserProfileScreen.tsx` | Same mosaic/gutter issues; full-width Follow button (~1568px); six vertical gaps in the header stack; overlay “More” button duplicates `SocialBannerLink` markup. |
| `ChatListScreen.tsx` | One 1616px list card; avatar left, mute button ~1500px right; 24px radius; hand-rolled divider at `ml-[92px]`; filter chips 32px tall; empty-state primary button bypasses `Button`. |
| `ChatThreadScreen.tsx` | Hard-coded viewport math (`calc(100vh-160px)`, `calc(100vh-340px)`); bubble column capped twice; 675px bubbles at desktop; seven radius families; text sizes 10/11/12/13/14 instead of tokens; bottom-sheet menu on desktop. |
| `NotificationsScreen.tsx` | 1616px rows; 24px card; custom empty state with a 72px skeleton square; hand-rolled skeleton bars without radius; “Mark all read” orphaned far right. |
| `FollowListScreen.tsx` | 1616px list; follow pill ~1500px from name; no page heading (breadcrumb only); no followers/following switch. |
| `SuggestedUsers.tsx` | Mixed card/border treatments between grid and list; no shared follow control styling. |
| `BlockedAccountsScreen.tsx` | One wide card + footnote; unblock uses ghost blue while destructive actions elsewhere are red; skeleton does not resemble rows. |

### 4.4 Hubs

| Screen | Findings |
|---|---|
| `hub.tsx` (all hubs) | Tiles use `rounded-[20px]`, 52px icons, 4-up at 1280. On `/tickets`, `/help`, `/community` the section headings are dark-on-dark. Featured tiles span 2 columns, leaving orphan cells for 6–7-tile sets. Empty grid cells are common (HelpHub, HostHub money row, CommunityHub). |
| `TicketsHub.tsx` | Gradient next-event strip is 20px radius with `p-5` while sibling tiles are `p-4`; “Past events” and “Rate events” both go to `/bookings?view=past`; count block uses raw `bg-white/15`. |
| `HostHub.tsx` | 13 identical tiles across three sections; six “Run the day” tiles open the event picker, visually indistinguishable from static links; Money row leaves a full empty column. |
| `CommunityHub.tsx` | Featured tile + orphan row; “Share an update” leaves the hub for `/home?compose=1`; no intro. |
| `AccountHub.tsx` | Three different intro/section treatments; blocked count shown on two tiles; sign-out bare row inset 8px vs 16px rows above. |
| `AdminHub.tsx` | Four tiles but only two destinations (`/admin/events` twice, `/admin/settings` twice). |
| `HelpHub.tsx` | Five groups of 2–3 tiles → ~45% empty grid area; nested card inside intro; duplicate contact link. |

### 4.5 Organizer

| Screen | Findings |
|---|---|
| `MyEventsScreen.tsx` | Full-bleed 1616px list rows; draft “Submit” button `px-2.5 py-1.5`; “Create event” duplicated as a bare `OrgRowLink` (no card) and as the empty-state CTA; three inner rhythms (`space-y-2/4`, `space-y-4/5`). |
| `CreateEventScreen.tsx` | 14 stacked sections in a 900px column → ~2,500px tall; cover is 200px tall (4.5:1); gallery thumbs 104px with 12px radius; tiers and agenda are full-width cards; primary actions only at the bottom, ~2,000px below fold; `compactCreate` breakpoint defined but never used. |
| `OrganizerEventDetail.tsx` | Nine stacked 1616px sections; cover is 176px tall at up to 1616px (9:1); 7 Manage tiles in a 4-column grid → 4+3 orphan; nine action buttons duplicate Manage destinations; all 10 sections have the same border/shadow; chat card nests its own scroll. |
| `EventAnalyticsScreen.tsx` | 1616px bar charts; 144px donut centred in ~1600px card; three breakdown lists stacked full width; bars use `rounded-md` in one block and `rounded-pill` in another. |
| `GuestListScreen.tsx` | No H1; opens with 12px helper text; three full-width CTAs in one column (CSV, Add contact, Next); contact rows 1550px wide; invited rows use dashed border; `+N` chips use 12px radius vs pill elsewhere. |
| `SendInvitationsScreen.tsx` | 28px H1 (largest in module); channel rows 14px padding, recipient rows 12px; QR card white-on-white; selected channel uses near-black border instead of primary; single Send button below a long list. |
| `DiscountCodesScreen.tsx` | No H1; form and list stacked; `Create code` full width dominates; empty state unframed. |
| `RefundRequestsScreen.tsx` | `space-y-3` root (different from siblings); each refund full-width; amount ~1550px from name; bespoke status chip; Deny is a different button recipe. |
| `BoostEventScreen.tsx` | 16px page title (smallest in app); three tiers stacked; `p-5`/`space-y-2.5`/`p-3.5`; warning block between options and CTA; `Button md` square corners. |
| `PayoutSettingsScreen.tsx` | The only organizer screen capped at 720px, so it looks like a different product; success block uses a 28px green headline; one bordered card lacks `shadow-card`. |
| `QrScannerScreen.tsx` | Bare layout clips “Recent check-ins”; 900px camera frame is a 3:1 strip; 24px radius scan frame; edge-to-edge warning banner; three result-card shapes; hard-coded `bg-white` inside success panel. |

### 4.6 Admin

| Screen | Findings |
|---|---|
| `AdminDashboard.tsx` | 6 stat tiles at `desktop:grid-cols-3` → 3+3, each ~540px; status bar card ~90px content stretched to 1616px; row paddings differ (`p-3.5` vs `p-3`); queues and activity feed visually identical; `hover:shadow-card` no-ops. |
| `AdminEventsScreen.tsx` | Full-width 52px-thumb rows; search above tabs while sibling list pages put tabs first; no card grid; no-op hover. |
| `AdminUsersScreen.tsx` | Only table in the admin module; stretches to 1616px; role chips 8px radius; three per-row actions at 36/40px heights; filter strip lacks `no-scrollbar`. |
| `AdminReportsScreen.tsx` | No H1; full-width report cards; action grid `grid-cols-2` → two ~800px buttons; third status-chip implementation; destructive and safe actions equal width. |
| `AdminSettingsScreen.tsx` | 16 stat tiles in `tablet:grid-cols-4` → four rows of ~400px tiles for one number each; `gap-2` vs `gap-3` elsewhere; orphan helper text outside its card. |
| `EventReviewScreen.tsx` | 1616×256px (6.3:1) hero; Approve/Reject become ~800px wide; owner info in a unique pill container; description in a 1616px box; both actions disabled with no adjacent explanation. |

### 4.7 Settings

| Screen | Findings |
|---|---|
| `AccountSettingsScreen.tsx` | One `SectionCard` at 1616px; 1560px inputs; “Member since” label/value separated by ~1400px; full-width Save; `pt-5 pb-3`, `mt-2.5`, `py-3.5`, `mt-3.5` in one card. |
| `SecuritySettingsScreen.tsx` | Danger zone is two bare rows inset 8px, outside the 24px card, so destructive actions start left of every icon above; non-interactive row looks clickable; `Soon` chip uses 10px text. |
| `NotificationSettingsScreen.tsx` | Four rows at 1616px with toggles ~1500px away; padding split between row and Toggle; no page spacing wrapper. |
| `BlockedAccountsScreen.tsx` | Same wide-card problem; destructive affordance is blue. |
| `PaymentMethodsScreen.tsx` | Duplicates `settingsKit.SectionHeader`; one 56px card + full-width button on a 1616px canvas — emptiest screen in the app. |
| `settingsKit.tsx` | `SectionCard` is 24px radius; heading is 13px muted; `gap-2.5`; icon sizes 28 vs 32; no divider built in. |

### 4.8 Shared overlays and forms

| Component | Findings |
|---|---|
| `EventPickerSheet.tsx` | Double-card rows inside a sheet; `py-2.5`; skeleton 52px vs real row ~60px; empty-state CTA 36px vs `Button` 44px. |
| `EventReportDialog.tsx` | 4px gap between 44px targets; option rows inset 8px vs question text 0; selected/unselected fills nearly indistinguishable. |
| `Overlay.tsx` | Mobile sheet 24px top radius (`rounded-t-lg`); desktop 16px; body `px-5`; no size scale. |
| `Form.tsx` | Inputs 48px, textarea 104px; labels truncate; SearchField 52px vs Input 48px; Toggle uses arbitrary `translate-x-[22px]`; field radius 12 sits inside 16/24 cards. |
| `Button.tsx` | `md` has no radius; `sm` 36px, `md` 44px, `lg` 48px; primary uses brightness filters instead of a defined hover colour; no focus-visible styling of its own. |

---

## 5. Problem inventory — the ten requested categories

### 1. Screens with poor alignment

1. `BookingsScreen.tsx` — 1648px rows; title and status tag separated by ~1000px.
2. `SavedScreen.tsx` — 3-up cards at 540px in a 1680px canvas, mismatching Explore.
3. `AccountSettingsScreen.tsx` — 1560px inputs and label/value rows split across the viewport.
4. `NotificationSettingsScreen.tsx` — toggles at the far right of 1616px rows.
5. `ProfileScreen.tsx` / `UserProfileScreen.tsx` — banner (`-mx-4/-mx-6`), name (`px-6`), stats (`px-5`) and mosaic (0) use four different left edges; desktop gutter is 32px.
6. `EventPhotosScreen.tsx` — photo count and header actions ~1600px apart.
7. `AdminReportsScreen.tsx` — two action buttons each ~800px wide.
8. `OrganizerEventDetail.tsx` — full-width meta lines, 9:1 cover, nine sections on one axis.
9. `ChatListScreen.tsx`, `FollowListScreen.tsx`, `NotificationsScreen.tsx` — row content and trailing controls split across the full canvas.
10. `Footer.tsx` — 1280px cap while nav and page header use 1680px.
11. `LandingScreen.tsx` — hero negative margins assume a 16/24px gutter; desktop gutter is 32px.
12. `ExploreScreen.tsx` — filter bar negative margins and hard-coded sticky offsets do not match the shared container.

### 2. Screens with excessive empty space

1. `BookingScreen.tsx` — 900px card around a 196px QR.
2. `PaymentScreen.tsx` — 900px terminal-state cards with 320px controls.
3. `RateOrganizerScreen.tsx` — 850×110px grey star slab; 900px card with 320px button.
4. `EventAnalyticsScreen.tsx` — 144px donut centred in a ~1600px card.
5. `AdminSettingsScreen.tsx` — 16 tiles at ~400px each for a label + number.
6. `HelpHub.tsx`, `HostHub.tsx`, `CommunityHub.tsx`, `AccountHub.tsx` — orphan grid cells and 2–3-tile rows.
7. `PaymentMethodsScreen.tsx`, `BlockedAccountsScreen.tsx` — one small card on a wide canvas.
8. `PayoutSettingsScreen.tsx` — 720px column inside 1680px, inconsistent with sibling tools.
9. `ChatThreadScreen.tsx` — 675px bubbles inside a 900px panel, double-capped.
10. `OrganizerEventDetail.tsx` — 176px cover stretched to 1616px.

### 3. Screens with narrow or incorrectly positioned content

1. `CreateEventScreen.tsx` — 14 sections in a 900px column; intended `compactCreate` 1180px layout never built.
2. `PayoutSettingsScreen.tsx` — 720px while every sibling organizer tool is full-bleed.
3. `HelpArticleScreen.tsx` — 720px is correct for reading, but no equivalent rule exists elsewhere.
4. `HomeScreen.tsx` — 760px feed inside 1680px; at ultrawide this leaves ~216px unused even with rails.
5. `RegistrationScreen.tsx` / `PaymentScreen.tsx` / `BookingScreen.tsx` — 900px centered columns used for all checkout steps, with no 2-column composition.
6. `AuthLayout.tsx` — 440px card is correct, but the composition is only centered on every viewport.
7. `ProfileScreen.tsx` mosaic — 3 fixed columns at 1616px, i.e. the content is not positioned on a desktop grid at all.

### 4. Cards stacked where grids/horizontal layouts are needed

1. `BookingsScreen.tsx` — single-column booking rows should be 2-up cards or a capped table.
2. `MyEventsScreen.tsx` — organizer events are one-column `OrgRows`; should be cards or a 2-column list + summary.
3. `GuestListScreen.tsx` — contacts one per row; 2-up at tablet.
4. `RefundRequestsScreen.tsx` — one card per refund; 2-up grid.
5. `AdminDashboard.tsx` — queues and activity lists full width; 2-column dashboard.
6. `AdminReportsScreen.tsx` — reports one per row; 2-up grid at desktop.
7. `EventAnalyticsScreen.tsx` — three short breakdown cards stacked; 3-up grid.
8. `BoostEventScreen.tsx` — three duration tiers stacked; 3-up selectable cards.
9. `CreateEventScreen.tsx` — ticket tiers and agenda are one-column cards; list + editor split.
10. `RegistrationScreen.tsx` — paired fields (name/phone, emergency name/number) are stacked.
11. `OrganizerEventDetail.tsx` — Manage tiles should sit beside the event summary, not below nine sections.
12. `SavedScreen.tsx` — 3-up large cards should follow the Explore 4-up tile grid.

### 5. Cards with inconsistent dimensions

1. `EventCard` cover 16:9 (`cards.tsx:138`) vs `EventGridTile` 4:3 (`cards.tsx:192`); Saved and Explore show the same event at different proportions.
2. `EventFeedCard` is a third 16:9 overlay card and is **unused** (no consumer imports it).
3. Hub tiles use 52px icons and `rounded-[20px]` (`hub.tsx:65,88`); `OrgTile` uses 36px icons and `rounded-base` (`OrgKit.tsx:143`); Landing category cards use 52px + 20px.
4. Stat cards: `OrgStatCard` centred/bordered; `SocialStatCard` flat tinted; Admin tiles hand-rolled.
5. Heroes: `OrganizerEventDetail` 176px; `EventReviewScreen` 176/256px; `EventDetailScreen` aspect-video; `CreateEventScreen` 200px.
6. Booking rows 24px radius vs EventCard 16px vs hub 20px.
7. Auth card 24px vs all other cards 16/20.
8. QR 196px fixed in a 900px card.
9. Profile mosaic tiles 536×402 at desktop vs 123×92 on mobile, with no max tile size.
10. Gallery thumbs 104px with 12px radius inside a 16px cover card.

### 6. Sections with inconsistent spacing

- Root rhythms across sibling tools: `space-y-3` (Refunds), `space-y-4` (MyEvents/Admin lists), `space-y-5` (7 organizer screens), `space-y-6` (dashboard/analytics), `space-y-8` (Payout/hubs), `space-y-12` (Landing).
- Padding: `p-3` (AdminSettings), `p-3.5` (14 occurrences), `p-4` (majority), `p-5` (7 screens), `p-6` (checkout).
- Off-scale values in active use: `mt-0.5`, `mt-1.5`, `mt-2.5`, `mt-3.5`, `mt-5`, `py-2.5`, `py-3.5`, `gap-2.5`, `gap-3.5`, `px-2.5`, `pt-5 pb-3`, `space-y-2.5`.
- Section header scale: 12px caption (Registration), 13px muted (settings), 16px (OrgKit), 20px (Display), 28px (page titles) — with no rule for which applies.
- Page top gaps: `mb-3`, `mb-5`, `mb-6`, `mt-4`, `mt-6` across modules.

### 7. Components with excessive radii or decorative effects

1. All `rounded-lg` cards = 24px (50 occurrences), especially `BookingsScreen.tsx:149`, `settingsKit.tsx:23`, `ChatListScreen.tsx:195`, `PaymentScreen.tsx:198`.
2. `rounded-[20px]` hub/category/intro cards (11 occurrences).
3. `rounded-[24px]` auth hero/card (2 occurrences).
4. QR scan frame `rounded-lg` = 24px inside a 16px card (`QrScannerScreen.tsx:255`).
5. `ChatThreadScreen` bubbles `rounded-[16px] rounded-br-[4px]` and a seven-radius stack.
6. `hover:scale-105` on photo tiles (`EventPhotosScreen.tsx:131`) and save buttons (`cards.tsx:28`).
7. Hub-only `hover:-translate-y-0.5` (`hub.tsx:88`), inconsistent with the rest of the app.
8. Cobalt-tinted shadows (`SHADOW.card/popover`) and per-card shimmer.
9. Gradient-heavy hero/auth/backdrop layers with three competing purple stops.
10. Dashed borders used only for invited guests (`GuestListScreen.tsx:239`) and upload targets — no system.

### 8. Background treatments that need changing

1. `PageBackdrop` `rich` on `/tickets`, `/help`, `/community` → dark-on-dark hub headings (highest-severity visual bug).
2. `PageBackdrop` `rich` on `/explore` → filter bar and dark headings over a photo.
3. `PageBackdrop` `soft` on every default route → a blurred photo behind settings/admin without a content surface.
4. `LandingScreen` hero hard-codes its own rgba gradient rather than using tokens.
5. Focused/checkout pages drop to flat `#FAFAFA` with no masthead or brand field, so the flow loses the brand.
6. Auth is a dark photo card; its violet is unrelated to the new white ground and violet brand panel.
7. No surface hierarchy: page → section → card → raised all use `#FFFFFF` or transparent.
8. Background photo is re-downloaded/repainted on every route despite being decorative.
9. Footer is near-black (`bg-textprimary`) rather than the brand’s deep violet.
10. `profile-duotone` and `explore-gradient` contain frozen cobalt RGBA that will not follow a token change.

### 9. Navigation elements incorrectly positioned

1. `TopNav` centres the primary menu with `flex-1 justify-center` (`TopNav.tsx:115-117`) while brand and actions are at the extremes; at 1680px the groups drift far apart.
2. `Footer` max width 1280 vs `.page-container` 1680 vs content widths 720–1616 — four axes.
3. `PageHeader` has no masthead surface, so titles sit directly on the backdrop.
4. `ProfileScreen` banner negative margins assume a 24px gutter; actual desktop gutter is 32px.
5. `ExploreScreen` filter bar sticky offsets `top-14` / `tablet:top-[72px]`.
6. `EventDetailScreen` sticky ticket `top-[88px]`; mobile CTA `bottom-[68px]`.
7. `RegistrationScreen` sticky footer `bottom-[68px]` / `tablet:bottom-0` and 32px wider than the form column.
8. `ChatThreadScreen` composer/viewport math does not account for the 56px back header.
9. Mobile bottom tabs are 68px; several sticky CTAs use 68/72/88 inconsistently.
10. `NavDrawer` 340px; `EventPickerSheet` 560px; `ConfirmDialog` 560px — no shared size scale.

### 10. Components whose redesign affects other screens

| Component | Why it is high-risk | Affected area |
|---|---|---|
| `theme/tokens.ts` | Every colour, radius, shadow and font size is generated here | Entire app |
| `theme/global.css` | `.page-container` controls every default-layout page | Entire app |
| `PageBackdrop.tsx` | Every route chooses rich/soft/none | Entire app |
| `AppShell.tsx` | Layout, main width, header, footer, tabs | Entire app |
| `PageHeader.tsx` | H1/breadcrumb on 30+ routes | All header routes |
| `TopNav.tsx` / `MobileChrome.tsx` | Navigation on every page | Entire app |
| `Footer.tsx` | Every default route | Entire app |
| `Button.tsx` | Primary/secondary/danger buttons everywhere | Entire app |
| `Form.tsx` | Every field, search, tabs, segmented control, toggle | Entire app |
| `cards.tsx` | Landing, Explore, Saved, SocialProfile | Discovery surfaces |
| `Display.tsx` | Status tags, avatars, prices, empty states, skeletons | Entire app |
| `Overlay.tsx` | All sheets/dialogs | Entire app |
| `hub.tsx` | 6 hubs | Module landings |
| `OrgKit.tsx` | 10 organizer/admin screens | Host + Admin |
| `settingsKit.tsx` | 3 settings screens (+ PaymentMethods copy) | Account |
| `SocialProfile.tsx` | Profile, UserProfile, FollowList, SuggestedUsers, Home/Explore | Social + discovery |
| `PostFrame.tsx` / `Composer.tsx` / `CommentsPanel.tsx` | Home feed | Home |
| `AuthLayout.tsx` | Login + signup | Auth |

---

## 6. New visual direction

### 6.1 Concept — “Evening Violet”

EventHub should feel like a well-produced evening event: calm, warm, confident, and quietly premium. Violet is the *brand field* — mastheads, brand panels, primary actions, footer. White is the *page*. Indigo is the *wayfinding*. Decoration is reduced to light, photography and one brand gradient.

**Five principles**

1. **White ground, violet field.** The page sits on a clean white/near-white ground so content stays legible and calm. Violet arrives as deliberate full-width bands and brand panels, never as a tint spread under body text. Text never sits on a photograph except inside a hero/brand panel where a scrim guarantees contrast.
2. **One width per job.** Discovery is wide, detail is standard, forms are narrow, reading is narrowest. Never stretch a form to fill a desktop.
3. **One radius, two shadows.** Cards 16px; controls 10px; pills only for chips/badges. Resting and raised elevation only.
4. **Quiet hierarchy.** Section title, card title, body, meta. Four steps, used everywhere.
5. **Keep the familiar.** Plus Jakarta Sans, Iconsax, cobalt-violet lineage, card language, pink reserved accents, existing routes and flows.

### 6.2 Colour system

**Proposed core palette** (contrast ratios calculated against WCAG 2.2):

| Token | Hex | Role | Contrast |
|---|---|---|---|
| `primary` | `#4F46E5` | Primary actions, links, active nav | 6.29 on white; white on it 6.29 |
| `primaryHover` | `#4338CA` | Hover/pressed | 7.90 on white |
| `brandViolet` | `#6D4AFF` | Decorative only: logo gradient mid-stop, featured-tile wash. Never body text on white. | 4.66 on white (large text / graphics only) |
| `violetDeep` | `#2A1454` | Masthead band, footer, auth brand panel, next-event strip | 15.83 with white |
| `canvas` | `#FFFFFF` | Page ground — flat, no wash | — |
| `canvasTint` | `#FAF9FD` | Alternating bands, rails, gutter wells, table headers | — |
| `surface` | `#FFFFFF` | Cards, sheets, inputs (separated by `border` + `resting`) | — |
| `surfaceMuted` | `#F6F4FB` | Nested/secondary tiles | — |
| `surfaceSunken` | `#F1EEF8` | Rails, wells, skeletons, progress tracks | — |
| `ink` | `#1B1633` | Headings/body | 17.36 on white; 16.55 on canvasTint |
| `inkMuted` | `#5F5878` | Secondary text | 6.66 on white; 6.36 on canvasTint |
| `border` | `#E7E3F1` | Hairlines, card outlines | 1.26 on white (decorative only) |
| `borderStrong` | `#D3CDE4` | Hover/focus borders | — |
| `accent` | `#DB2777` | Reserved pink (filled save, liked, unread, rating) | 4.60 on white; white on it 4.60 |
| `accentStrong` | `#BE185D` | Pink text/badge ground with white | 6.04 with white |
| `success` | `#067647` | Success text | 5.69 on white; 5.40 on successBg |
| `successBg` | `#ECFDF3` | Success tint | — |
| `danger` | `#B42318` | Errors/destructive | 6.05 on dangerBg |
| `dangerBg` | `#FEF3F2` | Danger tint | — |
| `warning` | `#B54708` | Pending/warning text | 5.43 on white; 5.20 on warningBg |
| `warningBg` | `#FFFAEB` | Warning tint | — |

**Three text steps only.** `ink`, `inkMuted`, and brand colour. Do not add a third grey: anything lighter than `inkMuted` (#5F5878) fails 4.5:1 on white (a #8A83A3 tertiary grey measures 3.59:1), so tertiary emphasis must be carried by size or weight, not a lighter grey.

**Why indigo rather than keeping cobalt:** `#4F46E5` is the natural midpoint between the current cobalt `#2B5FFF` and the existing deep violet. It preserves the “electric EventHub” signal, reads as more mature, and makes the violet brand bands (masthead, footer, auth panel) read as deliberate fields rather than an overall page tint. Keeping cobalt is no longer proposed — the choice is locked in §13.1.

**Derived tints are computed against white, exactly as today:** `blend(primary, #FFFFFF, .06/.10/.14)`. A chip therefore reads as a violet whisper on white, not a blue patch on lavender. Where a tint sits on a `canvasTint` band, blend against `canvasTint` so the chip does not float.

**Reserved accent uses remain unchanged** (featured badge, filled save, stars, pinned message, unread dot, avatar ring, liked heart). Only the hue is calibrated for accessible text.

**Corroboration from reference #1:** its footer ground is `#1E0A3C`, a deep violet. That supports treating violet as a full-saturation brand field rather than a page tint. The proposed `#2A1454` is deliberately not the same hex.

**Gradient rules**
- Keep one brand gradient: `linear-gradient(135deg, #4F46E5 0%, #2A1454 100%)` for brand marks and featured tiles.
- Landing/auth hero may layer a photograph at 15–25% over `violetDeep`, with a single vertical scrim. No three-stop neon gradients.
- No gradients on cards, buttons, or data surfaces. **The page ground is flat white — no page-wide radial washes or tinted gradients.**

### 6.3 Typography

Keep **Plus Jakarta Sans** and Iconsax. Increase the desktop scale slightly for maturity.

| Token | Desktop | Mobile | Weight | Use |
|---|---|---|---|---|
| `hero` | 44/52, -1.4px | 32/38, -0.8px | 800 | Landing H1 only |
| `display` | 32/40, -0.5px | 26/32, -0.3px | 800 | Page H1 |
| `title` | 22/30 | 20/28 | 700 | Section H2 |
| `subtitle` | 17/24 | 16/23 | 700 | Card title |
| `body` | 15/24 | 14/21 | 500 | Body |
| `caption` | 13/18 | 12/17 | 500 | Meta |
| `eyebrow` | 12/16, +0.08em, uppercase | 11/15 | 700 | Section labels |
| `button` | 15/20 | 14/20 | 700 | Buttons |

Rules:
- H1 appears once per page. PageHeader owns it; screens must not repeat a 28px heading.
- Card titles clamp to two lines; never truncate a primary title to one line.
- Meta uses `caption` + `inkMuted`; price uses `subtitle` + `ink`.
- Numerals: tabular in stats/tables (`font-variant-numeric: tabular-nums`).

### 6.4 Spacing and rhythm

**Scale:** 4, 8, 12, 16, 24, 32, 40, 48, 64.  
**Ban in new code:** 2, 6, 10, 14, 20, 28, 36, 44 (except 44px touch targets), 56, 72.

| Context | Mobile | Tablet | Desktop |
|---|---|---|---|
| Page top padding | 16 | 24 | 24 |
| Header → content | 16 | 24 | 24 |
| Section gap | 24 | 32 | 32 |
| Card grid gap | 12 | 16 | 24 |
| Card padding | 16 | 16 | 20–24 |
| Form field stack | 16 | 16 | 16 |
| Form section gap | 24 | 24 | 32 |
| List row padding | 12/16 | 12/16 | 16 |
| Inline icon gap | 6–8 | 8 | 8 |

### 6.5 Radius and elevation

**Radius**
- `control` 10px — buttons, inputs, selects, small tiles.
- `card` 16px — event cards, hub tiles, section cards, sheets.
- `media` 12px — nested images inside cards.
- `sm` 8px — chips? No: chips/badges use `pill 999`.
- `sheet` 20px — desktop modal and mobile sheet top.
- **Remove** card-level 24px and `rounded-[20px]`. Limit `rounded-xl`/`rounded-2xl` usage; replace with semantic names.

**Elevation**
- `resting`: `0 1px 2px rgba(27,22,51,.04)` on all cards.
- `card`: `0 1px 2px rgba(27,22,51,.04), 0 8px 24px -16px rgba(42,20,84,.18)`.
- `hover`: `0 2px 4px rgba(27,22,51,.05), 0 16px 32px -20px rgba(42,20,84,.25)`.
- `popover`: `0 24px 56px -16px rgba(42,20,84,.30)`.
- No cobalt-tinted shadows. No shadow on flat section bands.
- **On white, a card needs both a hairline `border` and `resting`.** A shadow alone is invisible against `#FFFFFF`; this is why the current app mixes border-only and shadow-only cards.

### 6.6 Background hierarchy

| Layer | Treatment | Examples |
|---|---|---|
| Page ground | `canvas` `#FFFFFF`, flat — no wash, no page-wide tint | All app pages |
| Masthead band | `violetDeep` `#2A1454`, full-bleed 160–200px, white text via `on-masthead` classes; optional single 8% violet glow right-side | Explore, Tickets, Host, Community, Help, Admin hub |
| Section band | `canvasTint` `#FAF9FD`, full-bleed, no shadow | “Why EventHub”, stats rows, table headers |
| Surface | `surface` white, 16px, 1px `border`, `resting` shadow | Cards, lists, forms |
| Nested surface | `surfaceMuted` 12px inside a card | Ticket tiers, summaries |
| Sunken | `surfaceSunken` | Rails, wells, skeletons, progress tracks |
| Popover | white + `popover` shadow | Menus, sheets |
| Brand field | `violetDeep`; may carry a photo at ≤20% under a scrim | Landing hero, auth brand panel, footer, next-event strip |

**Remove the photographic backdrop from all data pages.** Keep photos for:
- `/` hero and the auth brand panel.
- Event media heroes (content, not decoration).
- Optional 3–4% grain inside the masthead band and brand panel only (CSS, no download). The page ground stays clean.

Set `routeMeta` backdrops to:
- `rich`: `/`, `/landing` only.
- `masthead`: `/explore`, `/tickets`, `/host`, `/community`, `/help`, `/admin` (new kind, or reuse `rich` with a new renderer).
- `none`: everything else.
This removes the dark-on-dark bug at its source.

### 6.7 Layout and container system

Replace the single 1680px container with semantic widths, calibrated to reference #1 (§0.1):

| Name | Max width | Use |
|---|---|---|
| `page` | **1600px** | Shell, nav, footer, landing hero |
| `wide` | **1440px** | Explore grid, landing sections, home 3-column |
| `content` | **1200px** | Event detail, organizer detail, admin, tickets, bookings |
| `compact` | **880px** | Create/edit event, registration, payment, rate |
| `form` | **760px** | Account/security/settings, auth forms |
| `reading` | **720px** | Help article, legal copy |
| `auth` | **440px** | Login/signup card (desktop split panel) |

**Gutters:** 20px phone, 32px tablet, 40px desktop, 48px ≥1600. Replace the fixed `-mx-4/tablet:-mx-6/wide:px-8` pattern with a gutter variable.

**12-column grid:** 24px gap desktop, 16px tablet, 12px mobile. Event grid spans:
- mobile: 6+6 (2-up)
- tablet: 4+4+4 (3-up)
- desktop: 3+3+3+3 (4-up) inside `wide` → 4 × 342px cards
- 5-up only inside a ≥1440 container with card min-width ≥240, or in a rail with fixed 320 cards and a peeking fifth.

**Two grid behaviours, not one.** Reference #1 shows fixed-width cards with the next card peeking (a rail), while its category grid is evenly divided. Both exist in EventHub: `Explore`/`Saved` are **grids** (4-up, 24px gaps, 16:9); home/landing **rails** use fixed 320px cards with 32px gaps and a peeking card to signal scroll.

**Home:** 3 tracks at ≥1280 — 240 left rail / minmax(0, 720) feed / 320 right rail, 32px gaps, inside `wide`. Below 1280: feed + 320 right rail. Below 1024: single column.

**Event detail:** `minmax(0, 1fr) 360px`, 32px gap, inside `content`; hero uses `aspect-[16/9]` and `max-h-[520px]`.

**Landing hero (calibrated to reference #1):** full-bleed `violetDeep` band inside `page`, **`aspect-ratio: 3.24 / 1`** with `min-height: 380px` and `max-height: 520px` (≈496px at 1600). Content column capped at 760px, centred. The band is square-cornered and full-bleed — no 24px card, no negative margins. Below 768 it becomes `auto` height with 32px vertical padding and the search field stacks.

**Category tiles (calibrated to reference #1):** **1:1 square** media, icon or photo, label below; 4-up in `wide` at ≥1024, 3-up tablet, 2-up phone. This replaces the current 52px-icon `rounded-[20px]` cards. Event cards remain 16:9 — only category/destination tiles are square.

**Checkout family:** `compact` 880px with two columns at ≥768 — main 560 / summary 280, 24px gap. Ticket QR card capped at 420px. Sticky CTA aligned to the 880px column, not the viewport.

### 6.8 Card specifications

**A. Event grid card (primary discovery unit)**
- Width: min 240 / max 340. Radius 16. Border `border`. Resting shadow.
- Cover 3:2 or 16:9 — choose **16:9** for photographic consistency with event media.
- Chips: category 11px uppercase, white/90 blur; save 36px.
- Content: p-4; title 16/700, 2 lines; venue 13 muted, 1 line; date 13 muted; price 15/700.
- Equal heights: `flex h-full flex-col`, title area `min-h-[44px]`.
- Hover: border `borderStrong`, `hover` shadow, no scale.

**B. Event list row**
- Height 96; thumb 128×80, radius 12; p-3; title 15/700; date/venue 13; price right; trailing save.
- Use in Explore list and Bookings when a table is not appropriate.

**C. Hub tile**
- Radius 16; p-5; icon 44×44, radius 12; label 17/700; description 13 muted, 2 lines; count pill right.
- Featured: 2-column span, violet gradient icon, subtle `surfaceMuted` wash — not a full gradient card.
- Grid: 2-up tablet, 3-up desktop, 4-up only when tiles ≥5 and container wide.

**D. Stat card**
- Radius 16; p-5; **left-aligned** value 28/800 (tabular); label 12 eyebrow muted; optional delta 13.
- No centred numbers in wide grids.

**E. Section card / settings card**
- Radius 16; border; resting shadow; header row h-14 with 16px padding; rows 56px, `px-4`, dividers `border`.
- Danger zone: same card, `border-danger/30`, header `danger`, rows red-tinted hover.

**F. Form card**
- Max 760; p-6 desktop / p-4 mobile; radius 16; field gap 16; section gap 32.
- Inputs 48px, radius 10, white, 1px border; focus 2px violet ring + border.
- Labels 13/600 ink; hints 12 muted; errors 12 danger.
- Primary action aligned right on desktop (or full width in a sticky bar on mobile).

**G. Feed post**
- Keep `PostFrame` identity; cap 680px; radius 16; media 12 inside; author row 48; actions 40px.
- Comments rail 320–360 with its own surface and header.

**H. Ticket / QR**
- Card max 420 centered; QR 176; ticket stub divider dashed; details stacked; actions below; destructive action separated by 24px and a divider.

### 6.9 Navigation specification

**Desktop ≥1024**
- Header 76px, sticky, `surface/85` + 12px blur + bottom hairline.
- Container `page` 1600. Brand 32 + wordmark 20/800.
- Primary nav **left-grouped** after brand (8px gaps), not centred.
- Active item: ink text + 2px violet underline inset 8px; hover `surfaceSunken`.
- Right cluster: search 260 (≥1280) → icon below; “Create event” violet 40px radius 10; chats; bell; avatar 36.
- Mega menu: 16px radius, popover shadow, 24px padding, max height 70vh, aligned to trigger but clamped to container.

**Tablet 768–1023**
- Compact bar 56px: brand, search field, notifications, menu.
- No bottom tabs at tablet (current behaviour); drawer access only.
- Sticky CTAs must not collide with drawer.

**Phone <768**
- Compact bar 56.
- Bottom tabs 64 + safe-area; active icon Bold + violet; label 11.
- Drawer 320 max, 20px radius on the inner edge? Keep square edge, full-height.
- Page padding 16; grids 2-up.

**Footer**
- `violetDeep` instead of near-black.
- Container `page` 1600, 4 columns at ≥1024, 2 at tablet, accordion on phone.
- 32px top/bottom padding; 12px link rhythm; brand block + one-line description.
- Gradient hairline only at top (keep the current brand cue, restrict to 2px).

### 6.10 Motion

- Keep 200–250ms, 8px max slide, 60ms stagger.
- Hover: shadow/border only; remove scale and translate from cards.
- Respect `prefers-reduced-motion` (already present).
- No parallax, no auto-playing decorative video on data pages.

---

## 7. Responsive rules

| Element | Phone <768 | Tablet 768–1023 | Desktop 1024–1439 | Wide ≥1440 |
|---|---|---|---|---|
| Page gutter | 20 | 32 | 40 | 48 |
| Container | 100% | 100% | 1200-1440 | 1600 |
| Nav | compact bar + bottom tabs | compact bar + drawer | top nav | top nav |
| Event grid | 2-up, gap 12 | 3-up, gap 16 | 4-up, gap 24 | 4-up, gap 24 |
| Event detail | stacked; ticket CTA sticky | stacked; ticket above sections | 8/4 split, sticky tickets | 8/4 split |
| Home | feed only | feed only | feed + right rail | 3 rails |
| Checkout | 1 col, sticky CTA | 2 col (main/summary) | 2 col, 880 | 2 col, 880 |
| Settings | 1 col, 16 padding | 720 centered | 760 centered | 760 centered |
| Organizer detail | 1 col | 2 col: summary + stats | 2 col: main + aside | 2 col: 1fr/360 |
| Admin | 1 col | 2-up stats, list | 2-col dashboard | 2-col, 1200 |
| Auth | card + violet header | card | split 44/56 | split 44/56 |
| Footer | accordion | 2 cols | 4 cols | 4 cols |

**Breakpoint policy:** use `tablet` (768) and `desktop` (1024) for layout, `wide` (1280) only for density increases. Do not introduce new `sm`-based layout switches; keep `sm` for minor content changes only. Remove `nav`/`compactCreate` if they remain single-use.

---

## 8. Shared component modification list

### 8.1 Foundation (must land first)

| File | Change |
|---|---|
| `src/theme/tokens.ts` | New palette, type scale, radius scale, shadows, container widths; semantic names; remove cobalt RGBA |
| `src/theme/cssVars.ts` | Publish new vars (`--eh-canvas`, `--eh-canvas-tint`, `--eh-ink`, `--eh-border-strong`, `--eh-surface-muted`, shadow vars); derive tints against white |
| `src/theme/global.css` | Replace `.page-container` with `.container-page/wide/content/compact/form/reading`; add gutter var, page-ground layer, focus ring, print updates |
| `tailwind.config.ts` | Add semantic colours/radius/shadow; tokenise gradients; add container max-width; document `rounded-lg` legacy |
| `src/theme/backgrounds.ts` | Keep photo metadata; add masthead/ground config; remove app photo from data routes |
| `index.html` / manifest | Update `theme-color` and any OG/icon colour if primary changes |

### 8.2 Shell and navigation

| File | Change | Blast radius |
|---|---|---|
| `layouts/AppShell.tsx` | Content-width wrapper variants; masthead support; extract BrandMark; fix bare overflow | All routes |
| `layouts/PageHeader.tsx` | Violet masthead variant; 32px H1; actions aligned; light/dark variants | 30+ routes |
| `layouts/Footer.tsx` | 1600 container, deep violet ground, 4-col rhythm | All default routes |
| `components/ui/PageBackdrop.tsx` | Replace rich/soft photo with plain-ground + masthead modes; tokenise gradients | All routes |
| `layouts/nav/TopNav.tsx` | Left-grouped nav, 76px, new CTA, tokenised colors, extract Brand | All desktop |
| `layouts/nav/MobileChrome.tsx` | 56px bar, 64px tabs, active states, Brand | All mobile |
| `layouts/nav/NavDrawer.tsx` | 320px, section rhythm, radius | All mobile |
| `layouts/nav/NavMenu.tsx`, `Dropdown.tsx`, `ListDropdown.tsx` | 16px panels, 24 padding, focus states | Desktop menus |
| `layouts/AuthLayout.tsx` | Split desktop panel; 440 card; remove raw 24px radius | Login/signup |
| New `components/ui/Brand.tsx` | Single brand mark/wordmark | 5 call sites |

### 8.3 Primitives

| File | Change | Blast radius |
|---|---|---|
| `components/ui/Button.tsx` | Radius 10 on all sizes; explicit hover; focus ring; height scale 36/44/48 | Entire app |
| `components/ui/Form.tsx` | Radius 10, 48px controls, label/hint/error rhythm, 44px toggle, semantic segmented | Entire app |
| `components/ui/cards.tsx` | Unified EventCard/GridTile; 16 radius; equal heights; 2-line titles; remove unused EventFeedCard | Landing/Explore/Saved/Social |
| `components/ui/Display.tsx` | StatusTag/Chip/Avatar/EmptyState/Skeleton alignment; new section header | Entire app |
| `components/ui/Overlay.tsx` | Sheet sizes (560/720), 20px radius, footer rhythm | All dialogs |
| `components/hub.tsx` | 16 radius, 44 icon, 3-up default, featured wash, masthead-safe headings | 6 hubs |
| `components/OrgKit.tsx` | 16 radius, left stat cards, 44 icon tiles, shared heading, banner border | 10 screens |
| `screens/shared/settingsKit.tsx` | 16 radius, `SectionHeader` from `Display`, 720 column, danger card | 3 settings pages |
| `components/SocialProfile.tsx` | Responsive mosaic, one follow control, stat card alignment | Profiles/follow/lists |
| `screens/shared/PaymentMethodsScreen.tsx` | Delete local SectionHeader; use settingsKit | Settings |
| `components/EventPickerSheet.tsx` | Single-level rows, 44px targets, shared Button | Nav/hubs/tools |
| `components/EventReportDialog.tsx` | 44px targets, aligned insets, clearer selected state | Event detail/photos |

---

## 9. Screen-by-screen redesign checklist

### 9.1 Public + auth

| Screen | Checklist |
|---|---|
| `LandingScreen.tsx` | Full-bleed `violetDeep` hero at **3.24:1** (min 380 / max 520), 44px H1, single scrim, photo 20%, search 56, category chips, two CTAs; no radius, no negative margins. Sections inside `wide` 1440: quick links as a 6-up pill row; "Happening this week" 4-up 16:9; "Featured" 4-up; categories 4-up **1:1**; differentiators 4-up; host banner `surface`. Remove the negative-margin scroller. |
| `LoginScreen.tsx` | Split layout at ≥1024; form in 440 card; demo panel becomes a `surfaceMuted` card with one “Use demo account” row per role; consistent 16px rhythm; 48px inputs. |
| `SignUpScreen.tsx` | Same shell; form in 2-column name/phone at ≥640; progress/summary; card height stable. |
| `AuthLayout.tsx` | Brand panel left (photo + value props), form right; mobile compact violet header. |
| `HelpHub.tsx` | Masthead; intro card; 5 groups in a 3-up grid (not one row per group); remove duplicate contact CTA; 24px gaps. |
| `HelpArticleScreen.tsx` | 720 reading column, 18/30 body, 32 section gaps, sticky “On this page” at ≥1280 optional; related 2-up. |
| `NotFoundScreen.tsx` | Shared EmptyState on canvas, max 560, primary action. |

### 9.2 Discovery + attendee

| Screen | Checklist |
|---|---|
| `HomeScreen.tsx` | Masthead greeting; 3 rails within 1440; feed cap 720; shortcut rail cards 16; right rail 320; comments panel 320; remove duplicate mobile shortcut strip or compress to 5 chips; all headings normal `ink` (never light-on-dark). |
| `ExploreScreen.tsx` | Masthead "Explore"; search inside sticky bar; filter bar aligned to container, sticky under 76; 4-up 16:9 cards, 24 gaps; list rows 96px; section title 22; result count 13. |
| `EventDetailScreen.tsx` | Hero 16:9 inside content card; title 32; organizer strip; 8/4 split; ticket panel 360 sticky; sections as open content blocks with 16 radius; mobile ticket panel after summary; sticky CTA aligned to `compact`; remove duplicate CTA. |
| `RegistrationScreen.tsx` | 880 column; event summary card; 2-column field pairs; 8 section cards → 3 grouped sections; sticky action bar aligned; all cards same shadow; 24 gaps. |
| `PaymentScreen.tsx` | 880 two-column checkout: main (summary + MoMo) 560, summary 280; terminal states 420 centered; remove duplicate “MoMo number”; primary button full width in main column. |
| `BookingScreen.tsx` | 640 ticket card; QR + details 2-column at ≥640; actions: primary + “Add to calendar” + separated cancel; print layout preserved. |
| `BookingsScreen.tsx` | `content` 1200; tabs first; 2-up booking cards at ≥768 (or 1200 table); status tag near title; 16 radius; skeleton matches. |
| `SavedScreen.tsx` | Use Explore grid (2/3/4), 16:9, 24 gaps; empty state with action. |
| `EventPhotosScreen.tsx` | Header actions grouped right; 3/4/5/6 grid with 16 gaps; single Add photo CTA; 40px icon buttons; lightbox 20 radius. |
| `RateOrganizerScreen.tsx` | 640 card; stars in a compact 220px block; one H1; success card 420. |

### 9.3 Social + settings

| Screen | Checklist |
|---|---|
| `ProfileScreen.tsx` | Banner full-bleed to `page` gutter using var; identity card overlap -48; stats 3-up inside `content`; mosaic 2/3/4 with 16 gaps and max tile 280; segmented fit. |
| `UserProfileScreen.tsx` | Same; Follow max 200px (not full width); actions grouped; menu via `Sheet` or 160 popover. |
| `FollowListScreen.tsx` | `reading` 720; heading + followers/following tabs; 56px rows; 16 card. |
| `ChatListScreen.tsx` | `reading` 840; header + search; 72px rows with dividers; active chat state; 16 card. |
| `ChatThreadScreen.tsx` | Flex layout `h-[calc(100dvh-56px)]`; remove hard-coded heights; 680 max bubbles; one radius set; token type sizes; desktop side panel or centered 760; composer sticky. |
| `NotificationsScreen.tsx` | `reading` 720; header with “Mark all read”; 64px rows; shared EmptyState/Skeleton; 16 card. |
| `BlockedAccountsScreen.tsx` | `form` 720; card + footnote; danger unblock. |
| `AccountSettingsScreen.tsx` | `form` 760; profile header card; fields 2-up; Save right-aligned; danger link separate. |
| `SecuritySettingsScreen.tsx` | `form` 760; password card; sessions card; danger card with red header. |
| `NotificationSettingsScreen.tsx` | `form` 760; grouped cards; 56px rows; toggles right. |
| `PaymentMethodsScreen.tsx` | `form` 720; card row with trailing action; shared header. |
| `AccountHub.tsx` | Masthead; profile intro card; 3-up tiles; blocked count once; danger card. |
| `CommunityHub.tsx` | Masthead; intro; 3-up tiles; keep “Share update” in-hub (compose sheet) or mark external. |
| `AdminHub.tsx` | Masthead; 4 distinct destinations (fix duplicates); queue counts in intro. |
| `TicketsHub.tsx` | Masthead; next-event strip 16 radius; 3-up tiles; remove duplicate past/rate; counts on all or none. |
| `HostHub.tsx` | Masthead; 3 sections with 3-up tiles; picker tiles get a small “Choose event” affordance. |

### 9.4 Organizer

| Screen | Checklist |
|---|---|
| `MyEventsScreen.tsx` | `content` 1200; header actions (Create, Duplicate) top right; tabs; event cards 2-up or 3-up; row actions; single Create CTA. |
| `CreateEventScreen.tsx` | `content` 1200 two-column: main form 700 + sticky summary 320; sections as cards; cover 16:9; gallery 4-up 96; tiers list + editor; sticky Save/Publish bar; remove 14-section single column. |
| `OrganizerEventDetail.tsx` | `content` 1200; hero 16:9 max 480; summary + stats 4-up; 2-column: main (manage/tickets/attendees) + aside (actions/chat); remove duplicate actions; 16 radius. |
| `EventAnalyticsScreen.tsx` | `content` 1200; stat row 4-up; revenue chart + donut 2-up; 3 breakdown cards 3-up; one bar idiom; tabular numbers. |
| `GuestListScreen.tsx` | `content` 1200; H1; 2-column: form 360 + list 720; 2-up contact cards; sticky “Send invites”; CSV as secondary. |
| `SendInvitationsScreen.tsx` | `content` 1200; 2-column: channels/message 420 + recipients 640; sticky summary/send; QR card `surfaceMuted`; selected state primary. |
| `DiscountCodesScreen.tsx` | `content` 1200; H1; 360px create form + code list; 16 cards; empty state framed. |
| `RefundRequestsScreen.tsx` | `content` 1200; H1; stats; 2-up refund cards; shared StatusTag; deny as outline danger. |
| `BoostEventScreen.tsx` | `form` 760; H1 32; 3-up duration cards; warning banner; sticky Boost. |
| `PayoutSettingsScreen.tsx` | `form` 760 (keep); align heading scale; success block calmer (20px value, not 28 green); card shadow. |
| `QrScannerScreen.tsx` | Bare layout scrollable; camera card 16:9 max 560; recent check-ins 2-column at ≥1024; 16 radius frame; tokenised white; manual/search as tabs. |

### 9.5 Admin

| Screen | Checklist |
|---|---|
| `AdminDashboard.tsx` | `content` 1200; 4-up stats or 3+3 with 240 min; 2-column queues/activity; status card full width; consistent row padding; destructive queues tinted. |
| `AdminEventsScreen.tsx` | Tabs first, search second; 2-up event cards at desktop; 16 radius; thumb 64; no-op hover removed. |
| `EventReviewScreen.tsx` | 2-column: cover/preview 720 + decision panel 360 sticky; approve/reject stacked in aside; 16:9 cover; description 65ch. |
| `AdminUsersScreen.tsx` | Table within 1200; sticky header; role pills; actions in overflow menu; 44px rows. |
| `AdminReportsScreen.tsx` | H1; 2-up report cards; actions right-sized (not 800px); shared StatusTag. |
| `AdminSettingsScreen.tsx` | 1200; 8-up compact stat grid at ≥1024 (or table); gap 16; helper text inside card; danger card. |

---

## 10. Implementation blueprint and sequencing

### Phase 0 — Baseline and guardrails
- Capture full-page screenshots of every route at 375/768/1024/1440/1920 before changes.
- Record current test suite status (`npm test`, `npm run typecheck`, `npm run lint`, `npm run build`).
- Create a visual checklist keyed to this document.
- Do not change routes, copy, services or data.

### Phase 1 — Foundations (no screen edits)
1. `tokens.ts`: add new palette/type/radius/shadow/container tokens while keeping old names temporarily as aliases.
2. `cssVars.ts`: publish all new vars; derive tints against `#FFFFFF`.
3. `global.css`: add container classes, gutter var, page-ground layer, focus ring; keep `.page-container` as an alias during migration.
4. `tailwind.config.ts`: add semantic colours/radius/shadow/containers; tokenise gradients.
5. Add `components/ui/Brand.tsx`.
6. Run gates; verify no visual change yet (aliases map to old values until Phase 2 toggles them).

### Phase 2 — Shell, navigation, background
1. `PageBackdrop` → plain-ground/masthead modes; set route meta.
2. `AppShell` content widths; `PageHeader` masthead; `Footer` alignment.
3. `TopNav`, `MobileChrome`, `NavDrawer`, dropdown panels.
4. `AuthLayout`.
5. Verify every route for contrast, sticky offsets, and dark-on-dark headings.

### Phase 3 — Primitives
1. `Button`, `Form`, `Overlay`.
2. `Display` (StatusTag, Chip, EmptyState, Skeleton, SectionHeader).
3. `cards`, `hub`, `OrgKit`, `settingsKit`.
4. `SocialProfile`, `SuggestedUsers`, `PostFrame`/`Composer`/`CommentsPanel`.
5. Remove duplicate local implementations (PaymentMethods header, Registration SectionTitle, Refund/Admin status chips, local primary buttons).

### Phase 4 — Public + auth
Landing, Login, Signup, Help hub/article, NotFound.

### Phase 5 — Discovery + attendee
Home, Explore, Event detail, Event photos; then Registration, Payment, Booking, Bookings, Saved, Rate.

### Phase 6 — Social + settings + hubs
Profile, UserProfile, FollowList, Chats, ChatThread, Notifications, Blocked; all settings; 6 hubs.

### Phase 7 — Organizer
MyEvents, CreateEvent, OrganizerEventDetail, Analytics, Discounts, Refunds, Boost, GuestList, SendInvitations, QrScanner, Payout.

### Phase 8 — Admin
Dashboard, Events, Review, Users, Reports, Settings.

### Phase 9 — Polish and cleanup
- Remove dead primitives (`EventFeedCard`, unused `OrgCard`, `OrgSectionNav`) only after confirming zero imports.
- Consolidate brand marks, section headers, status chips, skeletons.
- Delete old aliases/tokens; final grep for raw hex, `rounded-[20px]`, `rounded-lg`, `p-3.5`, `py-3.5`.
- Update docs/screenshots and build stamp.

**Rule for every PR:** one phase, no functional edits, all gates green, screenshots at 3 widths.

---

## 11. Implementation risks and mitigations

| # | Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|---|
| 1 | `rounded-lg` is 24px and used 50× — changing the token resizes many cards silently | High | High | Migrate to semantic `rounded-card/control` first; keep `lg` mapped to 24 until the sweep is complete; visual diff per screen |
| 2 | Primary colour change misses hard-coded RGBA in `PageBackdrop`, `LandingScreen`, `tailwind.config` | High | Medium | Tokenise all gradients in Phase 1; grep for `43, 95, 255`, `27, 0, 85`, `#2B5FFF` |
| 3 | Removing the rich backdrop changes text contrast on hub headings; some text may become dark-on-violet instead of light | High | High | Add plain-ground/masthead modes; audit every `header: true` route; use `on-masthead` classes only inside the band |
| 4 | Route-meta tests may assert backdrop values | Medium | Medium | Update `src/test/route-meta.test.ts` intentionally; keep pattern/title/parent semantics unchanged |
| 5 | Navigation tests assert 4 bottom tabs, hover intent and ARIA contracts | Medium | High | Preserve DOM roles/labels/link count; restyle only; run `nav-hover`, `nav-keyboard`, `navigation`, `smoke` tests |
| 6 | Screens-render tests rely on text and route headings | Medium | Medium | Do not change user-facing copy or heading text during the redesign |
| 7 | Bottom tabs / sticky CTAs collide after height changes (56/64/68/72) | High | High | Define CSS vars for `--eh-topbar` and `--eh-tabbar`; use `calc()` everywhere; test at 320×568 and 768×1024 |
| 8 | `bare` layout `overflow-hidden` clips QR scanner content | High | High | Make `main` scrollable (`min-h-0 overflow-y-auto`) and remove the height lock |
| 9 | Font size increase changes line wrapping and card heights | Medium | Medium | Set card min-heights and 2-line clamps; verify truncation at 320/768/1440 |
| 10 | New semantic colours break Tailwind’s replaced palette | Low | Medium | Add names, never remove old names until the final sweep; typecheck + grep |
| 11 | Service worker serves stale CSS after deployment | Medium | Medium | Bump `webapp/public/sw.js` cache/version and build stamp when global CSS/assets change |
| 12 | Print ticket layout depends on radius/shadow | Low | Medium | Re-check `@media print` in `global.css` and Booking screen; keep `print-ticket` reset |
| 13 | Removing decorative photo hurts the "EventHub character" | Medium | Medium | Keep photos in landing/auth/event media, 3-4% grain in the masthead band, and the brand gradient |
| 14 | Changing primary from cobalt weakens recognition | Medium | Medium | Keep cobalt as a secondary brand accent, or choose the conservative option in §14; review against logo |
| 15 | Flutter app remains on the old palette while web is rebranded | High | Medium | Treat web as the target; document divergence; optionally mirror tokens to Flutter in a later stage |
| 16 | Per-screen width overrides reintroduce inconsistency | Medium | High | Make width a shell/route concern; ban new `max-w-[…]` in screens; lint for arbitrary values |

---

## 12. QA and acceptance criteria

### Build gates
- `npm run typecheck`
- `npm run lint` (zero warnings)
- `npm test` (all existing suites)
- `npm run build`

### Visual QA matrix
Every route at **320, 375, 768, 1024, 1280, 1440, 1920**:
- No horizontal scroll.
- One H1, aligned to the same left edge as the content.
- No dark text on the dark masthead/hero.
- Cards equal height within a row.
- No card wider than its grid track; no form field wider than 760.
- Sticky elements do not overlap (top bar, filter bar, bottom tabs, CTA).
- Focus rings visible on keyboard navigation.
- Touch targets ≥44px.

### Accessibility
- Text contrast ≥4.5:1; large text ≥3:1.
- All inputs have programmatic labels (verify the current `Field` renders accessible names).
- Icon-only buttons keep `aria-label`.
- `prefers-reduced-motion` respected.
- No keyboard traps in drawer/sheets; Escape closes.

### Visual regression checklist
- Landing, Home, Explore, Event detail, Tickets hub, Bookings, Saved.
- Registration, Payment, Booking.
- MyEvents, CreateEvent, OrganizerEventDetail, Analytics.
- Settings account/security/notifications, Profile, Chat.
- Admin overview/events/review/users/reports/settings.
- Login/Signup, Help hub/article, 404.

### Definition of done
1. All routes use one of the seven container widths.
2. No `rounded-[20px]`, `rounded-[24px]`, or card-level `rounded-lg` remains.
3. No raw hex/RGBA outside `tokens.ts`/`cssVars.ts` (except data-driven media and print resets).
4. One `Button` implementation, one `StatusTag`, one `SectionHeader`, one `Brand`.
5. No page renders a form or list wider than its specified container.
6. Flat white ground with violet brand fields (masthead, auth panel, footer) is consistent across public, auth, attendee, organizer and admin areas.
7. All existing routes, auth guards, booking/payment flows and local-first data operations are unchanged.

---

## 13. Decisions locked, and remaining open items

### 13.1 Locked for Stage 2 (confirmed by product owner)

| # | Decision | Consequence for the blueprint |
|---|---|---|
| 1 | **Primary colour `#4F46E5` indigo-violet.** Drives links, CTAs, active nav and the logo gradient. | Replaces `COLORS.primary` cobalt. All `tint()` derivations recompute automatically. |
| 2 | **Page ground is white, not violet.** Violet is the brand field (masthead, auth panel, footer, featured tiles), not a page-wide tint. | §6.2 canvas rows changed to `#FFFFFF` / `#FAF9FD`; the “violet canvas + radial washes” idea is dropped. Card separation now depends on `border` + `resting`, both required. |
| 3 | **Remove photographic backdrops from data pages.** | `routeMeta` backdrops: `rich` for `/` and `/landing`; `masthead` for hub routes; `none` elsewhere. Fixes the dark-on-dark heading bug at source. |
| 4 | **Auth becomes a split layout** — violet brand panel + 440px form. | `AuthLayout` restructured; `/login`, `/signup` move off the centered glass card. |
| 5 | **Web app only.** The Flutter app is out of scope. | Token values are recorded here in portable form for a future `lib/theme/` pass, but no Flutter files change in this project. |
| 6 | **Dark mode not in scope.** | No theme toggle; tokens may add dark values later. |

### 13.2 Remaining open items

1. **Landing hero photography.** Keep the current event photo at ~20% over `violetDeep` (recommended), or use the flat brand gradient. Only affects `/` and the auth panel.
2. **Hero density.** The calibrated 3.24:1 band (≈496px at 1600) holds search + chips + two CTAs. If a strict 4:1 band (400px) is preferred, the category chips must move below the band; that is a content decision, not a layout one.
3. **`violetDeep` hue.** Working value `#2A1454`. Reference #1's footer is `#1E0A3C`, which confirms the direction but is not copied. Adjust this one token if a bluer or warmer plum is wanted; nothing else depends on the exact hue.

### 13.2.1 Calibration outcome (Stage 1 closed)

Both references are measured and applied: `page` 1600, `wide` 1440, `content` 1200, header 76, landing hero 3.24:1, category tiles 1:1, rails fixed 320 with peek. No calibration item remains blocking. §0.1 records the method and the two earlier misreads that were corrected.

### 13.3 Interpretation note on “violet must be dominant”

The original brief asked for violet to become the dominant background identity; the product owner has since specified that the page ground should be a complementing white. These are reconciled as follows: **violet dominates through brand fields, not through page tint.** Every hub page opens with a full-bleed `#2A1454` masthead, the auth screen is mostly violet brand panel, the footer is violet, primary actions and active nav are indigo-violet, and featured tiles carry the brand gradient. The content area stays white so event photography, status colours and long-form text remain readable. This is a stronger interpretation of “dominant” than a lavender wash, because violet appears at full saturation in large, intentional blocks instead of at 4% under everything.

---

## 14. Immediate highest-impact fixes (if only a first slice is approved)

If Stage 2 must be delivered incrementally, this order gives the largest perceived improvement with the least risk:

1. **Fix the background/contrast bug** - plain white ground + violet masthead, remove rich backdrop from hubs; this alone makes the product look intentional.
2. **Add content widths at the shell** - 1600 page, 1200 content, 760 form; caps the worst 1616px screens.
3. **Unify card radius/shadow** — 16px + two shadows; remove 24/20 from cards; fix `Button md`.
4. **Rebuild the event card + Explore/Saved grid** — 16:9, equal heights, 4-up, 24px gaps.
5. **Rebuild the three checkout/states** — Registration 880, Payment 2-col, Booking 640 ticket.
6. **Fix the organizer detail** — hero, 2-column, de-duplicated actions.
7. **Settings/auth** — 760 forms, split auth.
8. **Navigation polish** - align nav/footer, 76px header, group menus left.

Everything else in this document can follow without changing the architecture.

---

*End of Stage 1 audit. No source files were modified. The only file written is this document.*
