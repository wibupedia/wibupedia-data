<div align="center">

<img src="assets/wibupedia.png" alt="WibuPedia" width="160" />

# [WibuPedia-Data](https://wibupedia.my.id/)

<p>
  <strong>Indonesian Otaku Website Index Data.</strong>
</p>

[![Website](https://img.shields.io/badge/-Website-2c2f33?style=for-the-badge&logo=googlechrome&logoColor=white)](https://wibupedia.my.id/) [![Discord](https://img.shields.io/badge/Discord-5865F2?style=for-the-badge&logo=discord&logoColor=white)](https://discord.com/invite/ZGzbPR3rHg)

</div>

> [!NOTE]
> WibuPedia bersifat **data-driven**: kategori, badge, filter tag, ranking, review situs, `/faq/`, `/about/`, dan `/changelog/` semuanya dibangun dari repositori ini.

## Structure Repo

```text
wibupedia-data/
├── about.md                  # /about/
├── faq.md                    # /faq/
├── announcement.json         # Banner Announcement di home
├── categories.json           # Kategori, badge & filterTags
├── changelog.json            # Log /changelog/ (DONT TOUCH)
├── contributors.json         # Daftar kontributor (DONT TOUCH)
├── sites/
│   └── <category>/
│       ├── _rank.txt         # (1 slug per baris; baris 1 = rank #1; non-dead wajib, dead/moved opsional)
│       └── <slug>/           # 1 folder bundle per situs
│           ├── index.md      # Data detail site
│           ├── icon.png      # Icon PNG (<= 50 KB)
│           └── preview.webp  # Screenshot Website WebP 16:9 (Max 5, <= 500 KB/file)
└── .github/
    ├── ISSUE_TEMPLATE/       
    ├── scripts/              # Validator tanpa dependency (validate.mjs) & auto-changelog
    └── workflows/            # Validasi PR & auto-changelog + deploy hook Cloudflare Pages
```

## Validate Local

Sebelum buka PR, jalankan validator:

```bash
node .github/scripts/validate.mjs
```

## Contribution

- **Add/Edit sites, mirror, update ranking?** Baca **[CONTRIBUTING.md](./CONTRIBUTING.md)**
- **Lapor link rusak, usul situs baru, fitur, atau bug tanpa PR?** Buka **[GitHub Issues](https://github.com/wibupedia/wibupedia-data/issues/new/choose)** atau kalau pusing bisa join **[Discord](https://discord.com/invite/ZGzbPR3rHg)**

> [!NOTE]
> Categori **Light Novel** sementara dihapus karena kurang paham soal website-website Light Novel. Kalau ada yang paham dan mau add back sama daftar sitenya, silakan buka PR 👍
