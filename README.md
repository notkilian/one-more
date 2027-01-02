# OneMore — Last Man Standing

A global push-up challenge with one rule: **do one more repetition every day than the day before.** Day 1 is 1 push-up, 31 December is 365 (366 in a leap year). Everyone starts on 1 January in fixed UTC+01:00. Miss one deadline and the account is eliminated. Finish the year and you are a winner; several winners are allowed.

The app is a mobile-first Next.js PWA. Camera push-up counting runs locally in the browser with MediaPipe Pose Landmarker. Challenge time, deadlines, elimination, winners and repetitions are handled on the server. The landing page and public profiles (`/u/[tag]`) are open to everyone; the dashboard, trainer, friends, leaderboard and settings require an account.

## What is in the app

- **Daily dashboard** with target, completed reps, remaining reps, ring progress, live server-synced countdown, streak, active/eliminated counts, and separate states for `DAY COMPLETED` and `ELIMINATED`.
- **Camera trainer** (`/train`): `getUserMedia`, Pose Landmarker (GPU with CPU fallback), skeleton overlay, on-screen cues, one-rep calibration, pause/end set controls, optional sound, camera switch, automatic submission at the target. Camera frames stay on the device.
- **Test area** (`/test`): the same on-device camera counter and pose check as real training, open to every signed-in account, including eliminated and finished ones. Test runs stay local: nothing is sent to the server, saved, or added to challenge progress, stats or rank. Linked from the eliminated dashboard, the locked trainer and the completed-day trainer screen.
- **Accounts**: display name, unique case-insensitive `@tag`, avatar builder, persistent HttpOnly session cookie (180 days), editable profile and tag. No passwords or emails.
- **Recovery code**: 24-character code shown once at sign-up, stored only as an HMAC hash, valid permanently and on any number of devices. Failed attempts are logged and rate-limited per network; a lost code cannot be shown again.
- **Friends**: search by `@tag`, send/accept/decline/cancel requests, remove friends, compare friends still training, friends who finished today and eliminated friends.
- **Global challenge overview** (`/challenge`): registered/active/eliminated totals, successful days, longest active streak, total push-ups, elimination distribution per challenge day, filters (everyone, active, eliminated, friends), sorts (last completed day, current streak, total push-ups). Active players always rank ahead of eliminated players.
- **Profiles** (`/profile`, public `/u/[tag]`): stats, 12-month calendar, cumulative plan-vs-actual chart, past-year results, settings.
- **PWA** with installable manifest, offline fallback page, cached static shell and optional Web Push reminders.

## Stack

Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, libSQL/SQLite via `@libsql/client` (works with Turso), Zod, `web-push`, `@mediapipe/tasks-vision`, Vitest. Fonts are bundled locally through `@fontsource` (Barlow Condensed for display, Instrument Sans for body), so the UI does not call a font CDN.

## Run locally

Requires Node.js 20.9 or newer.

```bash
npm install
npm run dev
```

Open `http://localhost:3000`. The database file `data/onemore.db` is created and migrated automatically on first request. Camera access and service workers work on `localhost`; other hosts need HTTPS.

```bash
npm test          # Vitest: calendar logic, push-up state machine, plausibility, DB services
npm run typecheck
npm run build
npm start
```

### Trying active training outside January

The real calendar decides the challenge day. To work on mid-challenge states in development, shift the development server clock. The override is ignored when `NODE_ENV=production`.

```bash
# Example: pretend it is 15 January 2027, 10:00 UTC+01:00
TARGET=$(node -e "console.log(Date.UTC(2027,0,15,9,0,0))")
ONEMORE_ALLOW_TEST_CLOCK=1 ONEMORE_TEST_CLOCK_OFFSET_MS=$((TARGET - $(date +%s%3N))) npm run dev
```

Set the offset in a separate `.env.local` if you prefer. Never set `ONEMORE_ALLOW_TEST_CLOCK` in production.

## Environment variables

