const fs = require('fs');
const asar = process.argv[2];
const b = fs.readFileSync(asar);
const headerSize = b.readUInt32LE(8);
let str = b.subarray(16, 16 + headerSize).toString('utf8').replace(/\0[\s\S]*$/,'').trimEnd();
const header = JSON.parse(str);
const dataStart = 16 + headerSize;
const needles = ['crashReporter', 'CHROME_CRASHPAD_PIPE_NAME', 'crashpad_handler', 'crashpad_client_win'];
let scanned = 0, hits = 0;
function walk(node, prefix) {
  if (!node.files) {
    const name = prefix.toLowerCase();
    if (!/\.(js|cjs|mjs|ts|json)$/.test(name)) return;
    const off = dataStart + Number(node.offset), size = Number(node.size);
    if (size > 8 * 1024 * 1024) return;
    const text = b.subarray(off, off + size).toString('utf8');
    scanned++;
    for (const needle of needles) {
      let idx = text.indexOf(needle);
      while (idx !== -1) {
        hits++;
        const start = Math.max(0, idx - 120), end = Math.min(text.length, idx + needle.length + 180);
        console.log(`FILE ${prefix} SIZE ${size} NEEDLE ${needle}`);
        console.log(text.slice(start, end).replace(/\r?\n/g, '\\n'));
        idx = text.indexOf(needle, idx + needle.length);
      }
    }
    return;
  }
  for (const [k, v] of Object.entries(node.files)) walk(v, prefix ? prefix + '/' + k : k);
}
walk(header, '');
console.error(`SCANNED ${scanned} FILES HITS ${hits}`);
