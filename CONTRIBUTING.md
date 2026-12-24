## Rules & Kriteria

1. **Fokus Indonesia / 40% Contentnya ada indonesia / Punya lebih dari ±1000 judul berbahasa indonesia**
2. **Bisa diakses dari Indonesia**
3. **Bebas malware / phishing**

---

## Scheme (`sites/<category>/<slug>/`)

Tiap situs disimpan dalam 1 folder di `sites/<category>/<slug>/`:

| File | Wajib | Aturan |
| :--- | :---: | :--- |
| `index.md` | Ya | Frontmatter YAML + bagian Markdown (`## Pros`, `## Cons`, `## Notes`, opsional `## Alert`). |
| `icon.png` | Tidak | PNG persegi (`24x24` / `32x32` / `64x64`), **<= 50 KB**. Kalau kosong, pake icon default. |
| `preview.webp` / `preview1..5.webp` | Tidak | Max **5** screenshot WebP 16:9, **<= 500 KB** per file. |

### Referensi Field Frontmatter (`index.md`)

> [!NOTE]
> Urutan field frontmatter dan heading `##` boleh bebas, tapi diusahakan ngikuti template di bawah biar konsisten & rapi.

| Field | Tipe | Wajib | Nilai / Aturan |
| :--- | :--- | :---: | :--- |
| `slug` *(nama folder)* | `string` | Ya | Unik secara global di semua kategori; format kebab-case (`^[a-z0-9]+(?:-[a-z0-9]+)*$`). |
| `name` | `string` | Ya | Nama site |
| `url` | `string` | Ya | URL utama |
| `urlLabel` | `string` | Tidak | Text tombol custom untuk URL utama (Contoh `samehadaku.now`). Kalau kosong, otomatis ambil nama domain. |
| `mirrors` | `(string \| { label, url } \| { archive, url })[]` | Tidak | Domain alternatif. pake `{ label, url }` untuk label tombol (Contoh `.care`), atau `{ archive, url }` (Contoh `archive: Web Archive`) buat link snapshot. String URL biasa otomatis ambil hostname. |
| `socials` | `Record<string, string>` | Tidak | Map URL akun sites (`https://...`). Support: `discord`, `telegram`, `x`, `instagram`, `facebook`, `youtube`, `tiktok`, `whatsapp`. |
| `status` | `string` | Tidak | Opsional: `active`, `unstable`, `moved`, atau `dead`. |
| `aliases` | `string[]` | Tidak | Nama lain / ejaan alternatif agar mudah ditemukan di search (Contoh `[sameha, samehadaku tv]`). |
| `type` | `string` | Tidak | Opsional: `official` atau `unofficial`. Kosongkan kalau ga relevan. |
| `nsfw` | `boolean` | Tidak | Default `false`. Isi `true` buat content 18+. Site di kategori `nsfw: true` otomatis ikut `nsfw: true`. |
| `badges` | `string[]` | Tidak | Badge di sebelah name site (Max 2). Key **wajib** terdaftar di `categories.json` → `badges`. |
| `tags` | `string[]` | Ya | Array tag kebab-case (`^[a-z0-9-]+$`). Bole kosong `[]`. |
| `closedYear` | `number \| null` | Tidak | Tahun tutup/pindah 4 digit untuk situs `dead` / `moved` (Contoh `2025`). Kalau kosong/`null`, akan `Unknown`. |
| `successorSlug` | `string` | Tidak | `slug` situs penerus kalau `status: moved` (Tampil link `Moved →` di `/graveyard/` dan detail). |
| `summary` | `string \| null` | Tidak | Opsional override buat `<meta name="description">` SEO. |
| `alert` | `string \| null` | Tidak | Text banner warning, Bisa ditulis sebagai `## Alert`. |
| `lastChecked` | `string` | Tidak | Otomatis dari tanggal commit Git. |

### Rules Tag

- **`filterTags` di kategori (`categories.json`)**: Mengatur tombol filter yang muncul di halaman `/<category>/`. Cocokkan tag situs dengan daftar ini agar muncul saat difilter.
- **Tag tambahan di `index.md`**: Bebas menambahkan tag kebab-case lain (Contoh `1080p`, `batch`, `manhua`, `fast-release`). Tag tetap tampil di `/s/<slug>/` Otomatis terindeks.

### Markdown (`index.md`)

- `## Pros`
- `## Cons`
- `## Notes`
- `## Alert` - Alternatif dari frontmatter `alert:` untuk peringatan yg panjang.

