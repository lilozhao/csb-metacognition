## v2.4.1（2026-12-02）— A/B/C 收尾：MC-07（安装步骤写死本机路径）

知薇 11-29 报告 11 条 findings 的最后一条。此前 A 组（v2.2.1）修 MC-01/04/05/08/11，
B 组（v2.3.0）修 MC-02/03/06/09/10，唯独 MC-07 留着。

### 🐛 修
- `SKILL.md:92-96` 安装步骤此前是 `cp templates/SELF_STATE.md /home/node/.openclaw/workspace/`
  —— 对作者本机可用，对所有人不可用。改为 `WS="${OPENCLAW_WORKSPACE:-$HOME/.openclaw/workspace}"` + `"$WS"/`
- 并补一句口径：**这个仓唯一的产出方式就是「被照着做」**，写死路径等于对其他所有人失效

### 🔒 加判据（防止它再回来）
- `scripts/check-frontmatter.js` 新增绝对路径扫描：`/home/<user>/`、`/Users/<user>/` → exit 1 并报行号
- 为什么放在 frontmatter 检查里：**frontmatter 合法 ≠ 装得上**，路径写死同样让人装不上，同属「入口可用性」
- `test/test-validators.test.js` +5 例（16/16）：合法 / 引号未闭合 / 写死路径 / 变量占位正例 / **变异自检（拆掉新判据后用例必须红）**

### 🧪 自测
- `npm test` 全绿（16 validator + frontmatter + evomap 7 PASS/0 FAIL + template-sync + selftest 27）

# Changelog

## v2.4.0（2026-12-01）— C 组：把「均分」钉在口径上

回应知薇 11-29 报告末节观察 6（「八层」口径本身的问题：本仓 113 行 vs aep 22,862 行同列）。
原则：**均分是口径的产物，不声明口径就不算分**。

### ✨ 新增
- `docs/scoring-caliber.md`：口径 v1 —— 六条规则（声明三元组 / 量纲先归一 / 权重事前按影响面分档 / 双轨报分 / 层集合不同不可比 / 不做跨层横比）
- `scoring/caliber-v1.json`：机器可读口径源。层集合、四档权重（A3/B2/C1.5/D1）、归一规则、可比性规则。**改权重只改这一处**
- `scoring/scores-2026-11-29.json`：11-29 八层评审分数与 P0/P1 条数，逐条照录报告原文，用于复算
- `scripts/caliber-check.js`：验票器。声明不全 exit 1 · 层集合不同 exit 2 · 缺层/量纲不符 exit 3 · 合规则出**等权 + 加权双轨分**

### 📐 复算结果（同一份数据、同一口径）
- 等权均分 **4.95** —— 与报告原文一致，证明没有另算一套
- 承重加权分 **5.07** —— 报告未给的口径，供对照；两轨皆非"系统水平"

### ⚠️ 需签字
- `caliber-v1.json` 的 `status` 仍为 `draft-pending-signoff`，脚本会标 DRAFT 并拒绝其进对外结论
- 档位归属（a2a/security=A、memory/aep=B、charter/awakening=C、metacognition/compliance=D）是我的判断，待一澜确认

### 🧪 自测
- selftest 22 → **27 条**：新增合规出分、口径缺权重档、记录缺层、量纲 0–100 混入、层集合不同拒比较

## v2.3.0（2026-12-01）— B 组：把「宣称」逐个接上可执行物

回应知薇 2026-11-29 评审 B 组（MC-02 / MC-03 / MC-06 / MC-09 / MC-10）。
原则：**能接线的接线，接不上的改口**——不新增一条「文档里写了但没人跑」的宣称。

### ✨ 新增
- `scripts/lifecycle-suggest.js`（MC-02）：按 SKILL 的阈值（3 次/7 天 · 30 天 · 90 天 · 100 行 · 200 行）输出**升降级建议清单**。
  只读不改：不移动、不删除任何文件。使用次数读 `self-improving/usage.json`；没有则退化为 mtime 并**明确标注「不知道真实使用次数」**。
- `scripts/mc-level.js`（MC-09）：MC0–MC3 判定入口。**MC0 有明确默认分支**（无记录 = MC0，不是失败），输出同时给「依据」与「往下一层缺什么」。
- `scripts/check-compliance.js`（MC-03）：**真调用** csb-compliance-degree 的 analyzer-v3，不再只是文档里的「连接」。
  出口语义沿用上游：`0` 有样本 · `2` 无数据 · `3` 未安装 compliance —— 后两者都**不算通过**。
