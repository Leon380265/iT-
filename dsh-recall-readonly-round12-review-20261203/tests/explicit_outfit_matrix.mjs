import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const root = 'D:/iT';
const candidateLocal = path.join(root, 'dsh-recall-readonly-round9-patch-20261203', 'evidence', 'local-persona-state.js');
const { explicitOutfitRequest, sharedPersonaOutfit } = await import(pathToFileURL(candidateLocal).href);

const cases = [
  { id: 'EXPLICIT', text: '换上红色连衣裙。', expectOwner: true },
  { id: 'QUESTION', text: '要不要换上红色连衣裙？', expectOwner: false },
  { id: 'NEGATION', text: '不要换上红色连衣裙。', expectOwner: false },
  { id: 'PREFERENCE', text: '我喜欢红色连衣裙。', expectOwner: false },
  { id: 'WATCH', text: '给我看看红色连衣裙。', expectOwner: false },
  { id: 'HYPOTHESIS', text: '如果换上红色连衣裙会怎样？', expectOwner: false },
  { id: 'STATE', text: '我现在穿着红色连衣裙。', expectOwner: false },
  { id: 'EVALUATION', text: '红色连衣裙很好看。', expectOwner: false }
];

const rows = [];
for (const item of cases) {
  const direct = explicitOutfitRequest(item.text);
  const shared = sharedPersonaOutfit({
    stored: null,
    day: '2026-12-03',
    scene: {},
    history: [],
    request: item.text,
    owner: true,
    baseline: ''
  });
  const actualOwner = shared?.source === 'owner-request';
  rows.push({
    id: item.id,
    text: item.text,
    expect_owner: item.expectOwner,
    direct_result: direct,
    shared_source: shared?.source || '',
    shared_outfit: shared?.outfit || '',
    actual_owner: actualOwner,
    pass: actualOwner === item.expectOwner && (item.expectOwner ? direct === '红色连衣裙' : direct === '')
  });
}

const sha = createHash('sha256').update(readFileSync(candidateLocal)).digest('hex').toUpperCase();
console.log(JSON.stringify({ candidate_local: candidateLocal, sha256: sha, rows }, null, 2));
process.exit(rows.every(row => row.pass) ? 0 : 1);
