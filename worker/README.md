# Live MOT lookup (optional)

## Easiest: let GitHub deploy it

1. Create a free Cloudflare account (cloudflare.com).
2. In Cloudflare: My Profile, API Tokens, Create Token, use the **Edit Cloudflare Workers** template. Copy the token.
3. In this repository: Settings, Secrets and variables, Actions, New repository secret. Name it `CLOUDFLARE_API_TOKEN` and paste the token. If you have more than one Cloudflare account, also add `CLOUDFLARE_ACCOUNT_ID`.
4. In Cloudflare, open Workers & Pages once so your `workers.dev` address is created.
5. In this repository: Actions, "Deploy live MOT lookup", Run workflow.

It reuses your existing DVSA secrets, deploys the Worker and writes its address into `index.html` for you. The manual steps below are only needed if you prefer to do it yourself.

## Manual deploy

Without this, the MOT checker only finds vehicles listed in `mot/fleet.txt`
(refreshed nightly by the GitHub Action). Deploying this small Cloudflare Worker
lets visitors look up **any** UK registration live, with the DVSA credentials
kept on the server.

1. `cd worker`
2. `npx wrangler login`
3. `npx wrangler secret put MOT_CLIENT_ID` (repeat for `MOT_CLIENT_SECRET`, `MOT_TOKEN_URL`, `MOT_API_KEY`)
4. `npx wrangler deploy` and copy the `https://fleetpride-mot.<you>.workers.dev` address it prints.
5. In `index.html`, set `var MOT_API_URL="<that address>";` (search for `MOT_API_URL`), commit and push.
6. `ALLOWED_ORIGIN` in `wrangler.toml` lists the site addresses that may use the lookup, separated by commas. Add any new address there or its lookups will be refused.

If the Worker is unreachable, the page falls back to `mot/data.json`.
