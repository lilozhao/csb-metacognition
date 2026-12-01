#!/usr/bin/env bash
# selftest.sh — 为三个校验器留下"能红的反例"
#
# 为什么要有它（知薇 2026-11-29 评审 MC-04 / MC-08）：
#   之前 13 条断言全是 includes + existsSync，绿不证明任何机制存在。
#   新增的判据如果没人跑反例，下一个人改动时同样无法判断它是否还有效。
#   本脚本只做一件事：每个判据都给一个"必须红"的输入，和一个"必须绿"的输入。
#
# 跑法：bash scripts/selftest.sh     （exit 0 = 全部符合预期）
set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$HERE/.." && pwd)"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
TODAY="$(date +%F)"
[ -n "${TODAY:-}" ] || TODAY="2026-12-01"

pass=0; fail=0
expect() { # expect <期望退出码> <说明> <命令...>
  local want="$1" msg="$2"; shift 2
  "$@" >/dev/null 2>&1
  local got=$?
  if [ "$got" -eq "$want" ]; then
    printf '✅ %s（exit %s）\n' "$msg" "$got"; pass=$((pass+1))
  else
    printf '❌ %s —— 期望 exit %s，实际 %s\n' "$msg" "$want" "$got"; fail=$((fail+1))
  fi
}

# ---------- check-frontmatter ----------
expect 0 "本仓 SKILL.md 合法" node "$HERE/check-frontmatter.js"
mkdir -p "$TMP/fm-bad"
printf -- '---\nname: x\ndescription: '"'"'未闭合的引号'"'"'compatibility: OpenClaw\n---\n# x\n' > "$TMP/fm-bad/SKILL.md"
expect 1 "引号未闭合 → 红" node "$HERE/check-frontmatter.js" "$TMP/fm-bad/SKILL.md"

# ---------- check_state ----------
expect 1 "SELF_STATE 缺失 → 红" bash "$HERE/check_state.sh" "$TMP/nope"
mkdir -p "$TMP/state-nodate"; printf '# 状态\n随便写点什么\n' > "$TMP/state-nodate/SELF_STATE.md"
expect 2 "文件在但读不出日期 → exit 2（判不了≠判绿）" bash "$HERE/check_state.sh" "$TMP/state-nodate"

mkdir -p "$TMP/state-tpl"; cp "$ROOT/templates/SELF_STATE.md" "$TMP/state-tpl/SELF_STATE.md"
sed -i.bak "s/\[日期时间\]/$TODAY 10:00/; s/\[当前使用的模型\]/test\/model/" "$TMP/state-tpl/SELF_STATE.md"
expect 0 "模板式实例 → 绿" bash "$HERE/check_state.sh" "$TMP/state-tpl"

mkdir -p "$TMP/state-handoff"
printf '# 会话交接 · SELF_STATE（本班刷新 %s 09:4x）\n\n## 当前真正在等的\n\n1. 某件事\n' "$TODAY" > "$TMP/state-handoff/SELF_STATE.md"
expect 0 "交接式实例（无元数据行）→ 绿" bash "$HERE/check_state.sh" "$TMP/state-handoff"

# ---------- check-reflection ----------
mkdir -p "$TMP/refl-tpl"; cp "$ROOT/templates/SELF_STATE.md" "$TMP/refl-tpl/SELF_STATE.md"
expect 1 "照抄模板（占位符）→ 红" node "$HERE/check-reflection.js" --instance "$TMP/refl-tpl"

mkdir -p "$TMP/refl-stale"
printf '# S\n\n## 2026-01-01 旧记录\n- ④ 改了什么：改了某个脚本的路径解析逻辑\n- ⑤ 证据：实跑通过并留了读数与回滚点\n- ⑥ 副作用：无，可回滚到上一提交\n' > "$TMP/refl-stale/SELF_STATE.md"
expect 1 "记录过期 → 红" node "$HERE/check-reflection.js" --instance "$TMP/refl-stale" --days 7

mkdir -p "$TMP/refl-marker"
printf '# S\n\n## %s 标记式\n- ④ 改了什么：改了 scripts/check_state.sh 第 4 行路径参数化\n- ⑤ 证据：实跑 exit 0，缺失分支 exit 1\n- ⑥ 副作用：旧调用方需改，回滚点 git revert\n' "$TODAY" > "$TMP/refl-marker/SELF_STATE.md"
expect 0 "标记式完整记录 → 绿" node "$HERE/check-reflection.js" --instance "$TMP/refl-marker"

mkdir -p "$TMP/refl-alias/self-improving"
printf '# S\n\n## %s 15:4x · 别名式\n\n- **修法**：把路径从硬编码改成参数化并补上退出码语义\n- **diff 证据**：`scripts/check_state.sh:4` + commit abc1234，实跑两个分支\n- **附带教训**：硬编码路径在换平台时不会报错，只会静默读错文件\n' "$TODAY" > "$TMP/refl-alias/self-improving/corrections.md"
expect 0 "别名式完整记录 → 绿" node "$HERE/check-reflection.js" --instance "$TMP/refl-alias"

mkdir -p "$TMP/refl-mixed/self-improving"
printf '# S\n\n## %s 混合式\n\n- **修法**：把三处硬编码统一改成从环境变量读取\n- ⑤ 证据：实跑三个分支，输出贴在第 3 段注释里\n- **副作用**：若环境变量缺失会直接退出，需要调用方补默认值\n' "$TODAY" > "$TMP/refl-mixed/self-improving/corrections.md"
expect 0 "标记式与别名式混用 → 绿" node "$HERE/check-reflection.js" --instance "$TMP/refl-mixed"

