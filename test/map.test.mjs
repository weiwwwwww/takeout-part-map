import assert from 'node:assert/strict';
import test from 'node:test';
import { buildMap, partName, plan, selectRows, numberGaps, showGaps, targetOf } from '../src/map.mjs';
import { sampleParts } from '../src/sample.mjs';
import { run } from '../cli.mjs';

const prefix = 'takeout-20260301T120000Z-';
const part = (id,...names) => ({name:prefix + id + '.zip', names});
const simple = ['A/sea.jpg','A/sea.jpg.json'];
const selected = (items,opts) => selectRows(buildMap(items),opts);

test('recognizes series and numbered legacy formats, without coalescing the two', () => {
  assert.deepEqual(partName(prefix+'12-003.ZIP'),{batch:'20260301T120000Z-12',number:3});
  assert.equal(partName(prefix+'001.zip').batch,'20260301T120000Z');
  for (const bad of ['takeout-01.zip',prefix+'1-001 (1).zip',prefix+'1-000.zip','photos.zip']) {
    assert.equal(partName(bad),null);
  }
  assert.equal(selected([part('001',simple[0]),part('1-002',simple[1])]).counts.split,0);
});

test('parts 1 and 999999 produce a single range, with no trailing guess', () => {
  assert.deepEqual(numberGaps([1,999999]),[[2,999998]]);
  assert.equal(showGaps(numberGaps([9,5,3,5,8])), '001–002, 004, 006–007');
  assert.equal(showGaps(numberGaps([2,1])), '');
});

test('maps only supported extensions and recognized suffixes', () => {
  const want='夏の海/Ferry.jpg';
  for (const s of ['','.sup','.supple','.supplemental','.supplemental-meta','.supplemental-metadata']) {
    assert.equal(targetOf(want+s+'.json'),want);
  }
  for (const s of ['Album/metadata.json','Unknown.abc.json','door.jpg.s.json',
    'door.jpg.sidecar.json','door.jpg.supplemental-trim.json','partial-nam.json','A/clip.mp4.xmp']) {
    assert.equal(targetOf(s),null);
  }
});

test('numbered copies use complete paths and exact copy indexes', () => {
  for (const s of ['A/face(17).JPG.json','A/face.JPG(17).json','A/face.JPG.suppl(17).json','A/face.JPG.supplemental-metadata(17).json']) {
    assert.equal(targetOf(s),'A/face(17).JPG');
  }
  assert.equal(targetOf('A/face(1).jpg(17).json'),null);
  const one=part('1-001','C/face.jpg','C/face(1).jpg','C/face(2).jpg');
  const two=part('1-002','C/face.jpg.supplemental-meta(1).json');
  const view=selected([one,two]);
  assert.equal(view.rows.find(x=>x.status==='split').target,'C/face(1).jpg');
  assert.equal(view.counts.missing,2);
});

test('two exports that reuse the exact path never lend each other JSON files', () => {
  const first = part('1-001',simple[0]);
  const second = {name:'takeout-20260912T033000Z-1-001.zip',names:[...simple]};
  const report = buildMap([first,second]);
  assert.equal(report.series.length,2);
  assert.equal(report.overlaps.length,1);
  assert.equal(report.rows.length,2);
  assert.equal(report.rows.find(row=>row.sid==='S1').status,'missing');
  assert(report.rows.every(row=>row.overlap));
});

test('when both series reuse paths, each photo keeps its own candidate', () => {
  const report = buildMap([part('4-001',simple[0]),part('9-001',...simple),part('4-002',simple[1])]);
  assert.equal(report.overlaps.length,2);
  const view=selectRows(report,{view:'overlap'});
  assert.equal(view.rows.length,2);
  assert.deepEqual(view.rows.map(r=>[r.status,r.media[0].part,r.json[0].part]),[
    ['split','S1·001','S1·002'],['local','S2·001','S2·001']
  ]);
});

test('nonstandard part names stay isolated even when selected together', () => {
  const report = buildMap([{name:'my-first.zip',names:[simple[0]]},{name:'copy.zip',names:[simple[1]]}]);
  assert.equal(report.series.length,2);
  assert(report.incomplete);
  assert.equal(selectRows(report).counts.split,0);
  assert.equal(selected([{name:'one.zip',names:simple}]).counts.local,1);
});

test('duplicate ordinal is isolated in every copy and never guessed', () => {
  const report=buildMap([part('1-001',simple[0]),part('1-001',simple[1]),part('1-002',simple[1])]);
  assert(report.incomplete);
  assert.deepEqual(report.series[0].repeated,[1]);
  assert.equal(selectRows(report).counts.split,0);
  assert.equal(new Set(report.parts.map(p=>p.id)).size,3);
  assert.equal(selectRows(report).counts.loose,2);
});

test('same basename in a different directory is unrelated', () => {
  const result=selected([part('1-001','A/Sea.jpg','B/Sea.jpg.json','C/Sea.jpg.json')]);
  assert.equal(result.counts.overlap,0);
  assert.equal(result.counts.loose,2);
  assert.equal(result.counts.missing,1);
});

