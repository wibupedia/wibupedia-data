import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const root = process.cwd();
const DEAD_STATUSES = new Set(['dead', 'moved']);

function git(args) {
  return execFileSync('git', args, { encoding: 'utf8', cwd: root }).trimEnd();
}

function gitSafe(args) {
  try {
    return git(args);
  } catch {
    return null;
  }
}

function stripQuotes(s) {
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    return s.slice(1, -1);
  }
  return s;
}

function parseFrontmatter(content) {
  const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!match) return { data: {}, body: content };
  const data = {};
  let currentKey = null;

  for (const raw of match[1].split(/\r?\n/)) {
    if (!raw.trim() || raw.trim().startsWith('#')) continue;
    const itemMatch = raw.match(/^\s+-\s+(.*)$/);
    if (itemMatch && currentKey) {
      if (!Array.isArray(data[currentKey])) data[currentKey] = [];
      data[currentKey].push(stripQuotes(itemMatch[1].trim()));
      continue;
    }
    const kv = raw.match(/^([a-zA-Z0-9_]+):\s*(.*)$/);
    if (!kv) continue;
    currentKey = kv[1];
    const val = kv[2].trim();
    if (val === '') data[currentKey] = [];
    else if (val.startsWith('[') && val.endsWith(']')) {
      const inner = val.slice(1, -1).trim();
      data[currentKey] = inner ? inner.split(',').map((s) => stripQuotes(s.trim())).filter(Boolean) : [];
    } else {
      data[currentKey] = stripQuotes(val);
    }
  }
  return { data, body: match[2] };
}

function parseBullets(body, heading) {
  const re = new RegExp(`^##\\s+${heading}\\s*\\r?\\n([\\s\\S]*?)(?=^##\\s+|$)`, 'mi');
  const m = body.match(re);
  if (!m) return [];
  return m[1]
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.startsWith('- '))
    .map((l) => l.slice(2).trim())
    .filter(Boolean);
}

function extractDomain(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

function diffCount(prevList, nextList) {
  const prevSet = new Set(prevList);
  const nextSet = new Set(nextList);
  let added = 0;
  let removed = 0;
  for (const item of nextSet) if (!prevSet.has(item)) added++;
  for (const item of prevSet) if (!nextSet.has(item)) removed++;
  return added || removed ? `+${added}/-${removed}` : null;
}

function loadSnapshot(ref) {
  const filesOut = gitSafe(['ls-tree', '-r', '--name-only', ref, 'sites']);
  if (!filesOut) return new Map();

  const ranksByCat = new Map();
  const sites = new Map();
  const paths = filesOut.split(/\r?\n/).filter(Boolean);

  for (const p of paths) {
    const m = p.match(/^sites\/([^/]+)\/_rank\.txt$/);
    if (!m) continue;
    const raw = gitSafe(['show', `${ref}:${p}`]) || '';
    const list = raw.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
    const rankMap = new Map();
    list.forEach((slug, idx) => rankMap.set(slug, idx + 1));
    ranksByCat.set(m[1], rankMap);
  }

  for (const p of paths) {
    const m = p.match(/^sites\/([^/]+)\/([^/]+)\/index\.md$/);
    if (!m) continue;
    const [, category, slug] = m;
    const raw = gitSafe(['show', `${ref}:${p}`]);
    if (!raw) continue;
    const { data, body } = parseFrontmatter(raw);
    const status = String(data.status || 'active');
    const isDead = DEAD_STATUSES.has(status);
    const mirrors = Array.isArray(data.mirrors) ? data.mirrors : [];
    const rank = isDead ? null : (ranksByCat.get(category)?.get(slug) ?? null);
    sites.set(slug, {
      slug,
      category,
      name: String(data.name || slug),
      domain: extractDomain(data.url),
      mirrorsCount: mirrors.length,
      status,
      isDead,
      rank,
      pros: parseBullets(body, 'Pros'),
      cons: parseBullets(body, 'Cons'),
    });
  }

  return sites;
}

function parseArgs() {
  const args = process.argv.slice(2);
  let base = 'HEAD~1';
  let head = 'HEAD';
  let dryRun = false;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--base' && args[i + 1]) base = args[++i];
    else if (args[i] === '--head' && args[i + 1]) head = args[++i];
    else if (args[i] === '--dry-run') dryRun = true;
  }
  return { base, head, dryRun };
}

