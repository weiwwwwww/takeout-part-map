// Directory records only. The byte source is shared by the browser and Node.
export const LIMITS = Object.freeze({
  archives: 400,
  entries: 250_000,
  directory: 48 * 1024 * 1024,
  directories: 96 * 1024 * 1024,
  name: 4096
});

function demand(condition, code = 'FORMAT') {
  if (!condition) throw Object.assign(new Error(code), { code });
}

function u16(view, offset) { return view.getUint16(offset, true); }
function u32(view, offset) { return view.getUint32(offset, true); }
function u64(view, offset) {
  const value = Number(view.getBigUint64(offset, true));
  demand(Number.isSafeInteger(value), 'LIMIT');
  return value;
}

export function fromBlob(blob) {
  return {
    size: blob.size,
    async read(offset, length) {
      const slice = blob.slice(offset, offset + length);
      return new Uint8Array(await slice.arrayBuffer());
    }
  };
}

async function footer(read, size) {
  demand(size >= 22);
  // With an empty ZIP comment, only the 22-byte end marker is needed.
  const end = await read(size - 22, 22);
  if (u32(end, 0) === 0x06054b50 && !u16(end, 20)) {
    return { offset: size - 22, end };
  }
  const span = Math.min(size, 22 + 65535);
  const tail = await read(size - span, span);
  for (let p = span - 23; p >= 0; p--) {
    if (u32(tail, p) !== 0x06054b50 || p + 22 + u16(tail, p + 20) !== span) continue;
    return {
      offset: size - span + p,
      end: new DataView(tail.buffer, tail.byteOffset + p, 22)
    };
  }
  demand(false);
}

async function location(read, size) {
  const { offset, end } = await footer(read, size);
  const entries = u16(end, 10), length = u32(end, 12), start = u32(end, 16);
  const disk = u16(end, 4), first = u16(end, 6), local = u16(end, 8);
  const required = entries === 65535 || length === 0xffffffff || start === 0xffffffff;
  if ((required || start + length !== offset) && offset >= 20) {
    const locator = await read(offset - 20, 20);
    if (u32(locator, 0) === 0x07064b50) {
      demand(u32(locator, 4) === 0 && u32(locator, 16) === 1, 'VOLUMES');
      const pos = u64(locator, 8);
      demand(pos <= offset - 76);
      const wide = await read(pos, 56);
      demand(u32(wide, 0) === 0x06064b50 && u64(wide, 4) === offset - 32 - pos);
      const n = u64(wide, 32), bytes = u64(wide, 40), at = u64(wide, 48);
      demand(u32(wide, 16) === 0 && u32(wide, 20) === 0 && u64(wide, 24) === n, 'VOLUMES');
      demand((disk === 0 || disk === 65535) && (first === 0 || first === 65535), 'VOLUMES');
      demand((entries === 65535 || entries === n) && (local === 65535 || local === n));
      demand((length === 0xffffffff || length === bytes) && (start === 0xffffffff || start === at));
      demand(at === pos - bytes);
      return { entries: n, start: at, length: bytes, zip64: true };
    }
  }
  // 65535 is also a legal exact count in an old-style archive.
  demand(disk === 0 && first === 0 && local === entries, 'VOLUMES');
  demand(length !== 0xffffffff && start !== 0xffffffff && start === offset - length);
  return { entries, start, length, zip64: false };
}

const utf8Names = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

export function regularPath(name) {
  return !!name && !/[\x00-\x1f\x7f\\\u202a-\u202e\u2066-\u2069]/.test(name) &&
    !/^(?:\/|[A-Za-z]:)/.test(name) && !/(?:^|\/)\.{1,2}(?:\/|$)/.test(name) &&
    !name.includes('//') && !name.endsWith('/');
}

function indexNames(view, entries) {
  const names = [];
  let p = 0, skipped = 0, folders = 0;
  for (let i = 0; i < entries; i++) {
    demand(p + 46 <= view.byteLength && u32(view, p) === 0x02014b50);
    const bits = u16(view, p + 8), attr = u32(view, p + 38);
    const disk = u16(view, p + 34);
    demand(disk === 0, 'VOLUMES');
    const length = u16(view, p + 28), extra = u16(view, p + 30), comment = u16(view, p + 32);
    const begin = p + 46;
    const unix = view.getUint8(p + 5) === 3;
    p = begin + length + extra + comment;
    demand(p <= view.byteLength);
    if (!length || length > LIMITS.name || (bits & 0x2041)) {
      skipped++;
      continue;
    }
    const raw = new Uint8Array(view.buffer, view.byteOffset + begin, length);
    const kind = attr >>> 28;
    if (raw[length - 1] === 47 || (attr & 16) || (unix && kind === 4)) {
      folders++;
      continue;
    }
    if (unix && kind !== 0 && kind !== 8) {
      skipped++;
      continue;
    }
    let name;
    try { name = utf8Names.decode(raw); } catch { skipped++; continue; }
    if (!regularPath(name)) { skipped++; continue; }
    names.push(name);
  }
  demand(p === view.byteLength);
  return { names, skipped, folders };
}

export async function readDirectory(source, room = LIMITS) {
  const size = source.size;
  demand(Number.isSafeInteger(size) && size >= 0);
  let readBytes = 0;
  async function read(offset, length) {
    demand(offset >= 0 && length >= 0 && offset <= size - length);
    const data = await source.read(offset, length);
    demand(data instanceof Uint8Array && data.byteLength === length, 'IO');
    readBytes += length;
    return new DataView(data.buffer, data.byteOffset, data.byteLength);
  }
  const info = await location(read, size);
  demand(info.entries <= Math.min(LIMITS.entries, room.entries) &&
    info.length <= Math.min(LIMITS.directory, room.directories), 'LIMIT');
  demand(info.entries * 46 <= info.length);
  const records = await read(info.start, info.length);
  return {
    ...indexNames(records, info.entries),
    entries: info.entries, directoryBytes: info.length, zip64: info.zip64, readBytes
  };
}

// Keep readable parts when another part cannot be opened. Never count a failed
// read as an empty ZIP. The UI and CLI always report partial selections.
export async function scanParts(sources, onProgress = () => {}) {
  demand(sources.length > 0 && sources.length <= LIMITS.archives, 'COUNT');
  const room = { entries: LIMITS.entries, directories: LIMITS.directories };
  const results = [];
  for (const [i, item] of sources.entries()) {
    await onProgress(i, sources.length);
    let result;
    try {
      result = await item.directory(room);
    } catch (error) {
      const code = ['FORMAT', 'VOLUMES', 'LIMIT'].includes(error?.code) ? error.code : 'IO';
      results.push({ name: item.name, error: code, names: [] });
      continue;
    }
    room.entries -= result.entries;
    room.directories -= result.directoryBytes;
    results.push({ name: item.name, ...result });
  }
  return results;
}
