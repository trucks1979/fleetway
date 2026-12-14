# Live MOT lookup (optional)

Without this, the MOT checker only finds vehicles listed in `mot/fleet.txt`
(refreshed nightly by the GitHub Action). Deploying this small Cloudflare Worker
lets visitors look up **any** UK registration live, with the DVSA credentials
kept on the server.

1. `cd worker`
2. `npx wrangler login`
3. `npx wrangler secret put MOT_CLIENT_ID` (repeat for `MOT_CLIENT_SECRET`, `MOT_TOKEN_URL`, `MOT_API_KEY`)
4. `npx wrangler deploy` and copy the `https://fleetpride-mot.<you>.workers.dev` address it prints.
5. In `index.html`, set `var MOT_API_URL="<that address>";` (search for `MOT_API_URL`), commit and push.
6. Optional: change `ALLOWED_ORIGIN` in `wrangler.toml` to your site address, for example `https://trucks1979.github.io`.

If the Worker is unreachable, the page falls back to `mot/data.json`.
