# Contributing to WibuPedia Data

Thank you for helping keep **WibuPedia** accurate, useful, and up-to-date for Indonesian ACG.

This guide covers editorial rules, the complete data schema, step-by-step workflows, and local validation.

---

## Editorial Rules & Inclusion Criteria

1. **No paid placements**: Rankings are decided strictly by usability, stability, catalog quality, and community feedback.
2. **Indonesian focus**: Sites must provide Indonesian-language content (Sub Indo, Dub Indo, Bahasa Indonesia) or actively serve the Indonesian ACG community.
3. **Accessible from Indonesia**: Verify the site manually. If DNS or VPN is required due to Indonesian ISP blocking, state it clearly in `## Notes`.
4. **Review language**: Write `## Pros`, `## Cons`, `## Notes`, and `alert` / `## Alert` in clear, concise **Indonesian**.
5. **No malware or phishing**: Never submit deceptive clones, scam sites, or malicious redirects.
6. **Categorization rule**: There is no standalone `legal` or `fansub` category. Place legal platforms (e.g., Bstation, Crunchyroll, MANGA Plus) and fansub/batch sites (e.g., Samehadaku, Kusonime) inside their content category (`anime`, `manga`, `manhwa`, `donghua`, `novel`) and mark them using `type`, `badges`, and `tags`.

---

## Site Bundle Schema (`sites/<category>/<slug>/`)

Each site lives in its own folder under `sites/<category>/<slug>/`:

| File | Required | Rules |
| :--- | :---: | :--- |
| `index.md` | Yes | YAML frontmatter + Markdown sections (`## Pros`, `## Cons`, `## Notes`, optional `## Alert`). |
| `icon.png` | No | Square PNG (`24x24` / `32x32` / `64x64`), **<= 10 KB**. Auto-detected (do not declare in frontmatter). Falls back to default icon if omitted. |
| `preview.webp` / `preview1..5.webp` | No | Up to **5** 16:9 WebP preview screenshots, **<= 250 KB** each. Auto-detected (do not declare in frontmatter). Displayed on `/s/<slug>/` only. |

### Frontmatter Field Reference (`index.md`)

| Field | Type | Required | Allowed Values / Rules |
| :--- | :--- | :---: | :--- |
| `slug` *(folder name)* | `string` | Yes | Globally unique across all categories; kebab-case (`^[a-z0-9]+(?:-[a-z0-9]+)*$`). Used for `/s/<slug>/`. |
| `name` | `string` | Yes | Display name (max 40 characters recommended). |
| `url` | `string` | Yes | Primary canonical URL starting with `https://` or `http://`. |
| `urlLabel` | `string` | No | Custom button label for primary URL (e.g. `samehadaku.now`). Defaults to hostname if omitted. |
| `mirrors` | `(string \| { label, url } \| { archive, url })[]` | No | Backup/alternative domains. Use `{ label, url }` for clean button labels (e.g. `.care`, `Backup`, `No DNS`), or `{ archive, url }` (e.g. `archive: Web Archive`) for historical/archive snapshots (rendered in warm amber with a white `mdi:pillar` icon; cannot combine `label` and `archive`). Plain URL strings auto-fallback to hostname. |
| `socials` | `Record<string, string>` | No | Optional map of official social media URLs (`https://...`). Supported keys: `discord`, `telegram`, `x`, `instagram`, `facebook`, `youtube`, `tiktok`, `whatsapp`. |
| `status` | `string` | No | Optional: `active`, `unstable`, `moved`, or `dead`. Omit if a status label isn't needed (e.g. `database`, `community`). Sites with `dead` or `moved` always appear in `/graveyard/` and may also optionally stay in `_rank.txt`. |
| `aliases` | `string[]` | No | Alternate names/spellings indexed for instant search (e.g. `[sameha, samehadaku tv]`). |
| `type` | `string` | No | Optional: `official` or `unofficial`. Omit when not applicable (e.g. `community`, `database`). |
| `nsfw` | `boolean` | No | Default `false`. Set `true` for adult content (hidden unless user enables NSFW mode). Sites inside an `nsfw: true` category automatically inherit `nsfw: true`. |
| `badges` | `string[]` | No | Inline row badges (max 2 recommended). Every key **must** exist in `categories.json` → `badges`. |
| `tags` | `string[]` | Yes | Array of kebab-case tags (`^[a-z0-9-]+$`). Can be empty `[]`. See **Two-Tier Tag Policy** below. |
| `closedYear` | `number \| null` | No | 4-digit year for `dead` / `moved` sites (e.g. `2025`). Omitting or `null` renders as `Unknown` and sorts after known years. |
| `successorSlug` | `string` | No | Existing site `slug` when `status: moved` (renders a `Moved →` link in `/graveyard/`). |
| `summary` | `string \| null` | No | Optional SEO `<meta name="description">` override. Not rendered in UI cards or drawers. |
| `alert` | `string \| null` | No | Optional red warning banner text (e.g. closure notice, phishing clone warning). May also be written as a `## Alert` Markdown section. |
| `lastChecked` | `string` | No | Optional `YYYY-MM-DD` override. **Usually omit this** — it auto-derives from the file's latest Git commit date. |

