# wibupedia-data

Public, community-editable source database for **WibuPedia** — a lightweight, curated directory and review index of Indonesian-language anime, manga, manhwa, donghua, light novel, apps, database, and ACG resources.

## Structure (Per-Site Bundle Pattern)

```text
wibupedia-data/
├── about.md              # Content for /about/
├── categories.json       # Section definitions, order, badges registry, filterTags
├── changelog.json        # Auto-generated structured diff log
└── sites/
    └── <category>/
        ├── _rank.txt     # Active site ranking (1 slug per line; line 1 = rank #1)
        └── <slug>/       # 1 self-contained folder per site
            ├── index.md      # YAML frontmatter + ## Pros / ## Cons / ## Notes (status: dead|moved auto-archives to /graveyard/)
            ├── icon.png      # Optional 24x24 / 32x32 / 64x64 PNG icon (<= 10 KB; auto-detected)
            └── preview.webp  # Optional 16:9 WebP site preview (<= 250 KB; auto-detected)
```

## Contributing

See [CONTRIBUTING.md](./CONTRIBUTING.md) for guidelines on adding sites, updating mirrors, deprecating dead domains, or proposing new sections.

## License

Data and curation entries in this repository are licensed under the [MIT License](./LICENSE).
