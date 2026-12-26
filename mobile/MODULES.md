# Arus-SAMS Mobile: module progress tracker

This app is a React Native (Expo SDK 58 + TypeScript) port of the **mobile screens that already
exist in the PWA** (now in the repo root, `../src`). It follows the **`Sarawak-Refactoring`** branch of
`SyukriOthman/arus-sams`, not the old fork; the first port was from `9622da4`. New FYP2 features are listed at the
bottom and are **not built yet** on purpose.

Update the status column when a module is finished, so a new Claude session (or teammate) can
pick up where the last one stopped.

Status key: ✅ done · 🟡 in progress · ⬜ not started · ⏸ deferred to FYP2

## Ported modules (existing PWA features)

| # | Module | Status | PWA source | Mobile files |
|---|---|---|---|---|
| M0 | Project setup, theme, UI kit, Supabase client | ✅ | `src/supabaseClient.js`, `components/ui/*` | `src/lib/*`, `src/theme/colors.ts`, `src/components/ui/*`, `src/types/*` |
| M1 | Auth: login, forgot password, session, roles | ✅ | `features/auth/Auth.jsx`, `ForgotPassword.jsx`, `hooks/useArusAuth.js` | `src/app/login.tsx`, `src/app/forgot-password.tsx`, `src/features/auth/*` |
| M2 | App shell: drawer (sidebar), top bar | ✅ | `components/Sidebar.jsx`, `TopMobileBar.jsx`, `App.jsx` | `src/app/_layout.tsx`, `src/app/(app)/_layout.tsx`, `src/components/DrawerContent.tsx`, `TopBar.tsx` |
| M3 | Master Asset List (read-only) + QR view/share/print/generate | ✅ | `features/assets/AssetMasterList.jsx`, `AssetAnalytics.jsx`, `hooks/useAssets.js` | `src/app/(app)/assets.tsx`, `src/features/assets/*` |
| M4 | QR Audit Input (camera, image, manual, audit form) | ✅ | `pages/MobileAudit.jsx` | `src/app/(app)/audit.tsx`, `src/features/audit/*` |
| M5 | School Profile (view) + flood telemetry dashboard | ✅ | `components/SchoolProfile.jsx`, `features/telemetry/SchoolFloodDashboard.jsx` | `src/app/(app)/school.tsx`, `src/features/school/*`, `src/features/telemetry/*` |
| M6 | My Profile (avatar, change password) | ✅ | `features/auth/UserProfile.jsx` | `src/app/(app)/profile.tsx`, `src/features/profile/*` |
| M7 | Sarawak_Refactoring sync: new theme and fonts, auth screens, sidebar, asset list workflows | ✅ | see "Sarawak_Refactoring sync" below | see below |
| M8 | Evacuation workflow: Confirm Evacuation, Live Evacuation Task Board, Evacuation Tasks menu item | ✅ | `features/telemetry/EvacuationTracker.jsx`, `useFloodDashboard.js`, `DashboardHeader.jsx`, `Sidebar.jsx` | `src/app/(app)/evacuation.tsx`, `src/features/evacuation/*`, `src/features/telemetry/*` |

## New mobile features (not in the PWA)

| # | Module | Status | Files |
|---|---|---|---|
| N1 | Move Assets: scan the room QR, then each asset (flood and normal moves) | ✅ tested on a phone; Asset Teacher approval and the not-a-safe-zone warning still to test | `src/app/(app)/move.tsx`, `src/features/move/*`, continuous mode in `src/features/audit/QrScanner.tsx` |
| N2 | Return Assets: scan the Home Room QR, then each evacuated asset | ✅ tested on a phone | `src/app/(app)/return.tsx`, `src/features/return/*`, scanning shared with N1 in `src/features/move/RoomScan.tsx` |

**Move Assets rules**
- Room QR format is `{school code}-LOC-{location_id}` (e.g. `YBA1346-LOC-00012`). Labels are printed in the web
  dashboard's Location Manager (`src/utils/roomQr.js`). Change both files together.
- **Flood move** (the school has pending or in-progress evacuation orders): all school roles. The scanned room is saved as the
  temporary location even if the plan chose another room; the home room is kept. A room that is not a safe zone shows a warning.
- An asset that is not on the evacuation list is added as an evacuated order. The database only lets Headmasters
  and Asset Teachers add orders, so a Standard Teacher is told to ask one of them.
- **Protect in Place** (rule F24): in a flood move, an asset with `is_movable` false shows a popup with its reason before
  anything is saved: Cancel or Move Anyway. No popup for normal moves, for Return, or for an asset already evacuated.
