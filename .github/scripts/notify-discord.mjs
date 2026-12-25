import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const root = process.cwd();
const SITE_BASE = 'https://wibupedia.my.id';
const REPO = process.env.GITHUB_REPOSITORY || 'wibupedia/wibupedia-data';
const DEAD_STATUSES = new Set(['dead', 'moved']);
const IS_COMPONENTS_V2 = 1 << 15; // 32768
const MAX_SITES = 10;
const MAX_TOTAL_CHARS = 3600; // Discord Components V2 total text limit is 4000

// Matches WibuPedia theme tones (--sem-pro, --sem-con) + blue for updates
const COLORS = {
  add: 0x75a887,
  remove: 0xbf7a7d,
  dead: 0xbf7a7d,
  rank: 0x5b8def,
  update: 0x5b8def,
};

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
    const [, key, rawVal] = kv;
    currentKey = key;
    currentListObj = null;
    const val = rawVal.trim();

    if (val === '') data[key] = [];
    else if (val.startsWith('[') && val.endsWith(']')) {
      const inner = val.slice(1, -1).trim();
      data[key] = inner ? inner.split(',').map((s) => stripQuotes(s.trim())).filter(Boolean) : [];
    } else {
      data[key] = stripQuotes(val);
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
    .map((m) => {
      if (typeof m === 'string') return m;
      const label = m.label || m.archive || '';
      return label && m.url ? `${label}: ${m.url}` : m.url || label;
    })
    .filter(Boolean);
}

function formatSocials(socials) {
  if (!socials || typeof socials !== 'object' || Array.isArray(socials)) return [];
  return Object.entries(socials)
    .filter(([, v]) => v)
    .map(([k, v]) => `${k}: ${v}`)
    .sort();
}

function loadCategoryNames() {
  const map = new Map();
  const p = path.join(root, 'categories.json');
  if (!fs.existsSync(p)) return map;
  try {
    const doc = JSON.parse(fs.readFileSync(p, 'utf8'));
    for (const c of doc.categories || []) {
      if (c?.id) map.set(c.id, c.name || c.id);
    }
  } catch {}
  return map;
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
    const rankMap = new Map();
    raw
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('#'))
      .forEach((slug, idx) => rankMap.set(slug, idx + 1));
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
    const alertLines = parseSection(body, 'Alert');
    if (data.alert && !alertLines.length) alertLines.push(String(data.alert));

    sites.set(slug, {
      slug,
      category,
      name: String(data.name || slug),
      url: String(data.url || ''),
      mirrors: formatMirrors(data.mirrors),
      socials: formatSocials(data.socials),
      status,
      isDead,
      rank: isDead ? null : (ranksByCat.get(category)?.get(slug) ?? null),
      badges: Array.isArray(data.badges) ? data.badges.map(String) : [],
      tags: Array.isArray(data.tags) ? data.tags.map(String) : [],
      pros: parseSection(body, 'Pros'),
      cons: parseSection(body, 'Cons'),
      notes: parseSection(body, 'Notes'),
      alert: alertLines,
    });
  }

  return sites;
}

function diffList(prev, next) {
  const prevSet = new Set(prev);
  const nextSet = new Set(next);
  const removed = prev.filter((x) => !nextSet.has(x));
  const added = next.filter((x) => !prevSet.has(x));
  return { added, removed };
}

function countTag(label, added, removed) {
  if (!added && !removed) return null;
  if (added && removed) return `${label} +${added}/−${removed}`;
  return added ? `${label} +${added}` : `${label} −${removed}`;
}

