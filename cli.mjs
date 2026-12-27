import { open, readdir, lstat } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { readDirectory, scanParts, LIMITS } from './src/directory.mjs';
import { buildMap, selectRows, plan, VIEWS, showGaps } from './src/map.mjs';
import { sampleParts } from './src/sample.mjs';

const help = `Takeout Part Map
  node cli.mjs --demo
  node cli.mjs [options] <file.zip | folder> ...
  --find TEXT       Match a folder or filename, ignoring case
                    Use =Path/Album/ for one exact folder, case sensitive
  --series S1       Restrict results to a displayed series
  --view NAME       all, split, overlap, review, missing, loose, local
  --json            Output a summary with anonymous IDs
  --paths           Include private paths and archive names in JSON
  --                Treat all following arguments as paths

Folder scanning is one level deep. ZIP directories only. No extraction.
Exit 0 for a read without coverage warnings, 2 for gaps, errors, skipped
entries or isolated parts, 1 for invalid input or no readable archives.
Demo mode always exits 0. No exit code certifies completeness.`;

function options(args) {
  const opts = { query: '', view: 'all', series: '', files: [] };
  let files = false;
  for (let i=0; i<args.length; i++) {
    const item = args[i];
    if (files) opts.files.push(item);
    else if (item === '--') files = true;
    else if (item === '--demo') opts.demo = true;
    else if (item === '--paths') opts.paths = opts.json = true;
    else if (item === '--json') opts.json = true;
    else if (['--find','--view','--series'].includes(item)) {
      const arg = args[++i];
      if (!arg || arg.startsWith('--')) throw Error('VALUE');
      opts[item === '--find' ? 'query' : item.slice(2)] = arg;
    } else if (item.startsWith('-')) throw Error('OPTION');
    else opts.files.push(item);
  }
  if (opts.demo ? opts.files.length : !opts.files.length) throw Error('INPUT');
  if (!VIEWS.includes(opts.view)) throw Error('VIEW');
  return opts;
}

async function sources(paths) {
  const files = [];
  const add = path => {
    if (files.length >= LIMITS.archives) throw Error('COUNT');
    files.push(path);
  };
  for (const path of paths) {
    const info = await lstat(path);
    if (info.isDirectory()) {
      const children = (await readdir(path, {withFileTypes:true})).filter(entry =>
        entry.isFile() && /\.zip$/i.test(entry.name));
      if (!children.length) throw Error('NO_ZIPS');
      for (const entry of children) add(join(path, entry.name));
    } else if (info.isFile() && /\.zip$/i.test(path)) add(path);
    else throw Error('NO_ZIPS');
  }
  return files.map(path => ({
    name: basename(path),
    async directory(room) {
      const handle = await open(path, 'r');
      try {
        const info = await handle.stat();
        if (!info.isFile()) throw Error('IO');
        return await readDirectory({
          size: info.size,
          async read(offset, length) {
            const data = Buffer.alloc(length);
            let n = 0;
            while (n < length) {
              const { bytesRead } = await handle.read(data, n, length - n, offset + n);
              if (!bytesRead) throw Error('IO');
              n += bytesRead;
            }
            return data;
          }
        }, room);
      } finally { await handle.close(); }
    }
  }));
}

function textReport(r) {
  const v = r.visible, s = v.byStatus;
  const lines = [
    'Takeout Part Map  /  ' + r.selectedArchives + ' ZIP(s) selected',
    ...r.series.map(series => [
      series.id, series.observedParts + ' ZIP(s)',
      series.recognized ? '' : 'unrecognized name, isolated',
      series.gaps.length ? 'number gaps ' + showGaps(series.gaps) : '',
      series.repeatedNumbers.length ? 'repeated ' + series.repeatedNumbers.join(', ') : ''
    ].filter(Boolean).join('  ')),
    ...r.failedArchives.map(f => f.id + ' unavailable (' + f.code + ')'),
    r.skippedEntries + ' skipped entries, ' + r.otherFiles + ' files outside matching rules',
    '',
    v.media + ' media, ' + v.sidecars + ' JSON, ' + v.cases + ' visible cases',
    s.split + ' cross-ZIP, ' + s.local + ' same ZIP, ' + s.review + ' ambiguous',
    s.missing + ' media only, ' + s.loose + ' JSON only, ' + v.nameOverlaps + ' with path overlap',
    'Inspect  ' + (v.parts.join('  ') || 'no matching parts'),
    'Names only. Keep series separate. Never infer a complete backup or safe deletion.'
  ];
  if (r.incompleteOrIsolated) lines.push('Coverage warnings. Check your selection and keep the original archives.');
  return lines.join('\n');
}

export async function run(args) {
  const end = args.indexOf('--');
  const flags = end < 0 ? args : args.slice(0, end);
  if (!args.length || flags.includes('--help') || flags.includes('-h')) return { output: help, code: 0 };
  const opts = options(args);
  const parts = opts.demo ? sampleParts() : await scanParts(await sources(opts.files));
  const report = buildMap(parts);
  if (opts.series && !report.series.some(s => s.sid === opts.series)) throw Error('SERIES');
  const result = plan(report, selectRows(report, opts), opts.paths);
  const output = opts.json ? JSON.stringify(result, null, 2) : textReport(result);
  const code = opts.demo ? 0 : parts.every(p => p.error) ? 1 : result.incompleteOrIsolated ? 2 : 0;
  return { output, code };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const { output, code } = await run(process.argv.slice(2));
    console.log(output);
    process.exitCode = code;
  } catch (error) {
    // Avoid echoing paths from filesystem errors.
    const known = {
      VALUE:'Missing option value.', OPTION:'Unknown option.', NO_ZIPS:'Expected ZIP files or a folder containing ZIPs.',
      VIEW:'Unknown view.', SERIES:'Series is not in this selection.', COUNT:'Select 1–400 ZIP files.',
      INPUT:'Use --demo alone or select ZIPs.'
    };
    console.error((known[error.message] || 'Could not read the selection.') + ' See --help.');
    process.exitCode = 1;
  }
}