- **Full Safe Zone** (rule F21): in a flood move, the room card shows the places used and warns when the Safe Zone is full.
  It never blocks. Every asset recorded in the room counts against `locations.max_capacity`, as in
  `generate_evacuation_plan`. Counted when the room is scanned and again after each saved asset. If the count fails, the
  move is still saved. Both rules are tested in `tests/evacuation.test.ts`; not tested on a phone yet.
- **Normal move**: Asset Teachers need a move request approved by the Headmaster for that room. The Headmaster can move
  directly; it is still saved in `asset_move_requests`.
- Needs internet. The offline queue is not built yet.

**Return Assets rules** (tested in `tests/return.test.ts`)
- Headmaster and Asset Teacher only. The list shows every asset with a Temporary Location and its Home Room.
- Right room: the asset goes back to its Home Room, and the database trigger marks its evacuation order `returned`.
  Wrong room: the correct Home Room is shown and nothing is saved.
- Blocked while the school has pending or in-progress evacuation orders, checked again at every asset scan. The app
  cannot tell that a flood is still going on once every asset is evacuated.
- Only saved if the asset is still where it was when scanned, so a newer move is not overwritten.
- A damaged label can be typed. A Home Room that is not found saves nothing and points to the web dashboard.
- FIX vs PWA: replaces the one-tap **Return Asset to Home Room**, which did not check the room. The web still has it.
- Needs internet.

### Sarawak_Refactoring sync (what changed from the first port)
- **Theme**: DM Sans body and Sora headings (`src/theme/typography.ts`, `src/components/ui/AppText.tsx`),
  slate-50 page background, teal→emerald gradient primary button, white secondary button, ghost variant,
  rounded-2xl cards with soft shadow and optional tri-tone accent bar, rounded-full badges with new
  `normal` / `alert` variants (warning is now orange), inputs with uppercase labels, left icon and right element.
- **Login / Forgot Password**: new `AuthLayout` (light teal backdrop with drifting glows, hero, SK Rantau Panjang
  badge, frosted card, partner strip), "Staff Access@Portal" with icon fields, eye toggle and the large
  "Sign In to Portal" button.
- **Menu and top bar**: glowing brand dot, gradient active item; red pulsing **Evacuation Tasks · LIVE** item for
  all school roles while evacuation orders are pending or in progress (Realtime). The red flood **AlertBanner was
  removed**, as in the PWA (`AlertBanner.tsx` and `useFloodAlert.ts` deleted).
- **Master Asset List**: tabs All / Operational / **Evacuated** / **Request for Audit** / **Disposal Requests**
  (Headmaster only) / In Repair / Disposed / Lost; live reload on asset updates; Headmaster and Asset Teacher can
  open **Return Assets** from an evacuated asset (evacuated assets show "Temp Safe Zone" and their home room). Edit and SPPA CSV
  import stay on the web.
- **Disposal**: only the Headmaster can **Request Disposal**, with a comment and a photo (`DisposalRequestModal.tsx`).
  The photo is shrunk to 1024 px wide first, as on the web, because the `disposal-evidence` bucket only takes 512 KB.
  Only the Ministry approves or rejects, on the web. `Disposal Requested` shows "Pending Ministry"; `Disposal Approved`
  shows in the Disposal Requests tab and cannot be requested again. The final "Dispose Asset" step stays on the web
  until disposal scanning is built. Rules are tested in `tests/disposal.test.ts` (`npm test`).
- **Asset Analytics**: seven tiles (Total, Operational, Audit Req, Disposal Req, In Repair, Disposed, Lost).
- **Flood dashboard**: split into `useFloodDashboard`, `DashboardHeader`, `TelemetryCard`; Force Sync now for
  Headmaster **and Asset Teacher**, waits up to 60 s and errors if no school row was updated; new
  **Confirm Evacuation** (RPC `generate_evacuation_plan`); the Live Evacuation Task Board shows under the cards.
- **Evacuation Task Board**: Priority Score, criticality and price on each task, progress bar, origin-room filter, Hide Evacuated, Moving Now / Release /
  Mark Evacuated, Sync Now, End Evacuation (stand-down) for Headmaster and Asset Teacher, live updates.
- **Protect-in-Place Assets** (web `9b48031`): listed with the reason under the task board. In School Profile the section
  also shows without an evacuation. Marking an asset as not movable stays on the web.
  FIX vs PWA: if this list cannot be loaded, the task board still works. FIX vs PWA: starting a task warns first if
  its asset was marked Protect in Place after the list was made.

