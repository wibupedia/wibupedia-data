import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  cleanGhUser,
  diffList,
  findMovedSlugs,
  gitSafe,
  loadEventAuthors,
  loadSnapshot,
  resolveSiteMeta,
} from './_shared.mjs';

const root = process.cwd();
const SITE_BASE = 'https://wibupedia.my.id';
const REPO = process.env.GITHUB_REPOSITORY || 'wibupedia/wibupedia-data';
const IS_COMPONENTS_V2 = 1 << 15; // 32768
const MAX_SITES = 10;
const MAX_TOTAL_CHARS = 3600; // Discord Components V2 total text limit is 4000

// Matches WibuPedia Manga Ink Mono muted changelog palette
const COLORS = {
  add: 0x75a887,
  revive: 0x75a887,
  dead: 0xbf7a7d,
  remove: 0xbf7a7d,
  edit: 0x7ba4d9,
  link: 0x7ba4d9,
  move: 0xf4f4f2,
  section: 0xf4f4f2,
  rename: 0xd4b475,
  tags: 0xd4b475,
};

const KIND_ICONS = {
  add: '🟢',
  revive: '🔄',
  dead: '🪦',
  remove: '🗑️',
  moveUp: '🔺',
  moveDown: '🔻',
  section: '🔀',
  link: '🔗',
  rename: '🏷️',
  tags: '🔖',
  edit: '📝',
};

function loadCategoryNames() {
  const map = new Map();
  const p = path.join(root, 'categories.json');
  if (!fs.existsSync(p)) return map;
  try {
    const doc = JSON.parse(fs.readFileSync(p, 'utf8'));
    for (const c of doc.categories || []) {
      if (c?.id) map.set(c.id, c.shortName || c.name || c.id);
    }
  } catch {}
  return map;
}

function countTag(label, added, removed) {
  if (!added && !removed) return null;
  if (added && removed) return `${label} +${added}/−${removed}`;
  return added ? `${label} +${added}` : `${label} −${removed}`;
}

