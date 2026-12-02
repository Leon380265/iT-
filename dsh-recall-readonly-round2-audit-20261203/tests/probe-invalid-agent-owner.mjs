import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const AGENT_ISOLATION = path.join(ROOT, 'source', 'bridge-current', 'agent-isolation.js');

const {parseAgentKey} = await import(pathToFileURL(AGENT_ISOLATION).href);
const chat = {kind: 'private', isOwner: true, key: 'agent:sub1-run01!'};
const recallAgent = parseAgentKey(chat.key);
const privateOwner = chat.kind === 'private' && chat.isOwner === true && !recallAgent;
const recallReadOnly = Boolean(recallAgent?.agentId) || !privateOwner;

console.log(`parseAgentKey=${JSON.stringify(recallAgent)}`);
console.log(`privateOwner=${privateOwner}`);
console.log(`recallReadOnly=${recallReadOnly}`);
console.log(`BOUNDARY_CONFIRMED=${recallAgent === null && privateOwner === true && recallReadOnly === false}`);
