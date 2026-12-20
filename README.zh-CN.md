# DSH Token Saver

[English](README.md) | **简体中文**

[![License: MIT](https://img.shields.io/badge/License-MIT-22b07d?style=flat-square)](LICENSE)
[![DSH: 0.3.0-rc.4+](https://img.shields.io/badge/DSH-0.3.0--rc.4%2B-4d6bfe?style=flat-square)](package.json)
[![Node.js: >=20](https://img.shields.io/badge/Node.js-%3E%3D20-5fa04e?style=flat-square)](package.json)
[![Runtime dependencies: 0](https://img.shields.io/badge/runtime%20dependencies-0-22b07d?style=flat-square)](package.json)

一个本地优先、零运行时依赖的 **DeepSeek Harness（DSH）** 插件：让模型少读一点。暂时用不到的工具 schema 不塞进请求；冗长的工具结果缩成保留头尾的小标记，附一个 `ref`；足够旧且完全相同的输出折叠成一条指针。模型可以调用 `token_saver` 加载工具组，或取回引用所指的文本。另附全宽中英双语「省 Token / Token Saver」看板，展示插件在各个请求中实际观察并记录到的数据。

> [!IMPORTANT]
> **v2.0.0 已在最终冻结版本上实测，但结论只适用于一个范围很窄的场景。** 在一次隔离的 headless A/B 实测中，使用真实 DSH、真实工具执行和本机模拟服务商：3 个主请求体合计从 176,262 bytes 降到 121,221 bytes（字节少 31.23%），每个请求提供的工具从 24 个降到 12 个。这是一段合成的短负载，不是普遍节省率，更不是账单。更早的 v1 百分比测到的是根本没有到达服务商的改写，已全部撤回。详见[端到端实测（单一场景）](#端到端实测单一场景)与 [CHANGELOG.md](CHANGELOG.md)。

![Token Saver v2 本地看板预览：中文界面、暗色主题](assets/dashboard.png)

<sub>**截图说明：** 真实 v2 统计口径的本地预览（聚合展示 + 合成请求明细），中文界面、暗色主题。图中数字是该预览的本机粗估，不是服务商账单或基准测试成绩；画面不含系统用户名或绝对路径。</sub>

## 它解决什么问题

每次请求都会重发工具定义和旧的工具输出。刚拿到时有用，几轮以后就是重复的负担。Token Saver 在 DSH 会话层削掉这部分冗余，不改你的提示词，也不把数据藏起来。

- **17 类可选工具，按需加载。** 桌面控制、子代理、生图、工作流等专门工具默认不向模型展示，需要时再放出来。核心工具、未识别的工具以及 QQ / snowluma 桥接工具（`mcp__snowluma__*`、`mcp__snowluma-host__*`）始终可见。其他工具也可以在插件配置的 `neverHideTools` 或看板「自定义规则」里填工具名/通配符（如 `mcp__github__*`），加入永不折叠名单。
- **工具结果三档阈值、可回查压缩。** 旧轮、上一轮、当前轮各有一套长度预算。超长结果保留头尾并附 `ref`，`recall` 可以分页取原文或搜索。
- **完全相同的旧结果折叠。** 严格够旧的重复工具结果变成一条“同前文”墓碑，也带 `ref`。整理掉终端控制符、行尾空白等差异后文本一致，或者格式化 JSON 与紧凑 JSON 等价，都算重复。
- **手动、透明。** `token_saver` 提供 `status`、`list`、`load`、`unload`、`recall`；加载了哪些组按会话保存。
- **自动档位 + 硬预算兜底。** 默认 `auto` 模式按上下文大小与任务精度为每个会话自动选择 `light` / `standard` / `aggressive`；单次请求最多只缩减 `maxShrinkPercent`（默认 65%），最近 `reserveRecentTurns` 个真实用户轮（默认 1）保持逐字节原样。两个门槛都能在看板配置卡里直接调。
- **真实用量校准 + 会话时间线。** 当模型返回 `usage` 时，插件只读观测并把实际输入、输出、缓存命中与“4 字符 ≈ 1 Token”估算做对比；横向时间线把请求、自动选档、预算拦截、召回与设置串成一条线，一眼看出哪一步省得最狠。
- **一份真正的本机看板。** 侧栏全宽面板：六张 KPI 卡、会话搜索、最近请求、走势、全局构成与排行、改动换算、当前配置和说明；支持 JSON 导出、明暗主题和 4 秒自动刷新。v2.3 视觉改版采用深墨蓝网格 / 瓷白浅色双主题，用线性计量条替代圆环图，新增会话时间线与真实用量校准卡；底部网格在 1520 px 和 2560 px 宽度下都会铺满，不再留大块空白。
- **本地优先写进结构里。** 零运行时依赖，无遥测、无上传、无外部资源；统计接口由 DSH Web 服务自带鉴权保护。
- **跨平台、有测试。** 纯 ES 模块，面向 Windows、macOS、Linux。

### v2 明确**不**做什么

v2 **不**改写工具调用参数、不原地改工具 schema、不裁剪 reasoning 思考块，也不改系统提示词、用户消息或助手回答。v1 设想过的“历史工具参数压缩”“空闲 reasoning 裁剪”“按关键词或历史调用自动激活”都已退役；旧配置键只为兼容保留，不再产生效果。保持参数和 reasoning 原样，也避免误碰某些厂商带签名的回放字段。

## 省在哪：三件事

```mermaid
flowchart LR
    A["DSH 会话<br/>追加式事件 + 可见表面"] --> B["agent/pre-step<br/>压缩旧工具结果"]
    B --> C["Session 官方 API<br/>compaction/prune + surface replace"]
    C --> A
    A --> D["下一次模型请求"]
    D --> E["llm/stream<br/>只读观察"]
    E --> F["本机统计"]
    F --> G["看板<br/>同源、需鉴权"]
    H["token_saver<br/>load / unload"] --> I["Agent 作用域工具限制"]
    I --> D
    J["token_saver recall"] --> K["按会话的内存 ref<br/>找不到则查原始会话日志"]
```

1. **把 schema 收起来，能力还在。** 用 DSH 的 agent 作用域工具限制，只把已识别的可选工具从该 agent 的工具清单里移除，并不卸载。模型可以调用 `token_saver({ "action": "load", "groups": ["schedule"] })` 把一组工具放回来，`unload` 再收起。QQ / snowluma 桥接工具不归组，始终可见。新限制在本次 `token_saver` 返回前已同步生效，下一次模型步骤即可看到；已加载的组会写入统计文件。

2. **在会话可见表面上压缩旧工具结果。** 每次模型步骤前，插件查看已保存的 `tool/result` 事件。超预算的候选先做文本整理和按需 JSON 压紧，再替换为带 `ref` 的标记加头尾摘要。追加式原始事件一个字也不改：插件通过 DSH 官方 `compaction/prune` 记录和冻结后的 `surface replace` 才改变可见表面。

3. **只折叠足够旧的精确重复。** 开启结果压缩时，先按规范化文本比较（够长时把 JSON 压紧）。设成 `compactResults: false` 后，不做任何规范化或 JSON 压紧，去重只比较逐字节相同的原始字符串。第一条可参与去重的内容按本来会展示的样子保留——可能是原文，也可能是压缩版，短到没触发压缩的原文同样会成为种子；后面相同的旧结果才可能改成墓碑。去重与压缩独立：关闭压缩后，原始文本完全相同的重复仍可折叠。

4. **要原文时按需取回。** `ref` 是给 `token_saver({ "action": "recall", ... })` 用的句柄。运行期间，按会话隔离的 ref 表在有限的内存预算内保存那条工具结果的**原始文本块**（不是整条消息信封，也不是压缩摘要）。重启后，如果同一会话追加式日志中的原始 `tool/result` 记录仍在且可读，`recall` 会从日志重建；它不是持久备份。

### 三档压缩阈值

这里的“真实用户轮次”指 `user` 角色、没有 `source.kind` 或 `source.kind === "user"` 的消息。注入的上下文不算新的一轮。下标都按派生出来的会话可见表面计。

| 档位 | 位置 | 默认触发 | 保留开头 | 保留结尾 |
| --- | --- | --- | ---: | ---: |
| `old` 旧轮 | 倒数第二条真实用户消息及其之前 | `> 1800` 字符 | 480 | 170 |
| `recent` 上一轮 | 倒数第二条真实用户消息之后，到最新真实用户消息为止（含） | `> 3000` 字符 | 800 | 280 |
| `current` 当前轮 | 最新真实用户消息之后 | `> 6000` 字符 | 2000 | 700 |

边界要看清楚，别把“当前轮”理解成“整轮一个字不动”：

- **当前轮里较早的工具结果仍会压缩。** 它们按 `current` 档做头尾压缩；只有**全会话最新的一条工具结果**永远保持原文。当前轮从不参与去重。
- **紧邻最新用户消息的上一轮仍会压缩。** 位于 `prevHuman` 之后、到最新真实用户消息为止（含）的消息属于 `recent` 档，超阈值就缩短；但它们**不参与去重**。
- **去重要求更旧。** 只有开启 `dedupeResults`、且下标 `< prevHuman` 的结果才可去重，`prevHuman` 是最新真实用户消息之前的那一条真实用户消息。换句话说，必须严格早于刚完成的那一轮；最近完成的上一轮只压缩、不去重。常见对话里，从第三条真实用户消息开始，更早轮次的输出才有去重资格；如果不足两条真实用户消息，去重什么也不做。
- 只有标记确实更短才替换；去重还要求比本来会展示的版本至少净省 **64 字符**。自定义阈值太小时，头尾会按比例缩到放得下。
- `isError: true` 的错误结果、所有 `token_saver` 自身调用/结果、已经以本插件标记开头的消息，以及所有非文本内容块，一律不动。`enabled` 为 false 时不碰任何工具结果。

### 文本整理和 JSON

开启 `compactResults` 时，只有超预算的候选才进入下面的整理流程：

- 去掉 ANSI 终端转义序列；
- CRLF 换 LF，去掉每行末尾空格和 Tab，连续三个及以上换行压成两个，再去掉首尾空白；
- 文本达到 `jsonMinifyThreshold` 字符（默认 1500）时，尝试把整个 JSON 对象/数组，或文本里一段嵌入的方括号 JSON 区域压紧；只有结果仍是合法 JSON 且更短才采用。

整理不是对所有短消息的独立重写。它是生成压缩候选的一步；如果最终没有做出更短的带标记版本，原文保持不动。`compactResults: false` 时所有结果都不做整理、JSON 压紧和头尾压缩；除了满足条件、足够旧且原文逐字节相同的重复项可以折叠外，其余结果原始字节不变。此时去重只比较未改动的原始字符串，开关本身仍独立有效。

### 标记格式与 recall

压缩和去重后的文本块以这类字面标记开头（标记核心词在两种界面语言里都是中文）：

```text
[TS压缩 ref=<消息ID或ref> 原<原始字数>字 省略<省略字数>字]
<开头>
[...中间省略...]
<结尾>
```

```text
[TS去重 ref=dd:<hash> 同前文 ref=<首次出现处的ref> 原<原始字数>字]
```

新的去重 ref 统一用 `dd:` 前缀，不会再把以字母 d 开头的消息 UUID 误认成去重。早期开发版的 `d` + 8 位十六进制旧 ref 仍可恢复。把 ref 当不透明字符串原样传回，不要自己拆。

| recall 参数 | 含义 |
| --- | --- |
| `ref` | 压缩或去重标记里给出的引用。 |
| `offset` | 原始文本块内的零基字符偏移。 |
| `limit` | 本次最多返回多少字符，受 `maxRecallChars` 限制（默认 3000，可配置范围 200–3500）。 |
| `query` | 不区分大小写搜索，最多返回 6 段带偏移的摘录，并提示怎样继续分页取回。 |

内存里没有这个 ref 时，`recall` 会先查插件维护的可信账本，再尝试从该会话原始 `tool/result` 事件重建那条原始文本块。若追加式日志缺失、被截断或已找不到这些原始记录，会明确提示找不到 ref。recall 依赖仍然存在的进程内记录或 DSH 会话历史，是便利功能，不是持久备份。去重块能取回的是**后面重复出现的那一条**的原始文本；首次出现的版本本来就还留在更早的对话里。

## 端到端实测（单一场景）

最终冻结的宿主（`index.js` SHA-256 以 `8998381b` 开头）在隔离的 headless DSH `0.3.0-rc.4` 进程中运行，服务商端由本机 loopback mock 代替，模型标签为 `deepseek-flash`。mock 固定驱动两次大文件 `read`，随后给出一句结束回答。A/B 使用同一个可执行文件和同一套脚本决策：A 不安装 Token Saver，B 启用它。实验抓取的是 DSH 真正发往本机服务商端点的原始 HTTP 请求体，不是旁路构造出的候选字符串。

| 这个场景里的观察项 | 不用 Token Saver | 启用 Token Saver | 差值 |
| --- | ---: | ---: | ---: |
| 3 个主请求体合计字节 | 176,262 | 121,221 | **少 55,041 bytes（−31.23%）** |
| 3 个主请求体合计字符 | 176,034 | 119,927 | 少 56,107 字符 |
| 每个主请求提供的工具数 | 24 | 12 | 隐藏 13 个，新增 `token_saver` 1 个 |
| 第 3 个主请求的 `messages` 字段 | 51,327 bytes | 29,931 bytes | 少 21,396 bytes |

净减少的 55,041 bytes 来自：工具 schema **31,848 bytes（57.86%）**、system 内容 **1,932 bytes（3.51%）**、多出的插件元数据 **−135 bytes（−0.25%，即成本）**、被压缩的历史工具结果消息 **21,396 bytes（38.87%）**。也就是说，在这个短回合里，工具/system 的固定开销净减 **33,645 bytes（61.13%）**，并不是只靠压缩历史结果。

真实会话日志记录了真发生的 DSH 操作：`compaction/prune`，以及同一 message id 的 `tool/result` 可见表面替换；原始事件仍以追加方式保留。脚本退出后，新进程恢复同一会话，按固定测试循环调用 `token_saver` 的 `recall` 9 次；去掉每页头后，9 页正文拼接与原始 24,030 字符的落库文本块逐字符全等，SHA-256 一致（`80d538da…`）。但还要看测试成本：这 9 个带回溯历史的 resume 请求合计发送 456,580 bytes，是脚本强制翻完全文的额外开销，不能算成节省。原文仍在追加式会话历史中；本实验没有测出磁盘占用下降。

**引用前先看范围。** 这只是一个合成的、较短的、近乎 ASCII 的负载：3 个主请求、两次大文件读取，工具选择与分页决策都由脚本写死。它不代表普遍平均收益，也没有测外部服务商账单、精确 tokenizer 计数、回答质量、真实模型会不会主动 recall、缓存命中率或延迟。去重只由宿主测试覆盖，本轮 E2E 的两个大文件内容不同，没有触发去重。看板里的 Token 数仍按 4 字符 ≈ 1 Token 粗估。v1 的旧百分比已作废，更正记录见 [CHANGELOG.md](CHANGELOG.md)。

## 安装

**要求：** DeepSeek Harness 满足 `engines.dsh` 的 `^0.3.0-rc.4` 契约（本版按 DSH `0.3.0-rc.4` 准备），Node.js 20 或更新版本（包声明与开发工具要求）。插件本身没有任何运行时依赖，也没有构建步骤。

安装包和选择 bundle 由 DSH 负责。DSH 的插件安装流程要求 **pnpm** 可用；请用你的 Node 工具链安装 pnpm，确认 `PATH` 能运行它，具体按你所处平台的 DSH 文档操作。

### 在 DSH 界面安装（推荐）

1. 打开 **Plugins → Add plugin**（中文界面：**插件 → 添加插件**）。
2. 填 DSH 接受的 spec：本地 `token-saver` 目录、已发布的 npm 包名 `@hxd3b_23600055/dsh-token-saver`、GitHub 仓库地址，或打包好的 tarball 路径/地址。DSH 会处理依赖并选出 bundle。
3. 如果 DSH 提示客户端插件需要重启，就重启 DSH 客户端。客户端模块在启动时装载，只刷新页面不一定够。
4. 检查 **Token Saver** bundle/插件行已启用。如果安装成功但没自动启用，到 **Plugins** 页面把这一行勾上，或添加它的 bundle。

### 用命令行安装

```sh
dsh plugin --profile <profile> add <spec>
```

这条命令把安装转发给对应 profile 目录里的 pnpm。`<profile>` 是你启动 DSH 时用的 profile 名。`<spec>` 示例：

| 目的 | spec |
| --- | --- |
| 本地源码目录（开发推荐） | `token-saver` 目录的绝对路径；含空格就加引号 |
| 已发布的 npm 包 | `@hxd3b_23600055/dsh-token-saver` |
| GitHub 仓库或打包 tarball | DSH 支持的仓库 URL 或 tarball 地址 |

装完打开 **Plugins**，若 **Token Saver** 尚未启用就勾选；提示客户端插件要重启时重启 DSH。npm 与 GitHub 两种写法要等维护者正式发布产物后才能用；发布步骤见 [docs/RELEASE_CHECKLIST.md](docs/RELEASE_CHECKLIST.md)。

## 快速开始

1. 安装并启用 Token Saver，然后开一个新会话，让作用域工具限制从干净状态生效。
2. 让模型调用 `token_saver` 的 `status`，或者自己直接调用——`token_saver` 始终可见。用 `list` 看当前藏了哪些组，只加载这个会话需要的：

   ```json
   { "action": "load", "groups": ["schedule"] }
   ```

   `unload` 接同样的组名或工具名，再收起来；`{ "action": "load", "groups": ["all"] }` 则全部展示，`*` 是 `all` 的别名。认不出的名字会列出来，不会乱猜。

3. 打开 DSH Web 侧栏里的 **省Token**（英文界面为 **Token Saver**）。界面文字跟随 DSH 语言，也可在面板里切换。面板打开时每 4 秒自动刷新，也能手动刷新；导出的 `token-saver-stats-YYYYMMDD.json` 是点击时已加载的统计快照。
4. 聊几轮带工具调用的内容。旧的长结果被压缩后以 `[TS压缩 ref=…]` 开头，可 recall；真正够旧的完全重复结果被折叠后以 `[TS去重 ref=dd:…]` 开头。

本地面板由 DSH Web 界面的 `webServer` 服务提供。即使不打开面板，宿主优化和 `token_saver` 工具也能工作。统计端点是同一 DSH 源下的 `GET /token-saver/stats`，需要 DSH 鉴权；插件不开新端口，也不加无需登录的监听器。

### `token_saver` 工具

| action | 参数 | 返回 |
| --- | --- | --- |
| `status` | — | JSON 字符串：版本、stats schema、是否启用、当前加载的组、最近一次请求快照、会话累计、估算 Token 和错误摘要。 |
| `list` | — | 给人看的隐藏组列表、工具数量和工具名示例。 |
| `load` | `groups`：组 id、工具名、`mcp:<server>` 或 `all` | 把组加入本会话已加载集合；未知项会列出。 |
| `unload` | `groups`：同 load | 从已加载集合移除。 |
| `recall` | `ref`；可选 `offset`、`limit`、`query` | 返回所指压缩块或去重块的原始文本，或匹配摘录。 |
| `search` | `query`（必填）；可选 `hits`（1–12） | 在所有已保存原文中按关键词搜索，返回命中的 ref 与短上下文，并计入取回/搜索统计。 |

工具 schema 是严格的：`action` 必填，`additionalProperties: false`，`limit` 接受 1–3500，`hits` 接受 1–12。`status` 的 JSON 键、列表和 recall 的提示文案是中文；看板完整支持中英切换。

### 预设、暂停、规则与看板控制

- **四档预设**：`auto`（自动，默认）/ `light`（轻度）/ `standard`（标准）/ `aggressive`（很强）。切换预设会一次性改写阈值、头尾预算和 JSON 压紧阈值；轻度关闭重复折叠，很强全面收紧。自动档按上下文大小与任务精度为每个会话选档，并受 `maxShrinkPercent` 与 `reserveRecentTurns` 保护。看板顶栏可直接切换当前档位。

| 预设 | 旧轮（阈值/头/尾） | 上一轮 | 当前轮 | jsonMinifyThreshold | dedupeResults |
| --- | --- | --- | --- | ---: | --- |
| `light` | 5000 / 1200 / 400 | 8000 / 1800 / 600 | 16000 / 4000 / 1200 | 4000 | `false` |
| `standard` | 1800 / 480 / 170 | 3000 / 800 / 280 | 6000 / 2000 / 700 | 1500 | `true` |
| `aggressive` | 900 / 240 / 90 | 1500 / 420 / 150 | 3000 / 1000 / 350 | 800 | `true` |

- **按会话暂停**：看板上的暂停按钮（或 `POST /token-saver/control`，`{ "action": "pause", "sessionId": "...", "paused": true }`）会停止本会话后续压缩并释放本会话的工具组隐藏；不影响其他会话。恢复后两者都会回来。
- **自定义规则**：`config.rules` 是 `{ mode: "never" | "always", target: "tool" | "text" | "regex", value: "..." }` 数组。命中 `never` 的工具结果保持原样，即使预设本来会压缩；命中 `always` 的内容无视长度阈值强制压缩。两者同时命中时 `never` 优先；无效正则会忽略；最多 50 条、每条 200 字符。错误结果和 `token_saver` 自身的结果始终受保护。
- **看板**：顶栏支持档位切换与暂停；请求明细支持翻页；底部新增 7 日每日账单、示例价格换算（只保存在浏览器）、浪费来源榜、原文取回/搜索统计、真实用量校准、会话时间线、可调预算护栏和规则编辑器。新增文案全部中英双语。
- **控制接口**：同源、需认证的 `POST /token-saver/control` 接受 `{ "action": "preset", "preset": "auto" }`、`{ "action": "pause", "sessionId": "...", "paused": true }`、`{ "action": "rules", "rules": [...] }`、`{ "action": "tuning", "maxShrinkPercent": 65, "reserveRecentTurns": 1 }` 和 `{ "action": "toggle", "key": "compactResults", "value": false }`。不新开端口，设置写入本机同一份统计文件。

## 配置

配置写在 DSH 中该插件的 `config` 对象里。默认值由 bundle 的 patch 声明，宿主激活时统一规整：数字向下取整，必须是有限的正常数；未知键忽略。

| 键 | 默认值 | 作用 |
| --- | ---: | --- |
| `enabled` | `true` | 总开关，控制后续压缩、工具限制与请求记录。设为 `false` 会停止继续优化并释放限制。 |
| `preset` | `"auto"` | 省 Token 预设：`auto` / `light` / `standard` / `aggressive`。自动档按上下文与任务精度为每个会话选档；配置里单独写的阈值会覆盖预设值。 |
| `maxShrinkPercent` | `65` | 单次请求最多压缩百分比，范围 10–95%。先保住最近 `reserveRecentTurns` 个用户轮，再在预算内从旧到新压缩。 |
| `reserveRecentTurns` | `1` | 保持逐字节原样的最新真实用户轮数量，范围 0–5。 |
| `rules` | `[]` | 最多 50 条 never/always 规则，可按工具名、纯文本或正则匹配；`never` 优先于 `always`，详见上文规则说明。 |
| `neverHideTools` | `[]` | 永不折叠名单：最多 30 个工具名或 `*` 通配符（如 `qq_*`、`mcp__github__*`），不区分大小写。命中的工具不受「按需展示」影响、始终留给模型；也可在看板「自定义规则」卡片里增删。QQ / snowluma 工具已内置保护，无需填写。 |
| `hideToolGroups` | `true` | 用 agent 作用域限制收起已识别的可选组。`false` 时工具全可见，`load`/`unload` 会提示隐藏功能已关闭。 |
| `compactResults` | `true` | 对工具结果做整理、JSON 压紧和头尾压缩。`false` 时所有结果都不做规范化、JSON 压紧或头尾压缩；非重复项逐字节保留，去重只比较未改动的原始字符串。 |
| `dedupeResults` | `true` | 折叠够旧的完全相同结果，与 `compactResults` 独立；关闭压缩后，只能匹配未改动的原始文本。 |
| `groupMcpServers` | `true` | 把未匹配预置组、但名字符合 `mcp__<server>__<tool>` 的工具纳入动态组 `mcp:<server>`，加载前隐藏。`false` 时保持可见。 |
| `oldThreshold` / `oldHead` / `oldTail` | `1800` / `480` / `170` | 旧轮阈值与保留头尾字符数；阈值规整下限 500。 |
| `recentThreshold` / `recentHead` / `recentTail` | `3000` / `800` / `280` | 上一轮档；阈值下限 600。 |
| `currentThreshold` / `currentHead` / `currentTail` | `6000` / `2000` / `700` | 当前轮档；阈值下限 1000。 |
| `jsonMinifyThreshold` | `1500` | 文本达到多少字符才在压缩时尝试 JSON 压紧。 |
| `maxRecallChars` | `3000` | 单次 recall 最多返回字符数，限制在 200–3500。 |

示例——模型很少翻旧细节时，可以用更紧的预算：

```json
{
  "oldThreshold": 1200,
  "recentThreshold": 2200,
  "currentThreshold": 4000
}
```

保守用法是调大阈值，或设 `compactResults: false` / `dedupeResults: false`；这两个开关互相独立。

**已退役的 v1 键：** `compactArgs`、`stripIdleReasoning`、`autoActivate`、`argsMinChars`、`argsHead`、`argsTail` 只为旧配置和旧数据兼容而保留，在 v2 **不会**开启参数压缩、reasoning 裁剪或自动激活，别把它们当功能开关。

### 兼容与安全边界

- **只改已保存的工具结果，而且只走 DSH 官方 API。** `agent/pre-step` 读取派生出的可见表面，随后追加官方 `compaction/prune` 和带 `surfaceOp: replace` 的 `tool/result`。插件不直接改活着的 DSH 消息对象、系统提示词、用户消息、助手文本、reasoning 或工具调用。
- **追加式真相不动。** DSH 会话日志仍保留原始事件，替换只在可见表面遮住旧事件，不抹历史；这也是重启后日志还在就能重建原文的原因。
- **v2 对模型厂商中立。** 不再改参数和 reasoning，就不需要 DeepSeek 专属分支或签名回放特判。`llm/stream` 只观察；工具结果压缩适用于你在 DSH 配的任意模型厂商。
- **错误和自己绝不动。** `isError: true` 的结果、`token_saver` 调用/结果永不压缩或去重。替换某个文本块时，同一消息里的非文本块原样保留。
- **不会撤销已经贴到表面上的替换。** 禁用插件或 `enabled: false` 会停止后续优化与记账、释放工具限制，但此前已追加的替换仍属于该会话的可见表面；原始内容仍在日志里。
- **统计是估算，不是账单。** Token 按 **4 字符 ≈ 1 Token** 粗估，各汇总项分别四舍五入。请求观察统计最终 `llm/stream` options 里的可见字符，加上被隐藏的已知工具 schema 的反事实估算；不同厂商分词不同，实际用量以账单或服务商返回为准。`llm/stream` 从不替换请求体。
- **可信记账。** 只有本插件成功安装、或从原会话日志恢复的 ref 才进入内存账本；账本只含 ref、类型、长度等元数据，不含对话，并随统计持久化，所以重启后有效标记仍可被计数。未知或伪造标记不计入；账本之前留下的旧开发版标记不追溯，只可能少计，不会虚增。

## 隐私一分钟版

| 数据 | 去向 |
| --- | --- |
| 可见工具结果、压缩候选、recall 原文 | 只在进程内存。原始工具结果本来就在 DSH 自己的追加式会话日志里，本插件不删除它。 |
| 统计文件 | `$DSH_HOME/token-saver-stats.json`；默认 Linux/macOS 为 `~/.dsh/token-saver-stats.json`，Windows 为 `%USERPROFILE%\.dsh\token-saver-stats.json`。 |
| 统计字段 | 计数、时间、会话 id、模型/厂商标签、从一条真实用户消息截出的最多 40 字符短标题、已加载组、请求快照、ref 账本元数据。插件不主动把原始提示词、消息、工具 schema、参数或工具输出写进去。 |
| 看板语言 | 仅当前 DSH 源下的一项 `localStorage`：`dsh-token-saver-lang`。 |
| 网络 | 插件自己不联网。看板只访问自己的 DSH 源；正常模型请求仍由 DSH 发给所选服务商。 |

统计文件是明文 JSON，**不加密**，标题或标识符可能带敏感元数据。看板导出只是本机浏览器下载。要清空统计：停 DSH，只删统计文件（以及你想一并删掉的 `token-saver-stats.json.corrupt-*`、`.bak`、`.v1-bak` 备份），重启即可。删统计不会删 DSH 会话日志；那些要通过 DSH 自己管理。完整字段、保留上限、导出与删除命令见 [docs/PRIVACY.md](docs/PRIVACY.md)。

## 架构与文档

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — 组件/请求流图、Host 钩子与工具、表面替换、ref 与可信账本、统计 schema、HTTP 路由安全、Client slot 注册、失败回退和设计取舍。
- [docs/PRIVACY.md](docs/PRIVACY.md) — 具体存的字段、保留条数、导出/删除步骤、内存数据与能力限制。
- [docs/PLATFORMS.md](docs/PLATFORMS.md) — Windows、macOS、Linux 支持矩阵、各系统安装命令、测试证据，以及为什么一份包就够、不要按系统复制三套源码。
- [docs/RELEASE_CHECKLIST.md](docs/RELEASE_CHECKLIST.md) — 维护者从当前目录走到 GitHub 与 npm 的发布清单：元数据、验证和全新 profile 实测。
- [CHANGELOG.md](CHANGELOG.md) — 版本记录，包括 v1 测量口径更正和 v2 变更。
- [SECURITY.md](SECURITY.md) — 支持范围、私下报告漏洞。
- [CONTRIBUTING.md](CONTRIBUTING.md) — 本地开发流程、安全约束和评审要求。
- [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) — Contributor Covenant 2.1。

## 开发与测试

不用 `npm install`：运行时和测试都没有第三方依赖，只用 Node.js 20+ 自带的 `node:test`。

```sh
cd token-saver
npm test                 # node --test test.mjs test-client.mjs
npm run test:host        # 宿主：压缩、工具限制、ref、统计、持久化
npm run test:client      # 看板模块、i18n、格式化、导出辅助函数
npm run test:docs        # 文档相对链接与锚点
npm run test:all         # 宿主 + 客户端 + 文档
npm run check:pack       # npm pack --dry-run，查看实际打包清单
```

在最终冻结的代码上，本地 Windows 跑 `npm test`：宿主 16 组全部通过（Node 统计为 13 个 test），客户端 12 项全部通过。宿主测试在有 DSH 自带测试运行时的情况下驱动真实 `Session` 表面 API，并用隔离模拟补失败分支。CI workflow 配置为在 **Ubuntu、Windows、macOS** 上分别跑 **Node 20、22、24**，同时检查文档链接与锚点、执行 `npm pack --dry-run`，验证 tarball 清单包含必需的运行时、文档、locale 和社区文件，且不带测试、统计、日志或临时文件。CI 只做验证，`permissions: contents: read`，没有发布 workflow。

本地开发时用 DSH 按绝对路径安装这个目录。改完宿主代码后，按 DSH 的提示重载/重新启用插件或重启；改了客户端代码，要确认客户端 bundle 已重新加载。细节见 [CONTRIBUTING.md](CONTRIBUTING.md)。

## Roadmap（简短）

以下只是方向，不构成承诺；这里只描述已经交付的行为：

- 在单一短合成负载之外补充更多端到端场景，包括多个服务商和真实模型自主选择 recall；
- 扩充更多 DSH 宿主版本、工具 schema 形态与动态 MCP 工具的回归；
- 在不削弱本地优先与可逆性的前提下，改进摘要控制和看板洞察。

问题、想法欢迎提 issue；安全问题按 [SECURITY.md](SECURITY.md) 私下报告。

## 贡献

欢迎提交 bug、跨平台测试、文档、翻译和聚焦的 PR。动手前读 [CONTRIBUTING.md](CONTRIBUTING.md) 和 [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md)，跑相关测试；issue 和截图里请不要带原始对话、凭据或带用户名的绝对路径。

## License

[MIT](LICENSE) © 2026 dsh-token-saver contributors。