| Variable | Required | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | no | `file:./data/onemore.db` by default. Use `libsql://…` for Turso or another libSQL server. |
| `DATABASE_AUTH_TOKEN` | with remote DB | Auth token for Turso. |
| `APP_SECRET` | recommended | At least 16 characters. Keys recovery-code hashes and IP hashing. If empty, a random secret is generated and stored in `settings`. |
| `CRON_SECRET` | in production for reminders | Protects `/api/cron/notifications`. Vercel Schedules (path targets) send `Authorization: Bearer <CRON_SECRET>` automatically when the variable is set. |
| `ONEMORE_ALLOWED_ORIGINS` | only for rewriting proxies | Comma-separated public origins allowed in addition to the request `Host` / `X-Forwarded-Host` for state-changing API calls. Set this when a proxy rewrites both host headers to an internal address. |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | no | Web Push keys. If absent, a pair is generated and stored in `settings`. Set explicitly for multi-instance deployments. |
| `VAPID_SUBJECT` | no | Contact URI for push services, defaults to `mailto:onemore@example.com`. |
| `ONEMORE_ALLOW_TEST_CLOCK`, `ONEMORE_TEST_CLOCK_OFFSET_MS` | dev only | Development clock shift, ignored in production. |
| `ONEMORE_ALLOWED_DEV_ORIGINS` | dev only | Extra origins allowed to load dev-only resources (HMR, chunks), comma-separated. Useful when reaching `next dev` through a tunnel or preview host that changes `Host`. Never needed in production. |

See `.env.example`.

## Rules as implemented

- All calendar math uses `Etc/GMT-1` (UTC+01:00, no daylight saving). Day 1 starts at 1 January 00:00 UTC+01:00; day *n* has target *n* and deadline day *n+1* 00:00 UTC+01:00.
- Totals: 66,795 push-ups in a 365-day year, 67,161 in a 366-day leap year. Both cases are covered by tests, including a leap-year rollover with multiple winners.
- Elimination and rollover are resolved on the server before every state read or mutation. A missed deadline sets `ELIMINATED`; the last successful day, total push-ups and elimination day are preserved. Eliminated accounts cannot start or submit sets and are never re-entered in the same year.
- A new calendar year archives each account in `challenge_results` (`WINNER` only if every day was completed) and enrolls the account in the new year. Accounts that first appear after 1 January (new or returning after missed days) start as `ELIMINATED`, because missed days cannot be made up. New accounts can still register, view everything and use friends.
- A completed training set moves the day's progress to `COMPLETED` and updates the streak. Completing the final day (365 or 366) sets the account to `WINNER` immediately; the result is archived in `challenge_results` when the year closes. Sets are idempotent: resubmitting the same session never adds repetitions twice.
- The countdown syncs to `/api/time` and extrapolates from the last known server time when the connection drops.

## Camera counting and limits

- Pose Landmarker (`lite` model) is bundled in `public/models/`; WASM runtime files are in `public/wasm/`. No camera data leaves the browser.
- A repetition requires a full down/up cycle: elbow angle below 105° with a stable body line and a short hold at the bottom, then back above 140° with a straight torso. Angles are measured in square pixels from the video aspect ratio, so portrait phone, 4:3 and 16:9 cameras give the same elbow angle for the same bend. A short framing or body glitch (up to 0.8 s) does not erase a rep that is already in progress, and corrective cues appear only when a problem persists. A lost pose drops the current rep after 0.2 s. Half reps, bounces and rapid counts do not count. Thresholds live in `src/lib/pushup.ts`.
- Calibration requires one detected test rep on the device before the first set can start. The server records only that calibration happened. The test area (`/test`) runs the same pose check and counting loop on the device without calling training or calibration endpoints and without touching the pending queue, so test reps cannot enter the challenge.
- After a set ends, the server checks session ownership, the deadline, and repetition count plus timing against server elapsed time (`src/lib/plausibility.ts`). Rejections are stored in the session metadata and audit log.
- Browser pose estimation is **not cheat-proof**. A determined person can generate plausible motion or feed a video. The server-side plausibility checks, timing bounds and audit trail make casual manipulation visible, not impossible. This is stated in the UI as well.
- If the connection drops during a set, recognized reps are queued in `localStorage` and retried. They are counted only if the submission reaches the server before the deadline. Local timestamps are not trusted; an expired session is rejected even if it was saved earlier on the device.
- Real webcam pose detection needs a secure context (HTTPS or localhost), camera permission and enough CPU/GPU. If the GPU delegate is unavailable, the app falls back to CPU. Very old devices or browsers without WASM may not run the tracker.

## Push reminders