function buildSiteChanges(prevSites, nextSites) {
  const changes = [];

  for (const [slug, next] of nextSites) {
    const prev = prevSites.get(slug);
    if (!prev) {
      const diffLines = [];
      if (next.url) diffLines.push(`+ ${next.url}`);
      for (const m of next.mirrors) diffLines.push(`+ ${m}`);
      changes.push({
        kind: next.isDead ? 'dead' : 'add',
        slug,
        name: next.name,
        category: next.category,
        rank: next.rank,
        summary: [next.isDead ? `added (${next.status})` : 'added'],
        diffLines,
      });
      continue;
    }

    const summary = [];
    const diffLines = [];
    let kind = 'update';

    if (prev.category !== next.category) {
      summary.push(`moved ${prev.category} → ${next.category}`);
      diffLines.push('# Category', `- ${prev.category}`, `+ ${next.category}`);
    }
    if (!prev.isDead && next.isDead) {
      kind = 'dead';
      summary.push(`status ${prev.status} → ${next.status}`);
      diffLines.push('# Status', `- ${prev.status}`, `+ ${next.status}`);
    } else if (prev.status !== next.status) {
      summary.push(`status ${prev.status} → ${next.status}`);
      diffLines.push('# Status', `- ${prev.status}`, `+ ${next.status}`);
    }
    if (prev.category === next.category && !next.isDead && prev.rank !== next.rank && (prev.rank || next.rank)) {
      summary.push(prev.rank ? `rank #${prev.rank} → #${next.rank}` : `rank #${next.rank}`);
      if (!prev.rank && next.rank) kind = 'add';
    }
    if (prev.name !== next.name) {
      summary.push('renamed');
      diffLines.push('# Name', `- ${prev.name}`, `+ ${next.name}`);
    }
    if (prev.url !== next.url) {
      summary.push('url');
      diffLines.push('# URL', `- ${prev.url}`, `+ ${next.url}`);
    }

    const listFields = [
      ['Mirrors', 'mirrors', prev.mirrors, next.mirrors],
      ['Socials', 'socials', prev.socials, next.socials],
      ['Badges', 'badges', prev.badges, next.badges],
      ['Tags', 'tags', prev.tags, next.tags],
      ['Pros', 'pros', prev.pros, next.pros],
      ['Cons', 'cons', prev.cons, next.cons],
      ['Notes', 'notes', prev.notes, next.notes],
      ['Alert', 'alert', prev.alert, next.alert],
    ];

    for (const [title, label, pList, nList] of listFields) {
      const { added, removed } = diffList(pList, nList);
      if (!added.length && !removed.length) continue;
      summary.push(countTag(label, added.length, removed.length));
      diffLines.push(`# ${title}`);
      for (const r of removed) diffLines.push(`- ${r}`);
      for (const a of added) diffLines.push(`+ ${a}`);
    }

    if (summary.length) {
      if (kind === 'update' && summary.length === 1 && summary[0].startsWith('rank ')) kind = 'rank';
      changes.push({ kind, slug, name: next.name, category: next.category, rank: next.rank, summary, diffLines });
    }
  }

  for (const [slug, prev] of prevSites) {
    if (!nextSites.has(slug)) {
      changes.push({
        kind: 'remove',
        slug,
        name: prev.name,
        category: prev.category,
        rank: prev.rank,
        summary: ['removed'],
        diffLines: prev.url ? [`- ${prev.url}`] : [],
      });
    }
  }

  return changes;
}

function kindIcon(kind) {
  if (kind === 'add') return '＋';
  if (kind === 'remove') return '✕';
  if (kind === 'dead') return '⊘';
  if (kind === 'rank') return '⇅';
  return '✎';
}

function capitalize(str) {
  const s = String(str || '');
  return s ? s[0].toUpperCase() + s.slice(1) : s;
}

