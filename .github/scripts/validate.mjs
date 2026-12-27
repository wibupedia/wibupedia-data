import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const errors = [];

const RESERVED_ROUTES = new Set(['s', 'graveyard', 'changelog', 'stats', 'about', 'faq', 'data', 'static', 'api']);
const ALLOWED_KINDS = new Set(['directory', 'graveyard']);
const ALLOWED_TIERS = new Set(['primary', 'secondary', 'tab']);
const ALLOWED_STATUS = new Set(['active', 'unstable', 'moved', 'dead']);
const DEAD_STATUSES = new Set(['dead', 'moved']);
const ALLOWED_TYPES = new Set(['official', 'unofficial']);
const ALLOWED_SOCIALS = new Set(['discord', 'telegram', 'x', 'instagram', 'facebook', 'youtube', 'tiktok', 'whatsapp']);
const ALLOWED_BADGE_TONES = new Set(['neutral', 'positive', 'danger']);
const HEX_COLOR_RE = /^#[0-9a-fA-F]{3,8}$/;
const BADGE_ICON_RE = /^[a-z0-9._-]+\.(png|webp|svg)$/i;
const KEBAB_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const URL_RE = /^https?:\/\/.+/;

function fail(msg) {
  errors.push(msg);
}

function readJson(relPath) {
  const full = path.join(root, relPath);
  if (!fs.existsSync(full)) {
    fail(`Missing required file: ${relPath}`);
    return null;
  }
  try {
    return JSON.parse(fs.readFileSync(full, 'utf8'));
  } catch (err) {
    fail(`Invalid JSON in ${relPath}: ${err.message}`);
    return null;
  }
}

function stripQuotes(s) {
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    return s.slice(1, -1);
  }
  return s;
}

function parseFrontmatter(content, fileLabel) {
  const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!match) {
    fail(`${fileLabel}: missing YAML frontmatter block`);
    return { data: {}, body: '' };
  }
  const lines = match[1].split(/\r?\n/);
  const data = {};
  let currentKey = null;
  let currentListObj = null;

  for (const raw of lines) {
    if (!raw.trim() || raw.trim().startsWith('#')) continue;

    const itemMatch = raw.match(/^\s+-\s+(.*)$/);
    if (itemMatch && currentKey) {
      if (!Array.isArray(data[currentKey])) data[currentKey] = [];
      const val = itemMatch[1].trim();
      const kv = val.match(/^([a-zA-Z0-9_]+):\s*(.*)$/);
      if (kv) {
        currentListObj = { [kv[1]]: stripQuotes(kv[2]) };
        data[currentKey].push(currentListObj);
      } else {
        currentListObj = null;
        data[currentKey].push(stripQuotes(val));
      }
      continue;
    }

    const subKv = raw.match(/^\s{2,}([a-zA-Z0-9_]+):\s*(.*)$/);
    if (subKv) {
      if (currentListObj) {
        currentListObj[subKv[1]] = stripQuotes(subKv[2]);
        continue;
      }
      if (currentKey) {
        if (Array.isArray(data[currentKey]) && data[currentKey].length === 0) data[currentKey] = {};
        if (data[currentKey] && typeof data[currentKey] === 'object' && !Array.isArray(data[currentKey])) {
          data[currentKey][subKv[1]] = stripQuotes(subKv[2]);
          continue;
        }
      }
    }

    const kv = raw.match(/^([a-zA-Z0-9_]+):\s*(.*)$/);
    if (!kv) continue;
    const [, key, rawVal] = kv;
    currentKey = key;
    currentListObj = null;
    const val = rawVal.trim();

    if (val === '') {
      data[key] = [];
    } else if (val.startsWith('[') && val.endsWith(']')) {
      const inner = val.slice(1, -1).trim();
      data[key] = inner ? inner.split(',').map((s) => stripQuotes(s.trim())).filter(Boolean) : [];
    } else if (val === 'true') {
      data[key] = true;
    } else if (val === 'false') {
      data[key] = false;
    } else if (val === 'null') {
      data[key] = null;
    } else if (/^\d{4}$/.test(val)) {
      data[key] = Number(val);
    } else {
      data[key] = stripQuotes(val);
    }
  }

  return { data, body: match[2] };
}

// 1. Validate categories.json
const catDoc = readJson('categories.json');
const catIds = new Set();
const badgeKeys = new Set();

