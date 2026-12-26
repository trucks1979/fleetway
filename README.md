# Fleetpride

Concept website for the Fleetpride recognition scheme. It is a single `index.html` plus videos, and installs as an app (PWA).

- `manifest.webmanifest`: app name, colours, icons and shortcuts
- `sw.js`: service worker (offline copy of the site, videos are not cached)
- `icon-192.png`, `icon-512.png`, `icon-maskable-512.png`, `apple-touch-icon.png`: app icons

Serve over HTTPS (or localhost) for installing to work. Change `VERSION` in `sw.js` when you want every device to drop its cached files.

## Hosting on Cloudflare Pages
`_headers` sets security headers (HSTS, CSP, frame blocking). Cloudflare Pages reads it automatically; GitHub Pages ignores it.
Connect this repo in Cloudflare (Workers & Pages > Create > Pages > Connect to Git), build command blank, output directory `/`.

## Pages for search engines
Search engines treat `#` addresses as one page, so the main topics also have their own pages (`/fees/`, `/fleet-standard/` and so on). `python3 scripts/build_pages.py` rebuilds them and `sitemap.xml`. Run it after changing the Standard or the fees in `index.html`; other wording is in the script. Keep `index.html` under 2 MB by linking to files in `assets/` instead of embedding them.

## Christmas theme
`assets/festive.css` and `assets/festive.js` add a Christmas look from 26 December 2026 to 8 January 2027, then switch themselves off. Change the dates at the top of `festive.js` to run it again.
