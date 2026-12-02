import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const {recipientDenial} = await import(pathToFileURL(path.join(ROOT, 'source', 'contact-policy.js')).href);
const {chatKeyValid} = await import(pathToFileURL(path.join(ROOT, 'source', 'bridge-features.js')).href);

const settings = {
  whitelist: ['10001', '10002', '20001'],
  disabledUsers: [],
  owners: ['10001'],
};
const cases = [
  {name: 'owner-private', chat: {kind: 'private', chatId: '10001', userId: '10001', key: 'private:10001', isOwner: true}},
  {name: 'non-owner-private', chat: {kind: 'private', chatId: '10002', userId: '10002', key: 'private:10002', isOwner: false}},
  {name: 'group', chat: {kind: 'group', chatId: '20001', userId: '10002', key: 'group:20001', isOwner: false}},
  {name: 'valid-agent-as-private', chat: {kind: 'private', chatId: 'sub1', userId: 'sub1', key: 'agent:sub1-run01', isOwner: true}},
  {name: 'valid-agent-with-numeric-id', chat: {kind: 'private', chatId: '10001', userId: '10001', key: 'agent:sub1-run01', isOwner: true}},
  {name: 'invalid-agent-as-private', chat: {kind: 'private', chatId: '10001', userId: '10001', key: 'agent:sub1-run01!', isOwner: true}},
  {name: 'invalid-agent-non-numeric-id', chat: {kind: 'private', chatId: 'sub1', userId: 'sub1', key: 'agent:sub1-run01!', isOwner: true}},
];
const rows = cases.map(({name, chat}) => ({
  name,
  key: chat.key,
  chatKeyValid: chatKeyValid(chat.key),
  recipientDenial: recipientDenial(chat, settings),
  acceptedByRecipientDenial: recipientDenial(chat, settings) === '',
  recomputedIsOwner: chat.kind === 'private' && settings.owners.includes(String(chat.chatId)),
}));
console.log(JSON.stringify({settingsWhitelist: settings.whitelist, settingsOwners: settings.owners, cases: rows}, null, 2));
