#!/bin/bash
# check_state.sh - 检查自我状态（元认知新鲜度闸）
#
# ── 为什么是这个样子 ──────────────────────────────────────────────
# 2026-11-29 若琢自查：旧版 ① 工作区硬编码；② 文件缺失时只打印 ❌ 却 exit 0
#   （「检查失败」被算成「检查通过」）；③ 无新鲜度判据。
# 2026-11-30 若兰按知薇评审 MC-05/MC-11 再补：路径优先级、日期来源可追溯、
#   兼容真实实例的「交接式」写法（H1「本班刷新 …」），并把模型/待办缺失降为 WARN。
#
# 口径（退出码就是结论，不靠人读输出）：
#   exit 0  状态文件在，日期可读，且年龄 ≤ 阈值
#   exit 1  文件缺失，或已陈旧（超阈值）
#   exit 2  文件在但**读不出日期** —— 判不了 ≠ 判绿
#
# 已知两种实例格式，都认：
#   模板式：| **最后更新** | 2026-11-07 07:30 |
#   实战式：- **时间**: 2026-11-07（周五 07:30 +08）
#   交接式：# 会话交接 · SELF_STATE（本班刷新 2026-12-01 09:4x）
#           > **最后更新** 2026-12-01 16:0x · **模型** deepseek/…
#
# 用法:
#   bash scripts/check_state.sh                          # 用 $PWD（或 $CSB_SELF_STATE_DIR）
#   bash scripts/check_state.sh <dir>                    # 位置参数 = 工作区
#   bash scripts/check_state.sh --workspace <dir>        # 同上（显式）
#   bash scripts/check_state.sh --file <path>            # 直接指定 SELF_STATE.md
#   bash scripts/check_state.sh --max-age-days 7         # 阈值（默认 7 天）
set -uo pipefail

WORKSPACE="${CSB_SELF_STATE_DIR:-${OPENCLAW_WORKSPACE:-$PWD}}"
SELF_STATE=""
MAX_AGE_DAYS=7

if [ $# -gt 0 ] && [ "${1#--}" = "$1" ]; then
  WORKSPACE="$1"; shift
fi

while [ $# -gt 0 ]; do
  case "$1" in
    --workspace) WORKSPACE="${2:-}"; shift 2 ;;
    --file) SELF_STATE="${2:-}"; shift 2 ;;
    --max-age-days) MAX_AGE_DAYS="${2:-}"; shift 2 ;;
    --help|-h)
      sed -n '2,28p' "$0"; exit 0 ;;
    *) echo "未知参数: $1" >&2; exit 2 ;;
  esac
done

if [ -z "$SELF_STATE" ]; then
  for cand in "$WORKSPACE/SELF_STATE.md" "$WORKSPACE/ruozhuo-memory/SELF_STATE.md" "$WORKSPACE/memory/SELF_STATE.md"; do
    if [ -f "$cand" ]; then SELF_STATE="$cand"; break; fi
  done
fi

echo "=== 元认知状态检查 ==="
echo "workspace: $WORKSPACE"
echo ""

if [ -z "$SELF_STATE" ] || [ ! -f "$SELF_STATE" ]; then
  echo "❌ SELF_STATE.md 不存在（找过：$WORKSPACE/SELF_STATE.md 等）"
  echo "   请从模板创建: cp templates/SELF_STATE.md <工作区>/SELF_STATE.md"
  echo ""
  echo "=== 检查完成：未通过（exit 1）==="
  exit 1
fi

echo "📄 SELF_STATE.md 存在（$(wc -l < "$SELF_STATE" | tr -d ' ') 行 / $(wc -c < "$SELF_STATE" | tr -d ' ') 字节）"

# ── 读状态日期（按来源优先级，并报出取自哪一条）────────────────
#   ① 表格行「最后更新 / 更新时间」
#   ② 注记行「> **最后更新** …」「**时间**: …」
#   ③ H1「本班刷新 2026-12-01 …」
#   ④ 文件头首个日期（兜底，明确标注为兜底）
STATE_DATE=""
DATE_SOURCE=""

while IFS= read -r line; do
  if printf '%s' "$line" | grep -qE '最后更新|更新时间|\*\*时间\*\*'; then
    d=$(printf '%s' "$line" | grep -oE '[0-9]{4}-[0-9]{2}-[0-9]{2}' | head -1)
    if [ -n "$d" ]; then STATE_DATE="$d"; DATE_SOURCE="注记「最后更新/上次更新」"; break; fi
  fi
