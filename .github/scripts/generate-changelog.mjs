import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const root = process.cwd();
const DEAD_STATUSES = new Set(['dead', 'moved']);
const GH_USER_RE = /^[a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}$/i;
const GIT_FORGES = new Set(['github.com', 'gitlab.com', 'codeberg.org']);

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
  let currentListObj = null;

  for (const raw of match[1].split(/\r?\n/)) {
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
    currentKey = kv[1];
    currentListObj = null;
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

function parseSection(body, heading) {
  const re = new RegExp(`^##\\s+${heading}\\s*\\r?\\n([\\s\\S]*?)(?=^##\\s+|$)`, 'mi');
  const m = body.match(re);
  if (!m) return [];
  return m[1]
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => (l.startsWith('- ') ? l.slice(2).trim() : l));
}

function formatMirrors(mirrors) {
  if (!Array.isArray(mirrors)) return [];
  return mirrors
    .map((m) => (typeof m === 'string' ? m.trim() : String(m?.url || '').trim()))
    .filter(Boolean);
}

function formatSocials(socials) {
  if (!socials || typeof socials !== 'object' || Array.isArray(socials)) return [];
  return Object.entries(socials)
    .filter(([, v]) => v)
    .map(([k, v]) => `${k}:${String(v).trim()}`);
}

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
  if (!added && !removed) return null;
  if (added && removed) return `+${added}/-${removed}`;
  return added ? `+${added}` : `-${removed}`;
}

function diffItems(prevList, nextList) {
  const prevSet = new Set(prevList);
  const nextSet = new Set(nextList);
  const added = [...nextSet].filter((x) => !prevSet.has(x));
  const removed = [...prevSet].filter((x) => !nextSet.has(x));
  return { added, removed };
}

// Suppresses passive cascade shifts from inserts/deletes by keeping the LIS of common slugs.
function findMovedSlugs(prevOrder, nextOrder) {
  const prevPos = new Map(prevOrder.map((slug, idx) => [slug, idx]));
  const common = nextOrder.filter((slug) => prevPos.has(slug));
  const n = common.length;
  if (n <= 1) return new Set();

  const seq = common.map((slug) => prevPos.get(slug));
  const tails = [];
  const tailIdx = [];
  const parent = new Array(n).fill(-1);

  for (let i = 0; i < n; i++) {
    let lo = 0;
    let hi = tails.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (tails[mid] < seq[i]) lo = mid + 1;
      else hi = mid;
    }
    tails[lo] = seq[i];
    tailIdx[lo] = i;
    if (lo > 0) parent[i] = tailIdx[lo - 1];
  }

  const stationary = new Set();
  for (let k = tailIdx[tails.length - 1]; k !== -1; k = parent[k]) {
    stationary.add(common[k]);
  }

  const moved = new Set();
  for (const slug of common) {
    if (!stationary.has(slug)) moved.add(slug);
  }
  return moved;
}

function loadSnapshot(ref) {
  const filesOut = gitSafe(['ls-tree', '-r', '--name-only', ref, 'sites']);
  if (!filesOut) return { sites: new Map(), ranksByCat: new Map() };

  const ranksByCat = new Map();
  const sites = new Map();
  const paths = filesOut.split(/\r?\n/).filter(Boolean);

  for (const p of paths) {
    const m = p.match(/^sites\/([^/]+)\/_rank\.txt$/);
    if (!m) continue;
    const raw = gitSafe(['show', `${ref}:${p}`]) || '';
    const list = raw
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('#'));
    ranksByCat.set(m[1], list);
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
    const order = ranksByCat.get(category) || [];
    const rankIdx = order.indexOf(slug);
    const rank = isDead || rankIdx === -1 ? null : rankIdx + 1;
    const alertLines = parseSection(body, 'Alert');
    if (data.alert && !alertLines.length) alertLines.push(String(data.alert));
    const badges = Array.isArray(data.badges) ? data.badges.map(String) : [];
    const tags = Array.isArray(data.tags) ? data.tags.map(String) : [];

    sites.set(slug, {
      slug,
      category,
      name: String(data.name || slug),
      domain: extractDomain(data.url),
      mirrors: formatMirrors(data.mirrors),
      socials: formatSocials(data.socials),
      status,
      isDead,
      rank,
      tags: [...new Set([...badges, ...tags])],
      pros: parseSection(body, 'Pros'),
      cons: parseSection(body, 'Cons'),
      notes: parseSection(body, 'Notes'),
      alert: alertLines,
    });
  }

  return { sites, ranksByCat };
}