if (catDoc) {
  if (catDoc.schemaVersion !== 1) fail(`categories.json: unsupported schemaVersion (${catDoc.schemaVersion})`);

  if (catDoc.badges && typeof catDoc.badges === 'object') {
    for (const [k, def] of Object.entries(catDoc.badges)) {
      badgeKeys.add(k);
      const hasLabel = typeof def?.label === 'string' && def.label.trim().length > 0;
      const hasIcon = typeof def?.icon === 'string' && def.icon.trim().length > 0;
      if (!def || typeof def !== 'object' || (!hasLabel && !hasIcon)) {
        fail(`categories.json: badge "${k}" must have non-empty label or icon`);
        continue;
      }
      if (def.label !== undefined && typeof def.label !== 'string') {
        fail(`categories.json: badge "${k}" label must be a string`);
      }
      if (def.title !== undefined && typeof def.title !== 'string') {
        fail(`categories.json: badge "${k}" title must be a string`);
      }
      if (def.tone && !ALLOWED_BADGE_TONES.has(def.tone)) {
        fail(`categories.json: badge "${k}" invalid tone "${def.tone}"`);
      }
      if (def.bg !== undefined && (typeof def.bg !== 'string' || !HEX_COLOR_RE.test(def.bg))) {
        fail(`categories.json: badge "${k}" invalid hex bg "${def.bg}"`);
      }
      if (def.color !== undefined && (typeof def.color !== 'string' || !HEX_COLOR_RE.test(def.color))) {
        fail(`categories.json: badge "${k}" invalid hex color "${def.color}"`);
      }
      if (hasIcon) {
        if (!BADGE_ICON_RE.test(def.icon)) {
          fail(`categories.json: badge "${k}" invalid icon filename "${def.icon}" (must be png/webp/svg)`);
        } else {
          const iconPath = path.join(root, 'assets/badges', def.icon);
          if (!fs.existsSync(iconPath)) {
            fail(`categories.json: badge "${k}" icon not found: assets/badges/${def.icon}`);
          } else if (fs.statSync(iconPath).size > 10 * 1024) {
            fail(`categories.json: badge "${k}" icon exceeds 10 KB: assets/badges/${def.icon}`);
          }
        }
      }
    }
  }

  if (!Array.isArray(catDoc.categories) || catDoc.categories.length === 0) {
    fail('categories.json: categories must be a non-empty array');
  } else {
    for (const cat of catDoc.categories) {
      if (!cat.id || !KEBAB_RE.test(cat.id)) fail(`categories.json: invalid category id "${cat.id}"`);
      if (RESERVED_ROUTES.has(cat.id)) fail(`categories.json: category id "${cat.id}" collides with reserved route`);
      if (catIds.has(cat.id)) fail(`categories.json: duplicate category id "${cat.id}"`);
      catIds.add(cat.id);

      const kind = cat.kind || 'directory';
      if (!ALLOWED_KINDS.has(kind)) fail(`categories.json: "${cat.id}" invalid kind "${kind}"`);
      if (!ALLOWED_TIERS.has(cat.homepageTier)) fail(`categories.json: "${cat.id}" invalid homepageTier "${cat.homepageTier}"`);
      if (!cat.name || !cat.shortName || !cat.iconPath || !cat.description) {
        fail(`categories.json: "${cat.id}" missing required fields (name/shortName/iconPath/description)`);
      }
      if (cat.multiFilter !== undefined && typeof cat.multiFilter !== 'boolean') {
        fail(`categories.json: "${cat.id}" multiFilter must be boolean`);
      }
      if (!Array.isArray(cat.filterTags)) {
        fail(`categories.json: "${cat.id}" filterTags must be an array`);
      } else {
        for (const ft of cat.filterTags) {
          const id = typeof ft === 'string' ? ft : ft?.id;
          if (!id || !KEBAB_RE.test(id)) fail(`categories.json: "${cat.id}" invalid filterTag "${JSON.stringify(ft)}"`);
        }
      }
    }
  }
}