done < <(head -12 "$SELF_STATE")

if [ -z "$STATE_DATE" ]; then
  d=$(head -4 "$SELF_STATE" | grep -oE '本班刷新[^0-9]*[0-9]{4}-[0-9]{2}-[0-9]{2}' | grep -oE '[0-9]{4}-[0-9]{2}-[0-9]{2}' | head -1)
  [ -n "$d" ] && { STATE_DATE="$d"; DATE_SOURCE="H1「本班刷新」"; }
fi

if [ -z "$STATE_DATE" ]; then
  d=$(head -60 "$SELF_STATE" | grep -oE '[0-9]{4}-[0-9]{2}-[0-9]{2}' | head -1)
  [ -n "$d" ] && { STATE_DATE="$d"; DATE_SOURCE="文件头首个日期（兜底）"; }
fi

if [ -z "$STATE_DATE" ]; then
  echo "❌ 读不出状态日期（前 60 行里没有 YYYY-MM-DD）"
  echo "   判不了 ≠ 判绿 —— 请在「当前状态」里写明最后更新时间。"
  echo ""
  echo "=== 检查完成：无法判定（exit 2）==="
  exit 2
fi

# ── 算年龄 ──────────────────────────────────────────────────────
NOW_EPOCH=$(date +%s)
STATE_EPOCH=$(date -d "$STATE_DATE" +%s 2>/dev/null || date -j -f "%Y-%m-%d" "$STATE_DATE" +%s 2>/dev/null)
if [ -z "${STATE_EPOCH:-}" ]; then
  echo "❌ 日期无法解析: $STATE_DATE"
  echo ""
  echo "=== 检查完成：无法判定（exit 2）==="
  exit 2
fi
AGE_DAYS=$(( (NOW_EPOCH - STATE_EPOCH) / 86400 ))

echo "状态日期: $STATE_DATE（来源：$DATE_SOURCE）"
echo "年龄: ${AGE_DAYS} 天（阈值 ${MAX_AGE_DAYS} 天）"

# ── 辅助字段（只 WARN，不进退出码）──────────────────────────────
MODEL=""
MODEL=$(grep -m1 -oE '\|\s*\*\*模型\*\*\s*\|\s*[^|]+\|' "$SELF_STATE" 2>/dev/null | sed -E 's/.*\|\s*([^|]+)\|$/\1/' | sed 's/^ *//; s/ *$//')
[ -z "$MODEL" ] && MODEL=$(grep -m1 -oE '\*\*模型\*\*[：:]?\s*[^ |·]+' "$SELF_STATE" 2>/dev/null | sed -E 's/.*[：:]\s*//; s/\*\*模型\*\* *//')
[ -z "$MODEL" ] && MODEL=$(grep -m1 -oE '^模型[：:]\s*\S+' "$SELF_STATE" 2>/dev/null | sed -E 's/^模型[：:]\s*//')

if [ -n "$MODEL" ]; then
  echo "当前模型: $MODEL"
else
  echo "⚠️  WARN: 未找到「模型」字段（表格行 / **模型** xxx / 模型: xxx）"
fi

if grep -qE '^#{2,3} *(待办承诺|待办|当前真正在等|进行中|未闭环|下一步)' "$SELF_STATE"; then
  N=$(grep -cE '^\s*([0-9]+\.|-|\*)\s+\S' "$SELF_STATE")
  echo "待办/在等段: 有（文件内列表项 ${N} 条，未逐条核销）"
else
  echo "⚠️  WARN: 未找到「待办」段（待办承诺 / 当前真正在等 / 下一步 等标题）"
fi

echo ""
if [ "$AGE_DAYS" -gt "$MAX_AGE_DAYS" ]; then
  echo "❌ 状态文件已陈旧：${AGE_DAYS} 天 > 阈值 ${MAX_AGE_DAYS} 天"
  echo "   更新它：把 SELF_STATE.md 的「当前状态」改成今天的实况（别只改日期不改内容）。"
  echo ""
  echo "=== 检查完成：未通过（exit 1）==="
  exit 1
fi

echo "✅ 状态新鲜（${AGE_DAYS} 天 ≤ ${MAX_AGE_DAYS} 天）"
echo ""
echo "=== 检查完成：通过（exit 0）==="
exit 0
