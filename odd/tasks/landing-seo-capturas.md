# Landing: new captures, SEO fixes and UI pass

## Objective
Refresh sublimrebirth.com with the Illustrator 2026 captures, fix the SEO defects found in the 2026-12-15 audit, and
publish the new installer on srv01.

## Problem / why
- The main capture still shows the old brand (SubliFlow v0.9.1).
- Headings clip accents: "DISENO", "PRODUCCION" on the live site.
- No sitemap (404), English-only hero, no offer or download action in the first viewport, portrait OG image.
- Illustrator version and Windows requirement are not stated, yet the published installer only supports 2026.

## Scope
`landing/` only, plus the installer manifest on srv01. Keep the visual identity (ink/bone/ember, Anton, valkyrie).
Out of scope: prices, legal text, Polar mode, pushing, PR, and uploading `landing/dist` (owner).

## Constraints
- Only claims backed by the panel, the installer LEEME or existing copy.
- Docker-first. TDD does not apply to the landing: functional check is `npm run build` (includes `astro check`) in a container.
- Branch `feat/landing-seo-capturas` from `origin/main` e1c25af. Delivery strategy: ask-on-risk.

## Tasks
- [x] T0 Publish installer 28be798 on srv01 (inline; operations only).
- [x] T1 SEO: metadata, sitemap, robots, structured data, OG image, 404, trailing slashes, self-hosted fonts (delegated: 2+ files).
- [x] T2 UI: accents, hero, new capture, integrated-label section with artwork, requirements, FAQ, zip instructions (delegated: 2+ files).
- [x] T3 Visual verification in ego lite, desktop and mobile (inline).

## Acceptance
- Build passes; accents are visible in every heading; no SubliFlow image remains in the build.
- /sitemap.xml lists indexable pages only; canonical and internal links end in a slash; JSON-LD parses.
- No horizontal overflow at 390 px.

## Evidence
- T0: manifest `latest` = SublimRebirth-0.9.4-Illustrator-2026-Piloto-28be798.zip. The exe read back from srv01 has
  sha256 ded7458753407fb857b20538cd981df416049133b041308d0c47927014eb3054, equal to the repository checksum. Previous
  entries kept. Signed-link download not exercised (it would create a real free license).
- T1 (cf93eb0) and T2 (2350c7a): delegated writer. Build 0 errors, 8 pages; one h1 per page; 3 JSON-LD blocks parse; sitemap has 6 URLs.
- T3: reviewed in ego lite at 1440x900, 1280x720, 768x1024 and 390x844. Fixed: pill over the hero artwork, outlined h1,
  tablet footer overflow (already live), overlapping /descargar/ heading lines, and a 5 mm margin claim that is only true
  for the default label. No overflow or broken eager images on 6 pages at 6 widths.
- SEO audit was technical only: the OpenSEO MCP (volumes, rankings, backlinks) is not connected.
- Live 2026-12-15: owner uploaded the build; the live index.html matches `dist`, and unknown paths serve the 404 page.
- Search Console 2026-12-15: domain property verified; sitemap read (Correcto, 6 pages); indexing requested for `/` and `/descargar/`.

## Next step (owner)
- In Cloudflare: redirect http to https and www to the apex (still 200 without redirect on 2026-12-15).
- Point the Polar success URL at `/gracias/` with the trailing slash.
- Decide whether to build a 2017-2026 installer from the current main; the published one is 2026 only.

## Follow-up: copy rewrite and plan differentiation (2026-12-15)

- [x] T4 (inline): Spanish, plainer copy across the landing; English display phrases removed.
- [x] T5 (inline): plans differentiated with a pitch, a "Próximamente" block and a comparison table.
- Planned, not built yet: Vectorizador (Individual and up), Extractor and Mockup 3D (Taller and up), larger AI quota (Fábrica). They live in `plans[].soon` and in `comparison` rows with `soon: true` in `landing/src/config/site.ts`; move them to `features` only once shipped.
- Check: `npm run build` in Docker, 0 errors and 0 warnings, 8 pages; visual review at 1440x900 and 390x844, no horizontal overflow.
- Redirects http to https and www to apex verified (301). The www rule still dropped the query string when checked.
- Pending (owner): confirm the plan split and AI quotas, upload the new zip to Cloudflare.

