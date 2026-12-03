/** sync-to-sandbox.ps1 的对象化 YAML 编辑命令行入口：node edit-yaml-cli.mjs <target-yml> */
import {editYamlObject} from './yaml-object-editor.mjs';
const target = process.argv[2];
if (!target) { console.error('usage: node edit-yaml-cli.mjs <target-yml>'); process.exit(2); }
editYamlObject({
  path: target,
  mutate: obj => {
    const root = Array.isArray(obj) ? obj : [obj];
    let cfg = null;
    for (const node of root) {
      const ins = node?.insert;
      if (Array.isArray(ins)) for (const it of ins) if (it && it.config) cfg = it.config;
    }
    if (!cfg) throw Error('cordis.patch.yml missing config node');
    Object.assign(cfg, {dataDir: 'D:/iT/dsh-test-lab/data'});
  },
});
console.log('YAML OBJECT EDIT OK: ' + target);
