# 调用链图

```mermaid
flowchart TD
  A[QQ/OneBot payload] --> B[handleIncoming L6413]
  B --> C{user_id 非空且非 self_id?}
  C -- 否 --> Z[丢弃]
  C -- 是 --> D{私聊白名单 / 群白名单?}
  D -- 否 --> Z
  D -- 是 --> E[chat = key/kind/chatId/userId/isOwner L6449-6466]
  E --> F[ensureSession L5720]
  F --> G[recipientDenial L26-31]
  G -- 拒绝 --> Z
  G -- 通过 --> H[chat.isOwner = kind==='private' && owners.includes(chatId) L5722]
  H --> I[chatWorkspace L5724]
  I --> J[attachChat L6010 / chats.set L6014]
  J --> K[readConversationContext L11252]
  K --> L[valid L11254-11255: recordsAllowed(chat.key)]
  L -- 拒绝 --> Z
  L -- 通过 --> M[parseAgentKey L11269]
  M --> N[privateOwner L11271]
  N --> O[recallReadOnly L11273]
  O --> P{topics}
  P -- memory --> Q{memoryHub?}
  Q -- 是 --> R[memoryHub.recall readOnly=recallReadOnly L11296]
  Q -- 否 --> S[lifeMemory.recall 无 readOnly L11296]
  R --> T[memory-hub L128: if(!readOnly) save lastRecall L156]
  S --> U[life-memory L484: get/cache, recallMemory, no save]
  P -- learning --> V[learningMemory.recall readOnly L11302]
  P -- expression --> W[expressionLearning.hintDetailed readOnly L11311]
  P -- memes --> X[memeStudy.hint read only; recordUsage gated L11319]
  P -- outfit --> Y[localCurrentPersonaState L6191: saveFeatures L6203]
  O --> AA{options.trace===false && !recallReadOnly?}
  AA -- 是 --> AB[rememberContextUsage L11238: audit + recordUsage + saveFeatures]
  AA -- 否 --> AC[不写使用痕迹]
```

## 第二条链：`bridge_context` 工具

```mermaid
flowchart TD
  A[exec.agent.id] --> B[chats.get(agent.id) L11332]
  B --> C[qqReadToolDenial L11333/L11341]
  C --> D{recordsAllowed(chat.key) 等}
  D -- 否 --> Z[拒绝]
  D -- 是 --> E[readConversationContext L11335 trace=false]
  E --> F[valid L11255]
  F --> G[parse/privateOwner/recallReadOnly]
  G --> H[topics]
  H --> I[rememberContextUsage only if !recallReadOnly L11319]
```

## 第三条链：面板 `memory-hub search`

```mermaid
flowchart TD
  A[POST /im-bridge/features/memory-hub] --> B[Origin/Host 校验 L9015]
  B --> C[featureAction route=memory-hub L8968]
  C --> D[body.key / panelOperationKey]
  D --> E{chatKeyValid && recordsAllowed?}
  E -- 否 --> Z[400]
  E -- 是 --> F[memoryHub.recall(m, query, {maxChars:4500}) L8970]
  F --> G[readOnly default false]
  G --> H[write lastRecall + save L156]
```

## 第四条链：子 Agent pending 候选

```mermaid
flowchart TD
  A[bridge_memory_submit L11526] --> B[chat=chats.get(exec.agent.id)]
  B --> C[parseAgentKey(chat.key)?.agentId]
  C -- 无 --> Z[拒绝]
  C -- 有 --> D[memoryHub.submitCandidate L11536]
  D --> E[valid agent regex + agentOn]
  E --> F[load private:owner scope]
  F --> G[push pending candidate + save L286]
```
