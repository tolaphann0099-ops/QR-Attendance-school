# AppTC — Teacher Attendance Control

Full-stack teacher attendance system with:
- QR code scanning (per-teacher or global)
- GPS geofence verification (configurable school location + radius)
- Schedule-aware status (on-time / late / early-leave / overtime / invalid location)
- Admin management (teachers, schedules, settings, reports)
- PDF + Excel exports
- Bilingual UI (English / Khmer)
- Real-time notifications

## Quick Start (Development)

**Prerequisites:** Node.js 18+

### 1. Install dependencies (first time only)
```powershell
cd "d:\Deepseek AI\teacher-attendance-control"
npm install
```

### 2. (Windows PowerShell only) Fix "running scripts is disabled" error
If you see this exact error when running npm:
> File C:\Program Files\nodejs\npm.ps1 cannot be loaded because running scripts is disabled on this system.

**Run this command once** (in the same PowerShell / VS Code terminal):
```powershell
Set-ExecutionPolicy -ExecutionPolicy RemoteSigned -Scope CurrentUser
```

Then **restart your terminal / VS Code** completely and try again.

Temporary one-session workaround (no restart needed):
```powershell
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
npm run dev
```

Alternative: use the .cmd explicitly
```powershell
npm.cmd run dev
```

### 3. Start the development server
```powershell
npm run dev
```

The server runs on **http://localhost:3000**

- Login with demo accounts:
  - Admin: `admin` / `password`
  - Teacher: `teacher1` / `password` (or `teacher2`)

`npm run dev` gives instant TS reload (recommended for development).

### 4. Production build + start
```powershell
npm run start
```
This builds the frontend + bundles the server, then starts the production Express server serving the static SPA.

## Available npm scripts
| Command       | Description                                      |
|---------------|--------------------------------------------------|
| `npm run dev` | Development server (tsx + Vite HMR)              |
| `npm run start` | Build + start production server (recommended after changes) |
| `npm run build` | Build frontend + server bundle only            |
| `npm run serve` | Start already-built production server          |
| `npm run clean` | Remove dist/ and server.cjs                    |
| `npm run lint`  | Type check only                                |

## Configuration
- School GPS location + geofence radius live in **Settings** (admin only). Changes persist to `db.json`.
- No `GEMINI_API_KEY` is required for the current features (the dependency is a leftover from generation and can be ignored).

## How it works (high level)
- Single Express server (`server.ts`) that:
  - Serves a Vite SPA in dev (middleware mode)
  - Serves built static files + API in production
  - Provides full REST API under `/api/*`
  - Persists everything to `db.json` (simple file DB for demo)
- Frontend (React 19 + Tailwind + react-router) in `src/`
- QR generation + scanning via `html5-qrcode`
- Attendance validation combines:
  1. Valid active QR code (global or teacher-specific)
  2. GPS distance check against configured school coords
  3. Schedule lookup to compute on-time/late/early/overtime

## Notes for this environment (Grok Build / VS Code)
- After any code change in `src/` or `server.ts`, use `npm run dev` (fast) or `npm run start`.
- The `db.json` file holds live demo data (attendance history, active QR, custom schedules, settings). You can delete it to reset.
- Camera + precise GPS require user permission. On localhost this usually works in modern browsers.

## Tech Stack
React 19 • Vite 6 • Express • TypeScript • Tailwind 4 • html5-qrcode • jsPDF + autoTable • XLSX • date-fns • Lucide icons

Enjoy tracking attendance!
