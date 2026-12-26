# Arus-SAMS Mobile — context for Claude (read before changing code)

## What this is
- Native mobile app for **Arus-SAMS** (School Asset Management and Flood Mitigation System), UNIMAS FYP.
- Built with **Expo SDK 58 + React Native 0.88 + TypeScript + Expo Router**.
- It is the FYP2 replacement for the mobile side of the PWA in the repo root, `../src` (React + Vite).
  It follows the **`Sarawak-Refactoring`** branch of `SyukriOthman/arus-sams`, not the old fork. First port was from commit `9622da4`.
- Same **Supabase** project as the web app (shared schema, Auth and Row-Level Security). Never use the service role key in this app.
- Progress, what was ported, fixes, and what is NOT built yet: **see `MODULES.md`** and update it when you finish work.
- Expo-specific rules (use `npx expo install`, routes live in `src/app/`, etc.): see `AGENTS.md`.

## Scope rules
- Mobile is a **field app**: QR auditing, asset list (with disposal requests and evacuation actions), school profile +
  flood telemetry, evacuation task board, moving and returning assets by scanning (room QR, then asset QRs), own profile.
- Admin features stay on the web dashboard: asset registration and editing, Location Manager,
  staff management, Ministry Portal (superadmin), school profile editing.
- Disposal: only the Headmaster requests (comment and photo). Only the Ministry approves or rejects, on the web. The final
  "Dispose Asset" step is also on the web until disposal scanning is built.
- Superadmin cannot sign in to mobile (see `src/features/auth/AuthProvider.tsx`).

## Roles (from the `staff` table)
| Role | Mobile access |
|---|---|
| `headmaster` | Assets (+ Generate QR, request disposal), Return Assets, QR Audit, School Profile (+ Confirm Evacuation, Force Sync, End Evacuation), Evacuation Tasks, Profile |
| `asset_teacher` | Assets (+ Generate QR), Return Assets, QR Audit, School Profile (+ Confirm Evacuation, Force Sync, End Evacuation), Evacuation Tasks, Profile |
| `standard_teacher` | Assets (read-only), School Profile, Evacuation Tasks (claim / mark evacuated), Profile |
Move Assets is in the menu for `headmaster` and `asset_teacher`, and for `standard_teacher` only during an evacuation.
Return Assets only saves when the scanned room is the asset's Home Room, and is blocked during an evacuation.
There is no return without scanning on mobile.
Protect-in-Place assets (`assets.is_movable` = false) are listed in School Profile (also with no evacuation) and Evacuation Tasks. A Flood Move
warns before moving one, and warns when a Safe Zone is full (`locations.max_capacity`). Neither blocks the move.
Evacuation Tasks is only in the menu while the school has pending or in-progress evacuation orders.
Role checks live in `src/features/auth/roles.ts`. Drawer items in `src/components/DrawerContent.tsx`.

## Folder layout
```
src/app/                  routes only (Expo Router)
  _layout.tsx             root: providers + protected routes (signed in vs signed out)
  login.tsx, forgot-password.tsx
  (app)/_layout.tsx       signed-in drawer (PWA sidebar) + top bar (the PWA removed the alert banner)
  (app)/evacuation.tsx    Evacuation Tasks (Live Evacuation Task Board)
  (app)/move.tsx          Move Assets (scan room, then assets)
  (app)/return.tsx        Return Assets (scan Home Room, then assets)
  (app)/assets.tsx        Master Asset List
  (app)/audit.tsx         QR Audit Input
  (app)/school.tsx        School Profile + Early Warning Telemetry
  (app)/profile.tsx       My Profile
src/features/<module>/    data access (api.ts) and module components
src/components/           shared layout components; layout/AuthLayout; ui/ = AppText, Button, Card, Badge, Input, Screen, ErrorBox
src/lib/                  supabase client, SecureStore session storage, date/location helpers
src/theme/colors.ts       Tailwind colour values used by the PWA (navy slate-900, teal→emerald gradient)
src/theme/typography.ts   PWA fonts: DM Sans (body) and Sora (headings), loaded in src/app/_layout.tsx
src/types/database.ts     hand-written table types (TODO: generate with `supabase gen types typescript`)
```

## Conventions
- Each ported file starts with a comment naming its PWA source ("Port of PWA ...").
- Any behaviour change from the PWA is marked `FIX vs PWA:` in a comment and listed in `MODULES.md`.
- Keep Supabase queries in `src/features/<module>/api.ts`, not inside screens.
- Use theme colours from `src/theme/colors.ts`; no hard-coded hex in screens.
- Import `Text` from `@/components/ui/AppText`, not from `react-native`: it applies the PWA fonts
  (pick the weight with `fontWeight`; headings >= 18pt bold use Sora, or pass `font="display"`).
- Tap targets at least 44 pt (report MNFR06). Use `Button compact` for small buttons.
- Dates stored as local Malaysia date/time via `src/lib/format.ts` (never `toISOString().split('T')[0]`).

## Data used (Supabase tables / buckets)
`staff`, `schools`, `locations`, `assets` (incl. `home_location_id` for evacuated assets), `asset_inspection`,
`log_history`, `school_station`, `stations`, `water_data`, `evacuation_orders`, `asset_move_requests`;
RPCs `generate_evacuation_plan` and `execute_approved_asset_move`;
Realtime on `assets` (UPDATE) and `evacuation_orders`; storage buckets `asset-images` (audit photos, QR PNGs), `avatar` and
`disposal-evidence` (disposal photos, 512 KB limit).
Location paths are built from `locations.parent_location_id` (Block › Floor › Room).
QR codes encode `assets.qr_code_id` only (format `{branch_code}-{00001}`), never `registration_no`.
Room QR codes encode `{branch_code}-LOC-{location_id}` (see `src/features/move/roomQr.ts`; printed by the web Location Manager).

## Scraper dependency
Only `requestForceSync()` in `src/features/telemetry/api.ts` depends on the iHYDRO scraper
(currently the FYP1 Python worker and its `schools.sync_requested` flag). The team may switch to a
Supabase Edge Function; if so, change only that function.

## Verify before finishing any change
```bash
npm test                                            # disposal, return, audit and evacuation rules (tests/)
npx tsc --noEmit                                    # typecheck
npx expo export --platform android --output-dir /tmp/check   # bundle check
```