### Where the branch and an earlier mobile fix overlapped
Rule used: follow the PWA branch, and keep a mobile fix only where it fixes a real bug.
- **Followed the PWA**: alert banner removed; Force Sync role and 60 s wait; empty telemetry shows only the
  "no stations" card (no header).
- **Kept (real bugs)**: Badge `success` keeps its green style (the PWA's new Badge still has no `success`
  variant, so Active assets and role badges render grey there); the School Profile task board records the
  signed-in name when a task is claimed (the PWA's embedded board records "Staff Member"); every other earlier
  fix below still applies because the PWA files involved (QR audit, profile, school profile, auth hook) did not change.
- **Mobile adaptations**: the PWA's `window.confirm` / `alert` are native dialogs; the room filter is a row of
  chips instead of a dropdown; the stand-alone Evacuation Tasks screen shows "No active evacuation" instead of a
  blank page when the evacuation ends; the PWA's `evacuation_generated` window event is an in-app event.

### Deliberately left on the web dashboard (not ported)
Asset Registration, Edit Asset, Location Manager, Manage School Staff, Ministry Portal (superadmin),
School Profile editing, iHYDRO simulator. Superadmin accounts are told to use the web dashboard.

### Fixes applied while porting (differences from the PWA)
- Real Supabase session saved in SecureStore (iOS Keychain / Android Keystore), restored on app start.
  The PWA stored a copy of the staff row in `localStorage` ("demo_session").
- FIX vs PWA: signing out ends the sign-in on this phone only (`src/features/auth/signOut.ts`). It used to end the
  account's sign-in on every device, and the web dashboard then showed empty lists.
- ~~Flood alert banner fixes~~: the banner was removed in Sarawak_Refactoring (see above).
- Telemetry and staff queries use `.maybeSingle()` so "no rows" is not treated as an error.
- Audit date and time use the phone's local time. The PWA used the UTC date, so audits before 8am
  Malaysia time were filed under the previous day (also affected "Today's Audits").
- QR audit only loads the scanned asset's own school locations (PWA loaded every school's).
- CSP height shown in metres. The registration form stores metres ("CSP Height (m)") but the PWA
  audit card labelled it "cm".
- The app's temporary copies of audit photos (and of images picked to scan a QR code) are deleted
  from its private cache after use (report MNFR16). Photos taken in the app are never saved to the
  shared gallery. The user's own gallery originals are never touched.
- QR "Download PNG" becomes "Share PNG" (share sheet) and printing uses the phone's print dialog.
- A disposal request is only saved if the asset's status is still the one on screen, so an old list cannot overwrite
  a newer status (the PWA does not check).
- FIX vs PWA: an audit never changes the status of an asset at `Disposal Requested`, `Disposal Approved` or `Disposed`
  (rule D4). The audit is still saved, and the success screen says the status was kept. The database checks the status
  during the update, so an approval after the scan is also safe. The PWA overwrites it. Rules are in
  `src/features/audit/rules.ts`, tested in `tests/audit.test.ts`.
- Every live-update subscription has its own channel name (`src/lib/realtime.ts`). Opening both Evacuation Tasks and
  School Profile used to crash, because both show the task board on the same channel.
- Badge "success" variant now has a style (the PWA used it without defining it).

### Scraper-dependent code
Only `requestForceSync()` in `src/features/telemetry/api.ts` depends on the scraper. It uses the
FYP1 Python worker's `schools.sync_requested` flag. If the team switches to the planned Supabase
Edge Function, change only that function.

## FYP2 features NOT built yet (from the mobile report)
| Feature | Report refs |
|---|---|
| Offline audit queue in Expo SQLite + auto sync + sync status + conflict review | MFR30–MFR34, MNFR10, MNFR11, MNFR13 |
| Push notifications (Expo Notifications → FCM/APNs) + notification centre + deep links | MFR35–MFR39, MNFR12 |
| Audit sessions (create, progress, close, history) | MFR15, MFR16, MFR28, MFR29 |
| Location mismatch check during audit | MFR21–MFR23 |
| Duplicate audit warning | MFR26 |
| Evacuation priority list: normalised MCDA scoring (the current `generate_evacuation_plan` RPC is the web team's version) | MFR46–MFR50 |
| Mobile reports + PDF export + share sheet + post-disaster report | MFR40–MFR45 |
| Filtered/bulk QR package by category, location, H/R, year | MFR09, MFR10 |
| 30-minute auto-lock with biometric re-login (expo-local-authentication) | MNFR17 |
| Water level offline cache (Tier 2) and iHYDRO portal link (Tier 3) | Section 2.6.8 |
| Generated Supabase types shared with web | MNFR20 |