function resolveAuthor(base, head) {
  const ghUserRe = /^[a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}$/i;
  const clean = (raw) => {
    const u = String(raw || '').trim().replace(/^@/, '');
    return u && !/\[bot\]$/i.test(u) && ghUserRe.test(u) ? u : null;
  };
  const fromEmail = (email) => {
    const m = String(email || '').match(/^(?:\d+\+)?([^@]+)@users\.noreply\.github\.com$/i);
    return m ? clean(m[1]) : null;
  };

  const bySha = new Map();
  let fallback = null;
  const eventPath = process.env.GITHUB_EVENT_PATH;
  if (eventPath && fs.existsSync(eventPath)) {
    try {
      const ev = JSON.parse(fs.readFileSync(eventPath, 'utf8'));
      for (const c of ev.commits || []) {
        const u = clean(c?.author?.username) || fromEmail(c?.author?.email);
        if (c?.id && u) bySha.set(c.id, u);
      }
      fallback =
        clean(ev.head_commit?.author?.username) ||
        fromEmail(ev.head_commit?.author?.email) ||
        clean(ev.sender?.login) ||
        clean(ev.pusher?.name);
    } catch {}
  }

  // Prefer non-merge commits so PR contributors get credit even on "Create a merge commit"
  const shas = (gitSafe(['rev-list', '--no-merges', `${base}..${head}`]) || '')
    .split(/\r?\n/)
    .filter(Boolean);
  const authors = [];
  const seen = new Set();
  for (const sha of shas) {
    const [email, name] = (gitSafe(['show', '-s', '--format=%ae|%an', sha]) || '').split('|');
    if (/\[bot\]/i.test(email || '')) continue;
    const gh = bySha.get(sha) || fromEmail(email);
    const label = gh ? `@${gh}` : (name ? name.trim() : null);
    if (label && !seen.has(label.toLowerCase())) {
      seen.add(label.toLowerCase());
      authors.push(label);
    }
  }
  if (authors.length) return authors.join(', ');

  const actor = fallback || clean(process.env.GITHUB_ACTOR);
  return actor ? `@${actor}` : null;
}

function escapeCodeBlock(line) {
  return String(line).replaceAll('```', '`\u200b``');
}

function pickAccentColor(changes) {
  const kinds = new Set(changes.map((c) => c.kind));
  if (kinds.size === 1) return COLORS[[...kinds][0]] ?? COLORS.update;
  return COLORS.update;
}

function buildPayload({ commitSubject, commitUnix, commitSha, author, changes, categoryNames }) {
  const subParts = [];
  if (author) subParts.push(`by ${author}`);
  subParts.push(`<t:${commitUnix}:R>`);
  const headerText = `### ${commitSubject}\n-# ${subParts.join(' · ')}`;
  const components = [
    { type: 10, content: headerText },
    { type: 14, divider: true, spacing: 1 },
  ];

  let charBudget = MAX_TOTAL_CHARS - headerText.length;
  const shown = changes.slice(0, MAX_SITES);

  for (const item of shown) {
    const catLabel = categoryNames.get(item.category) || item.category;
    const displayName = capitalize(item.name);
    const link = item.kind === 'remove' ? `**${displayName}**` : `[${displayName}](${SITE_BASE}/s/${item.slug}/)`;
    const metaParts = [catLabel];
    if (item.rank) metaParts.push(`#${item.rank}`);
    if (item.summary.length) metaParts.push(item.summary.join(', '));

    const head = `${kindIcon(item.kind)} ${link}\n-# ${metaParts.join(' · ')}`;
    if (charBudget - head.length < 40) break;

    let block = head;
    if (item.diffLines.length) {
      const safeLines = item.diffLines.map(escapeCodeBlock);
      const kept = [];
      let used = head.length + 16; // room for ```diff\n...\n```
      const maxForItem = Math.min(charBudget, 1200);
      for (const line of safeLines) {
        if (used + line.length + 1 > maxForItem - 30) {
          kept.push(`# ... (+${safeLines.length - kept.length} more)`);
          break;
        }
        kept.push(line);
        used += line.length + 1;
      }
      if (kept.length) block += `\n\`\`\`diff\n${kept.join('\n')}\n\`\`\``;
    }

    components.push({ type: 10, content: block });
    charBudget -= block.length;
  }

  const remaining = changes.length - shown.length;
  if (remaining > 0) {
    components.push({ type: 10, content: `-# …and ${remaining} more ${remaining === 1 ? 'entry' : 'entries'}` });
  }

  if (commitSha) {
    components.push({
      type: 1,
      components: [{ type: 2, style: 5, label: 'View', url: `https://github.com/${REPO}/commit/${commitSha}` }],
    });
  }

  return {
    flags: IS_COMPONENTS_V2,
    components: [
      {
        type: 17,
        accent_color: pickAccentColor(changes),
        components,
      },
    ],
  };
}