- `scripts/sync-version.js`（MC-06）：VERSION 是唯一源，`--write` 对齐 package.json / SKILL metadata / 文件结构注记。
- `LICENSE`（MC-10）：MIT 全文（此前 package.json 声明 MIT 但仓内无许可文本）。

### ✍️ 改口（诚实优先）
- SKILL 能力表「三层记忆**自动**升降级」→「**升降级建议**（脚本，不自动搬文件）」
- 「迎合度自检（连接 csb-compliance-degree）」→「**实调** analyzer-v3」，并写清三种出口语义
- 记忆分层节补口径：文档写到多具体，都不等于机制存在

### 🧪 自测
- `scripts/selftest.sh` 从 12 条扩到 **22 条**：新增 lifecycle（有建议/无分层实体）、mc-level（MC0 默认分支/MC1）、sync-version（不一致/--write 后复核）、check-compliance（未安装 exit 3）
- `npm test` 覆盖以上全部；新增 `npm run suggest:layers` / `level` / `check:compliance` / `version:check` / `version:sync`

## v2.2.2（2026-12-01）— 让判据认得住真实实例（双格式兼容）

v2.2.1 加了两条真判据，但一接上真实 workspace 就报红 —— 不是实例坏了，是判据只认模板写法。
本版把「格式兼容」和「内容合格」分开：格式放宽，标准不放宽。

### 🧩 兼容
- `scripts/check-reflection.js`：同一文件内可混用两种写法
  - 标记式 `④ 改了什么 / ⑤ 证据 / ⑥ 副作用`（模板、SELF_STATE）
  - 别名式 `修法 / 修正 / 硬性做法 → ④`、`diff 证据 / 补验 / 复跑 → ⑤`、`附带教训 / 同源教训 / 回滚 → ⑥`（corrections.md 历史格式）
  - 记录边界按「带日期的标题」切段；无日期标题的文件退回按 ④ 分组
  - 修掉一个误判：一条里同时出现多个题号时（如「⑥ …（0 条完整 ④⑤⑥ 记录）」）取**最先出现**的那个，不再一律算 ④
- `scripts/check_state.sh`：认两种实例格式
  - 日期四条来源：表格「最后更新」→ 注记「最后更新/上次更新」→ H1「本班刷新」→ 文件头首个日期（输出里写明来源）
  - 模型：表格行 / `**模型** xxx` / `模型：xxx`
  - 待办段别名：待办承诺 / 待办 / 当前真正在等 / 进行中 / 未闭环 / 下一步
  - 缺模型或待办只 WARN；取不到日期才 exit 1

### 🔧 不变的标准
- 三组各要一条 ≥10 字、非 `[占位符]`、非只有问句的答案；记录须带日期且在窗口内
- 存在性断言仍是 NOTE，不计入 PASS

### 🧪 新增
- `npm run test:instance` → 对当前实例跑行为闸

## v2.2.1（2026-12-01）— 把「条款」变成「会报红的判据」

回应知薇《csb-metacognition 详细评审报告》（2026-11-29）MC-01 / MC-04 / MC-05 / MC-08 / MC-11。

### 🐛 修复
- **MC-01（P0）frontmatter 非法 YAML**：`description` 单引号未闭合，`compatibility:` 被拼进同一行 → pyyaml `ParserError`，严格解析器下 Skill 装不上。现拆为独立一行，实测 `yaml.safe_load` 通过且 `compatibility` 成为独立键
- **MC-05 / MC-11 `check_state.sh`**：`WORKSPACE` 改为参数化（`$1` > `$OPENCLAW_WORKSPACE` > `$HOME/.openclaw/workspace`）；不再 `grep 中文标题 | head -1` 抓无关行，改为「表格行 / `模型:` 行」+ 标题到下一标题的区间解析；文件缺失或无法解析日期 → **exit 1**；修复提示改指本仓真实路径 `templates/`
- **MC-06 部分**：文件树里不存在的 `update_reflection.sh` 已删除；正文版本号 `v2.0` → `v2.2.1`

### ✨ 新增：两条真判据
- `scripts/check-frontmatter.js`（零依赖）：校验 frontmatter 语法形态（键行、引号闭合、键不粘连）+ 三处版本一致（VERSION / package.json / metadata.version）。坏即 exit 1
- `scripts/check-reflection.js`（行为判据，对**实例**跑）：扫 `SELF_STATE.md` / `corrections.md` / `lessons.md` 里的 ④⑤⑥ 记录，要求三问答案非空（≥10 字、非占位符、非只有问句）且日期在 `--days` 窗口内；不满足 exit 1

