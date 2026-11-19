# Arus-SAMS Mobile

React Native (Expo) mobile app for Arus-SAMS, ported from the mobile screens of the FYP1 PWA.
It uses the same Supabase backend as the web dashboard.

## What's in it
- Login and forgot password (school staff only; Ministry accounts use the web dashboard)
- Navy side menu like the PWA, with the red flood alert banner on every screen
- **Master Asset List**: analytics, status tabs, search, sort, QR code view, share, print, Generate QR, Print All QR
- **QR Audit Input**: native camera scanner, scan from an image, type the QR ID, audit form with photo, today's audits
- **School Profile**: school details and Early Warning Telemetry cards (Headmaster can Force Sync)
- **My Profile**: change picture, change password

See `MODULES.md` for module status, the fixes made while porting, and the FYP2 features not built yet.

## First-time setup (Windows)
1. Install **Node.js 20 LTS or newer**.
2. Open a terminal in this folder and install packages:
   ```bash
   npm install
   ```
3. Create your environment file. Copy `.env.example` to a new file named `.env`, then set
   `EXPO_PUBLIC_SUPABASE_ANON_KEY` to the same anon key the web app uses
   (it's in `../arus-sams/src/supabaseClient.js`). Optionally set `EXPO_PUBLIC_WEB_URL` to the
   deployed web dashboard so password-reset emails open its Update Password page.
4. Check typing:
   ```bash
   npm run typecheck
   ```

## Run on your phone
```bash
npx expo start
```
Scan the QR code shown in the terminal.

- **Expo Go**: works if the Expo Go version on your phone supports SDK 58. All libraries used here
  (camera, image picker, file system, sharing, print, secure store, SVG) are included in Expo Go.
- **Development build** (if Expo Go doesn't match SDK 58, or for a real installable app):
  ```bash
  npx eas-cli@latest build --profile development --platform android
  ```
  Install the APK it produces, then run `npx expo start` again. You need a free Expo account.

## Useful commands
| Command | What it does |
|---|---|
| `npx expo start` | Start the dev server |
| `npm run typecheck` | TypeScript check |
| `npx expo install <package>` | Add a package at the SDK-compatible version |
| `npx expo-doctor` | Check dependency and config problems |

## Project notes
- Routes are in `src/app/` (Expo Router). Feature code is in `src/features/<module>/`.
- Read `CLAUDE.md` before asking Claude (or a teammate) to continue the work.