- Reminders are optional and off by default. Users turn them on in Profile → Settings.
- The reminder endpoint is `/api/cron/notifications` (GET or POST, `Authorization: Bearer $CRON_SECRET`). `vercel.json` registers a Vercel Schedule that calls it every 15 minutes. Runs are idempotent, so extra calls are harmless.
- Send windows in UTC+01:00: morning 08:00–11:59 (`Your daily reps are waiting.`), afternoon 14:00–17:59 (`Don't forget today's challenge.`), final hour 23:00–23:59 (`Time is running out.`). Each user gets at most one message per window per day, only if the day is still open and the target is not complete. `notification_log` makes sends idempotent.
- Push needs HTTPS, a supported browser and a push subscription on the device. iOS requires installing the PWA to the Home Screen (iOS 16.4+). Delivery is controlled by the browser's push service; expired subscriptions (404/410) are deleted automatically.
- The server only accepts push endpoints on the major browser push services (FCM, Mozilla, Apple, WNS) and only sends reminders to those URLs, so the subscription table cannot be used to make the server call arbitrary hosts. Logging out on a device removes that device's reminder subscription.
- On Vercel, set `CRON_SECRET` in the project; Vercel Schedules send it automatically (see the Vercel deployment section for Hobby schedule limits). On Docker or a VPS, call the endpoint from cron or a timer, for example:
  `*/15 * * * * curl -fsS -H "Authorization: Bearer $CRON_SECRET" http://127.0.0.1:3000/api/cron/notifications`

## Database

Tables: `users`, `friendships`, `training_sessions`, `daily_progress`, `challenges`, plus `sessions`, `challenge_results`, `audit_log`, `recovery_attempts`, `push_subscriptions`, `notification_log`, `settings`. Schema is created on startup in `src/lib/server/db.ts`.

- **Local / single server**: SQLite file via libSQL (default). Persists in `data/onemore.db`. Back up that file (and the `-wal`/`-shm` companions while the app runs, or use `sqlite3 .backup`).
- **Turso**: create a libSQL database (not the opt-in `--tursodb` beta engine), set `DATABASE_URL=libsql://…` and `DATABASE_AUTH_TOKEN`, then start the app once (or open it after deploying) to create the tables. Required for serverless hosts such as Vercel, where local files do not persist and multiple instances need a shared database.

## Deployment

### Docker Compose (single host with a persistent volume)

```bash
cp .env.example .env
# Edit .env: set APP_SECRET (openssl rand -hex 32) and CRON_SECRET
docker compose up -d --build
```

- The app listens on port 3000 and stores SQLite in the named volume `onemore-data` mounted at `/app/data`. The container runs as uid 1001; if you use a bind mount instead, `chown 1001:1001` the directory.
- Put an HTTPS reverse proxy in front. For example, Caddy:

  ```caddyfile
  onemore.example.com {
      reverse_proxy 127.0.0.1:3000
  }
  ```

  Caddy sets `X-Forwarded-Proto: https`, which makes the session cookie `Secure`. If you use another proxy, forward `Host` and `X-Forwarded-Proto` and strip client-supplied copies. OneMore uses the right-most `X-Forwarded-For` entry (the address appended by the proxy next to the app) for rate limiting, so make sure the proxy overwrites or appends that header instead of passing a client-supplied value through unchanged. HTTPS is required for camera access, installability and push. If your proxy rewrites `Host` and `X-Forwarded-Host` to an internal address, also set `ONEMORE_ALLOWED_ORIGINS=https://onemore.example.com`; otherwise state-changing API requests are rejected by the same-origin check.
- `docker compose` reads `.env` automatically for `${VAR}` substitution.
- Single-instance only for the SQLite file. For multiple app instances, point `DATABASE_URL` at Turso and set the same `APP_SECRET`, `CRON_SECRET` and VAPID keys everywhere.

### Vercel Hobby + Turso (free)

A completely free setup for a personal, non-commercial project. Neither Vercel Hobby nor Turso Free needs a credit card.