// 2. Validate about.md, faq.md & changelog.json
if (!fs.existsSync(path.join(root, 'about.md'))) fail('Missing required file: about.md');
if (!fs.existsSync(path.join(root, 'faq.md'))) {
  fail('Missing required file: faq.md');
} else {
  const faqRaw = fs.readFileSync(path.join(root, 'faq.md'), 'utf8');
  if (!/^##\s+.+/m.test(faqRaw)) fail('faq.md: must contain at least one ## question heading');
}
const annPath = path.join(root, 'announcement.json');
if (fs.existsSync(annPath)) {
  const ann = readJson('announcement.json');
  if (ann) {
    if (typeof ann.enabled !== 'boolean') fail('announcement.json: enabled must be boolean');
    if (ann.enabled && (typeof ann.message !== 'string' || !ann.message.trim())) {
      fail('announcement.json: message must be a non-empty string when enabled');
    }
    if (ann.tone !== undefined && ann.tone !== 'info' && ann.tone !== 'danger') {
      fail(`announcement.json: invalid tone "${ann.tone}" (allowed: info, danger)`);
    }
    if (ann.href && (typeof ann.href !== 'string' || !/^(?:https?:\/\/|\/)/.test(ann.href.trim()))) {
      fail('announcement.json: href must start with https://, http://, or /');
    }
    if (ann.expiresAt && Number.isNaN(Date.parse(ann.expiresAt))) {
      fail(`announcement.json: invalid expiresAt "${ann.expiresAt}"`);
    }
  }
}
const changelog = readJson('changelog.json');
if (changelog && !Array.isArray(changelog)) fail('changelog.json: root must be an array');

// 3. Validate sites/<category>/<slug>/ bundles dynamically from categories.json
const globalSlugs = new Set();
const successorRefs = [];
let activeCount = 0;
let deadCount = 0;

if (catDoc?.categories) {
  for (const cat of catDoc.categories) {
    const kind = cat.kind || 'directory';
    if (kind === 'graveyard') continue; // Graveyard aggregates status: dead|moved across all directory folders

    const catDir = path.join(root, 'sites', cat.id);
    if (!fs.existsSync(catDir)) {
      fail(`Missing category directory: sites/${cat.id}/`);
      continue;
    }

    const entries = fs.readdirSync(catDir, { withFileTypes: true });
    const siteDirs = entries.filter((e) => e.isDirectory()).map((e) => e.name);
    const activeSlugs = new Set();
    const deadSlugs = new Set();

    for (const slug of siteDirs) {
      const bundleDir = path.join(catDir, slug);
      const mdPath = path.join(bundleDir, 'index.md');
      const label = `sites/${cat.id}/${slug}/index.md`;

      if (!KEBAB_RE.test(slug)) fail(`sites/${cat.id}/${slug}/: folder slug must be kebab-case`);
      if (globalSlugs.has(slug)) fail(`${label}: duplicate global slug "${slug}"`);
      globalSlugs.add(slug);

      if (!fs.existsSync(mdPath)) {
        fail(`sites/${cat.id}/${slug}/: missing index.md`);
        continue;
      }

      const raw = fs.readFileSync(mdPath, 'utf8');
      const { data, body } = parseFrontmatter(raw, label);

      if (!data.name) fail(`${label}: missing name`);
      if (!data.url || !URL_RE.test(data.url)) fail(`${label}: invalid url "${data.url}"`);
      if (data.status !== undefined && data.status !== null && data.status !== '' && !ALLOWED_STATUS.has(data.status)) {
        fail(`${label}: invalid status "${data.status}"`);
      }
      if (data.type !== undefined && data.type !== null && data.type !== '' && !ALLOWED_TYPES.has(data.type)) {
        fail(`${label}: invalid type "${data.type}"`);
      }
      if (data.nsfw !== undefined && typeof data.nsfw !== 'boolean') fail(`${label}: nsfw must be boolean`);

      const isDead = DEAD_STATUSES.has(data.status);
      if (isDead) {
        deadSlugs.add(slug);
        deadCount++;
      } else {
        activeSlugs.add(slug);
        activeCount++;
      }

      if (!Array.isArray(data.tags)) {
        fail(`${label}: tags must be an array`);
      } else {
        for (const t of data.tags) {
          if (!KEBAB_RE.test(t)) fail(`${label}: tag "${t}" must be kebab-case`);
        }
      }

      if (data.badges) {
        if (!Array.isArray(data.badges)) {
          fail(`${label}: badges must be an array`);
        } else {
          for (const b of data.badges) {
            if (!badgeKeys.has(b)) fail(`${label}: unknown badge "${b}" (not in categories.json)`);
          }
        }
      }

      if (data.mirrors) {
        if (!Array.isArray(data.mirrors)) {
          fail(`${label}: mirrors must be an array`);
        } else {
          for (const m of data.mirrors) {
            const u = typeof m === 'string' ? m : m?.url;
            if (!u || !URL_RE.test(u)) fail(`${label}: invalid mirror url "${u}"`);
            if (m && typeof m === 'object') {
              for (const k of Object.keys(m)) {
                if (k !== 'url' && k !== 'label' && k !== 'archive') {
                  fail(`${label}: unknown mirror field "${k}"`);
                }
              }
              if ('label' in m && 'archive' in m) {
                fail(`${label}: mirror cannot define both "label" and "archive"`);
              }
            }
          }
        }
      }

      if (data.socials) {
        if (typeof data.socials !== 'object' || Array.isArray(data.socials)) {
          fail(`${label}: socials must be a key-value map`);
        } else {
          for (const [k, u] of Object.entries(data.socials)) {
            if (!ALLOWED_SOCIALS.has(k)) fail(`${label}: unknown social platform "${k}"`);
            if (!u || !URL_RE.test(u)) fail(`${label}: invalid social url for "${k}"`);
          }
        }
      }

      if (data.successorSlug) {
        successorRefs.push({ label, slug: data.successorSlug });
      }

      // Auto-detected assets inside site bundle
      const iconPath = path.join(bundleDir, 'icon.png');
      if (fs.existsSync(iconPath) && fs.statSync(iconPath).size > 50 * 1024) {
        fail(`sites/${cat.id}/${slug}/icon.png exceeds 50 KB budget`);
      }

      const allowedPreviews = new Set([
        'preview.webp',
        'preview1.webp',
        'preview2.webp',
        'preview3.webp',
        'preview4.webp',
        'preview5.webp',
      ]);
      const previewFiles = fs.readdirSync(bundleDir).filter((f) => /^preview.*\.webp$/i.test(f));
      for (const pf of previewFiles) {
        if (!allowedPreviews.has(pf)) {
          fail(`sites/${cat.id}/${slug}/${pf}: invalid preview filename (allowed: preview.webp, preview1..5.webp; max 5)`);
        } else if (fs.statSync(path.join(bundleDir, pf)).size > 500 * 1024) {
          fail(`sites/${cat.id}/${slug}/${pf} exceeds 500 KB budget`);
        }
      }
      if (previewFiles.includes('preview.webp') && previewFiles.includes('preview1.webp')) {
        fail(`sites/${cat.id}/${slug}: use either preview.webp or preview1.webp, not both`);
      }
      if (previewFiles.length > 5) {
        fail(`sites/${cat.id}/${slug}: maximum 5 preview images allowed`);
      }
    }

    // Validate _rank.txt (all active/unstable sites required; dead/moved sites optional)
    const rankPath = path.join(catDir, '_rank.txt');
    if (!fs.existsSync(rankPath)) {
      fail(`Missing sites/${cat.id}/_rank.txt`);
    } else {
      const rankLines = fs
        .readFileSync(rankPath, 'utf8')
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      const rankSet = new Set();
      for (const slug of rankLines) {
        if (rankSet.has(slug)) fail(`sites/${cat.id}/_rank.txt: duplicate slug "${slug}"`);
        rankSet.add(slug);
        if (!activeSlugs.has(slug) && !deadSlugs.has(slug)) {
          fail(`sites/${cat.id}/_rank.txt: slug "${slug}" has no matching site folder`);
        }
      }
      for (const slug of activeSlugs) {
        if (!rankSet.has(slug)) fail(`sites/${cat.id}/${slug}/: active site missing from _rank.txt`);
      }
    }
  }
}

for (const ref of successorRefs) {
  if (!globalSlugs.has(ref.slug)) {
    fail(`${ref.label}: successorSlug "${ref.slug}" does not exist`);
  }
}

if (errors.length > 0) {
  console.error(`Validation FAILED (${errors.length} error(s)):`);
  for (const e of errors) console.error('  -', e);
  process.exit(1);
}

console.log(`Validation PASSED: ${catIds.size} categories, ${globalSlugs.size} site bundles (${activeCount} active, ${deadCount} graveyard).`);
