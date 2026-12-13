# wibupedia-data

Database **WibuPedia** - index website otaku indonesia.

WibuPedia bersifat **data-driven**: kategori, badge, filter tag, ranking, review situs, `/faq/`, `/about/`, dan `/changelog/` semuanya dibangun dari repositori ini.

## Struktur Repositori

```text
wibupedia-data/
├── about.md                  # /about/
├── faq.md                    # /faq/
├── categories.json           # Kategori, badge & filterTags
├── changelog.json            # Log /changelog/
├── sites/
│   └── <category>/
│       ├── _rank.txt         # (1 slug per baris; baris 1 = rank #1; non-dead wajib, dead/moved opsional)
│       └── <slug>/           # 1 folder bundle per situs
│           ├── index.md      # Data detail site
│           ├── icon.png      # Icon PNG (<= 10 KB)
│           └── preview.webp  # screenshot Website WebP 16:9 (maks 5, <= 250 KB/file)
└── .github/
    ├── ISSUE_TEMPLATE/       
    ├── scripts/              # Validator tanpa dependency (validate.mjs) & auto-changelog
    └── workflows/            # Validasi PR & auto-changelog + deploy hook Cloudflare Pages
```

## Validasi Local

Sebelum buka PR, jalankan validator:

```bash
node .github/scripts/validate.mjs
```

## Kontribusi

- **Add/Edit situs, mirror, update ranking?** Baca **[CONTRIBUTING.md](./CONTRIBUTING.md)**
- **Lapor link rusak / situs mati tanpa buka PR?** Buka Issue **[Report Site / Broken Link](.github/ISSUE_TEMPLATE/report-site.yml)**