> **Note on `legal` tag**: If a site has `type: legal` or `legal` in `badges`, the build automatically ensures `legal` is included in its filterable tags.

### Two-Tier Tag Policy

- **Category `filterTags` (`categories.json`)**: Controls which filter pills appear on `/<category>/`. Match these IDs in your site's `tags` array so the site shows up under the right filters.
- **Extra site `tags` (`index.md`)**: You may add any additional kebab-case tags (e.g., `1080p`, `batch`, `sub-indo`, `fast-release`). They are automatically indexed for Live Search without cluttering the category filter bar.

### Markdown Body Sections (`index.md`)

- `## Pros` — Bullet list (`- ...`) of strengths in Indonesian. Recommended for all active/unstable sites.
- `## Cons` — Bullet list (`- ...`) of weaknesses in Indonesian. Recommended for all active/unstable sites.
- `## Notes` — Optional plain text notes in Indonesian (e.g. recommended adblocker, DNS/VPN requirement, or closure reason for dead sites).
- `## Alert` — Optional alternative to frontmatter `alert:` for longer warning notices.

---

## Common Workflows

### 1. Adding a New Site

1. Create `sites/<category>/<slug>/index.md`:

```markdown
---
name: Samehadaku
url: https://samehadaku.now/
urlLabel: samehadaku.now
mirrors:
  - label: .care
    url: https://samehadaku.care/
  - label: .mba
    url: https://samehadaku.mba/
status: active
aliases: [sameha, samehadaku tv]
type: unofficial
nsfw: false
badges: [fansub]
tags: [sub-indo, hard-sub, 1080p, batch, fast-release]
---

## Pros
- Update episode ongoing cepat dengan terjemahan Bahasa Indonesia yang rapi
- Pilihan resolusi lengkap dari 360p, 480p, 720p, hingga 1080p (MKV/MP4)
- Menyediakan link download batch untuk anime yang sudah tamat

## Cons
- Iklan pop-up dan redirect cukup agresif jika tidak memakai adblocker
- Domain utama cukup sering berganti akibat pemblokiran ISP lokal

## Notes
Sangat disarankan menggunakan uBlock Origin atau DNS (1.1.1.1 / AdGuard DNS) agar bebas iklan redirect dan tidak terkena blokir ISP Indonesia.
```

2. *(Optional)* Add `icon.png` (`<= 10 KB`) and/or `preview.webp` / `preview1..5.webp` (up to 5 files, `<= 250 KB` each, 16:9) inside the same folder `sites/<category>/<slug>/`.
3. Insert `<slug>` on the appropriate line in `sites/<category>/_rank.txt` (1 slug per line; line 1 = rank `#1`).
4. Run `node .github/scripts/validate.mjs` and open a Pull Request.

### 2. Re-ranking Sites

- Edit `sites/<category>/_rank.txt` directly — move slugs up or down without modifying individual `index.md` files.
- Every non-dead site in `sites/<category>/` must appear **exactly once** in `_rank.txt`.
- Sites with `status: dead` or `moved` always appear in `/graveyard/`; adding them to `_rank.txt` is optional if you want them shown in the category ranking as well.

### 3. Updating Domains or Mirrors

Indonesian ACG sites frequently rotate domains due to ISP blocks:

1. Open `sites/<category>/<slug>/index.md`.
2. Update `url` (and `urlLabel` if used) to the new working primary domain.
3. Move the old domain into `mirrors` if it still works, or remove it if dead.
4. No need to touch `lastChecked` — it auto-updates from your Git commit date.

### 4. Deprecating a Dead or Moved Site (Zero File Moves)

Do **not** move the folder to a `dead` directory. Keeping it in its native category preserves Git history and allows `/graveyard/` to filter by original category:

1. Keep `sites/<category>/<slug>/` in place.
2. Remove `<slug>` from `sites/<category>/_rank.txt` (or keep it in `_rank.txt` if it should appear in both the category ranking and `/graveyard/`).
3. Update `index.md`: set `status: dead` (or `status: moved`), and optionally add `closedYear`, `successorSlug`, `alert`, and closure details in `## Notes`:

```markdown
---
name: KomikTap (Old)
url: https://komiktap.in/
urlLabel: komiktap.in
status: moved
aliases: [komiktap]
type: unofficial
nsfw: false
tags: [scans, manhwa]
closedYear: 2025
successorSlug: shinigami
alert: Domain lama komiktap.in sudah tidak aktif. Gunakan situs penerus aktif yang tercantum di bawah.
---

## Notes
Domain lama tidak lagi dapat diakses akibat pemblokiran berulang dan tim penerjemah beralih ke platform lain.
```

