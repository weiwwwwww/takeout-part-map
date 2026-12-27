import { crc32, deflateRawSync } from 'node:zlib';

// Small synthetic archives. The byte sources in the tests can also put the
// records at a virtual multi-gigabyte offset without allocating the gap.
export function archive(files, { wide = false, comment = '', base = 0, deflate = false } = {}) {
  const body = [], index = [];
  let offset = base;
  for (const spec of files) {
    const data = typeof spec === 'string' ? { name: spec } : spec;
    const name = Buffer.from(data.name);
    const content = Buffer.from(data.content ?? 'demo');
    const stored = deflate ? deflateRawSync(content) : content;
    const note = Buffer.from(data.comment || '');
    const extra = Buffer.alloc(offset >= 0xffffffff ? 12 : 0);
    if (extra.length) {
      extra.writeUInt16LE(1);
      extra.writeUInt16LE(8, 2);
      extra.writeBigUInt64LE(BigInt(offset), 4);
    }
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50);
    local.writeUInt16LE(wide ? 45 : 20, 4);
    local.writeUInt16LE(data.flags ?? 2048, 6);
    local.writeUInt16LE(deflate ? 8 : 0, 8);
    local.writeUInt16LE(0x5c21, 12);
    local.writeUInt32LE(crc32(content), 14);
    local.writeUInt32LE(stored.length, 18);
    local.writeUInt32LE(content.length, 22);
    local.writeUInt16LE(name.length, 26);
    const record = Buffer.alloc(46);
    record.writeUInt32LE(0x02014b50);
    record.writeUInt16LE(0x031e, 4);
    local.copy(record, 6, 4, 30);
    record.writeUInt16LE(extra.length, 30);
    record.writeUInt16LE(note.length, 32);
    record.writeUInt32LE(data.attr || 0, 38);
    record.writeUInt32LE(Math.min(0xffffffff, offset), 42);
    body.push(local, name, stored);
    index.push(record, name, extra, note);
    offset += local.length + name.length + stored.length;
  }
  const records = Buffer.concat(index);
  const end = Buffer.alloc(22);
  const text = Buffer.from(comment);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(wide ? 65535 : files.length, 8);
  end.writeUInt16LE(wide ? 65535 : files.length, 10);
  end.writeUInt32LE(wide ? 0xffffffff : records.length, 12);
  end.writeUInt32LE(wide ? 0xffffffff : offset, 16);
  end.writeUInt16LE(text.length, 20);
  const suffix = [];
  if (wide) {
    const big = Buffer.alloc(56);
    big.writeUInt32LE(0x06064b50);
    big.writeBigUInt64LE(44n, 4);
    big.writeUInt16LE(45, 12);
    big.writeUInt16LE(45, 14);
    for (const p of [24,32]) big.writeBigUInt64LE(BigInt(files.length), p);
    big.writeBigUInt64LE(BigInt(records.length), 40);
    big.writeBigUInt64LE(BigInt(offset), 48);
    const locator = Buffer.alloc(20);
    locator.writeUInt32LE(0x07064b50);
    locator.writeBigUInt64LE(BigInt(offset + records.length), 8);
    locator.writeUInt32LE(1, 16);
    suffix.push(big, locator);
  }
  return Buffer.concat([...body, records, ...suffix, end, text]);
}

export function tracked(data, base = 0) {
  const reads = [];
  return {
    size: base + data.length,
    reads,
    async read(pos, length) {
      reads.push([pos, length]);
      if (pos < base || pos + length > base + data.length) throw Error('out of bounds');
      return data.subarray(pos - base, pos - base + length);
    }
  };
}