function diffSnapshots(prevSnap, nextSnap, commitDate) {
  const { sites: prevSites, ranksByCat: prevRanks } = prevSnap;
  const { sites: nextSites, ranksByCat: nextRanks } = nextSnap;
  const generated = [];

  const movedByCat = new Map();
  for (const [cat, nextOrder] of nextRanks) {
    const prevOrder = prevRanks.get(cat) || [];
    movedByCat.set(cat, findMovedSlugs(prevOrder, nextOrder));
  }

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

    if (prev.isDead && !next.isDead) {
      generated.push({ date: commitDate, action: 'revive', category: next.category, slug, rank: next.rank, domain: next.domain });
    } else if (!prev.isDead && next.isDead) {
      const entry = { date: commitDate, action: 'dead', category: next.category, slug, domain: next.domain };
      if (prev.rank) entry.prevRank = prev.rank;
      generated.push(entry);
    }

    if (prev.category !== next.category) {
      const entry = { date: commitDate, action: 'section', slug, prevCategory: prev.category, category: next.category };
      if (prev.rank) entry.prevRank = prev.rank;
      if (next.rank) entry.newRank = next.rank;
      generated.push(entry);
    } else if (!prev.isDead && !next.isDead && prev.rank && next.rank && prev.rank !== next.rank) {
      if (movedByCat.get(next.category)?.has(slug)) {
        generated.push({ date: commitDate, action: 'move', category: next.category, slug, prevRank: prev.rank, newRank: next.rank });
      }
    }

    if (prev.name !== next.name) {
      generated.push({ date: commitDate, action: 'rename', category: next.category, slug, prevName: prev.name, newName: next.name, domain: next.domain });
    }

    if (prev.domain !== next.domain) {
      generated.push({
        date: commitDate,
        action: 'link',
        category: next.category,
        slug,
        prevDomain: prev.domain,
        newDomain: next.domain,
      });
    }

    const { added: addedTags, removed: removedTags } = diffItems(prev.tags, next.tags);
    if (addedTags.length || removedTags.length) {
      const entry = { date: commitDate, action: 'tags', category: next.category, slug };
      if (addedTags.length) entry.added = addedTags;
      if (removedTags.length) entry.removed = removedTags;
      generated.push(entry);
    }

    const editEntry = { date: commitDate, action: 'edit', category: next.category, slug };
    const prosDiff = diffCount(prev.pros, next.pros);
    const consDiff = diffCount(prev.cons, next.cons);
    const notesDiff = diffCount(prev.notes, next.notes);
    const mirrorsDiff = diffCount(prev.mirrors, next.mirrors);
    const socialsDiff = diffCount(prev.socials, next.socials);
    const alertDiff = diffCount(prev.alert, next.alert);
    if (prosDiff) editEntry.pros = prosDiff;
    if (consDiff) editEntry.cons = consDiff;
    if (notesDiff) editEntry.notes = notesDiff;
    if (mirrorsDiff) editEntry.mirrors = mirrorsDiff;
    if (socialsDiff) editEntry.socials = socialsDiff;
    if (alertDiff) editEntry.alert = alertDiff;
    if (prosDiff || consDiff || notesDiff || mirrorsDiff || socialsDiff || alertDiff) {
      generated.push(editEntry);
    }
  }

  for (const [slug, prev] of prevSites) {
    if (!nextSites.has(slug)) {
      const entry = { date: commitDate, action: 'remove', category: prev.category, slug };
      if (prev.rank) entry.prevRank = prev.rank;
      generated.push(entry);
    }
  }

  return generated;
}

