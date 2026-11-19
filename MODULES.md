# Arus-SAMS Mobile: module progress tracker

This app is a React Native (Expo SDK 58 + TypeScript) port of the **mobile screens that already
exist in the FYP1 PWA** (`../arus-sams`). New FYP2 features are listed at the bottom and are
**not built yet** on purpose.

Update the status column when a module is finished, so a new Claude session (or teammate) can
pick up where the last one stopped.

Status key: ✅ done · 🟡 in progress · ⬜ not started · ⏸ deferred to FYP2

## Ported modules (existing PWA features)

| # | Module | Status | PWA source | Mobile files |
|---|---|---|---|---|
| M0 | Project setup, theme, UI kit, Supabase client | ✅ | `src/supabaseClient.js`, `components/ui/*` | `src/lib/*`, `src/theme/colors.ts`, `src/components/ui/*`, `src/types/*` |
| M1 | Auth: login, forgot password, session, roles | ✅ | `features/auth/Auth.jsx`, `ForgotPassword.jsx`, `hooks/useArusAuth.js` | `src/app/login.tsx`, `src/app/forgot-password.tsx`, `src/features/auth/*` |
| M2 | App shell: drawer (sidebar), top bar, flood alert banner | ✅ | `components/Sidebar.jsx`, `TopMobileBar.jsx`, `AlertBanner.jsx`, `App.jsx` | `src/app/_layout.tsx`, `src/app/(app)/_layout.tsx`, `src/components/DrawerContent.tsx`, `TopBar.tsx`, `AlertBanner.tsx`, `src/features/telemetry/useFloodAlert.ts` |
| M3 | Master Asset List (read-only) + QR view/share/print/generate | ✅ | `features/assets/AssetMasterList.jsx`, `AssetAnalytics.jsx`, `hooks/useAssets.js` | `src/app/(app)/assets.tsx`, `src/features/assets/*` |
| M4 | QR Audit Input (camera, image, manual, audit form) | ✅ | `pages/MobileAudit.jsx` | `src/app/(app)/audit.tsx`, `src/features/audit/*` |
| M5 | School Profile (view) + flood telemetry dashboard | ✅ | `components/SchoolProfile.jsx`, `features/telemetry/SchoolFloodDashboard.jsx` | `src/app/(app)/school.tsx`, `src/features/school/*`, `src/features/telemetry/*` |
| M6 | My Profile (avatar, change password) | ✅ | `features/auth/UserProfile.jsx` | `src/app/(app)/profile.tsx`, `src/features/profile/*` |

### Deliberately left on the web dashboard (not ported)
Asset Registration, Edit Asset, Location Manager, Manage School Staff, Ministry Portal (superadmin),
School Profile editing, iHYDRO simulator. Superadmin accounts are told to use the web dashboard.

### Fixes applied while porting (differences from the PWA)
- Real Supabase session saved in SecureStore (iOS Keychain / Android Keystore), restored on app start.
  The PWA stored a copy of the staff row in `localStorage` ("demo_session").
- Flood alert banner only reacts to the user's school stations, treats `status = 'danger'` as
  critical (the Python scraper never sets `is_critical`), checks the latest reading on start, and
  shows the real station name (PWA hard-coded "BATU KAWA" and misspelt "TELEMENTRY").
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
| Evacuation priority list (normalised MCDA via Postgres RPC) + evacuation status updates | MFR46–MFR50 |
| Mobile reports + PDF export + share sheet + post-disaster report | MFR40–MFR45 |
| Filtered/bulk QR package by category, location, H/R, year | MFR09, MFR10 |
| 30-minute auto-lock with biometric re-login (expo-local-authentication) | MNFR17 |
| Water level offline cache (Tier 2) and iHYDRO portal link (Tier 3) | Section 2.6.8 |
| Generated Supabase types shared with web | MNFR20 |
