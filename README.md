# Arus-SAMS

School Asset Management and Flood Mitigation System for Malaysian primary schools. Two apps share one Supabase
database.

| App | Folder | For | Built with |
|---|---|---|---|
| Web dashboard | `src/` | Admin work: assets, locations, approvals, Ministry | React, Vite |
| Mobile app | `mobile/` | Field work: scanning, audits, flood evacuation | React Native, Expo |

Database functions are in `supabase/`. The flood data program is in `src/ihydro/` and runs on GitHub Actions.

## Run the web dashboard
```bash
npm install
npm run dev
```

## Run the mobile app
```bash
cd mobile
npm install
npx expo start
```
First copy `mobile/.env.example` to `mobile/.env` and fill it in. See [mobile/README.md](mobile/README.md).

## Rules for both apps
- Each app has its own `package.json`. Install packages inside the app that needs them.
- Never commit `.env`. The `service_role` key must never be in either app.
- The room QR format is in `src/utils/roomQr.js` and `mobile/src/features/move/roomQr.ts`. Change both together.
- Both apps use the same database, so a database change must work for both.
