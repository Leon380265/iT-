/**
 * 整改：替代 sync 脚本里的正则替换 YAML（会破坏缩进）。
 * 环境：沙盒无网络、js-yaml 未安装且禁止联网装包。
 * 策略：解析成 JS 对象 → 在对象上修改 → 从对象序列化回 YAML。全程无正则替换文本。
 * 支持生产 cordis.patch.yml 这种结构：顶层列表、嵌套 map/list、标量（'...'、数字、bool、null、[]、{}）。
 * 如果将来允许 js-yaml，只需替换 parseYaml/stringifyYaml 实现，调用方不变。
 */
import {readFileSync, writeFileSync} from 'node:fs';

function linesOf(text) {
  return String(text).split(/\r?\n/).map((raw, n) => ({raw, n: n + 1, indent: raw.match(/^\s*/)[0].length, body: raw.trim()})).filter(l => l.body && !l.body.startsWith('#'));
}
function parseScalar(v) {
  if (/^'(.*)'$/.test(v)) return v.slice(1, -1).replace(/''/g, "'");
  if (/^"(.*)"$/.test(v)) return JSON.parse(v);
  if (/^(true|false)$/i.test(v)) return /^true$/i.test(v);
  if (/^(null|~)$/i.test(v)) return null;
  if (/^-?\d+(\.\d+)?$/.test(v)) return Number(v);
  if (v === '[]') return [];
  if (v === '{}') return {};
  return v;
}
export function parseYaml(text) {
  const lines = linesOf(text);
  let p = 0;
  function parseBlock(indent) {
    const isList = /^-\s|^-$/.test(lines[p]?.body || '');
    const out = isList ? [] : {};
    while (p < lines.length) {
      const l = lines[p];
      if (l.indent < indent) break;
      if (l.indent > indent) throw Error(`YAML 缩进异常（第 ${l.n} 行）`);
      if (isList && !/^-\s/.test(l.body)) break;
      if (!isList && /^-\s/.test(l.body)) break;
      if (isList) {
        const rest = l.body.slice(1).trim(); p++;
        if (!rest) { out.push(parseBlock(indent + 2)); continue; }
        const m = rest.match(/^([^:]+):\s*(.*)$/);
        if (!m) { out.push(parseScalar(rest)); continue; }
        const item = {};
        const key = m[1].trim(), val = m[2].trim();
        item[key] = val === '' ? parseBlock(indent + 4) : parseScalar(val);
        // 同一列表项内的后续键（缩进 = indent+2）
        while (p < lines.length && lines[p].indent === indent + 2 && !/^-\s/.test(lines[p].body)) {
          const sub = lines[p].body.match(/^([^:]+):\s*(.*)$/);
          if (!sub) break;
          p++;
          const sk = sub[1].trim(), sv = sub[2].trim();
          item[sk] = sv === '' ? parseBlock(indent + 4) : parseScalar(sv);
        }
        out.push(item);
      } else {
        const m = l.body.match(/^([^:]+):\s*(.*)$/);
        if (!m) throw Error(`YAML 第 ${l.n} 行无法解析: ${l.body}`);
        p++;
        const key = m[1].trim(), val = m[2].trim();
        if (val !== '') { out[key] = parseScalar(val); continue; }
        const hasChild = p < lines.length && lines[p].indent > indent;
        out[key] = hasChild ? parseBlock(lines[p].indent) : {};
      }
    }
    return out;
  }
  return parseBlock(lines[0]?.indent ?? 0);
}
function scalar(v) {
  if (v === null) return 'null';
  if (typeof v === 'boolean' || typeof v === 'number') return String(v);
  if (Array.isArray(v)) return v.length ? JSON.stringify(v) : '[]';
  if (typeof v === 'object') return JSON.stringify(v);
  return `'${String(v).replace(/'/g, "''")}'`;
}
export function stringifyYaml(obj, indent = 0) {
  const pad = ' '.repeat(indent), out = [];
  if (Array.isArray(obj)) {
    for (const v of obj) {
      if (v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length) {
        const [first, ...rest] = Object.entries(v);
        if (first[1] && typeof first[1] === 'object' && !Array.isArray(first[1]) && Object.keys(first[1]).length) {
          out.push(`${pad}- ${first[0]}:`); out.push(stringifyYaml(first[1], indent + 4));
        } else if (Array.isArray(first[1]) && first[1].length) {
          out.push(`${pad}- ${first[0]}:`); out.push(stringifyYaml(first[1], indent + 4));
        } else out.push(`${pad}- ${first[0]}: ${scalar(first[1])}`);
        for (const [k, val] of rest) {
          if (val && typeof val === 'object' && !Array.isArray(val) && Object.keys(val).length) { out.push(`${pad}  ${k}:`); out.push(stringifyYaml(val, indent + 4)); }
          else out.push(`${pad}  ${k}: ${scalar(val)}`);
        }
      } else out.push(`${pad}- ${scalar(v)}`);
    }
  } else {
    for (const [k, v] of Object.entries(obj)) {
      if (v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length) { out.push(`${pad}${k}:`); out.push(stringifyYaml(v, indent + 2)); }
      else out.push(`${pad}${k}: ${scalar(v)}`);
    }
  }
  return out.join('\n');
}
/** 对象化修改入口：读入 → 改对象 → 序列化写回。 */
export function editYamlObject({path, mutate, fsImpl = {readFileSync, writeFileSync}}) {
  const obj = parseYaml(fsImpl.readFileSync(path, 'utf8'));
  mutate(obj);
  fsImpl.writeFileSync(path, stringifyYaml(obj) + '\n', 'utf8');
  return obj;
}
