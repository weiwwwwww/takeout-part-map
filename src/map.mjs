import { LIMITS, regularPath } from './directory.mjs';

const MEDIA = /\.(?:jpe?g|heic|heif|avif|png|gif|webp|bmp|tiff?|dng|cr[23]|arw|nef|orf|rw2|raf|raw|mov|mp4|m4v|mpg|mpeg|avi|mkv|webm|3gp|m2ts|mts|wmv)$/i;
const SUFFIX = 'supplemental-metadata';

export function partName(name) {
  const match = /^takeout-(\d{8}T\d{6}Z)-(?:([1-9]\d{0,5})-)?(\d{3,6})\.zip$/i.exec(name);
  if (!match || +match[3] < 1) return null;
  const batch = match[1].toUpperCase() + (match[2] ? '-' + match[2] : '');
  return { batch, number: Number(match[3]) };
}

// A sidecar can put the copy number after the extension or after the entire
// supplemental suffix. Never search by a bare prefix or drop a folder name.
export function targetOf(path) {
  if (!/\.json$/i.test(path)) return null;
  const slash = path.lastIndexOf('/') + 1;
  let base = path.slice(slash, -5);
  const number = /\([1-9]\d*\)$/.exec(base)?.[0];
  if (number) base = base.slice(0, -number.length);
  const dot = base.lastIndexOf('.');
  const tail = base.slice(dot + 1).toLowerCase();
  if (dot > 0 && tail.length >= 3 && SUFFIX.startsWith(tail)) base = base.slice(0, dot);
  if (!MEDIA.test(base)) return null;
  if (number) {
    const end = base.lastIndexOf('.');
    if (/\(\d+\)$/.test(base.slice(0, end))) return null;
    base = base.slice(0, end) + number + base.slice(end);
  }
  return path.slice(0, slash) + base;
}

function buckets(values, keyOf) {
  const byKey = new Map();
  for (const item of values) {
    const key = keyOf(item);
    if (!byKey.has(key)) byKey.set(key, []);
    byKey.get(key).push(item);
  }
  return byKey;
}

const padNumber = n => String(n).padStart(3, '0');
const fold = text => text.normalize('NFC').toLowerCase();
function compare(a, b) { return a < b ? -1 : a > b ? 1 : 0; }

export function numberGaps(numbers) {
  let expected = 1;
  const gaps = [];
  for (const n of [...new Set(numbers)].sort((a, b) => a - b)) {
    if (n > expected) gaps.push([expected, n - 1]);
    expected = n + 1;
  }
  return gaps;
}

export function showGaps(gaps) {
  return gaps.map(([a,b]) => a === b ? padNumber(a) : padNumber(a) + '–' + padNumber(b)).join(', ');
}

function labelParts(inputs) {
  const parts = inputs.map((input, index) => {
    const stamp = partName(input.name);
    return {
      input: index, name: input.name, batch: stamp?.batch ?? null,
      number: stamp?.number ?? null, error: input.error ?? null,
      skipped: input.skipped || 0, entries: input.entries ?? input.names.length,
      zip64: !!input.zip64, media: 0, json: 0, other: 0
    };
  }).sort((a,b) => compare(a.batch ?? '~', b.batch ?? '~') ||
    a.number - b.number || compare(a.name,b.name) || a.input - b.input);
  const series = [];
  for (const group of buckets(parts, p => p.batch ?? p.input).values()) {
    const sid = 'S' + (series.length + 1);
    const counts = buckets(group, p => p.number);
    const recognized = group[0].batch !== null;
    const gaps = recognized ? numberGaps(group.map(p => p.number)) : [];
    const repeated = [];
    let index = 0;
    for (const p of group) {
      p.sid = sid;
      p.repeat = counts.get(p.number).length > 1;
      let suffix = '';
      if (p.repeat) {
        if (repeated.at(-1) !== p.number) { repeated.push(p.number); index = 0; }
        suffix = '/' + (++index);
      }
      p.id = recognized ? sid + '·' + padNumber(p.number) + suffix : sid;
      // Repeated part numbers or unknown filenames are standalone islands.
      p.scope = p.repeat || !recognized ? 'P' + p.input : sid;
    }
    series.push({ sid, batch: group[0].batch, parts: group, gaps, repeated });
  }
  return { parts, series };
}

function status(row) {
  if (!row.media.length) return 'loose';
  if (row.media.length > 1 || row.json.length > 1) return 'review';
  if (!row.json.length) return 'missing';
  return row.media[0].part === row.json[0].part ? 'local' : 'split';
}

