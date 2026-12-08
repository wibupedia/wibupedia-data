# wibupedia-data

Public, community-editable source database for **WibuPedia** — a lightweight, curated directory and review index of Indonesian-language anime, manga, manhwa, donghua, light novel, apps, database, and ACG resources.

WibuPedia is **100% data-driven**: categories, badges, filter tags, rankings, site reviews, assets, `/faq/`, `/about/`, and `/changelog/` are all compiled directly from this repository. Merging a Pull Request to `main` automatically validates the dataset and triggers a production rebuild.

## Repository Structure (Per-Site Bundle Pattern)

```text
wibupedia-data/
├── about.md                  # Content for /about/ (parsed by ## Heading sections)
├── faq.md                    # Indonesian Q&A for /faq/ (parsed by ## Question headings)
├── categories.json           # Section definitions, order, homepage tiers, badges registry & filterTags
├── changelog.json            # Structured diff log for /changelog/
├── sites/
│   └── <category>/
│       ├── _rank.txt         # Active/unstable site ranking (1 slug per line; line 1 = rank #1)
│       └── <slug>/           # 1 self-contained bundle folder per site
│           ├── index.md      # YAML frontmatter + ## Pros / ## Cons / ## Notes (optional ## Alert)
│           ├── icon.png      # Optional 24x24 / 32x32 / 64x64 PNG icon (<= 10 KB; auto-detected)
│           └── preview.webp  # Optional 16:9 WebP site previews (preview.webp / preview1..5.webp, max 5, <= 250 KB each)
└── .github/
    ├── ISSUE_TEMPLATE/       # Report Site / Broken Link issue form
    ├── scripts/validate.mjs  # Zero-dependency Node.js validator
    └── workflows/            # PR validation & Cloudflare Pages deploy hook on merge
```

## What Data Lives Here

### 1. Categories (`categories.json`)

Every directory section, its display order, homepage placement, and category filter bar are defined in [`categories.json`](./categories.json):

| Category ID | Name | Homepage Tier | Initial Limit | Category Filter Tags |
| :--- | :--- | :--- | :---: | :--- |
| `anime` | Anime | `primary` | 13 | `legal`, `self-host`, `soft-sub`, `hard-sub`, `no-ads`, `modern`, `fansub`. `download-only` |
| `manga` | Manga | `primary` | 13 | `legal`, `fast-update`, `scans`, `no-ads`, `modern`, `multi-lang`, `official-rips` |
| `manhwa` | Manhwa | `primary` | 13 | `legal`, `fast-update`, `scans`, `no-ads`, `modern`, `multi-lang`, `official-rips` |
| `donghua` | Donghua | `secondary` | 5 | `legal`, `self-host`, `soft-sub`, `hard-sub`, `no-ads` |
| `novel` | Light Novel | `secondary` | 5 | `fast-update`, `no-mtl` (*No MTL*), `epub-pdf` (*EPUB/PDF*), `legal`, `no-ads` |
| `apps` | Apps | `secondary` | 5 | `android`, `ios` (*iOS*), `windows`, `macos` (*macOS*), `linux`, `anime`, `manga`, `light-novel`, `open-source` |
| `database` | Database | `secondary` | 5 | *(none)* |
| `community` | Community | `secondary` | 5 | *(none)* |
| `dead` | Graveyard | `tab` (`kind: graveyard`) | 0 | *(virtual archive; no `sites/dead/` folder)* |

- **`primary`** sections render as full-width Spotlight + 2-column ranked lists on the homepage.
- **`secondary`** sections render as compact cards in a 3-column grid on the homepage.
- **`tab`** sections are excluded from the homepage body and shown in navigation tabs / standalone routes only.
- **No standalone `legal` or `fansub` category**: legal platforms and fansub/batch sites belong inside their respective content categories (`anime`, `manga`, `manhwa`, `donghua`, `novel`) and are marked via `type`, `badges`, and `tags`.

### 2. Official Inline Badges (`categories.json` → `badges`)

Badges are compact uppercase micro-pills rendered next to site names on homepage rows, category pages, and search results. Sites may only reference keys registered in `categories.json`:

| Tone | Registered Keys |
| :--- | :--- |
| `positive` (green) | `new` (`NEW`), `legal` (`LEGAL`) |
| `danger` (red) | `hentai` (`HENTAI`), `18+` (`18+`) |
| `neutral` (default) | `anime`, `manga`, `manhwa`, `donghua`, `ln`, `vn`, `fansub`, `app` |

### 3. Site Bundles (`sites/<category>/<slug>/`)

Each site is a self-contained folder under its category:

- **`index.md`**: Structured YAML frontmatter (primary URL, custom `urlLabel`, `mirrors`, optional `socials` map for `discord`/`telegram`/`x`/`instagram`/`facebook`/`youtube`/`tiktok`/`whatsapp`, `status`, `aliases`, `language`, `type`, `nsfw`, `badges`, `tags`, optional `closedYear`, `successorSlug`, `summary`, `alert`, `lastChecked`) plus Indonesian review sections (`## Pros`, `## Cons`, `## Notes`, optional `## Alert`).
- **`icon.png`** *(optional)*: Auto-detected square PNG (`24x24` / `32x32` / `64x64`, **<= 10 KB**). Falls back to WibuPedia's default icon if omitted.
- **`preview.webp` / `preview1..5.webp`** *(optional)*: Auto-detected 16:9 WebP screenshots (up to **5** files, **<= 250 KB** each), shown on the site's detail page (`/s/<slug>/`).
- **Ranking (`sites/<category>/_rank.txt`)**: Plain-text list of active/unstable slugs (1 per line; line 1 = rank `#1`). Re-ranking only requires editing `_rank.txt`.
- **Zero-Move Graveyard**: Sites with `status: dead` or `status: moved` remain inside their native `sites/<category>/<slug>/` folder (preserving Git history and category context), are removed from `_rank.txt`, and are automatically aggregated into `/graveyard/`.

### 4. About, FAQ & Changelog

- **`about.md`**: Markdown file parsed by `## Heading` sections to render `/about/` (including the `## Disclaimer` block). Last revised date is auto-derived from Git history.
- **`faq.md`**: Indonesian Q&A Markdown file parsed by `## Question` headings to render `/faq/` as native `<details>`/`<summary>` dropdowns with `FAQPage` JSON-LD. Last revised date is auto-derived from Git history.
- **`changelog.json`**: Structured array of dated change entries (`add`, `rank`, `update`, `domain`, `rename`, `dead`, `remove`) rendered on `/changelog/`.

## Local Validation

Before opening a Pull Request, run the zero-dependency validator (requires **Node.js 22+**):

```bash
node .github/scripts/validate.mjs
```

This checks `categories.json`, `changelog.json`, `about.md`, `faq.md`, YAML frontmatter, global slug uniqueness, `_rank.txt` parity, URL formats, enum values, badge keys, `successorSlug` targets, and `icon.png` / `preview.webp` file size budgets.

## Contributing

See [CONTRIBUTING.md](./CONTRIBUTING.md) for the complete schema reference, step-by-step workflows (adding sites, updating mirrors, deprecating dead domains, proposing new categories/badges), and editorial rules.

Prefer not to open a PR? Submit a [Report Site / Broken Link](.github/ISSUE_TEMPLATE/report-site.yml) issue instead.

## License

Data and curation entries in this repository are licensed under the [MIT License](./LICENSE).
