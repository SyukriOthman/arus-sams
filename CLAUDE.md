# Arus-SAMS Mobile — context for Claude (read before changing code)

## What this is
- Native mobile app for **Arus-SAMS** (School Asset Management and Flood Mitigation System), UNIMAS FYP.
- Built with **Expo SDK 58 + React Native 0.88 + TypeScript + Expo Router**.
- It is the FYP2 replacement for the mobile side of the FYP1 PWA in `../arus-sams` (React + Vite).
- Same **Supabase** project as the web app (shared schema, Auth and Row-Level Security). Never use the service role key in this app.
- Progress, what was ported, fixes, and what is NOT built yet: **see `MODULES.md`** and update it when you finish work.
- Expo-specific rules (use `npx expo install`, routes live in `src/app/`, etc.): see `AGENTS.md`.

## Scope rules
- Mobile is a **field app**: QR auditing, read-only asset list, school profile + flood telemetry, own profile.
- Admin features stay on the web dashboard: asset registration and editing, Location Manager,
  staff management, Ministry Portal (superadmin), school profile editing.
- Superadmin cannot sign in to mobile (see `src/features/auth/AuthProvider.tsx`).

## Roles (from the `staff` table)
| Role | Mobile access |
|---|---|
| `headmaster` | Assets (+ Generate QR), QR Audit, School Profile (+ Force Sync), Profile |
| `asset_teacher` | Assets (+ Generate QR), QR Audit, School Profile, Profile |
| `standard_teacher` | Assets (read-only), School Profile, Profile |
Role checks live in `src/features/auth/roles.ts`. Drawer items in `src/components/DrawerContent.tsx`.

## Folder layout
```
src/app/                  routes only (Expo Router)
  _layout.tsx             root: providers + protected routes (signed in vs signed out)
  login.tsx, forgot-password.tsx
  (app)/_layout.tsx       signed-in drawer (PWA sidebar) + top bar + flood alert banner
  (app)/assets.tsx        Master Asset List
  (app)/audit.tsx         QR Audit Input
  (app)/school.tsx        School Profile + Early Warning Telemetry
  (app)/profile.tsx       My Profile
src/features/<module>/    data access (api.ts) and module components
src/components/           shared layout components; ui/ = Button, Card, Badge, Input, Screen, ErrorBox
src/lib/                  supabase client, SecureStore session storage, date/location helpers
src/theme/colors.ts       Tailwind colour values used by the PWA (navy slate-900, teal-600 accent)
src/types/database.ts     hand-written table types (TODO: generate with `supabase gen types typescript`)
```

## Conventions
- Each ported file starts with a comment naming its PWA source ("Port of PWA ...").
- Any behaviour change from the PWA is marked `FIX vs PWA:` in a comment and listed in `MODULES.md`.
- Keep Supabase queries in `src/features/<module>/api.ts`, not inside screens.
- Use theme colours from `src/theme/colors.ts`; no hard-coded hex in screens.
- Tap targets at least 44 pt (report MNFR06). Use `Button compact` for small buttons.
- Dates stored as local Malaysia date/time via `src/lib/format.ts` (never `toISOString().split('T')[0]`).

## Data used (Supabase tables / buckets)
`staff`, `schools`, `locations`, `assets`, `asset_inspection`, `log_history`, `school_station`,
`stations`, `water_data`; storage buckets `asset-images` (audit photos, QR PNGs) and `avatar`.
Location paths are built from `locations.parent_location_id` (Block › Floor › Room).
QR codes encode `assets.qr_code_id` only (format `{branch_code}-{00001}`), never `registration_no`.

## Scraper dependency
Only `requestForceSync()` in `src/features/telemetry/api.ts` depends on the iHYDRO scraper
(currently the FYP1 Python worker and its `schools.sync_requested` flag). The team may switch to a
Supabase Edge Function; if so, change only that function.

## Verify before finishing any change
```bash
npx tsc --noEmit                                    # typecheck
npx expo export --platform android --output-dir /tmp/check   # bundle check
```
