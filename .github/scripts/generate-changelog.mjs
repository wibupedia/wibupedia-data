import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const root = process.cwd();
const DEAD_STATUSES = new Set(['dead', 'moved']);
const GH_USER_RE = /^[a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}$/i;

function cleanGhUser(raw) {
  const u = String(raw || '').trim().replace(/^@/, '');
  if (!u || /\[bot\]$/i.test(u) || !GH_USER_RE.test(u)) return null;
  return u;
}

function ghUserFromEmail(email) {
  const m = String(email || '').match(/^(?:\d+\+)?([^@]+)@users\.noreply\.github\.com$/i);
  return m ? cleanGhUser(m[1]) : null;
}

function loadEventAuthors() {
  const bySha = new Map();
  let fallback = null;
  const eventPath = process.env.GITHUB_EVENT_PATH;
  if (eventPath && fs.existsSync(eventPath)) {
    try {
      const ev = JSON.parse(fs.readFileSync(eventPath, 'utf8'));
      for (const c of ev.commits || []) {
        const u = cleanGhUser(c?.author?.username) || ghUserFromEmail(c?.author?.email);
        if (c?.id && u) bySha.set(c.id, u);
      }
      fallback =
        cleanGhUser(ev.head_commit?.author?.username) ||
        ghUserFromEmail(ev.head_commit?.author?.email) ||
        cleanGhUser(ev.sender?.login) ||
        cleanGhUser(ev.pusher?.name);
    } catch {}
  }
  if (!fallback) fallback = cleanGhUser(process.env.GITHUB_ACTOR);
  return { bySha, fallback };
}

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

const GIT_FORGES = new Set(['github.com', 'gitlab.com', 'codeberg.org']);

function extractDomain(url) {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\./, '');
    if (GIT_FORGES.has(host)) {
      const parts = u.pathname.split('/').filter(Boolean);
      if (parts.length >= 2) return `${host}/${parts[0]}/${parts[1]}`;
    }
    return host;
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
  let author = null;
  let dryRun = false;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--base' && args[i + 1]) base = args[++i];
    else if (args[i] === '--head' && args[i + 1]) head = args[++i];
    else if (args[i] === '--author' && args[i + 1]) author = cleanGhUser(args[++i]);
    else if (args[i] === '--dry-run') dryRun = true;
  }
  return { base, head, author, dryRun };
}

const { base, head, author: cliAuthor, dryRun } = parseArgs();

if (!gitSafe(['rev-parse', '--verify', base])) {
  console.log(`Base ref "${base}" not found; skipping changelog generation.`);
  process.exit(0);
}

const commitDate = gitSafe(['show', '-s', '--format=%cI', head]) || new Date().toISOString();
const eventAuthors = loadEventAuthors();

function resolveAuthor(entry) {
  if (cliAuthor) return cliAuthor;
  const relPath =
    entry.action === 'rank'
      ? `sites/${entry.category}/_rank.txt`
      : `sites/${entry.category}/${entry.slug}`;
  const out = gitSafe(['log', '-1', '--format=%H|%ae', head, '--', relPath]);
  if (out) {
    const [sha, email] = out.split('|');
    const fromEvent = eventAuthors.bySha.get(sha);
    if (fromEvent) return fromEvent;
    const fromEmail = ghUserFromEmail(email);
    if (fromEmail) return fromEmail;
  }
  return eventAuthors.fallback;
}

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

function updateContributors() {
  const shas = (gitSafe(['rev-list', '--no-merges', `${base}..${head}`]) || '')
    .split(/\r?\n/)
    .filter(Boolean);
  if (!shas.length) return 0;

  const delta = new Map();
  for (const sha of shas) {
    const email = gitSafe(['show', '-s', '--format=%ae', sha]) || '';
    if (/\[bot\]/i.test(email)) continue;
    const u = cliAuthor || eventAuthors.bySha.get(sha) || ghUserFromEmail(email) || eventAuthors.fallback;
    if (!u) continue;
    const k = u.toLowerCase();
    const prev = delta.get(k);
    delta.set(k, { author: prev ? prev.author : u, commits: (prev ? prev.commits : 0) + 1 });
  }
  if (!delta.size) return 0;

  const contribPath = path.join(root, 'contributors.json');
  const existing = fs.existsSync(contribPath) ? JSON.parse(fs.readFileSync(contribPath, 'utf8')) : [];
  const merged = new Map();
  for (const row of existing) {
    const u = cleanGhUser(row?.author);
    if (!u) continue;
    merged.set(u.toLowerCase(), { author: u, commits: Number(row.commits) || 0 });
  }
  for (const [k, add] of delta) {
    const prev = merged.get(k);
    merged.set(k, { author: prev ? prev.author : add.author, commits: (prev ? prev.commits : 0) + add.commits });
  }
  const sorted = [...merged.values()].sort((a, b) => b.commits - a.commits || a.author.localeCompare(b.author));
  if (!dryRun) {
    fs.writeFileSync(contribPath, JSON.stringify(sorted, null, 2) + '\n', 'utf8');
  }
  return shas.length;
}

const countedCommits = updateContributors();

if (!generated.length) {
  console.log(`No site/rank changes detected; changelog.json unchanged (${countedCommits} commit(s) counted).`);
  process.exit(0);
}

for (const entry of generated) {
  const author = resolveAuthor(entry);
  if (author) entry.author = author;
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
