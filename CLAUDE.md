# Capsule — Project Context

*App name: **Capsule** (formerly working name "Tomorrow Fit"). Full source brief: `README.md`.*

## Repository
- GitHub: https://github.com/victorianeeser/capsule (**public**, default branch `main`)
- Because the repo is public: never commit `.env*` files, Supabase service-role keys, or any secrets. Only the Supabase anon key may be used client-side, and it lives in `.env.local` (gitignored).

## What it is
A mobile-first, installable web app (PWA) that puts the user's closet in their pocket. Two main moments:
- **At night:** plan tomorrow's outfit based on weather and what the day is (workday vs. off-day activities).
- **While shopping:** see what they already own and what they actually need (gaps).

This is a real, daily-use app, not just a class prototype: data must persist reliably, load fast on a phone, and work offline / on weak signal in stores. **Personal app (decided 2026-11-24): built for one user — the owner — only.** No accounts, sharing or multi-user features are planned; the case study presents other users as a hypothetical ("ideally this is just for me"). Don't propose backup/export, sign-in or social features.

## Problems it solves
- In stores, not knowing what's needed because the closet hasn't been reviewed → no purchase.
- Forgetting what's owned; rotating the same few pieces.
- Rushed mornings; weather not checked until outside.
- New 9–5 Mon–Fri job: wants work outfits planned ahead without repeating pieces in front of coworkers.

## Tech stack
- **Frontend:** React + Vite + TypeScript, Tailwind CSS
- **Backend:** Supabase — email auth, Postgres, Storage (private per-user bucket for photos)
- **PWA:** installable to iPhone home screen, full-screen; service worker + local cache for offline closet (items + images), sync when back online
- **Weather:** Open-Meteo (free, no API key); device location with saved home city as fallback
- **Background removal:** in-browser on upload (check library license before choosing)
- **Hosting:** Vercel or Netlify (shareable link)