#### Patokan Ukuran Library (`Pros` / `Cons`)

Format: `- Library <Skala> (<jumlah>+ Judul)` (Contoh: `- Library Medium (1000+ Judul)`).

| Skala | Anime | Komik | Bagian |
| :--- | :--- | :--- | :--- |
| Sangat kecil | 1–99 | 1–499 | `## Cons` |
| Kecil | 100–499 | 500–1.499 | `## Cons` |
| Medium | 500–1.999 | 1.500–4.999 | `## Pros` |
| Besar | 2.000–4.999 | 5.000–9.999 | `## Pros` |
| Sangat besar | 5.000–9.999 | 10.000–19.999 | `## Pros` |
| Massive | 10.000+ | 20.000+ | `## Pros` |

---

## Templete

### 1. Add site

1. Buat `sites/<category>/<slug>/index.md`:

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
badges: [fansub]
tags: [sub-indo, hard-sub, 1080p, batch, fast-release]
---

## Pros
- Library Besar
- Resolusi Lengkap
- Website Modern

## Cons
- Banyak iklan Pop-up

## Notes
Hati-hati banyak website clone.
```

2. *(Opsional)* Tambahkan `icon.png` (`<= 50 KB`) dan/atau `preview.webp` / `preview1..5.webp` (Max 5 file, `<= 500 KB` per file, rasio 16:9) di folder `sites/<category>/<slug>/`.
3. Masukkan `<slug>` di ranking yg sesuai `sites/<category>/_rank.txt` (1 slug per baris; baris 1 = rank `#1`).
4. Run `node .github/scripts/validate.mjs` lalu Open PR.

### 2. Update Ranking

- Edit `sites/<category>/_rank.txt` - Cuman geser posisi slug naik/turun.
- Tiap situs non-dead di `sites/<category>/` **wajib** ada di `_rank.txt`.
- Situs `status: dead` atau `moved` masuk di `/graveyard/`; Opsional kalau pengen masukkan ke `_rank.txt`.

### 3. Update Domain / Mirror

1. Edit `sites/<category>/<slug>/index.md`.
2. Ganti `url` (dan `urlLabel` kalau dipakai) ke domain baru.
3. Pindahkan domain lama ke `mirrors` kalau masih bisa diakses, atau hapus kalau sudah mati.
4. `lastChecked` - otomatis ikut tanggal commit Git.

### 4. Dead Sites

1. Biarkan folder `sites/<category>/<slug>/` di tempatnya.
2. Hapus / biarkan di `_rank.txt`.
3. Update `index.md`: ubah `status: dead` / `moved`, lalu opsional add `closedYear`, `successorSlug`, `alert`, opsional link arsip (`archive: Web Archive`), dan opsional alasan tutup kalau diketahui di `## Notes`:

```markdown
---
name: AWSubs
url: https://awsubs.co/
urlLabel: awsubs.co
status: dead
type: unofficial
tags: [fansub, anime]
closedYear: 2021
alert: Web AWSubs berhenti beroperasi sejak 2021. Domain lain yg mengatasnamakan Awsubs adalah fake.
---
```

### 5. Add Badge, Filter Tag / Kategori Baru (`categories.json`)

#### Add Badge
Badge yang ada saat ini `categories.json`:
- `positive` (hijau): `new` (`NEW`), `legal` (`LEGAL`)
- `danger` (merah): `hentai` (`HENTAI`), `slop` (`UI SLOP`)
- `neutral` (abu-abu): `anime`, `manga`, `manhwa`, `donghua`, `ln`, `vn`, `fansub`, `app`

Buat add badge baru, tambahkan key di `badges` pada `categories.json`:
```json
"batch": { "label": "BATCH", "tone": "neutral" },
"vip":   { "label": "VIP", "icon": "vip.png", "bg": "#eab308", "color": "#0c0c0d" },
"crown": { "icon": "crown.png", "title": "Editor's Pick" }
```
- `label` *(wajib kalo tanpa `icon`)*: text singkat huruf kapital.
- `icon` *(opsional)*: name file gambar (`png`/`webp`/`svg`, `<= 10 KB`) di folder `assets/badges/`.
- `title` *(opsional)*: tooltip / alt text (buat badge icon).
- `tone` *(opsional)*: `"neutral"` (default), `"positive"` (hijau), `"danger"` (merah).
- `bg` & `color` *(opsional)*: warna hex custom (mis. `"#2563eb"`, `"#f4f4f2"`) untuk ganti preset `tone`.