test('case and Unicode normalization produce review hints, never a match', () => {
  const report=buildMap([part('1-001','A/Été.jpg','a/E\u0301te\u0301.jpg','A/été.jpg.json')]);
  assert.equal(report.overlaps.length,1);
  assert.equal(selectRows(report).counts.missing,2);
  assert.equal(selectRows(report).counts.loose,1);
  assert.equal(selectRows(report,{query:'été',view:'overlap'}).rows.length,2);
});

test('duplicate media and multiple possible names stay in one review case', () => {
  const a=part('1-001',simple[0],...simple,'A/sea.jpg.supplemental-metadata.json');
  const v=selected([a]);
  assert.equal(v.media,2);
  assert.equal(v.json,2);
  assert.equal(v.counts.review,1);
  assert.equal(v.counts.overlap,1);
  assert.equal(v.rows.length,1);
  assert.equal(v.counts.local,0);
});

test('loose JSON, media without JSON and unrelated metadata are distinct', () => {
  const report=buildMap([part('1-001','A/Coast.jpg','B/Plane.jpg.json','B/metadata.json',
    'metadata.json','__MACOSX/Inside.jpg','A/._Coast.jpg','hello.csv')]);
  assert.deepEqual(selectRows(report).counts,{all:2,split:0,overlap:0,review:0,missing:1,loose:1,local:0});
  assert.equal(report.parts[0].other,5);
});

test('failed or skipped archives remain in coverage totals, outside the candidate list', () => {
  const report=buildMap([part('1-001',...simple),{...part('1-002',...simple),error:'IO'},
    {...part('1-003'),skipped:2}]);
  const summary=plan(report,selectRows(report));
  assert(report.incomplete);
  assert.equal(summary.skippedEntries,2);
  assert.equal(summary.failedArchives.length,1);
  assert.deepEqual(summary.visible.parts,['S1·001']);
});

test('selecting a folder lists only observed parts for that series, including split JSON', () => {
  const report=buildMap(sampleParts());
  const match=selectRows(report,{query:'coast/',series:'S1',view:'split'});
  assert.deepEqual(match.parts.map(p=>p.id),['S1·001','S1·002','S1·004']);
  assert.equal(match.media,2);
  assert.equal(match.json,2);
  assert.deepEqual(selectRows(report,{query:'Tidepool.jpg.supplemental',series:'S2'}).parts.map(p=>p.id),['S2·001']);
  const empty=selectRows(report,{query:'nonexistent'});
  assert.equal(empty.parts.length,0);
  assert.throws(()=>selectRows(report,{view:'test'}));
});

test('count-only export contains none of the original path, query or archive timestamp', () => {
  const data=buildMap([part('1-001','PrivateHoliday/child.JPG','PrivateHoliday/child.JPG.json'),
    {name:'PrivateArchive.zip',names:['PrivateHoliday/child.JPG']}]);
  const s=selectRows(data,{query:'Private'});
  assert.doesNotMatch(JSON.stringify(plan(data,s)),/Private|child|20260301|takeout-\d|120000Z|\.zip|\.jpg/i);
  assert.match(JSON.stringify(plan(data,s,true)),/PrivateHoliday\/child/);
  assert.match(JSON.stringify(plan(data,s,true)),/PrivateArchive/);
});

test('sample: split part, repeated path, orphan, ambiguity and a visible gap', () => {
  const a=selected(sampleParts());
  assert.deepEqual(a.counts,{all:8,split:2,overlap:2,review:1,missing:1,loose:1,local:3});
  assert.equal(a.media,7);
  assert.equal(a.json,8);
  assert.equal(a.rows[0].target,'Takeout/Google Photos/Coast/Tidepool.jpg');
  assert.deepEqual(buildMap(sampleParts()).series[0].gaps,[[3,3]]);
});

test('CLI defaults to a shareable text report and keeps paths opt-in', async () => {
  const t=await run(['--demo','--find','Jetty']);
  assert.equal(t.code,0);
  assert.match(t.output,/1 cross-ZIP/);
  assert.doesNotMatch(t.output,/jetty|coast|\.zip|20260309/i);
  const p=await run(['--demo','--json','--view','split']);
  assert.equal(JSON.parse(p.output).visible.cases,2);
  const full=await run(['--demo','--paths','--view','overlap','--series','S1']);
  assert.equal(JSON.parse(full.output).rows.length,1);
  await assert.rejects(run(['--demo','--series','S9']),/SERIES/);
  await assert.rejects(run(['--demo','--find']),/VALUE/);
  await assert.rejects(run(['--demo','--paths','one.zip']),/INPUT/);
});

test('exact album shortcut excludes nested files, other roots and case variants', () => {
  const items = [part('1-001','A/Sea/a.jpg','A/Sea/day/a.jpg','A/sea/b.jpg',
    'B/A/Sea/a.jpg','A/Sea/one.png.json','third.jpg'),
    part('1-002','A/Sea/a.jpg.json','B/A/Sea/c.png')];
  const exact = selected(items,{query:'=A/Sea/'});
  assert.deepEqual(exact.rows.map(r=>r.target),['A/Sea/a.jpg','A/Sea/one.png']);
  assert.equal(exact.counts.split,1);
  assert.equal(exact.counts.loose,1);
  assert.equal(selected(items,{query:'A/Sea/'}).rows.length,6);
  assert.equal(selected(items,{query:'=a/Sea/'}).rows.length,0);
  assert.equal(selected(items,{query:'=A/Sea/day/'}).rows.length,1);
});