1. Create a Turso database with the libSQL engine: in the Turso dashboard (<https://app.turso.tech>) or with the Turso CLI (<https://docs.turso.tech/cli>; run `turso auth signup` for a new account or `turso auth login`, then `turso db create onemore` without `--tursodb`). Copy the database URL (`turso db show onemore --url`, starting with `libsql://`) and create a token (`turso db tokens create onemore`, full access, no expiry).
2. In Vercel (<https://vercel.com>), import the GitHub repository. Next.js is detected automatically; keep `npm run build` and Node 20.9 or newer.
3. Add these project environment variables:
   - `DATABASE_URL`: the `libsql://…` URL
   - `DATABASE_AUTH_TOKEN`: the Turso token
   - `APP_SECRET`: output of `openssl rand -hex 32`
   - `CRON_SECRET`: output of `openssl rand -hex 32`

   VAPID keys are generated on first use and stored in the database. Set `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` and `VAPID_SUBJECT` only if you want to manage them yourself.
4. Deploy. Tables are created on the first request. `vercel.json` registers the reminder schedule, and Vercel sends `Authorization: Bearer $CRON_SECRET` automatically.
5. Open the production domain (`https://<project>.vercel.app` or your custom domain; preview and per-deployment URLs can ask for a Vercel login). HTTPS is included, so camera access, PWA install and push work. Register an account.

Free plan limits that matter for OneMore:

- **Vercel Hobby:** 100 GB data transfer, 1,000,000 function invocations, 1,000,000 CDN requests and 4 CPU-hours per month; 5,000 schedule runs per billing period. When a limit is reached, the feature pauses until the next period; a Hobby account cannot be billed. Hobby is limited to personal, non-commercial use.
- **Trainer download:** the MediaPipe model and WASM runtime are about 33 MB on first trainer use. 100 GB per month covers roughly 3,000 first-time trainer loads; normal browser HTTP caching helps returning users.
- **Turso Free:** 100 databases, 5 GB storage, 500 million rows read and 10 million rows written per month. Queries fail once a limit is exceeded; there is no automatic overage billing. Free databases are archived after 10 days without use and must be unarchived (Turso dashboard, or `turso db unarchive onemore`) before the app can query them again. With daily active users this does not happen.
- **Reminder schedule:** `vercel.json` runs the reminder check every 15 minutes through Vercel Schedules (public beta). On Hobby, a run can start inside a 15-minute window and Hobby allows 5,000 runs per billing period (96 runs per day is about 2,900 per month). If the `schedules` entry is ever rejected, replace it with three legacy Cron Jobs (`"crons"`) at `0 7 * * *`, `0 13 * * *` and `0 22 * * *` (UTC) for the morning, afternoon and final-hour windows. Legacy Cron Jobs on Hobby run at most once per day, inside the scheduled hour.

Vercel's filesystem is ephemeral, so the default SQLite file will not keep data there.

## Project layout

```
src/app/            pages and API routes (App Router)
src/components/     UI components, including TrainingArena, TestArena, shared camera stage components and profile charts
src/lib/            pure challenge, push-up and plausibility logic
src/lib/server/     database, auth, challenge service, friends, read models, push
src/lib/client/     pose tracker hook (camera, MediaPipe, counting), server-clock hook, offline pending queue, pose overlay
public/             PWA manifest, service worker, offline page, icons, model, WASM
tests/              Vitest suites for calendar logic, counter, plausibility, services
```

## Security notes

- Sessions are random 256-bit tokens stored hashed (SHA-256) in `sessions`; the browser holds the token in an HttpOnly, SameSite=Lax cookie, marked Secure on HTTPS. Logout revokes the session server-side.
- State-changing API routes reject mismatched `Origin` headers and require JSON content type. All progress and status changes happen on the server; user input cannot set targets, deadlines or statuses.
- Recovery codes have 120 bits of randomness and use an unambiguous alphabet. Only HMAC-SHA256 hashes are stored. Failed attempts are rate-limited (8 per 15 minutes and 24 per hour per hashed IP) and logged with a code fingerprint; successful attempts are logged too.
- Registration is limited to 8 accounts per hashed IP per 24 hours to make leaderboard farming with many accounts more expensive. This is a deterrent, not a proof of personhood.
- The camera runs in the browser, so the server can validate timing, counts and history but cannot prove that a human did the reps. No absolute cheat resistance is claimed.
- HTTP headers: `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy` (camera allowed only for self; microphone and geolocation disabled). `sw.js` is served without caching.

## Known limits

- Real physical push-up recognition has to be tried on a real device with a camera; that cannot be simulated end to end in CI.
- Push delivery depends on the browser's push service and cannot be guaranteed; the notification cron only runs where it is scheduled.
- Without an email address there is no password reset. The recovery code is the only account key; losing both the code and all signed-in browsers loses access.
- Accounts created after 1 January are permanently spectators for that year's challenge. This follows the no-make-up-days rule.
- The bundled WASM/model files are about 33 MB uncompressed on first trainer use; the service worker does not cache the WASM/model files, only the app shell and static build assets.
