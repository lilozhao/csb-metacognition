# Changelog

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
