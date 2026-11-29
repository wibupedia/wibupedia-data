# Contributing to WibuPedia Data

Thank you for helping keep WibuPedia accurate and up-to-date for Indonesian ACG fans!

## Quick Rules

1. **No paid placements**: Rankings are decided strictly by usability, stability, catalog quality, and community feedback.
2. **Indonesian focus**: Sites must provide Indonesian-language content (`id-sub`, `id-dub`, `id-tl`) or actively serve the Indonesian ACG community.
3. **Review language**: Write `## Pros`, `## Cons`, and `## Notes` in clear, concise **Indonesian**.
4. **No malware or phishing**: Never submit deceptive clones or malicious redirects.

## How to Add a Site

1. Create a folder `sites/<category>/<slug>/` containing:
   - `index.md` (YAML frontmatter + `## Pros` / `## Cons` / `## Notes`)
   - `icon.png` (`24x24` / `32x32` / `64x64` PNG, **<= 10 KB** — auto-detected, no need to declare in frontmatter)
   - `preview.webp` *(optional 16:9 WebP preview, <= 250 KB — auto-detected)*
   ```markdown
   ---
   name: Example Site
   url: https://example.com/
   urlLabel: example.com
   status: active
   aliases: [ex]
   language: [id-sub]
   type: unofficial
   nsfw: false
   badges: [new]
   tags: [sub-indo, 1080p]
   ---

   ## Pros
   - Kelebihan situs dalam Bahasa Indonesia

   ## Cons
   - Kekurangan situs dalam Bahasa Indonesia

   ## Notes
   Catatan tambahan (opsional, misalnya rekomendasi adblocker atau DNS).
   ```
2. Add `<slug>` to the appropriate line in `sites/<category>/_rank.txt`.
3. Open a Pull Request. Automated CI will validate frontmatter, `_rank.txt` parity, URLs, badges, and asset budgets.

## Updating Domains, Mirrors, or Deprecating a Dead Site

- **Domain changed**: Move the old working domain to `mirrors` (or remove it if dead) and update `url`. `lastChecked` auto-derives from the Git commit date.
- **Site dead or moved**: Keep `sites/<category>/<slug>/` in place, change `status: dead` (or `moved` + optional `successorSlug`), add optional `closedYear` & `alert`, and remove `<slug>` from `sites/<category>/_rank.txt`. The site is automatically archived to `/graveyard/` while preserving its category and Git history.

## Reporting a Broken Link / Dead Site

Don't want to open a PR? Use our [Report Site Issue Template](.github/ISSUE_TEMPLATE/report-site.yml) and a maintainer will verify and update it.
