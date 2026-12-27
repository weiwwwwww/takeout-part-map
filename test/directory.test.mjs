import test from 'node:test';
import assert from 'node:assert/strict';
import { archive, tracked } from './fixtures.mjs';
import { LIMITS, readDirectory, fromBlob, regularPath, scanParts } from '../src/directory.mjs';

test('reads the footer and index only for a regular archive', async () => {
  const raw = archive([{ name:'Bay/Clip.mp4', content: Buffer.alloc(512000) }, 'Bay/Clip.mp4.json']);
  const source = tracked(raw);
  const d = await readDirectory(source);
  assert.deepEqual(d.names, ['Bay/Clip.mp4','Bay/Clip.mp4.json']);
  assert.equal(source.reads.length, 2);
  assert.equal(d.readBytes, d.directoryBytes + 22);
  assert(source.reads.every(([pos]) => pos > 512000));
  assert.equal(d.zip64, false);
});

test('UTF-8, compressed entries, record comments, directories and browser blobs', async () => {
  const raw = archive(['Snow/', { name:'Snow/雪の日 📷.jpg', comment:'Image' }, 'Snow/雪の日 📷.jpg.json'],
    { deflate:true, comment:'Personal copy' });
  const result = await readDirectory(fromBlob(new Blob([raw])));
  assert.deepEqual(result.names, ['Snow/雪の日 📷.jpg','Snow/雪の日 📷.jpg.json']);
  assert.equal(result.folders, 1);
  assert.equal(result.entries, 3);
});

test('maximum comment and empty archive', async () => {
  const result = await readDirectory(tracked(archive([], {comment:'x'.repeat(65535)})));
  assert.deepEqual(result.names, []);
  assert.equal(result.entries, 0);
});

test('a ZIP64 index beyond 40 GiB uses bounded offset reads', async () => {
  const base = 40 * 1024 ** 3;
  const source = tracked(archive(['Sea/1.mov', 'Sea/1.mov.json'], { wide:true, base }), base);
  const d = await readDirectory(source);
  assert(d.zip64);
  assert.equal(d.readBytes, 22 + 20 + 56 + d.directoryBytes);
  assert(source.reads.every(([p]) => p >= base));
  assert.deepEqual(d.names, ['Sea/1.mov','Sea/1.mov.json']);
});

test('ZIP64 with an archive comment', async () => {
  const d = await readDirectory(tracked(archive(['A.jpg'], {wide:true,comment:'A'})));
  assert(d.zip64);
  assert.deepEqual(d.names, ['A.jpg']);
});

test('non-minimal ZIP64 footers may still have original narrow counts', async () => {
  const data = archive(['A.jpg'], {wide:true});
  const eocd = data.length - 22;
  data.writeUInt16LE(1, eocd + 8);
  data.writeUInt16LE(1, eocd + 10);
  data.writeUInt32LE(51, eocd + 12);
  data.writeUInt32LE(39, eocd + 16);
  const d = await readDirectory(tracked(data));
  assert(d.zip64);
  assert.deepEqual(d.names, ['A.jpg']);
});

test('skip unrecognized text, special path entries, and unsupported records with counts', async () => {
  const data = archive([
    { name:Buffer.from([0xff,0xfe,65]) }, {name:'first.jpg', flags:1},
    { name:'link',attr:0xa1ff0000 }, {name:'dir',attr:16},
    '/abc.png','../image.jpg','x'.repeat(4100),'正常.jpg'
  ]);
  const d = await readDirectory(tracked(data));
  assert.equal(d.skipped,6);
  assert.equal(d.folders,1);
  assert.deepEqual(d.names,['正常.jpg']);
});

test('path filters preserve spaces and dots in ordinary names', () => {
  for (const p of ['','a/','a//b','./q','a/./b','D:/a','a\\b','a/../b','a\u202e.still']) assert(!regularPath(p),p);
  for (const p of ['A .B.jpg','Summer .../Sun.jpg','Album (2)/门.png']) assert(regularPath(p),p);
});

test('short reads and invalid archives are never reported as empty archives', async () => {
  for (const bad of [Buffer.alloc(0), Buffer.from('not an archive'),archive(['a']).subarray(0,-1)]) {
    await assert.rejects(readDirectory(tracked(bad)),{code:'FORMAT'});
  }
  await assert.rejects(readDirectory({size:33,read:async()=>Buffer.alloc(6)}),{code:'IO'});
});

test('spanned volumes are reported as unsupported', async () => {
  const data = archive(['a']);
  data.writeUInt16LE(1,data.length-18);
  await assert.rejects(readDirectory(tracked(data)),{code:'VOLUMES'});
});

test('directory and entry limits apply before allocating the directory buffer', async () => {
  for (const room of [{entries:0,directories:1000},{entries:12,directories:8}]) {
    const source = tracked(archive(['a']));
    await assert.rejects(readDirectory(source, room),{code:'LIMIT'});
    assert.equal(source.reads.length,1);
  }
});

test('valid parts survive independent I/O failures and limits', async () => {
  const parts = await scanParts([
    {name:'one',directory:async()=>{throw Error('file not ready');}},
    {name:'two',directory:room=>readDirectory(tracked(archive(['a'])),room)},
    {name:'three',directory:room=>readDirectory(tracked(Buffer.alloc(2)),room)}
  ]);
  assert.deepEqual(parts.map(r=>r.error),['IO',undefined,'FORMAT']);
  assert.deepEqual(parts[1].names,['a']);
  await assert.rejects(scanParts([]),{code:'COUNT'});
  await assert.rejects(scanParts(new Array(LIMITS.archives+1)),{code:'COUNT'});
});
