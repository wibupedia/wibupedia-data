import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  cleanGhUser,
  diffList,
  findMovedSlugs,
  ghUserFromEmail,
  gitSafe,
  loadEventAuthors,
  loadSnapshot,
  resolveSiteMeta,
} from './_shared.mjs';

const root = process.cwd();

function diffCount(prevList, nextList) {
  const { added, removed } = diffList(prevList, nextList);
  if (!added.length && !removed.length) return null;
  if (added.length && removed.length) return `+${added.length}/-${removed.length}`;
  return added.length ? `+${added.length}` : `-${removed.length}`;
}

function diffSnapshots(prevSnap, nextSnap, commitDate) {
  const { sites: prevSites, ranksByCat: prevRanks } = prevSnap;
  const { sites: nextSites, ranksByCat: nextRanks } = nextSnap;
  const generated = [];

  const movedByCat = new Map();
  for (const [cat, nextOrder] of nextRanks) {
    movedByCat.set(cat, findMovedSlugs(prevRanks.get(cat) || [], nextOrder));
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
      generated.push({ date: commitDate, action: 'link', category: next.category, slug, prevDomain: prev.domain, newDomain: next.domain });
    }

    const { added: addedTags, removed: removedTags } = diffList(prev.tags, next.tags);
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
    url: `https://${slug}.id/`,
    domain: `${slug}.id`,
    mirrors: [],
    socials: [],
    status: 'active',
    isDead: false,
    rank: 1,
    badges: [],
    tags: ['sub-indo'],
    pros: ['Cepat'],
    cons: ['Iklan'],
    notes: [],
    alert: [],
    ...over,
  });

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
  assert.deepEqual(
    diffSnapshots(p1, n1, '2026-12-27T00:00:00+07:00').map((e) => `${e.action}:${e.slug}`),
    ['add:x']
  );

  const n2 = {
    sites: new Map([
      ['c', mk('c', { rank: 1 })],
      ['a', mk('a', { rank: 2 })],
      ['b', mk('b', { rank: 3 })],
    ]),
    ranksByCat: new Map([['anime', ['c', 'a', 'b']]]),
  };
  assert.deepEqual(diffSnapshots(p1, n2, '2026-12-27T00:00:00+07:00'), [
    { date: '2026-12-27T00:00:00+07:00', action: 'move', category: 'anime', slug: 'c', prevRank: 3, newRank: 1 },
  ]);

  const p3 = {
    sites: new Map([
      ['olddead', mk('olddead', { status: 'dead', isDead: true, rank: null })],
      ['dying', mk('dying', { rank: 2 })],
      ['changer', mk('changer', { rank: 1, name: 'OldName', domain: 'old.id', mirrors: ['m1: https://m1.id'], tags: ['a'] })],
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
      ['changer', mk('changer', { rank: 1, name: 'NewName', domain: 'new.id', mirrors: ['m1: https://m1.id', 'm2: https://m2.id'], tags: ['a', 'b'], pros: ['Cepat', 'HD'] })],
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
  assert.equal(out3.find((e) => e.action === 'rename').newName, 'NewName');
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

if (!gitSafe(['rev-parse', '--verify', base], root)) {
  console.log(`Base ref "${base}" not found; skipping changelog generation.`);
  process.exit(0);
}

const commitDate = gitSafe(['show', '-s', '--format=%cI', head], root) || new Date().toISOString();
const headSha = (gitSafe(['rev-parse', '--short=7', head], root) || '').trim() || null;
const eventAuthors = loadEventAuthors();

const generated = diffSnapshots(loadSnapshot(base, root), loadSnapshot(head, root), commitDate);

function updateContributors() {
  const shas = (gitSafe(['rev-list', '--no-merges', `${base}..${head}`], root) || '')
    .split(/\r?\n/)
    .filter(Boolean);
  if (!shas.length) return 0;

  const delta = new Map();
  for (const sha of shas) {
    const email = gitSafe(['show', '-s', '--format=%ae', sha], root) || '';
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
  const { author, commit } = resolveSiteMeta({ ...entry, head, headSha, cliAuthor, eventAuthors, cwd: root });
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