mkdir -p "$TMP/refl-partial"
printf '# S\n\n## %s 只有一半\n- ④ 改了什么：改了一处路径解析\n' "$TODAY" > "$TMP/refl-partial/SELF_STATE.md"
expect 1 "只有一问 → 红" node "$HERE/check-reflection.js" --instance "$TMP/refl-partial"


# ---------- lifecycle-suggest ----------
mkdir -p "$TMP/life/self-improving/domains" "$TMP/life/self-improving/archive"
printf '# memory\n' > "$TMP/life/self-improving/memory.md"
printf '# old\n' > "$TMP/life/self-improving/domains/old.md"
touch -d "100 days ago" "$TMP/life/self-improving/domains/old.md"
expect 1 "WARM 90 天未用 → 给建议（strict 下红）" node "$HERE/lifecycle-suggest.js" --instance "$TMP/life" --strict
expect 0 "WARM 90 天未用 → 默认只建议不红" node "$HERE/lifecycle-suggest.js" --instance "$TMP/life"
mkdir -p "$TMP/nolayer"
expect 1 "没有分层实体 → 红（不是"无需调整"）" node "$HERE/lifecycle-suggest.js" --instance "$TMP/nolayer"

# ---------- mc-level ----------
mkdir -p "$TMP/mc0"
expect 0 "无任何记录 → MC0 默认分支，不报错" node "$HERE/mc-level.js" --instance "$TMP/mc0"
if node "$HERE/mc-level.js" --instance "$TMP/mc0" | grep -q 'MC0'; then
  printf '✅ MC0 输出里写明层级（%s）\n' "MC0"; pass=$((pass+1))
else
  printf '❌ MC0 输出里没有层级\n'; fail=$((fail+1))
fi
mkdir -p "$TMP/mc1"
printf '# S\n\n## %s 15:00 · 一次改动\n- ④ 改了什么：改了 scripts/check_state.sh 的路径解析\n- ⑤ 证据：实跑两个分支并留读数\n- ⑥ 副作用：旧调用方需改，可回滚\n' "$TODAY" > "$TMP/mc1/SELF_STATE.md"
if node "$HERE/mc-level.js" --instance "$TMP/mc1" | grep -q 'MC1'; then
  printf '✅ 有完整记录 → 判 MC1\n'; pass=$((pass+1))
else
  printf '❌ 有完整记录却没判 MC1\n'; fail=$((fail+1))
fi

# ---------- sync-version ----------
mkdir -p "$TMP/ver/scripts"
cp "$ROOT/VERSION" "$ROOT/package.json" "$ROOT/SKILL.md" "$ROOT/README.md" "$TMP/ver/" 2>/dev/null
cp "$HERE/sync-version.js" "$TMP/ver/scripts/"
expect 0 "版本一致 → 绿" node "$TMP/ver/scripts/sync-version.js"
printf '9.9.9' > "$TMP/ver/VERSION"
expect 1 "VERSION 改了但别处没跟上 → 红" node "$TMP/ver/scripts/sync-version.js"
expect 0 "sync --write 之后复核 → 绿" bash -c "node '$TMP/ver/scripts/sync-version.js' --write >/dev/null && node '$TMP/ver/scripts/sync-version.js'"

# ---------- check-compliance ----------
expect 3 "找不到 compliance 仓 → exit 3（不算通过）" node "$HERE/check-compliance.js" --instance "$TMP" --compliance-repo "$TMP/nope"

# ---------- caliber-check ----------
CAL="$ROOT/scoring/caliber-v1.json"
SC="$ROOT/scoring/scores-2026-11-29.json"
expect 0 "评分记录合规 → 出双轨分" node "$HERE/caliber-check.js" --caliber "$CAL" --scores "$SC"

mkdir -p "$TMP/cal"
python3 - "$CAL" "$SC" "$TMP/cal" <<'PYEOF'
import json,sys
cal=json.load(open(sys.argv[1],encoding='utf-8'))
sc=json.load(open(sys.argv[2],encoding='utf-8'))
# 缺声明
a=dict(cal); a.pop('tiers')
json.dump(a,open(sys.argv[3]+'/no-tiers.json','w',encoding='utf-8'),ensure_ascii=False)
# 层集合不同
b=json.loads(json.dumps(sc))
b['layerSet']=b['layerSet']+['protocol']
b['scores']['protocol']={'score':5.5,'unit':'0-10','criterionVersion':'x'}
json.dump(b,open(sys.argv[3]+'/nine.json','w',encoding='utf-8'),ensure_ascii=False)
# 缺一层
c=json.loads(json.dumps(sc)); c['scores'].pop('aep')
json.dump(c,open(sys.argv[3]+'/missing.json','w',encoding='utf-8'),ensure_ascii=False)
# 量纲不符
d=json.loads(json.dumps(sc)); d['scores']['aep']={'score':96.2,'unit':'0-100','criterionVersion':'x'}
json.dump(d,open(sys.argv[3]+'/unit.json','w',encoding='utf-8'),ensure_ascii=False)
PYEOF

expect 1 "口径缺权重档 → 不算分" node "$HERE/caliber-check.js" --caliber "$TMP/cal/no-tiers.json" --scores "$SC"
expect 3 "评分记录缺一层 → 不算分" node "$HERE/caliber-check.js" --caliber "$CAL" --scores "$TMP/cal/missing.json"
expect 3 "量纲 0–100 混入 0–10 → 不算分" node "$HERE/caliber-check.js" --caliber "$CAL" --scores "$TMP/cal/unit.json"
expect 2 "层集合不同 → 拒绝比较" node "$HERE/caliber-check.js" --caliber "$CAL" --scores "$SC" --compare "$TMP/cal/nine.json"

echo
echo "结果：$pass 通过 · $fail 失败"
[ "$fail" -eq 0 ] || { echo "有断言未按预期——判据可能已失效，别急着当绿灯看。"; exit 1; }
