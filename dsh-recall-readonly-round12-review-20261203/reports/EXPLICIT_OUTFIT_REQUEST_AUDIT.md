# EXPLICIT_OUTFIT_REQUEST_AUDIT（R7 显式换装意图核查）

## 0. 测试边界

- 被测文件：`D:\iT\dsh-recall-readonly-round9-patch-20261203\evidence\local-persona-state.js`
- SHA256：`D92A76866DAE624AF5585A9971A18990935BF0C90F1D8B3976F0E46B35E7BCD43`
- 字节：6,246
- 方式：Node.js `v22.23.2` 直接 import 原候选模块；未修改候选源码，未启动 DSH，未发生产请求，未读真实记忆。
- 测试脚本：`tests/explicit_outfit_matrix.mjs`
- 输出：`tests/EXPLICIT_OUTFIT_MATRIX.json`、`tests/EXPLICIT_OUTFIT_MATRIX.csv`
- 结果：8/8 PASS，exit 0。

## 1. 完整源码

候选 `local-persona-state.js` 第 24-37 行：

```js
export function explicitOutfitRequest(request=''){
 const text=String(request||'').trim().replace(/[。！!]+$/g,'');
 if(!text||/[?？]/.test(text))return '';
 // 疑问、评价、偏好、假设、否定、观看请求都不是换装命令，先整体拒绝。
 if(/(?:如果|假如|假设|要是|万一|倘若|若您|若你)/.test(text))return '';
 if(/(?:不要|别|不想|不许|禁止|不用|无需|不必|不能|可别|别想)/.test(text))return '';
 if(/(?:吗|呢|么|怎么样|怎么|如何|好不好|行不行|可不可以|会不会|要不要|是不是|对不对|觉得|认为|评价|适合|喜欢|爱|想看|想看看|看看你|看你|试试|试一下|能不能|能否)/.test(text))return '';
 // 只有句首的明确换装动词（可带礼貌/时间前缀）才算命令；单独的“穿”不触发。
 const command=text.match(/^(?:(?:请|麻烦|帮我|给我|现在|立刻|马上|快|赶紧)\s*){0,3}(?:换上|换成|穿上|改穿)(.*)$/);
 if(!command)return '';
 const object=command[1].replace(/^[，,、\s]+/,'').trim();
 if(!object)return '';
 return object.match(new RegExp(colorPattern+'.{0,12}'+garmentPattern))?.[0]||'';
}
```

调用入口候选 `local-persona-state.js` 第 38-46 行：

```js
export function sharedPersonaOutfit({stored,day,scene={},history=[],request='',owner=false,baseline=''}={}){
 ...
 const explicit=owner?explicitOutfitRequest(request):'';
 if(explicit)next={day,outfit:explicit,source:'owner-request'};
```

`owner=false` 时不会调用 `explicitOutfitRequest`；只有 `owner=true` 才可能进入换装分支。

## 2. 八条精确输入逐条结果

| ID | 输入 | 期望 | 直接函数返回 | shared source | 是否允许 owner-request | 结果 |
|---|---|---|---|---|---|---|
| EXPLICIT | 换上红色连衣裙。 | 允许 | `红色连衣裙` | `owner-request` | 是 | PASS |
| QUESTION | 要不要换上红色连衣裙？ | 拒绝 | 空 | `unknown` | 否 | PASS |
| NEGATION | 不要换上红色连衣裙。 | 拒绝 | 空 | `unknown` | 否 | PASS |
| PREFERENCE | 我喜欢红色连衣裙。 | 拒绝 | 空 | `unknown` | 否 | PASS |
| WATCH | 给我看看红色连衣裙。 | 拒绝 | 空 | `unknown` | 否 | PASS |
| HYPOTHESIS | 如果换上红色连衣裙会怎样？ | 拒绝 | 空 | `unknown` | 否 | PASS |
| STATE | 我现在穿着红色连衣裙。 | 拒绝 | 空 | `unknown` | 否 | PASS |
| EVALUATION | 红色连衣裙很好看。 | 拒绝 | 空 | `unknown` | 否 | PASS |

原始结果：`tests/EXPLICIT_OUTFIT_MATRIX.json`、`tests/EXPLICIT_OUTFIT_MATRIX.csv`。全部 8 行 `pass=true`，失败数 0。

## 3. 为什么每条会被允许或拒绝

| 输入 | 允许/拒绝原因 |
|---|---|
| `换上红色连衣裙。` | 句首明确换装动词 `换上`；去掉句末 `。` 后无问号、无否定、无偏好/观看/假设词；宾语命中 `红色` + `连衣裙`，返回 `红色连衣裙`。 |
| `要不要换上红色连衣裙？` | 含问号 `？`，第 26 行直接返回空；同时含 `要不要`，第 30 行也拒绝。 |
| `不要换上红色连衣裙。` | 含否定词 `不要`，第 29 行直接返回空；即使后面有 `换上` 也不进入命令匹配。 |
| `我喜欢红色连衣裙。` | 含偏好词 `喜欢`，第 30 行返回空；没有句首换装动词。 |
| `给我看看红色连衣裙。` | 含观看/试探词 `看看`，第 30 行返回空；`给我` 只是允许的前缀，后面必须是 `换上/换成/穿上/改穿`，`看看` 不匹配。 |
| `如果换上红色连衣裙会怎样？` | 含假设词 `如果`，第 28 行返回空；同时有问号，第 26 行也拒绝。 |
| `我现在穿着红色连衣裙。` | 没有句首 `换上/换成/穿上/改穿`；`现在` 只是允许前缀，`穿着` 不是允许的命令动词，第 32 行不匹配，返回空。 |
| `红色连衣裙很好看。` | 没有句首换装动词；含评价词 `好看` 但不在第 30 行完整列表内，最终仍因无命令匹配返回空。 |

## 4. 与第十一阶段 14 例矩阵的关系

第十一阶段矩阵：`evidence/BLK01_CLASSIFIER_MATRIX_round11.csv`。

- 明确换装 4 例：旧版与候选均正确。
- 问句 2 例、偏好 1 例、观看 1 例、状态 1 例：旧版误判为 `owner-request`，候选均为 `unknown`。
- 假设 1 例、否定 2 例、评价 1 例、另一状态 1 例：两版均不写。
- 旧版 false positives = 5；候选 false positives = 0。
- 旧版 classifier failures 在 14 例矩阵中为 5；候选为 0。

第十二阶段 8 条输入是新的一组精确边界，不是修改候选来迎合测试；8/8 通过。

## 5. 持久化门控

候选 `index.js:6229`：

```js
const persistableSource = value?.source==='owner-request';
```

候选 `index.js:6230-6231`：

```js
if(!persistableSource||!String(value?.outfit||'').trim())
 return value;
```

因此：

- 只有 `owner-request` 且 outfit 非空才允许写盘；
- 问句、否定、偏好、观看、假设、状态描述、评价均返回 `unknown`，不会写盘；
- `owner=false`（非号主私聊/子 Agent）不会调用 `explicitOutfitRequest`，不会因这些输入更新共享状态。

## 6. 本项结论

**R7 显式换装意图核查：PASS。**

- 唯一允许触发 `owner-request` 的输入是明确命令 `换上红色连衣裙。`。
- 其余 7 条均正确拒绝。
- 8/8 测试通过；候选源码哈希未变；未修改候选代码。

本项 PASS 只证明 `explicitOutfitRequest` 的分类行为，不证明真实宿主认证、部署原子性或 ACL 安全。