### 🔧 校验器口径修正（MC-04 / MC-09）
- `evomap-validate.js`：5 条 `existsSync` 断言降级为 **NOTE，不计入 PASS 数**（git clone 完恒真，等于用 ls 当验证）；文件真缺失时仍是 FAIL
- 补 **MC0 层级断言**（此前只断言 MC1/MC2/MC3，宣称四层却只校验三层）
- 输出改为 `N PASS · N NOTE · N FAIL`，并在结尾注明「NOTE 不证明机制存在，验行为请跑 check-reflection」

### 🧪 新增 CI 入口（MC-08）
- `npm test` = frontmatter + 结构 + 模板同步；`scripts = {}` 的历史结束

## v2.2.0（2026-10-21）— 6 问 + 双层映射（Harness² 对照 P1）

### ✨ 变更（SKILL.md 元认知自问）
- 5 问 → **6 问**：新增 ④ 我改了什么（对象+位置）⑤ 证据是什么（改前改后对照）⑥ 副作用是什么（连带影响+回滚点）
- **落盘判据（硬规则）**：4/5/6 三问必须有落盘答案（corrections.md / lessons.md / SELF_STATE，带时间戳+可 diff 位置）；只在对话里回答不算；**任一空答 = 本次自问未通过**
- 原第 4 问「我需要改进什么」被 4–6 取代（空泛问法是空答温床）；层级突破自问移入双层映射作附加问

### ✨ 新增：双层映射（MC0–MC3 × 任务级/优化级）
- 任务级（MC1–MC2 改任务内做法）：答案可只进任务日志
- 优化级（MC3 改方法本身）：三问必须全落盘（对应 EXPERIENCE 层语义），空答判定落在优化级

### 📝 来源
- Harness² 对照表 v2 §3 P1：「6 问中『我改了什么/证据/副作用』三问必须有落盘答案，空答 = 未通过」（`csb-aep/docs/harness2-csb-map-v2.md`）


## v2.1.0（2026-10-04）— 版本基建：VERSION + package.json 补齐

### ✨ 新增
- `VERSION`（2.1.0）+ `package.json`（2.1.0）：补本仓**版本基建**（此前无 package.json/VERSION）
- 与 `SKILL.md` metadata（2.1.0）+ 本 CHANGELOG 对齐

### 📝 说明
- 本次仅补版本载体，**未改任何运行逻辑**


## v2.1.0（2026-09-20）— 元认知层级改名 `L0–L3` → `MC0–MC3`

### 🔤 命名变更（破坏性最小化）
- 元认知层级统一改称 **`MC0–MC3`**（Metacognition）：MC0 无元认知 / MC1 标注内容 / MC2 标注模式 / MC3 标注学习方法
- **改名原因**：旧称 `L0–L3` 与「风险档位 / 信任层级 `L1–L3`」撞车；后者已为多实例鉴权链路（A2A 委托 `L2`/`L3`）沿用，改动波及面大 → **元认知让位**
- **旧称不抹掉**：文中首次出现处保留「MC0–MC3（旧称 L0–L3）」
- **验证器兼容**：`evomap-validate.js` 同时接受 `MC` / `L` 两种写法 → 已引用 `L0–L3` 的实例不会崩；13/13 通过
- 一并规避与 **CSB-Security 的 `M1–M4`**（安全里程碑）冲突 —— 此前设想过的 `M*` 编号不可用

### 📄 涉及文件
- 本仓：`README.md` · `SKILL.md` · `templates/SELF_STATE.md` · `evomap-validate.js`
- 关联同步：`carbon-silicon-bond-protocol`（`docs/csb-vocabulary-all-in-one.md` / `docs/元认知层级模型验证报告.md` / `philosophy/skills/csb-metacognition/SKILL.md`）

### 🧭 命名约定（隔离）
> `L1–L3` 专表「风险档位 / 信任层级」（鉴权链路），不再复用；元认知层级统一用 `MC0–MC3`。新增带编号的层级体系前，先查是否已有占用。

---

_本文件自 v2.1.0 起建立。v2.0（2026-08-28：层级模型 + 记忆分层 + 时间感知 + 迎合度自检）及更早版本见 git history。_