export function buildMap(inputs) {
  if (!inputs.length || inputs.length > LIMITS.archives) throw new RangeError('COUNT');
  const { parts, series } = labelParts(inputs);
  const lookup = new Map(), paths = new Map(), overlaps = [];
  const rows = [];
  for (const p of parts) {
    if (p.error) continue;
    for (const path of inputs[p.input].names) {
      if (!regularPath(path)) { p.skipped++; continue; }
      if (/(?:^|\/)(?:__MACOSX\/|\._)/.test(path)) { p.other++; continue; }
      const media = MEDIA.test(path);
      const target = media ? path : targetOf(path);
      if (!target) { p.other++; continue; }
      const key = p.scope + '\0' + target;
      let row = lookup.get(key);
      if (!row) {
        row = { sid: p.sid, target, media: [], json: [], overlap: false };
        lookup.set(key, row);
        rows.push(row);
      }
      const kind = media ? 'media' : 'json';
      const entry = { path, part: p.id };
      row[kind].push(entry);
      p[kind]++;
      // This broader comparison only raises warnings. It never links files.
      const pathKey = fold(path);
      const prior = paths.get(pathKey);
      if (prior) {
        if (!prior.matches) {
          prior.matches = [prior.entry];
          overlaps.push(prior.matches);
          prior.row.overlap = true;
        }
        prior.matches.push(entry);
        row.overlap = true;
      } else {
        paths.set(pathKey, { entry, row });
      }
    }
  }
  for (const row of rows) row.status = status(row);
  const ranks = { split: 0, review: 1, missing: 2, loose: 3, local: 4 };
  rows.sort((a,b) => ranks[a.status] - ranks[b.status] || Number(b.overlap) - Number(a.overlap)
    || compare(a.target,b.target) || compare(a.sid,b.sid));
  const incomplete = parts.some(p => p.error || p.skipped || !p.batch || p.repeat) ||
    series.some(s => s.gaps.length);
  return { series, parts, rows, overlaps, incomplete };
}

export const VIEWS = ['all','split','overlap','review','missing','loose','local'];

export function selectRows(report, { query = '', view = 'all', series = '' } = {}) {
  if (!VIEWS.includes(view)) throw new RangeError('VIEW');
  const text = query.trim();
  // The folder shortcut uses =path/ to avoid matches in same-named subtrees.
  const parent = text.startsWith('=') && text.endsWith('/') && text.length > 2
    ? text.slice(1) : '';
  const needle = parent ? '' : fold(text);
  const rows = [];
  const needed = new Set();
  const counts = Object.fromEntries(VIEWS.map(v => [v, 0]));
  const belongs = e => fold(e.path).includes(needle);
  let media = 0, json = 0;
  for (const row of report.rows) {
    if (series && row.sid !== series) continue;
    if (parent && row.target.slice(0, row.target.lastIndexOf('/') + 1) !== parent) continue;
    if (needle && !fold(row.target).includes(needle) && !row.json.some(belongs)) continue;
    counts.all++;
    counts[row.status]++;
    if (row.overlap) counts.overlap++;
    if (view !== 'all' && !(view === 'overlap' ? row.overlap : row.status === view)) continue;
    rows.push(row);
    media += row.media.length;
    json += row.json.length;
    for (const e of row.media) needed.add(e.part);
    for (const e of row.json) needed.add(e.part);
  }
  return { rows, counts, media, json, parts: report.parts.filter(p => needed.has(p.id)) };
}

// Summary output uses anonymous part IDs. Only an explicit request for paths
// includes archive names, filenames and relative directories.
export function plan(report, selection, withPaths = false) {
  const data = {
    format: 'takeout-part-map/1',
    scope: 'Selected ZIP directories, filename candidates only. No media or JSON validation.',
    incompleteOrIsolated: !!report.incomplete,
    selectedArchives: report.parts.length,
    failedArchives: report.parts.filter(p => p.error).map(p => ({ id: p.id, code: p.error })),
    skippedEntries: report.parts.reduce((n,p) => n+p.skipped, 0),
    otherFiles: report.parts.reduce((n,p) => n+p.other, 0),
    series: report.series.map(s => ({
      id: s.sid, recognized: !!s.batch, observedParts: s.parts.length,
      gaps: s.gaps, repeatedNumbers: s.repeated
    })),
    visible: {
      cases: selection.rows.length, media: selection.media, sidecars: selection.json,
      nameOverlaps: selection.rows.reduce((n,r) => n+Number(r.overlap), 0),
      byStatus: Object.fromEntries(VIEWS.filter(k => k !== 'all' && k !== 'overlap').map(k =>
        [k, selection.rows.reduce((n,r) => n + Number(r.status === k), 0)])),
      parts: selection.parts.map(p => p.id)
    }
  };
  if (withPaths) {
    data.archiveNames = selection.parts.map(p => ({ id: p.id, name: p.name }));
    data.rows = selection.rows;
  }
  return data;
}
