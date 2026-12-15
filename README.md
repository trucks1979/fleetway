# Fleetpride

Concept website for the Fleetpride recognition scheme. It is a single `index.html` plus videos, and installs as an app (PWA).

- `manifest.webmanifest`: app name, colours, icons and shortcuts
- `sw.js`: service worker (offline copy of the site, videos are not cached)
- `icon-192.png`, `icon-512.png`, `icon-maskable-512.png`, `apple-touch-icon.png`: app icons

Serve over HTTPS (or localhost) for installing to work. Change `VERSION` in `sw.js` when you want every device to drop its cached files.

## Hosting on Cloudflare Pages
`_headers` sets security headers (HSTS, CSP, frame blocking). Cloudflare Pages reads it automatically; GitHub Pages ignores it.
Connect this repo in Cloudflare (Workers & Pages > Create > Pages > Connect to Git), build command blank, output directory `/`.