#### Add / Edit `filterTags`
- String kebab-case biasa (Contoh `"no-ads"`) otomatis diformat menjadi Title Case (`No Ads`).
- Objek custom (Contoh `{ "id": "no-mtl", "label": "No MTL" }`) dipakai untuk singkatan/kapitalisasi khusus.
- Tambah `"multiFilter": true` di object categori kalau pengen bisa multiple select (default `false` = single-select).

#### Add New Kategori
1. Tambahkan objek kategori di array `categories` pada `categories.json`:

| Field | Tipe | Wajib | Aturan |
| :--- | :--- | :---: | :--- |
| `id` | `string` | Ya | Slug kebab-case. Tidak boleh tabrakan dengan rute reserved: `s`, `graveyard`, `changelog`, `stats`, `faq`, `about`, `data`, `static`, `api`. |
| `name` | `string` | Ya | Nama lengkap kategori. |
| `shortName` | `string` | Ya | Label singkat buat tab navigasi & dropdown search. |
| `iconPath` | `string` | Ya | Raw SVG `d="..."` (`viewBox="0 0 24 24"`). |
| `description` | `string` | Ya | Deskripsi kategori buat SEO. |
| `kind` | `string` | Tidak | `"directory"` (default). |
| `homepageTier` | `string` | Ya | `"primary"` (Spotlight + 2 kolom di `/`), `"secondary"` (Card 3 kolom di `/`), atau `"tab"` (hanya di navigasi). |
| `initialLimit` | `number` | Ya | Jumlah item awal di homepage (`13` untuk `primary`, `5` untuk `secondary`, `0` untuk `tab`). |
| `nsfw` | `boolean` | Tidak | Default `false`. kalau `true`, seluruh kategori disembunyikan. |
| `multiFilter` | `boolean` | Tidak | Default `false` (1 tag). if `true`, `/<id>/` bisa multiple tags. |
| `filterTags` | `(string \| { id, label })[]` | Ya | Daftar filter untuk `/<id>/`. |

2. Buat folder `sites/<id>/`, file `_rank.txt`, dan minimal add 1 sites `sites/<id>/<slug>/index.md`.

### 6. Edit `about.md`, `faq.md`, `announcement.json`, `changelog.json`, dan `contributors.json`

- **`about.md`**: Heading `##` dengan paragraf biasa dan daftar `-`. Biarkan bagian `## Disclaimer`.
- **`faq.md`**: Heading `## Pertanyaan` dalam Bahasa Indonesia, paragraf, daftar `-`, `` `kode` ``, dan link `[text](url)`. Minimal 1 heading `##`.
- **`announcement.json`** *(opsional)*: Banner di atas search bar homepage.

  ```json
  {
    "enabled": true,
    "id": "launch-v1",
    "message": "Tes123.",
    "tone": "danger",
    "href": "https://discord.gg/wibupedia",
    "linkLabel": "Gabung Discord",
    "expiresAt": "2027-01-31T23:59:59+07:00"
  }
  ```
  - Wajib: `enabled` (`boolean`), `message` (`string` saat `enabled: true`).
  - Opsional: `id` (auto-hash dari `message|href` kalau kosong — ganti `message`/`id` otomatis munculkan banner lagi ke user), `tone` (`"danger"` merah / `"info"` monochrome), `href` (`https://`, `http://`, atau `/...`), `linkLabel`, `expiresAt` (ISO date/timestamp).
- **`changelog.json` & `contributors.json`**: **DONT TOUCH**

---

## Validate Local

Jalankan validator sebelum push:

```bash
node .github/scripts/validate.mjs
```

Tiap Pull Request ke `main` otomatis menjalankan `.github/workflows/validate-pr.yml` untuk cek:
- Sintaks & skema JSON pada `categories.json` (`schemaVersion: 1`) dan `changelog.json`, `about.md` & `faq.md`.
- Uniq ID kategori (kebab-case, ga nabrak rute reserved), `kind`, `homepageTier`, `badges`, dan `filterTags`.
- Validitas frontmatter YAML, field wajib, format URL (`http://` / `https://`), enum (`status`, `type`, key `mirrors` `url`/`label`/`archive`, platform `socials`).
- Uniq slug folder secara global dan validitas target `successorSlug`.
- Kecocokan folder situs dengan `sites/<category>/_rank.txt` (semua non-dead wajib ada 1 kali; `dead`/`moved` opsional).
- Ukuran asset: `icon.png` `<= 50 KB` dan `preview.webp` / `preview1..5.webp` (Max 5 file, `<= 500 KB` per file).

---