const { base, head, dryRun } = parseArgs();

if (!gitSafe(['rev-parse', '--verify', base])) {
  console.log(`Base ref "${base}" not found; skipping changelog generation.`);
  process.exit(0);
}

const commitDate = gitSafe(['show', '-s', '--format=%cI', head]) || new Date().toISOString();
const prevSites = loadSnapshot(base);
const nextSites = loadSnapshot(head);
const generated = [];

for (const [slug, next] of nextSites) {
  const prev = prevSites.get(slug);
  if (!prev) {
    generated.push(
      next.isDead
        ? { date: commitDate, action: 'dead', category: next.category, slug, domain: next.domain }
        : { date: commitDate, action: 'add', category: next.category, slug, rank: next.rank, domain: next.domain }
    );
    continue;
  }

  // Handle 2-step commits (index.md pushed first without _rank.txt, then _rank.txt added next)
  if (!prev.isDead && !next.isDead && !prev.rank && next.rank) {
    generated.push({ date: commitDate, action: 'add', category: next.category, slug, rank: next.rank, domain: next.domain });
    continue;
  }

  if (prev.category !== next.category) {
    generated.push({ date: commitDate, action: 'move', slug, prevCategory: prev.category, category: next.category });
  }
  if (!prev.isDead && next.isDead) {
    generated.push({ date: commitDate, action: 'dead', category: next.category, slug, domain: next.domain });
  }
  if (prev.category === next.category && !next.isDead && prev.rank && next.rank && prev.rank !== next.rank) {
    generated.push({ date: commitDate, action: 'rank', category: next.category, slug, prevRank: prev.rank, newRank: next.rank });
  }
  if (prev.name !== next.name) {
    generated.push({ date: commitDate, action: 'rename', category: next.category, slug, prevName: prev.name, domain: next.domain });
  }
  if (prev.domain !== next.domain || prev.mirrorsCount !== next.mirrorsCount) {
    const mDiff = next.mirrorsCount - prev.mirrorsCount;
    const entry = {
      date: commitDate,
      action: 'domain',
      category: next.category,
      slug,
      prevDomain: prev.domain,
      newDomain: next.domain,
    };
    if (mDiff !== 0) entry.mirrors = mDiff > 0 ? `+${mDiff}` : `${mDiff}`;
    generated.push(entry);
  }

  const prosDiff = diffCount(prev.pros, next.pros);
  const consDiff = diffCount(prev.cons, next.cons);
  if (prosDiff || consDiff) {
    const entry = { date: commitDate, action: 'update', category: next.category, slug };
    if (prosDiff) entry.pros = prosDiff;
    if (consDiff) entry.cons = consDiff;
    generated.push(entry);
  }
}

for (const [slug, prev] of prevSites) {
  if (!nextSites.has(slug)) {
    generated.push({ date: commitDate, action: 'remove', category: prev.category, slug });
  }
}

if (!generated.length) {
  console.log('No site/rank changes detected; changelog.json unchanged.');
  process.exit(0);
}

if (dryRun) {
  console.log(JSON.stringify(generated, null, 2));
  process.exit(0);
}

const chgPath = path.join(root, 'changelog.json');
const existing = fs.existsSync(chgPath) ? JSON.parse(fs.readFileSync(chgPath, 'utf8')) : [];
const merged = [...generated, ...existing];
fs.writeFileSync(chgPath, JSON.stringify(merged, null, 2) + '\n', 'utf8');
console.log(`Prepended ${generated.length} changelog ${generated.length === 1 ? 'entry' : 'entries'} to changelog.json.`);
