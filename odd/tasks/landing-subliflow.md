# Feature: SublimRebirth landing page (formerly SubliFlow)

**Objective:** Build the landing page defined in `sdd.md` (Neo-Renaissance Industrial Engraving + Digital Brutalism).
**Scope:** Astro + TS + Tailwind v4 static site, Dockerized. 9 sections, GSAP animations, responsive, a11y, SEO.
**Constraints:** No invented stats, prices, dates, testimonials or features. CorelDRAW = "Próximamente". Commercial links centralized in `src/config/site.ts`.
**TDD mode:** off (no test runner configured; static marketing page). Checks: `astro check`, `astro build`, visual review desktop/mobile.
**Route:** direct inline (single creative writer; context about the images lives in the parent).

## Tasks
- [x] T1 Scaffold Astro/TS/Tailwind + Docker (`subliflow-landing`, port 4321)
- [x] T2 Central config `src/config/site.ts`
- [x] T3 Sections 01–09 as components
- [x] T4 Animations (GSAP + ScrollTrigger), reduced-motion, lightbox, mode selector
- [x] T5 Validation: astro check + build + desktop/mobile visual review
- [x] T6 Docs: README with technical decisions
- [x] T7 Starfield in side gutters + framed 1440px column (route: inline, 4 small files; QA at 1920px via ego-browser)
- [x] T8 Rename product SubliFlow → SublimRebirth (copy, config, package, compose). Reference screenshots pending replacement by the user.
- [x] T9 Fix: screenshots invisible — Vite served stale prebundled GSAP (504 Outdated Optimize Dep), motion.ts failed, `.js-motion [data-reveal]` stayed at opacity 0. Fixed with optimizeDeps.include for GSAP, a 2.5 s reveal failsafe, and running builds in a one-off container. Verified normal + motion-script-blocked loads.
- [x] T10 Replace Templates section with "Planes y precios" (`Pricing.astro`, `pricing` config, #precios anchor, Mensual/Anual toggle, WhatsApp plan CTAs, `checkoutUrl` hook). Prices are PROPOSED, pending owner confirmation. Route: inline.

## Facts validated from screenshots (referencia1/2)
- Product: SublimRebirth v0.9.1 (renamed from SubliFlow on 2026-12-04; screenshots still show the old name until replaced), panel "SUBLIFLOW · Diseños", tabs Moldes / Plantilla / Vista previa / Pedidos / Licencia.
- Plantilla: assign designs per piece (Frente, Espalda, Manga izquierda, Manga derecha, Tira opcional).
- Pedidos: players (Nombre, Dorsal, Talla, Cant.), "Cargar lista CSV", Ancho útil, Largo por tramo, Margen, Separación, Distribución.
- Result message: "10 uniformes, 40 piezas y 9 mesas en un solo documento" with mode "Ahorro de material".

## Evidence
- Commit: `a8650d4` on `feat/landing-subliflow`
- astro check: 0 errors / 0 warnings; astro build OK
- Visual QA via ego-browser: desktop 1440×900, mobile 390×844; no horizontal overflow; tabs keyboard OK; lightbox open/Esc OK
- RDD: not enabled (default off) — ordinary checks only
- T10: astro check 0 errors/0 warnings/0 hints, build Complete; Playwright (Docker) 1280/390: no horizontal overflow, toggle updates prices + CTA hrefs. Commit: `458da6c`

## Next step
Set `links.getPlugin` and production domain in `src/config/site.ts` / `astro.config.mjs`.

## T11 Competitive repricing + free trial (2026-12-08)
- Owner approved new prices after comparing with Aimari Studio (aimaristudio.com/precios: $7.99/$12.99/$18.99, free tier):
  Individual $9.99/mo or $99.90/yr; Taller $17.99/mo or $179.90/yr; Fábrica custom. Added "Sin límites diarios de generación",
  7-day free trial box (WhatsApp request; trial license issued manually from the admin panel), annual-by-card note.
- Evidence: astro check 0 errors / build Complete; dist has $9.99/$99.90/$17.99/$179.90; Playwright (Docker) no overflow at 1280/390; trial CTA href = wa.me with trial message; screenshots reviewed.

## T12 Legal pages (2026-12-08)
- [x] Added /terminos, /licencia, /privacidad, /reembolsos (layout `src/layouts/Legal.astro`), `site.legal` config (seller data: Jean Villamar, RUC, Guayaquil) with build-time PENDIENTE warning, footer "Legal" group, Pricing note linking Terms and Refunds. Old `site.legal` string renamed `site.disclaimer`.
- Refund rule: first payment of a plan refundable within 7 days, no justification; renewals not refundable; duplicates/failed product refundable; Polar refunds to original method.
- Evidence: astro check 0 errors; build Complete (5 pages); Playwright (Docker) no horizontal overflow on 4 legal pages + home at 1280 and 390; screenshots in scratchpad/legal reviewed.

## T14 Checkout, free plan and license delivery pages (F4, 2026-12-09)
- [x] Pricing: Individual/Taller CTAs use Polar checkout links per billing toggle (SANDBOX links, `payments.mode` flag in `src/config/site.ts`; switch to live + production ids later), sandbox note, Ecuador transfer line (WhatsApp). 7-day WhatsApp trial removed and replaced by the free plan band (CTA -> /descargar); header CTA and `links.getPlugin` -> /descargar; comparisonNote says paid plans have no daily limits.
- [x] `/descargar` (email + honeypot `website` + terms checkbox, POST `{licenseApi}/v1/free/signup`; 200/409/422/429/network) and `/gracias` (GET `/v1/checkout/claim`, polling 3 s up to ~2 min; ok/extended/410/403/network). Shared `LicenseResult.astro` + `src/scripts/license-ui.ts`; `Simple.astro` layout; `Base` `noindex` prop; checkout_id removed from the URL with `history.replaceState`; no credentials, no key in URL/storage/console. No CSP meta exists on the site, so no connect-src change was needed.
- [x] Legal: terminos (free plan section), privacidad (free plan data), reembolsos (trial wording); `lastUpdated` 2026-12-09.
- Evidence: astro check 0 errors / build Complete (7 pages; dist has gracias/ and descargar/). Playwright 1.49 in Docker with route-mocked API: 98 assertions at 1280 and 390, all pass except 2 wrong year assertions in my own script (expiry rendered "28 de diciembre de 2027", correct for ts 1830000000); no horizontal overflow on any page/state; monthly/yearly hrefs switch to the right sandbox link ids. Screenshots: scratchpad/f4/. Commits: `5d5a87f`, `424a720`, `f309791`.
- Unverified: real license API (CORS/ALLOWED_ORIGINS for the site origin, real responses) until deployed; real Polar sandbox checkout redirect to /gracias?checkout_id=.