function runSelfCheck() {
  const mk = (slug, over = {}) => ({
    slug,
    category: 'anime',
    name: slug,
    domain: `${slug}.id`,
    mirrors: [],
    socials: [],
    status: 'active',
    isDead: false,
    rank: 1,
    tags: ['sub-indo'],
    pros: ['Cepat'],
    cons: ['Iklan'],
    notes: [],
    alert: [],
    ...over,
  });

  // 1. Insert at #2 must NOT emit cascade moves for #3..#4
  const p1 = {
    sites: new Map([
      ['a', mk('a', { rank: 1 })],
      ['b', mk('b', { rank: 2 })],
      ['c', mk('c', { rank: 3 })],
    ]),
    ranksByCat: new Map([['anime', ['a', 'b', 'c']]]),
  };
  const n1 = {
    sites: new Map([
      ['a', mk('a', { rank: 1 })],
      ['x', mk('x', { rank: 2 })],
      ['b', mk('b', { rank: 3 })],
      ['c', mk('c', { rank: 4 })],
    ]),
    ranksByCat: new Map([['anime', ['a', 'x', 'b', 'c']]]),
  };
  const out1 = diffSnapshots(p1, n1, '2026-12-27T00:00:00+07:00');
  assert.deepEqual(
    out1.map((e) => `${e.action}:${e.slug}`),
    ['add:x']
  );

  // 2. Intentional move #3 -> #1 emits ONLY that slug
  const n2 = {
    sites: new Map([
      ['c', mk('c', { rank: 1 })],
      ['a', mk('a', { rank: 2 })],
      ['b', mk('b', { rank: 3 })],
    ]),
    ranksByCat: new Map([['anime', ['c', 'a', 'b']]]),
  };
  const out2 = diffSnapshots(p1, n2, '2026-12-27T00:00:00+07:00');
  assert.deepEqual(out2, [{ date: '2026-12-27T00:00:00+07:00', action: 'move', category: 'anime', slug: 'c', prevRank: 3, newRank: 1 }]);

  // 3. Revive, dead (with prevRank), link, rename, section, tags, edit, remove
  const p3 = {
    sites: new Map([
      ['olddead', mk('olddead', { status: 'dead', isDead: true, rank: null })],
      ['dying', mk('dying', { rank: 2 })],
      ['changer', mk('changer', { rank: 1, name: 'OldName', domain: 'old.id', mirrors: ['https://m1.id'], tags: ['a'] })],
      ['mover', mk('mover', { category: 'komik', rank: 4 })],
      ['gone', mk('gone', { rank: 3 })],
    ]),
    ranksByCat: new Map([
      ['anime', ['changer', 'dying', 'gone']],
      ['komik', ['mover']],
    ]),
  };
  const n3 = {
    sites: new Map([
      ['olddead', mk('olddead', { rank: 2 })],
      ['dying', mk('dying', { status: 'dead', isDead: true, rank: null })],
      ['changer', mk('changer', { rank: 1, name: 'NewName', domain: 'new.id', mirrors: ['https://m1.id', 'https://m2.id'], tags: ['a', 'b'], pros: ['Cepat', 'HD'] })],
      ['mover', mk('mover', { category: 'anime', rank: 3 })],
    ]),
    ranksByCat: new Map([
      ['anime', ['changer', 'olddead', 'mover']],
      ['komik', []],
    ]),
  };
  const out3 = diffSnapshots(p3, n3, '2026-12-27T00:00:00+07:00');
  const actions3 = new Set(out3.map((e) => e.action));
  for (const expected of ['revive', 'dead', 'rename', 'link', 'tags', 'edit', 'section', 'remove']) {
    assert.ok(actions3.has(expected), `missing action ${expected}`);
  }
  assert.equal(out3.find((e) => e.action === 'dead').prevRank, 2);
  assert.equal(out3.find((e) => e.action === 'edit').mirrors, '+1');
  assert.equal(out3.find((e) => e.action === 'edit').pros, '+1');
  console.log('generate-changelog self-check passed.');
}

function parseArgs() {
  const args = process.argv.slice(2);
  let base = 'HEAD~1';
  let head = 'HEAD';
  let author = null;
  let dryRun = false;
  let selfCheck = false;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--base' && args[i + 1]) base = args[++i];
    else if (args[i] === '--head' && args[i + 1]) head = args[++i];
    else if (args[i] === '--author' && args[i + 1]) author = cleanGhUser(args[++i]);
    else if (args[i] === '--dry-run') dryRun = true;
    else if (args[i] === '--self-check') selfCheck = true;
  }
  return { base, head, author, dryRun, selfCheck };
}

const { base, head, author: cliAuthor, dryRun, selfCheck } = parseArgs();

if (selfCheck) {
  runSelfCheck();
  process.exit(0);
}

if (!gitSafe(['rev-parse', '--verify', base])) {
  console.log(`Base ref "${base}" not found; skipping changelog generation.`);
  process.exit(0);
}

const commitDate = gitSafe(['show', '-s', '--format=%cI', head]) || new Date().toISOString();
const headSha = (gitSafe(['rev-parse', '--short=7', head]) || '').trim() || null;
const eventAuthors = loadEventAuthors();

function resolveCommitMeta(entry) {
  const relPath =
    entry.action === 'move'
      ? `sites/${entry.category}/_rank.txt`
      : `sites/${entry.category}/${entry.slug}`;
  const out = gitSafe(['log', '-1', '--format=%H|%ae', head, '--', relPath]);
  let sha = headSha;
  let author = cliAuthor || null;
  if (out) {
    const [fullSha, email] = out.split('|');
    if (fullSha) sha = fullSha.slice(0, 7);
    if (!author) author = eventAuthors.bySha.get(fullSha) || ghUserFromEmail(email);
  }
  if (!author) author = eventAuthors.fallback;
  return { author, commit: sha };
}

const generated = diffSnapshots(loadSnapshot(base), loadSnapshot(head), commitDate);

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
  const { author, commit } = resolveCommitMeta(entry);
  if (author) entry.author = author;
  if (commit) entry.commit = commit;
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