function buildSiteChanges(prevSnap, nextSnap, categoryNames = new Map()) {
  const { sites: prevSites, ranksByCat: prevRanks } = prevSnap;
  const { sites: nextSites, ranksByCat: nextRanks } = nextSnap;
  const catLabel = (id) => categoryNames.get(id) || id;
  const changes = [];

  const movedByCat = new Map();
  for (const [cat, nextOrder] of nextRanks) {
    movedByCat.set(cat, findMovedSlugs(prevRanks.get(cat) || [], nextOrder));
  }

  for (const [slug, next] of nextSites) {
    const prev = prevSites.get(slug);
    if (!prev) {
      const diffLines = [];
      if (next.url) diffLines.push(`+ ${next.url}`);
      for (const m of next.mirrors) diffLines.push(`+ ${m}`);
      const kind = next.isDead ? 'dead' : 'add';
      const meta = next.isDead
        ? `moved to Graveyard · ${catLabel(next.category)}`
        : `${catLabel(next.category)} · added${next.rank ? ` at #${next.rank}` : ''}${next.domain ? ` · ${next.domain}` : ''}`;
      changes.push({ kind, category: next.category, slug, name: next.name, meta, diffLines });
      continue;
    }

    // 2-step commit: index.md existed without _rank.txt, now ranked
    if (!prev.isDead && !next.isDead && !prev.rank && next.rank) {
      changes.push({
        kind: 'add',
        category: next.category,
        slug,
        name: next.name,
        meta: `${catLabel(next.category)} · added at #${next.rank}${next.domain ? ` · ${next.domain}` : ''}`,
        diffLines: next.url ? [`+ ${next.url}`] : [],
      });
      continue;
    }

    const parts = [];
    const diffLines = [];
    const kinds = [];
    let moveUp = true;

    if (prev.isDead && !next.isDead) {
      kinds.push('revive');
      parts.push(`revived${next.rank ? ` at #${next.rank}` : ''}${next.domain ? ` · ${next.domain}` : ''}`);
      diffLines.push('# Status', `- ${prev.status}`, `+ ${next.status}`);
    } else if (!prev.isDead && next.isDead) {
      kinds.push('dead');
      parts.push(prev.rank ? `moved to Graveyard · was #${prev.rank}` : 'moved to Graveyard');
      diffLines.push('# Status', `- ${prev.status}`, `+ ${next.status}`);
    } else if (prev.status !== next.status) {
      kinds.push('edit');
      parts.push(`status ${prev.status} → ${next.status}`);
      diffLines.push('# Status', `- ${prev.status}`, `+ ${next.status}`);
    }

    if (prev.category !== next.category) {
      kinds.push('section');
      const from = `${catLabel(prev.category)}${prev.rank ? ` #${prev.rank}` : ''}`;
      const to = `${catLabel(next.category)}${next.rank ? ` #${next.rank}` : ''}`;
      parts.push(`${from} → ${to}`);
      diffLines.push('# Category', `- ${prev.category}`, `+ ${next.category}`);
    } else if (!prev.isDead && !next.isDead && prev.rank && next.rank && prev.rank !== next.rank) {
      if (movedByCat.get(next.category)?.has(slug)) {
        const diff = prev.rank - next.rank;
        moveUp = diff >= 0;
        kinds.push('move');
        parts.push(`${moveUp ? '▲' : '▼'} ${Math.abs(diff)} · #${prev.rank} → #${next.rank}`);
      }
    }

    if (prev.name !== next.name) {
      kinds.push('rename');
      parts.push(`renamed from ${prev.name} to ${next.name}`);
      diffLines.push('# Name', `- ${prev.name}`, `+ ${next.name}`);
    }

    if (prev.domain !== next.domain) {
      kinds.push('link');
      parts.push(`${prev.domain} → ${next.domain}`);
      diffLines.push('# URL', `- ${prev.url}`, `+ ${next.url}`);
    } else if (prev.url !== next.url) {
      kinds.push('link');
      parts.push('url updated');
      diffLines.push('# URL', `- ${prev.url}`, `+ ${next.url}`);
    }

    const tagDiff = diffList(prev.tags, next.tags);
    if (tagDiff.added.length || tagDiff.removed.length) {
      kinds.push('tags');
      const tagParts = [...tagDiff.added.map((t) => `+ ${t}`), ...tagDiff.removed.map((t) => `− ${t}`)];
      parts.push(`tags · ${tagParts.join(', ')}`);
      diffLines.push('# Tags');
      for (const r of tagDiff.removed) diffLines.push(`- ${r}`);
      for (const a of tagDiff.added) diffLines.push(`+ ${a}`);
    }

    const editFields = [
      ['Mirrors', 'mirrors', prev.mirrors, next.mirrors],
      ['Socials', 'socials', prev.socials, next.socials],
      ['Pros', 'pros', prev.pros, next.pros],
      ['Cons', 'cons', prev.cons, next.cons],
      ['Notes', 'notes', prev.notes, next.notes],
      ['Alert', 'alert', prev.alert, next.alert],
    ];
    const editSummary = [];
    for (const [title, label, pList, nList] of editFields) {
      const { added, removed } = diffList(pList, nList);
      if (!added.length && !removed.length) continue;
      editSummary.push(countTag(label, added.length, removed.length));
      diffLines.push(`# ${title}`);
      for (const r of removed) diffLines.push(`- ${r}`);
      for (const a of added) diffLines.push(`+ ${a}`);
    }
    if (editSummary.length) {
      kinds.push('edit');
      parts.push(editSummary.join(', '));
    }

    if (parts.length) {
      const kind = kinds[0] || 'edit';
      const hasSection = kinds.includes('section');
      const prefix = hasSection ? '' : `${catLabel(next.category)} · `;
      changes.push({
        kind,
        moveUp,
        category: next.category,
        slug,
        name: next.name,
        meta: `${prefix}${parts.join(' · ')}`,
        diffLines,
      });
    }
  }

  for (const [slug, prev] of prevSites) {
    if (!nextSites.has(slug)) {
      changes.push({
        kind: 'remove',
        category: prev.category,
        slug,
        name: prev.name,
        meta: `removed from ${catLabel(prev.category)}${prev.rank ? ` · was #${prev.rank}` : ''}`,
        diffLines: prev.url ? [`- ${prev.url}`] : [],
      });
    }
  }

  return changes;
}

function kindIcon(item) {
  if (item.kind === 'move') return item.moveUp ? KIND_ICONS.moveUp : KIND_ICONS.moveDown;
  return KIND_ICONS[item.kind] || '✎';
}

function escapeCodeBlock(line) {
  return String(line).replaceAll('```', '`\u200b``');
}

function pickAccentColor(changes) {
  const kinds = new Set(changes.map((c) => c.kind));
  if (kinds.size === 1) return COLORS[[...kinds][0]] ?? COLORS.edit;
  return COLORS.edit;
}

function buildHeaderTitle(changes) {
  if (changes.length === 1) {
    const c = changes[0];
    if (c.kind === 'add') return `Added ${c.name}`;
    if (c.kind === 'revive') return `Revived ${c.name}`;
    if (c.kind === 'dead') return `${c.name} Moved to Graveyard`;
    if (c.kind === 'remove') return `Removed ${c.name}`;
    if (c.kind === 'move') return `${c.name} Rank Updated`;
    if (c.kind === 'section') return `Moved ${c.name}`;
    if (c.kind === 'link') return `Updated ${c.name} Link`;
    if (c.kind === 'rename') return `Renamed ${c.name}`;
    if (c.kind === 'tags') return `Updated ${c.name} Tags`;
    return `Updated ${c.name}`;
  }

  const buckets = [
    ['Added', (k) => k === 'add'],
    ['Revived', (k) => k === 'revive'],
    ['Updated', (k) => k === 'edit' || k === 'link' || k === 'rename' || k === 'tags' || k === 'move' || k === 'section'],
    ['Dead', (k) => k === 'dead'],
    ['Removed', (k) => k === 'remove'],
  ];
  const counts = buckets
    .map(([label, match]) => [label, changes.filter((c) => match(c.kind)).length])
    .filter(([, n]) => n > 0);

  if (counts.length === 1) {
    const [label, n] = counts[0];
    return label === 'Dead' ? `${n} Sites Moved to Graveyard` : `${n} Sites ${label}`;
  }
  if (counts.length > 3) return `${changes.length} Listings Updated`;
  return counts.map(([label, n]) => `${n} ${label}`).join(' · ');
}

function buildPayload({ nowUnix, viewUrl, changes }) {
  const title = buildHeaderTitle(changes);
  const headerText = `### ${title}\n-# <t:${nowUnix}:R>`;
  const components = [
    { type: 10, content: headerText },
    { type: 14, divider: true, spacing: 1 },
  ];

  let charBudget = MAX_TOTAL_CHARS - headerText.length;
  const shown = changes.slice(0, MAX_SITES);

  for (const item of shown) {
    const link = item.kind === 'remove' ? `**${item.name}**` : `[${item.name}](${SITE_BASE}/s/${item.slug}/)`;
    const by = item.author ? ` · by @${item.author}` : '';
    const subj = item.subject ? (item.subject.length > 60 ? `${item.subject.slice(0, 59)}…` : item.subject) : '';
    const fromCommit = item.commit
      ? `\n-# from ${subj ? `${subj} ` : ''}([${item.commit}](https://github.com/${REPO}/commit/${item.commit}))`
      : '';
    const head = `${kindIcon(item)} ${link}\n-# ${item.meta}${by}${fromCommit}`;
    if (charBudget - head.length < 40) break;

    let block = head;
    if (item.diffLines.length) {
      const safeLines = item.diffLines.map(escapeCodeBlock);
      const kept = [];
      let used = head.length + 16;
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

  if (viewUrl) {
    components.push({
      type: 1,
      components: [{ type: 2, style: 5, label: 'View', url: viewUrl }],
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
  const mk = (slug, over = {}) => ({
    slug,
    category: 'komik',
    name: slug,
    url: `https://${slug}.id/`,
    domain: `${slug}.id`,
    mirrors: [],
    socials: [],
    status: 'active',
    isDead: false,
    rank: 1,
    badges: [],
    tags: ['manga'],
    pros: ['Fast'],
    cons: ['Ads'],
    notes: [],
    alert: [],
    ...over,
  });

  // Insert at #2 must NOT emit cascade rank shifts for #3..#4
  const p1 = {
    sites: new Map([
      ['a', mk('a', { rank: 1 })],
      ['b', mk('b', { rank: 2 })],
      ['c', mk('c', { rank: 3 })],
    ]),
    ranksByCat: new Map([['komik', ['a', 'b', 'c']]]),
  };
  const n1 = {
    sites: new Map([
      ['a', mk('a', { rank: 1 })],
      ['x', mk('x', { rank: 2, name: 'SiteX' })],
      ['b', mk('b', { rank: 3 })],
      ['c', mk('c', { rank: 4 })],
    ]),
    ranksByCat: new Map([['komik', ['a', 'x', 'b', 'c']]]),
  };
  const c1 = buildSiteChanges(p1, n1, new Map([['komik', 'Komik']]));
  assert.equal(c1.length, 1);
  assert.equal(c1[0].kind, 'add');
  assert.ok(c1[0].meta.includes('added at #2'));

  // Edit + link + move payload
  const p2 = {
    sites: new Map([
      ['a', mk('a', { rank: 1 })],
      ['demo', mk('demo', { rank: 2, name: 'Demo', url: 'https://old.id/', domain: 'old.id', mirrors: ['m1: https://m1.id/'] })],
    ]),
    ranksByCat: new Map([['komik', ['a', 'demo']]]),
  };
  const n2 = {
    sites: new Map([
      ['demo', mk('demo', { rank: 1, name: 'Demo', url: 'https://new.id/', domain: 'new.id', mirrors: ['m1: https://m1.id/', 'm2: https://m2.id/'], pros: ['Fast', 'HD'], cons: [] })],
      ['a', mk('a', { rank: 2 })],
    ]),
    ranksByCat: new Map([['komik', ['demo', 'a']]]),
  };
  const c2 = buildSiteChanges(p2, n2, new Map([['komik', 'Komik']]));
  assert.equal(c2.length, 1);
  assert.equal(c2[0].slug, 'demo');
  assert.ok(c2[0].diffLines.includes('+ https://new.id/'));
  c2[0].author = 'bubz727';
  c2[0].commit = 'abc1234';
  c2[0].subject = 'Update demo';
  const payload = buildPayload({
    nowUnix: 1766664000,
    viewUrl: `https://github.com/${REPO}/commit/abc1234`,
    changes: c2,
  });
  assert.equal(payload.flags, 32768);
  assert.equal(payload.components[0].type, 17);
  assert.ok(payload.components[0].components[0].content.startsWith('### Demo Rank Updated'));
  assert.ok(!payload.components[0].components[0].content.includes('by @'));
  assert.ok(payload.components[0].components[2].content.includes('· by @bubz727'));
  assert.ok(payload.components[0].components[2].content.includes('from Update demo ([abc1234]('));
  console.log('notify-discord self-check passed.');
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

async function main() {
  const { base, head, author: cliAuthor, dryRun, selfCheck } = parseArgs();
  if (selfCheck) {
    runSelfCheck();
    return;
  }

  if (!gitSafe(['rev-parse', '--verify', base], root)) {
    console.log(`Base ref "${base}" not found; skipping Discord notification.`);
    return;
  }

  const changes = buildSiteChanges(loadSnapshot(base, root), loadSnapshot(head, root), loadCategoryNames());
  if (!changes.length) {
    console.log('No site changes detected; skipping Discord notification.');
    return;
  }

  const headSha = gitSafe(['rev-parse', head], root) || '';
  const eventAuthors = loadEventAuthors();
  for (const item of changes) {
    const { author, commit, subject } = resolveSiteMeta({
      action: item.kind,
      category: item.category,
      slug: item.slug,
      head,
      headSha: headSha ? headSha.slice(0, 7) : null,
      cliAuthor,
      eventAuthors,
      cwd: root,
    });
    if (author) item.author = author;
    if (commit) item.commit = commit;
    if (subject) item.subject = subject;
  }

  const nowUnix = Math.floor(Date.now() / 1000);
  const baseSha = gitSafe(['rev-parse', base], root) || '';
  const commitCount = Number(gitSafe(['rev-list', '--count', `${base}..${head}`], root)) || 1;
  const viewUrl = headSha
    ? commitCount > 1 && baseSha
      ? `https://github.com/${REPO}/compare/${baseSha.slice(0, 7)}...${headSha.slice(0, 7)}`
      : `https://github.com/${REPO}/commit/${headSha}`
    : '';
  const payload = buildPayload({ nowUnix, viewUrl, changes });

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