## Core features (priority order)
1. **Closet** — add item (camera or upload → auto background removal → tag in a few taps, < 30 s per item); **batch-add via multi-photo upload**; tags: category (top, sweater, bottom, dress, outerwear, shoes — sweater added 2026-11-15; Lounge and Accessories were removed 2026-12-01: old Lounge pieces migrate to Bottoms, old Accessories to Tops), brand (optional, filled in from the photo filename — no brand box on the tag screen; shown under the name on item detail; searchable), size (optional — S/M/L for clothing, plus 0/2/4/6 for bottoms like jeans (trimmed 2026-11-30), 8/9/10 for shoes; added 2026-11-15, numbers 2026-11-16), color — **multi-select**, shown as round swatches in the same order the closet is sorted (White, Cream, Tan, Red, Burgundy, Pink, Orange, Yellow, Gold, Green, Dark green, Olive, Teal, Light blue, Blue, Navy, Lavender, Purple, Brown, Gray, Silver, Black, Pattern — 2026-12-01; Mustard removed and migrates to Gold, Red is a true red, Yellow lighter), **material** — multi-select (Cotton, Denim, Knit, Wool, Cashmere, Linen, Silk, Satin, Leather, Suede, Corduroy, Velvet, Fleece, Nylon; Suede/Silk/Satin/Velvet/Cashmere switch on Delicate; searchable and a Filter & sort row; "Denim" moved from colors to materials, old items migrate to Blue + Denim — 2026-11-30), quantity ("how many do you own" — log 10 identical leggings once; counts in totals and lets the piece repeat that many times; 2026-11-16), **type** (optional, picked under Category on the tag screen, `KINDS` in `types.ts`, lightest → heaviest: Tank/Short sleeve/Long sleeve; Shorts/Skirt/Leggings/Pants/Jeans/Sweatpants; etc. — pieces without one get a guess from their name via `kindOf`; searchable; 2026-12-01), warmth (light/mid/warm), dress level — **multi-select** (casual/work/going out/athletic), context (work/weekend/both), **your own tags** (optional free-text labels like Interview/Vacation, typed on the tag screen with earlier tags offered as chips; searchable; shown as # chips on item detail and as a filter row on Closet — 2026-11-24); a **Pieces | Outfits** toggle as two icons (shirt / shirt + pants) in the top-right of the Closet header (2026-12-01; Outfits = your saved outfits grid with **Edit** and **Plan it**, `?view=outfits` — Edit opens the outfit on the Canvas (`draft.outfitId`) and Outfit details saves the changes in place), topped by a **Snap your outfit** card (`/closet/snap`, 2026-11-24): take/choose a photo of what you're wearing, tap each piece, pick from the 3 closest closet pieces by color (`colorDistance` vs each piece's photo color; category chips + Show more), then save — the outfit lands in Outfits with your photo as a round badge, and "Wearing it today" (on by default) also plans it for today and logs every piece as worn; grid filtered by category (all category chips wrap so every one is visible at once — 2026-12-01), dress level lives in Filter & sort only (the chip row was removed 2026-12-01), a floating **+** bottom-right to add items, plus a **Filter & sort** panel (color as the same round swatches as the tag screen, material, dress level, warmth, size, your tags; sort newest/oldest/most worn/least worn/color/A–Z — 2026-11-16; **Color** sort (the default, listed first) splits the grid into labeled sections per category (Tops · 2, Bottoms · 4…), each ordered by color starting with white (Bottoms split into their own groups — Jeans, Athletic (shorts + leggings), Sweats, Pants, Skirts, Other bottoms — each in color order) (`CLOSET_COLOR_ORDER`: white, cream, tan → rainbow in swatch order (red … green → blue → purple) → brown, gray, silver, black) and, within a color, by **type** lightest → heaviest — 2026-12-01); search ("black jeans" — every word must match the name, brand, colors, your tags (a leading # is ignored), material, category, dress level, warmth, worn for, size or "delicate"); item detail (photo, tags, times worn, last worn, **In N saved outfits** as tall cards in the calendar's collage layout — tap or See all → `/closet/item/:id/outfits` (`ItemOutfits`, the Outfits grid filtered to that piece, with Edit / Plan it), edit, **Replace photo** (keeps tags and wear history; new photo is cut out too) and Remove background side by side, delete).
2. **Closet audit** (onboarding + anytime) — one category at a time; per item: Keep / Donate / Need to replace. "Need to replace" auto-adds to Gaps. Onboarding prompt: "Start with your 15 favorite pieces" — never force a full upload.
3. **Shopping mode** — quick view by category; "do I already have this?" search; Gaps list (manual / audit / nudge, e.g. no warm outerwear when forecast < 40°F); count check ("14 black tops"); "Would this go with…" (snap in-store photo, view next to owned pieces; not saved unless "I bought it"); Wishlist.
4. **Planner** (calendar flow modeled on the Fits app — updated 2026-11-11) — **Day view**: the day's weather sits top-right next to the Planner title as a pill with a small weather icon + high / low (`DayWeatherPill`; replaced the Today button, 2026-12-01), week strip (Sun–Sat), selected date, swipe left/right between days (neighbors peek); a day can hold **multiple outfits stacked vertically** — scroll down for the next one (e.g. Work, then Gym), each card with its own dark occasion tag (same style as the day-type chip), "Suggested" tag + one-line reason, "Add a note…", and "+ Add another outfit" at the bottom; **Month view**: calendar grid with an **Outfits | Colors** toggle (remembered on the device; 2026-11-24): Outfits shows a small version of that day's outfit arrangement, Colors shows a strip of color blocks (one row per piece, outer layer on top, shoes at the bottom). Each piece's block is its **real color pulled from the photo** (`src/lib/color.ts`, stored as `item.swatch`); pieces without a photo use their tag colors (`SWATCH` map in `types.ts`, "Pattern" striped). In Colors mode, tapping a planned day opens **Outfit colors** (`/planner/colors?id=`): the outfit on the left, its palette on the right — tap the photo to pull a color (eyedropper), tap a block to replace/remove it, "+ Add color" picker, "Reset to photo colors". Edits are saved per day (`planned.palette`). Empty days show "+". Month has a floating + bottom-right that starts an outfit for tomorrow (date changeable on Outfit details); the Day view keeps its dashed "+ Add another outfit" button (2026-11-24). **Add outfit**: options (Suggested / Saved outfits / Outfit photo) + category-filtered grid with multi-select → **Canvas** (free-arrange collage; tap a piece to get Smaller / Bigger / Flip / Duplicate / Remove / Done plus a drag-to-resize dot — duplicates allow layering or a pair of shoes; heart button saves the outfit to Favorites; toolbar action otherwise: Add clothes — 2026-11-16) → **Add clothes** bottom sheet → **Outfit details** (note, date, occasion chips that wrap so all show, "Save to Outfits" switch — the Weather and "Private to you" rows were removed 2026-12-01) → Save. When the build starts from **Closet → Outfits** (`draft.forOutfits`), Outfit details saves a reusable outfit straight to Outfits with no date; "Also plan it for a day" optionally plans it too (2026-11-30). Weekly routine set once (default Mon–Fri = Work 9–5), any day overridable; off days: multi-select activities (brunch, errands, going out, gym, lounging, game day); optional Sunday "Plan the week" for 5 workdays.
5. **Home, worn log, favorites** — Home tab is the dashboard and **opens on the morning state by default** (changed 2026-11-12): "Good morning", today's weather, more room above the greeting (2026-12-01), today's outfit card — **dark brown** (`.on-ink` in `index.css` flips the color tokens inside it so text, the day-type tag and buttons go light-on-dark; the clothing tile stays light; 2026-12-01) — with pill-shaped "Change it" / "Wore it" (once logged, "✓ Wore it" is a dark grey `slate` pill with white text) (logs every piece with date) and a "No outfit needed today" link (marks the day skipped, with Undo), then "For you" cards (**Month in color**, Plan your work week — the Favorites card was removed 2026-12-01; favorites live in Closet → Outfits). **Month in color** (`MonthInColor` in `Home.tsx`, 2026-12-01): an overview card ("December in color", "Mostly cream, gray, black" + a proportional color bar) built from the wear log (each worn piece counts its first color tag); shows last month until this month has 3+ wears; empty state prompts "Wore it". Tap → `/colors?m=YYYY-MM` (`MonthColors`): month arrows, a big color bar, and each color with times worn, %, and the pieces behind it (tap → item). **Stats tab** (`/stats`, `Stats` in `src/screens/Shop.tsx`; 2026-12-01 — combines the old Closet stats and Going shopping? cards, which left Home): the main focus is **% of pieces worn** in the last 30 days and **What you own** (count per category, 3×2; tap a card → `/stats/:cat`, that category’s pieces most worn first with times worn, back returns to Stats), then a row of 3 side-scrolling cards (`WearCard`: Most worn, Least worn, "Not worn in 60 days" — up to 3 pieces each, "+ N more"; idle = by last wear, or date added if never worn, with a **Donate?** button that marks the piece Donate), and a **Going shopping?** card at the bottom (gaps + wishlist chips) that opens Shopping mode (`/shop`: Do I already own this? search, Would this go with…, top gaps, Wishlist; back returns to Stats). The Tomorrow/Today peek cards were removed 2026-11-16. **Favorites** page (`/favorites`) lists hearted outfits with "Plan it" and remove. Evening state: tomorrow's suggested outfit with weather/day type ("Change it" → Add outfit, "Looks good" → saves to Planner, "No outfit needed tomorrow") + the same For you cards. **Outfits are suggested automatically only on work days or off days with activities picked** — weekends/off days show "Nothing planned" with "Suggest one" / "Build my own" (2026-11-16). Favorite outfits for reuse; nudges for pieces not worn in a while, Sunday plan-the-week reminder, weather-driven gaps.

## Suggestion rules (rule-based, no AI in v1)
- Work day → only items with context work or both, dress level work or casual.
- < 50°F → include outerwear or a warm layer. < 40°F → warm outerwear required.
- Rain → include outerwear; skip items tagged "delicate" (optional tag).
- Only suggest on its own on work days or off days with activities; never on a "No outfit needed" day.
- **Each upcoming day gets a different outfit** (2026-12-01): `suggestFor` in `store.tsx` walks forward from today, and every still-unplanned day's suggestion counts as used for the days after it (same repeat window + Mon–Fri rule). Planned outfits in the repeat window count too.
- Avoid pieces worn in the last 3–5 days (a piece with quantity N can be used N times in that window). On workdays, no repeating a piece within the same Mon–Fri week.
- Match dress level to activity (going out → going-out pieces, gym → athletic).
- Structure: (top + bottom) or dress, + shoes, + outerwear if needed.
- **Outfits are centered on the photos themselves** (2026-12-01): `Collage` measures each photo's shape (`useAspects` in `components.tsx`) and centers what you see, not the square box around each piece (tall leggings used to pull outfits left). A fresh auto-arranged outfit opens centered on the Canvas too (`centerLayout`); once you move or edit a piece it stays put.
- **Shoes are always shown as a pair** in suggested/auto-arranged outfits: the shoe plus a flipped copy, stacked under the top in the left column (`autoLayout` in `src/components.tsx`, 2026-11-24). The copy is only in the layout — the outfit still lists the shoe once, so wear counts stay right.
- If an outfit can't be built, say what's missing and offer to add it to Gaps — shown as a **Missing … block** (`MissingPieces` in `components.tsx`) with "Add {piece}" (→ Add items) and "Add to Gaps" (turns into "✓ In your Gaps"), on Home and Planner suggestions (2026-11-24).

## Data model (starting point)
- `profiles` — user id, home city, temperature unit, weekly routine (JSON per weekday)
- `items` — id, user_id, image_url, name, brand, size, quantity, category, kind, colors[], materials[], swatch (photo color hex), warmth, dress_levels[], context, delicate, tags[], status (active/donate/replace), times_worn, last_worn_at, source_filename, created_at
- `outfits` — id, user_id, item_ids[], layout (JSON: per placed piece item_id, key, x, y, size, flip — the same piece can appear twice), is_favorite, photo_id (your own outfit photo, optional), created_at
- `planned_days` — id, user_id, date, day_type (work/off), activities[], no_outfit_needed (on-device: `skipped` dates)
- `planned_outfits` — id, user_id, date, outfit_id, occasion (e.g. work, gym, going out), position (order within the day), note, palette[] (hand-edited day colors, optional) — a day can have several (added 2026-11-11)
- `wear_log` — id, user_id, item_id, outfit_id, worn_on
- `gaps` — id, user_id, label, category, source (manual/audit/nudge), resolved
- `wishlist` — id, user_id, image_url, note, price, created_at
- Row-level security on every table: users see only their own data. Photos in a private per-user Storage bucket.

## Screens and navigation
Bottom tab bar: **Home · Planner · Closet · Stats** (2026-11-11: Home tab added; Settings opens from a button in Home's top-right; 2026-12-01: Stats tab added — stats + shopping in one, `/shop/*` sub-screens belong to it; "Planner" renamed from "Tonight" 2026-11-10). Clickable wireframes + prototype live on the Figma **Wireframes** page.
1. Welcome (no sign-in — personal app)
2. Onboarding: weekly routine + home city → add first 15 pieces
3. Home — morning (default): today's outfit, "Wore it", tomorrow peek, For you cards — *Home tab*
4. Home — evening: tomorrow's suggestion + weather + For you cards — *Home tab*
4a. Planner Day / Month views, Add outfit, Canvas, Add clothes sheet, Outfit details, Off-day activities — *Planner tab*
5. Closet grid + filters + search — *Closet tab*
6. Add item (camera/upload → background removal → tags) — *Closet tab*
7. Item detail — *Closet tab*
8. Closet audit flow — *Closet tab*
9. Stats + Shopping mode (wear stats, search, counts, gaps, "would this go with") — *Stats tab*
10. Wishlist — *inside Shopping mode*
11. Plan the week — *Planner tab*
12. Settings (routine, city, units, account) — *opened from the settings button on Home (back returns to Home)*

## Design direction
- Hi-fi screens and design system coming from Figma; match them once shared. Brand guidelines live on the Figma **Branding** page (mood board on the **Inspo** page).
- **Brand (updated Nov 10 2026 — browns & beiges, so the clothes bring the color):** calm, refined, a little romantic. Logo = script "C" that doubles as a hanger + light italic serif "apsule" + Inter tagline "outfit planner ⁘ closet tracker".
- **Browns for hierarchy** (2026-12-01): `--color-brown` `#7A5A41` (dark mode `#C9A887`) for small caps eyebrows, text links (See all, Edit), icon glyphs and the Stats progress bar; `--color-brown-soft` `#EFE5DA` (dark `#3A2F26`) behind card icons, empty-state icons and the Suggested pill. Keep it subtle — headings and buttons stay Espresso.
- **Palette:** Espresso `#3E372E` (primary, text, dark surfaces), Stone `#A5A099` (accent, secondary fills — too light for small text on Cloud), White `#FFFFFF` (**app background** — changed from Cloud on 2026-11-11; also raised/shadowed surfaces like outfit cards, sheets, the canvas), Card `#F6F4F1` (flat cards/tiles on white), Cloud `#EEEBE7` (chips, subtle fills), Tile `#EAE5DF` (backdrop behind clothing photos — dark enough that white/cream pieces show; `bg-tile`, added 2026-11-24), Black `#000000` (max-contrast text). Warning/error colors not chosen yet. (The Figma swatch for Espresso is still labeled "Forest" — old name.)
- **Type:** headings in SFT Schrifted Serif Light Italic (**trial font — needs a license before launch**; free stand-in used in Figma research slides: Instrument Serif Italic, OFL), body/labels/UI in **Inter** (Google Fonts, OFL — DM Mono was tried 2026-11-24 after critique feedback, switched back to Inter 2026-12-01), Imperial Script for the C monogram only. Treatment (see Figma Concept page): small caps eyebrow → large serif-italic headline → Inter body; section names in serif italic.
- Generous spacing, clear hierarchy, no busy UI, thumb-friendly tap targets.
- **Buttons and search bars are pills** (2026-12-01): `rounded-full`, compact — `Button` is `py-[11px] text-[15px]`, outlines `border-[1.2px]`, search bars `px-4 py-2.5`, dashed "+ Add…" buttons `h-11`. No big square-cornered buttons anywhere. (Text inputs in forms and cards/banners keep `rounded-md`.)

## Current build status (2026-11-16)
The app is **fully functional on-device** (no backend yet). Decisions made with the user:
- **Storage:** everything saves in the browser's IndexedDB via `idb-keyval` (`src/lib/db.ts`: one JSON state record + photos as Blobs). No accounts — it's a personal app, and the Welcome screen replaces Sign in. Data safety comes from using it as an installed Home Screen app on the iPhone (iOS doesn't purge installed web apps' storage the way it does Safari websites). **Supabase is optional**, only if phone ↔ laptop sync is wanted later: swap `src/lib/db.ts` + the store's save/load without touching screens.
- **Photos:** the user's own, added via multi-photo upload or camera. **Background removal** runs in the browser with `@imgly/background-removal` (AGPL-3.0 — OK because the repo is public; uses the graphics chip via WebGPU when available — model `isnet_fp16` — and falls back to the CPU with `isnet_quint8`; models download on first use and are cached by the service worker; 2026-11-16). Photos are shrunk to ≤900 px WebP, cut out, speck-cleaned and cropped (`src/lib/images.ts`).
- **Weather:** Open-Meteo forecast + geocoding (`src/lib/weather.ts`), cached 30 min and reused offline.
- **Outfit rules:** `src/lib/suggest.ts` implements the Suggestion rules above (work/off day, activities → dress level, <50°/<40°/rain layers, delicate skipped in rain, no repeats within `repeatDays` (default 4) and none Mon–Fri on workdays, explains each pick, lists what's missing → Gaps). Dress level now includes **Athletic** (for Gym) and is multi-select (an item fits a day if any of its levels match). **Sweaters** count as tops (preferred under 50°, avoided at 75°+). Uploads whose **edges** are mostly transparent (your own cut-outs) skip background removal and are only cropped; everything else is cut out — including WebP/PNG product photos that have a few transparent pixels (fixed 2026-12-01; the old check skipped those). Cut-outs interrupted by closing the app resume on next open, a failed cut-out shows a toast, and every photo piece has **Remove background** (item page, and "Background still showing? Remove it" on the tag screen) to redo it. Uploads keep the photo filename and prefill name/brand from it ("Brand - Name.jpg" → brand + name; camera names like IMG_1234 are ignored).
- **State/actions:** `src/lib/store.tsx` (React context). Types in `src/lib/types.ts`. Home greeting follows the time of day; `/home` = today, `/home/evening` = plan tomorrow.
- **Add outfit options** are Suggested / Favorites / Recent (the wireframe's "Outfit photo" option was replaced so every option works).
- **PWA:** `vite-plugin-pwa` — installable, offline app shell, runtime caching for weather, model files and fonts. Icons in `public/` (192/512/apple-touch).
- **Motion** (2026-11-17, CSS only, no library; an exit cross-fade between pages was tried and reverted 2026-12-01): `src/lib/motion.tsx` picks each screen's entrance — going deeper slides in from the right, Back slides in from the left, tab/view switches (Home, Planner Day↔Month, Closet) cross-fade, Add clothes rises as a sheet. Classes and timing tokens (`--ease-out`, `--dur-screen`, `--dur-fast`) live in `src/index.css`; `.press` gives tap feedback, `.unfold`/`.pop-in` for panels and swapped cards. Turned off when the phone asks to reduce motion.
- **Dark mode** (2026-11-24): Settings → Appearance → Light (default) / Dark / Match my phone, saved as `profile.theme`. `src/lib/theme.ts` sets `<html data-theme>`; `index.html` applies it before first paint (from `localStorage` `capsule:theme`). Dark values override the same tokens in `src/index.css` (`:root[data-theme="dark"]`), so screens need no changes — just use tokens. Clothing always sits on a light backdrop in both modes (`bg-tile` behind photos and every outfit collage, `bg-board` for the canvas) so dark and white pieces both show. Always-dark surfaces (canvas frame/toolbar) use `ink`, `ink-2`, `on-ink`.
- **Toasts** (2026-11-24): `toast('Outfit saved')` from `src/lib/toast.tsx`; `<Toaster />` in `App.tsx` shows a small dark pill at the top for ~2 s. Used after saves, adds, removes and status changes (outfit saved/removed, added to plan, wore it, favorites, photos added, piece tagged/deleted, gaps, wishlist, colors saved, settings saved). Keep quick or obvious steps (Undo, audit Keep) silent. New actions that change data should toast too.
- **Tag screen layout** (2026-11-30): photo, name, Category (3×2 grid, all visible), Color swatches (names of picks shown top-right), Size; everything else (material, warmth, dress level, worn for, quantity, your tags, delicate) folds into **More details** with a one-line summary.
- **Demo:** Settings → "Load demo closet" adds silhouette pieces; Settings → "Erase everything" resets the device.
- Still to do for v1: deploy (Vercel/Netlify) and install on the iPhone Home Screen, warning/error colors. Optional: Supabase sync between phone and laptop.

## Build phases
1. **Setup** — scaffold, design tokens, PWA manifest, deploy pipeline (Supabase sync optional, no auth needed)
2. **Closet** — add/edit/delete, photo upload (camera + multi-photo batch) with background removal, tags, grid, filters, search
3. **Audit + Gaps** — audit flow, gaps list
4. **Planner** — weather, weekly routine, activity picker, suggestion rules, outfit builder, save plan
5. **Morning + logging** — morning view, worn log, favorites, no-repeat logic
6. **Shopping mode** — search, counts, "would this go with," wishlist
7. **Offline + polish** — caching, loading/empty states, error handling, final match to Figma

## Out of scope (future roadmap)
- Calendar integration (decided 2026-11-10: not in v1). Preferred future approach: paste a private `.ics` calendar link in Settings; events add detail on top of the weekly routine (which stays the default), with keyword → dress-level mapping. Full Google/Apple OAuth sync is a later, heavier option.
- AI outfit suggestions and auto-tagging from photos
- Importing items from receipts or product links
- Sharing outfits with friends / multiple users (case-study hypothetical only — not planned)
- Packing lists for trips
- Native iOS app

## Definition of done (v1)
- Open it from the iPhone Home Screen, add items in < 30 s each, see closet offline.
- Nightly: tomorrow's weather + sensible outfit for a workday or weekend activity.
- In store: check what's owned and see gaps list.
- Data persists across sessions on the phone (installed web app); laptop sync only if Supabase is added.
- UI clean, consistent, ready to swap to the Figma design system.

## Working rules
- **Finish one phase fully (working and tested) before starting the next.**
- **Mobile-first:** design and build for a 390px-wide phone screen; test at iPhone viewport throughout.
- **Desktop demo mode:** on wider screens, render the app in a centered phone-width column on a clean neutral background (for in-class laptop demos).
- **Adding items** must support both the phone camera and multi-photo upload (batch-add the closet).
- **Design tokens:** all colors, type, and spacing defined as tokens (CSS variables / Tailwind theme) — no hard-coded values in components — so the Figma system can be swapped in later. Token names should match the "15 Design tokens" board on the Figma Branding page (e.g. `--color-bg`, `--color-primary`, `--font-display`, `--text-body`, `--space-1…8`, `--radius-sm/md/lg/full`, `--shadow-card`, `--shadow-overlay`).
- **Ask before** adding any new dependency or changing the plan.
