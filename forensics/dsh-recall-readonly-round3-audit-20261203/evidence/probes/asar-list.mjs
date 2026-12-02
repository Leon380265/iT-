import fs from 'node:fs';

const archive = process.argv[2];
if (!archive) throw new Error('usage: node asar-list.mjs <app.asar> [filter]');
const filter = process.argv[3] ? new RegExp(process.argv[3], 'i') : null;
const fd = fs.openSync(archive, 'r');
const probe = Buffer.alloc(24);
fs.readSync(fd, probe, 0, 24, 0);
let headerOffset = 8;
let headerSize = probe.readUInt32LE(4);
if (probe[16] === 0x7b) {
  headerSize = probe.readUInt32LE(12);
  headerOffset = 16;
} else if (probe[8] === 0x7b) {
  headerSize = probe.readUInt32LE(4);
  headerOffset = 8;
} else if (probe[4] === 0x7b) {
  headerSize = probe.readUInt32LE(0);
  headerOffset = 4;
}
const headerBuf = Buffer.alloc(headerSize);
fs.readSync(fd, headerBuf, 0, headerSize, headerOffset);
const header = JSON.parse(headerBuf.toString('utf8'));
fs.closeSync(fd);

const rows = [];
function walk(node, prefix) {
  if (!node || typeof node !== 'object') return;
  for (const [name, entry] of Object.entries(node.files || {})) {
    const full = prefix ? `${prefix}/${name}` : name;
    if (entry && typeof entry === 'object' && entry.files) walk(entry, full);
    else if (entry && typeof entry === 'object' && typeof entry.size === 'number') {
      rows.push({ path: full, size: entry.size, offset: entry.offset, unpacked: entry.unpacked === true });
    }
  }
}
walk(header, '');
const selected = filter ? rows.filter(r => filter.test(r.path)) : rows;
for (const r of selected) console.log(`${r.size}\t${r.unpacked ? 'U' : '-'}\t${r.path}`);
console.error(`TOTAL=${rows.length} SELECTED=${selected.length} HEADER_OFFSET=${headerOffset} HEADER_SIZE=${headerSize}`);