*(If a dead site revives later, simply change `status` back to `active`, clear `closedYear`/`alert`, and re-add `<slug>` to `_rank.txt`.)*

### 5. Adding Badges, Filter Tags, or New Categories (`categories.json`)

WibuPedia reads `categories.json` dynamically — zero web code changes are needed.

#### Adding an Official Badge
Add a key to `badges` in `categories.json`:
```json
"batch": { "label": "BATCH", "tone": "neutral" }
```
- `label` *(required)*: Short uppercase display text.
- `tone` *(optional)*: `"neutral"` (default), `"positive"` (green), or `"danger"` (red).

#### Adding or Editing `filterTags`
- Plain kebab-case string (e.g. `"no-ads"`) auto-formats to Title Case (`No Ads`).
- Object override (e.g. `{ "id": "no-mtl", "label": "No MTL" }`) preserves acronyms or custom casing.

#### Proposing a New Category
1. Add a category object to `categories` in `categories.json`:

| Field | Type | Required | Rules |
| :--- | :--- | :---: | :--- |
| `id` | `string` | Yes | Unique kebab-case slug. Cannot collide with reserved routes: `s`, `graveyard`, `changelog`, `about`, `data`, `static`. |
| `name` | `string` | Yes | Full section display title. |
| `shortName` | `string` | Yes | Short label for navigation tabs and search dropdown. |
| `icon` | `string` | Yes | Pictogrammers MDI identifier (built-in category icons: `mdi:play-circle-outline`, `mdi:bookshelf`, `mdi:notebook-outline`, `mdi:apps`, `mdi:database-outline`, `mdi:forum-outline`, `mdi:grave-stone`). |
| `iconPath` | `string` | No | Raw SVG `<path d="...">` (`viewBox="0 0 24 24"`) if using an MDI icon not built into WibuPedia. |
| `description` | `string` | Yes | Section description (used for SEO metadata). |
| `kind` | `string` | No | `"directory"` (default) or `"graveyard"`. |
| `homepageTier` | `string` | Yes | `"primary"` (Spotlight + 2-col on `/`), `"secondary"` (Compact card in 3-col grid on `/`), or `"tab"` (navigation tab / standalone route only). |
| `initialLimit` | `number` | Yes | Initial visible items on homepage (`13` for `primary`, `5` for `secondary`, `0` for `tab`). |
| `nsfw` | `boolean` | No | Default `false`. If `true`, hides the section until NSFW mode is enabled and forces `nsfw: true` on all child sites. |
| `filterTags` | `(string \| { id, label })[]` | Yes | Filter bar tags for `/<id>/` (`[]` hides the filter bar). |

2. Create `sites/<id>/_rank.txt` and at least one site bundle `sites/<id>/<slug>/index.md`.

### 6. Updating `about.md`, `faq.md`, or `changelog.json`

- **`about.md`**: Use `## Heading` sections with plain paragraphs and `-` bullet lists. Keep `## Disclaimer` intact.
- **`faq.md`**: Use `## Question` headings (in Indonesian) with plain paragraphs, `-` bullet lists, inline `` `code` ``, and `[label](url)` links. At least one `##` heading is required.
- **`changelog.json`**: Array of `{ "date": "YYYY-MM-DD", "changes": [...] }` objects ordered newest-first. Supported `action` values: `add`, `rank`, `update`, `domain`, `rename`, `dead`, `remove`.

---

## Local Validation & Automated CI

Run the validator locally before pushing (requires **Node.js 22+**, no `npm install` needed):

```bash
node .github/scripts/validate.mjs
```

Pull Requests targeting `main` automatically run `.github/workflows/validate-pr.yml`, which verifies:
- Valid JSON syntax and schema in `categories.json` (`schemaVersion: 1`) and `changelog.json`, plus presence of `about.md` and `faq.md` (with at least one `##` heading).
- Unique category IDs (kebab-case, no reserved route collisions) and valid `kind`, `homepageTier`, `badges`, and `filterTags`.
- Valid YAML frontmatter, required fields, URL format (`http://` or `https://`), and allowed enum values (`status`, `type`, `language`, registered `badges`).
- Globally unique kebab-case folder slugs across all categories, and valid `successorSlug` targets.
- Exact 1:1 parity between active/unstable site folders and `sites/<category>/_rank.txt` (no missing, duplicate, or dead/moved slugs).
- Asset budgets: `icon.png` `<= 10 KB` and `preview.webp` `<= 250 KB`.

---

## Reporting a Broken Link / Dead Site (No PR Needed)

Don't want to edit files or open a PR? Use the [Report Site / Broken Link](.github/ISSUE_TEMPLATE/report-site.yml) issue template and a maintainer will verify and update the entry.
