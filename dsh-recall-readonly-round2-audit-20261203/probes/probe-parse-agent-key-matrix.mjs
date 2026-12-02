import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const {parseAgentKey, AGENT_KEY_RE} = await import(pathToFileURL(path.join(ROOT, 'source', 'agent-isolation.js')).href);

const cases = [
  'agent:sub1-run01',
  'agent:a-b',
  'agent:A_1-R2',
  'agent:sub_1-run-1',
  'agent:sub1-run01-extra',
  'agent:sub1-run01!',
  'agent:sub1',
  'agent:sub1-',
  'agent:-run01',
  'agent:sub1-run_01',
  'private:10001',
  'group:20001',
  'agent:sub1-run01\n',
  'agent:sub1-run01;',
];
const rows = cases.map(key => ({key, parsed: parseAgentKey(key), accepted: parseAgentKey(key) !== null}));
console.log(JSON.stringify({regex: String(AGENT_KEY_RE), cases: rows}, null, 2));
