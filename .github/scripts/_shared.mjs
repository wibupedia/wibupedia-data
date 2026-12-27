import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

export const DEAD_STATUSES = new Set(['dead', 'moved']);
const GH_USER_RE = /^[a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}$/i;
const GIT_FORGES = new Set(['github.com', 'gitlab.com', 'codeberg.org']);

export function git(args, cwd = process.cwd()) {
  return execFileSync('git', args, { encoding: 'utf8', cwd }).trimEnd();
}

export function gitSafe(args, cwd = process.cwd()) {
  try {
    return git(args, cwd);
  } catch {
    return null;
  }
}

export function cleanGhUser(raw) {
  const u = String(raw || '').trim().replace(/^@/, '');
  if (!u || /\[bot\]$/i.test(u) || !GH_USER_RE.test(u)) return null;
  return u;
}

export function ghUserFromEmail(email) {
  const m = String(email || '').match(/^(?:\d+\+)?([^@]+)@users\.noreply\.github\.com$/i);
  return m ? cleanGhUser(m[1]) : null;
}

export function loadEventAuthors() {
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

function stripQuotes(s) {
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    return s.slice(1, -1);
  }
  return s;
}

export function parseFrontmatter(content) {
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

export function parseSection(body, heading) {
  const re = new RegExp(`^##\\s+${heading}\\s*\\r?\\n([\\s\\S]*?)(?=^##\\s+|$)`, 'mi');
  const m = body.match(re);
  if (!m) return [];
  return m[1]
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => (l.startsWith('- ') ? l.slice(2).trim() : l));
}

export function formatMirrors(mirrors) {
  if (!Array.isArray(mirrors)) return [];
  return mirrors
    .map((m) => {
      if (typeof m === 'string') return m.trim();
      const label = m?.label || m?.archive || '';
      const url = String(m?.url || '').trim();
      return label && url ? `${label}: ${url}` : url || label;
    })
    .filter(Boolean);
}

export function formatSocials(socials) {
  if (!socials || typeof socials !== 'object' || Array.isArray(socials)) return [];
  return Object.entries(socials)
    .filter(([, v]) => v)
    .map(([k, v]) => `${k}: ${String(v).trim()}`)
    .sort();
}

export function extractDomain(url) {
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

export function diffList(prevList, nextList) {
  const prevSet = new Set(prevList);
  const nextSet = new Set(nextList);
  const removed = prevList.filter((x) => !nextSet.has(x));
  const added = nextList.filter((x) => !prevSet.has(x));
  return { added, removed };
}

// Suppresses passive cascade shifts from inserts/deletes by keeping the LIS of common slugs.
export function findMovedSlugs(prevOrder, nextOrder) {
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

export function resolveSiteMeta({ action, category, slug, head, headSha = null, cliAuthor = null, eventAuthors, cwd = process.cwd() }) {
  const relPath = action === 'move' ? `sites/${category}/_rank.txt` : `sites/${category}/${slug}`;
  const out =
    gitSafe(['log', '-1', '--no-merges', '--format=%H|%ae|%s', head, '--', relPath], cwd) ||
    gitSafe(['log', '-1', '--format=%H|%ae|%s', head, '--', relPath], cwd);
  let sha = headSha;
  let author = cliAuthor || null;
  let subject = null;
  if (out) {
    const parts = out.split('|');
    const fullSha = parts[0];
    const email = parts[1];
    subject = parts.slice(2).join('|').trim() || null;
    if (fullSha) sha = fullSha.slice(0, 7);
    if (!author) author = eventAuthors.bySha.get(fullSha) || ghUserFromEmail(email);
  }
  if (!author) author = eventAuthors.fallback;
  return { author, commit: sha, subject };
}

export function loadSnapshot(ref, cwd = process.cwd()) {
  const filesOut = gitSafe(['ls-tree', '-r', '--name-only', ref, 'sites'], cwd);
  if (!filesOut) return { sites: new Map(), ranksByCat: new Map() };

  const ranksByCat = new Map();
  const sites = new Map();
  const paths = filesOut.split(/\r?\n/).filter(Boolean);

  for (const p of paths) {
    const m = p.match(/^sites\/([^/]+)\/_rank\.txt$/);
    if (!m) continue;
    const raw = gitSafe(['show', `${ref}:${p}`], cwd) || '';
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
    const raw = gitSafe(['show', `${ref}:${p}`], cwd);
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
      url: String(data.url || ''),
      domain: extractDomain(data.url),
      mirrors: formatMirrors(data.mirrors),
      socials: formatSocials(data.socials),
      status,
      isDead,
      rank,
      badges,
      tags: [...new Set([...badges, ...tags])],
      pros: parseSection(body, 'Pros'),
      cons: parseSection(body, 'Cons'),
      notes: parseSection(body, 'Notes'),
      alert: alertLines,
    });
  }

  return { sites, ranksByCat };
}
