import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';

const archive = process.argv[2];
const target = process.argv[3];
const out = process.argv[4];
if (!archive || !target || !out) throw new Error('usage: node asar-extract.mjs <app.asar> <inside/path> <out-file>');
const fd = fs.openSync(archive, 'r');
const probe = Buffer.alloc(24);
fs.readSync(fd, probe, 0, 24, 0);
const headerOffset = probe[16] === 0x7b ? 16 : 8;
const headerSize = headerOffset === 16 ? probe.readUInt32LE(12) : probe.readUInt32LE(4);
const headerBuf = Buffer.alloc(headerSize);
fs.readSync(fd, headerBuf, 0, headerSize, headerOffset);
const header = JSON.parse(headerBuf.toString('utf8'));

let entry = null;
function walk(node, prefix) {
  for (const [name, value] of Object.entries(node.files || {})) {
    const full = prefix ? `${prefix}/${name}` : name;
    if (value && value.files) walk(value, full);
    else if (full === target) entry = value;
  }
}
walk(header, '');
if (!entry) throw new Error('not found: ' + target);
const dataOffset = Number(entry.offset);
const size = Number(entry.size);
const expected = entry.integrity?.hash || '';
const candidates = [headerOffset + headerSize, 8 + headerSize, headerOffset + headerSize + 3, headerOffset + headerSize - 3, headerOffset + headerSize + 8, headerOffset + headerSize - 8];
let found = null;
for (const base of candidates) {
  if (base < 0 || base + dataOffset + size > fs.statSync(archive).size) continue;
  const buf = Buffer.alloc(size);
  const got = fs.readSync(fd, buf, 0, size, base + dataOffset);
  const hash = crypto.createHash('sha256').update(buf).digest('hex');
  if (hash === expected) { found = { base, buf, hash }; break; }
}
if (!found) {
  const base = headerOffset + headerSize;
  const buf = Buffer.alloc(size);
  fs.readSync(fd, buf, 0, size, base + dataOffset);
  console.error('INTEGRITY_MISMATCH');
  console.error('first=' + JSON.stringify(buf.subarray(0, 80).toString('utf8')));
  console.error('last=' + JSON.stringify(buf.subarray(-80).toString('utf8')));
  process.exit(2);
}
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, found.buf);
fs.closeSync(fd);
console.log(`OK path=${target} bytes=${size} sha256=${found.hash} base=${found.base} offset=${dataOffset}`);