function runSelfCheck() {
  const prev = new Map([
    [
      'demo',
      {
        slug: 'demo',
        category: 'komik',
        name: 'Demo',
        url: 'https://old.example/',
        mirrors: ['m1: https://m1.example/'],
        socials: [],
        status: 'active',
        isDead: false,
        rank: 5,
        badges: [],
        tags: ['manga'],
        pros: ['Fast'],
        cons: ['Ads'],
        notes: [],
        alert: [],
      },
    ],
  ]);
  const next = new Map([
    [
      'demo',
      {
        ...prev.get('demo'),
        url: 'https://new.example/',
        mirrors: ['m1: https://m1.example/', 'm2: https://m2.example/'],
        rank: 3,
        pros: ['Fast', 'No ads'],
        cons: [],
      },
    ],
  ]);
  const changes = buildSiteChanges(prev, next);
  assert.equal(changes.length, 1);
  assert.equal(changes[0].kind, 'update');
  assert.ok(changes[0].diffLines.includes('+ https://new.example/'));
  assert.ok(changes[0].diffLines.includes('+ m2: https://m2.example/'));
  const payload = buildPayload({
    commitSubject: 'Update demo',
    commitUnix: 1766664000,
    commitSha: 'abc1234',
    author: '@bubz727',
    changes,
    categoryNames: new Map([['komik', 'Komik']]),
  });
  assert.equal(payload.flags, 32768);
  assert.equal(payload.components[0].type, 17);
  assert.ok(payload.components[0].components[0].content.includes('by @bubz727'));
  assert.ok(payload.components[0].components[2].content.startsWith('✎ [Demo]'));
  console.log('notify-discord self-check passed.');
}

function parseArgs() {
  const args = process.argv.slice(2);
  let base = 'HEAD~1';
  let head = 'HEAD';
  let dryRun = false;
  let selfCheck = false;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--base' && args[i + 1]) base = args[++i];
    else if (args[i] === '--head' && args[i + 1]) head = args[++i];
    else if (args[i] === '--dry-run') dryRun = true;
    else if (args[i] === '--self-check') selfCheck = true;
  }
  return { base, head, dryRun, selfCheck };
}

async function main() {
  const { base, head, dryRun, selfCheck } = parseArgs();
  if (selfCheck) {
    runSelfCheck();
    return;
  }

  if (!gitSafe(['rev-parse', '--verify', base])) {
    console.log(`Base ref "${base}" not found; skipping Discord notification.`);
    return;
  }

  const prevSites = loadSnapshot(base);
  const nextSites = loadSnapshot(head);
  const changes = buildSiteChanges(prevSites, nextSites);

  if (!changes.length) {
    console.log('No site changes detected; skipping Discord notification.');
    return;
  }

  const commitSubject = gitSafe(['show', '-s', '--format=%s', head]) || 'Listings updated';
  const commitUnix = Number(gitSafe(['show', '-s', '--format=%ct', head])) || Math.floor(Date.now() / 1000);
  const commitSha = gitSafe(['rev-parse', head]) || '';
  const author = resolveAuthor(base, head);
  const payload = buildPayload({
    commitSubject,
    commitUnix,
    commitSha,
    author,
    changes,
    categoryNames: loadCategoryNames(),
  });

  if (dryRun) {
    console.log(JSON.stringify(payload, null, 2));
    return;
  }

  const rawUrl = (process.env.DISCORD_WEBHOOK_URL || '').trim();
  if (!rawUrl) {
    console.log('DISCORD_WEBHOOK_URL not set; skipping Discord notification.');
    return;
  }

  const webhookUrl = new URL(rawUrl);
  webhookUrl.searchParams.set('with_components', 'true'); // Required for Components V2 on standard webhooks

  const res = await fetch(webhookUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`Discord webhook failed (${res.status}): ${body}`);
  }
  console.log(`Sent Discord webhook notification (${changes.length} ${changes.length === 1 ? 'entry' : 'entries'}).`);
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
