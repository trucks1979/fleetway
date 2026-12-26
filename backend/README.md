# Fleetpride admin backend

A Cloudflare Worker with a D1 database (accounts, sessions, assessments, audit log) and an R2 bucket (evidence files).
It also serves the staff admin screen at `/admin` and the set-password page at `/set-password`.

## What it does
- Admin-created accounts only. There is no public sign-up. New accounts get a one-time set-password link (valid 7 days), emailed from hello@fleetpride.co.uk when `RESEND_API_KEY` is set, otherwise shown to the admin to send.
- Server-checked sign-in (PBKDF2 passwords, random session tokens stored hashed, HttpOnly cookie), login rate limiting.
- Roles: `member`, `auditor`, `admin`.
- Audit assessment storage, evidence upload (max 10 MB, allow-listed file types), auditor findings (Compliant, OFI, Minor NCR, Major NCR), complete / return to member.
- **Open / Closed switch** for the assessment (Admin screen, Assessments tab). Public endpoint `GET /api/public/settings` returns `Assessment Now Open` or `Assessment Not Yet Ready`; members cannot save or submit while closed.
- Activity log of every admin action and sign-in.

## One-time setup
```
cd backend
npx wrangler d1 create fleetpride          # copy the database_id into wrangler.toml
npx wrangler r2 bucket create fleetpride-evidence
npx wrangler d1 execute fleetpride --remote --file=schema.sql
npx wrangler secret put SETUP_TOKEN        # any long random string
npx wrangler secret put RESEND_API_KEY     # optional, for invite emails
npx wrangler deploy
```
Then add a custom domain `api.fleetpride.co.uk` to the Worker (same site as fleetpride.co.uk, so the session cookie works) and open `https://api.fleetpride.co.uk/admin`. Use "First-time setup" with the setup token to create the first administrator, then remove or rotate `SETUP_TOKEN`.

## Cloudflare token needs
Workers Scripts Edit, D1 Edit, Workers R2 Storage Edit, Zone DNS Edit (for the custom domain). Save it as the repo secret `CLOUDFLARE_API_TOKEN`, plus `CLOUDFLARE_ACCOUNT_ID`.

## How the public site uses it
`assets/member-server.js` sends log-ins to `https://api.fleetpride.co.uk` and, for a member with a server account, answers the pages' `localStorage` and IndexedDB calls from the server, so records follow the member and nothing stays on the device. The demo account never contacts the server.

- Records: one named list per page (`member_records`, `member_record_parts`). A save is refused if the list was changed elsewhere since it was read.
- Files: `member_files` for the details, private R2 storage for the file. Limits are 64 MB a file, 500 MB and 1,000 files a member.
- Sessions: 35 minutes without use, 12 hours at most, or 7 days with "Keep me signed in". Staff sign in only at `/admin`, and the staff API refuses requests from the public site.
- New API addresses must be added to `connect-src` in `_headers`; new site addresses to `ALLOWED_ORIGINS`.