## Follow-up: essential features and new captures (2026-12-16)

Why: the panel gained features (merged to main in PR #10) and the landing did not mention size preview, scaling rules,
piece replacement, pants or order recovery. Owner approved the proposal, including publishing the installer on srv01.
TDD: not applicable to the landing (see Constraints). Check: `npm run build` in Docker plus visual review.
Delivery: same branch and PR #9. The source `.rar` files stay out of Git.

- [x] T6 (inline, operations only): publish installer "Texto-y-Escala" on srv01, keeping previous entries.
- [x] T7 (delegated: 2+ files): orders capture as main image, "Lo que hace por ti" section, shorter label section, FAQ on the 30-uniform limit.
- [x] T8 (inline): visual review on desktop and mobile.
- T7/T8 evidence: `npm run build` in Docker, 0 errors, 0 warnings, 8 pages. Reviewed in ego lite at 1440, 768 and 390 px:
  no horizontal overflow, no broken images, the three lightboxes open. Fixed in review: overlapping two-line titles, empty
  column in the label section, zoom badge covering the panel.
- T6: published on srv01 on 2026-12-16 as SublimRebirth-0.9.4-Illustrator-2026-Piloto-Texto-y-Escala.zip (sha256
  bb56c0dd86e856d415e29e87e67e057b7f96a3a7a7461dc3740211e12d9f469e). The exe read back from the server has sha256
  3a08b81a0eea41fb3df77715541e84dbd4c7ce5f9276079fb814ce20cb9a6cd2, equal to the delivered one. All four manifest entries match
  their files; backup in downloads.json.bak-0.9.4-28be798. Signed-link download not exercised.
- Next (owner): upload landing/sublimrebirth-landing-2026-12-16.zip to Cloudflare, merge PR #9.

## Follow-up: search structure and accent fix (2026-12-16)

Why: section headings were slogans that said nothing to search engines, and the reveal animation cut accents on tight headings.
Keyword research (OpenSEO, MX/CO/EC/US) found small Spanish demand for plugin phrases and larger English demand.
TDD: not applicable to the landing. Check: `npm run build` in Docker plus visual review.

- [x] T9 (inline: mechanical, already-understood edits): title, description, h1 and one descriptive h2 per section; slogans stay as display text.
- [x] T10 (inline): only mask reveals animate clip-path; looser title line height; plan cards stack below 1024 px.
- T9/T10 evidence: 0 errors, 0 warnings, 8 pages. Reviewed in ego lite at 1440, 1280, 1024, 768 and 390 px: no horizontal overflow,
  no plan card overflow, lightbox, layout tabs and price toggle work, no dead anchors, 3 JSON-LD blocks parse.
- Copy limit: material saving packs by rectangle (PANEL-DISENOS.md), so the FAQ says it does not nest by outline.
- Decision (owner): English version and Polar production wait until close to launch. The panel is Spanish only.
- Next (owner): upload landing/sublimrebirth-landing-2026-12-16-v4.zip to Cloudflare, push, merge PR #9.
- [x] T11 (inline): the performance section says the time depends on the computer and the design. Build 0 errors; checked in ego lite at 1440 and 390 px.
- Open (owner): the published installer targets Illustrator 2026 only, so it does not work in Illustrator 2019. dist/illustrator-2017-2026 predates
  the 2026-12-15/16 panel fixes; rebuild on Windows with `tools/build-installer.ps1 -IllustratorUniversal` and test in 2019 before announcing it.
- [x] T12 (inline): FAQ entry naming "camisas" and "playeras" (regional words for the same garment). "Automatizado de camisas illustrator" has no
  measurable demand in MX; kept as a video title idea only. Build 0 errors; checked in ego lite at 1440 and 390 px.
