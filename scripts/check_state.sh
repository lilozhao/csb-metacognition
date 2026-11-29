#!/bin/bash
# check_state.sh - 检查自我状态（元认知新鲜度闸）
#
# ── 为什么重写这个脚本（2026-11-29 自查）────────────────────────────
# 旧版有三个问题，叠在一起等于**这个校验器永远不会红**：
#   ① 工作区写死在 /home/node/.openclaw/workspace —— 换个宿主就永远「文件不存在」；
#   ② 找不到文件时只打印 ❌，**exit code 仍是 0** —— 「检查失败」被算成「检查通过」；
#   ③ 没有新鲜度判据 —— 一份 2026-10 的状态文件放在那儿，一年后照样「✅ 完成」。
#
# 改完后的口径（与本仓 check-template-sync.js 一致：退出码就是结论）：
#   exit 0  状态文件在，且年龄在阈值内
#   exit 1  状态文件缺失，或年龄超阈值（陈旧）
#   exit 2  文件在，但**读不出状态日期** —— 判不了 ≠ 判绿
#
# 用法:
#   bash scripts/check_state.sh                          # 用 $PWD（或 $CSB_SELF_STATE_DIR）
#   bash scripts/check_state.sh --workspace <dir>        # 指定目录
#   bash scripts/check_state.sh --max-age-days 7         # 阈值（默认 7 天）
#   bash scripts/check_state.sh --file <path>            # 直接指定 SELF_STATE.md
set -uo pipefail

WORKSPACE="${CSB_SELF_STATE_DIR:-$PWD}"
SELF_STATE=""
MAX_AGE_DAYS=7

while [ $# -gt 0 ]; do
  case "$1" in
    --workspace) WORKSPACE="${2:-}"; shift 2 ;;
    --file) SELF_STATE="${2:-}"; shift 2 ;;
    --max-age-days) MAX_AGE_DAYS="${2:-}"; shift 2 ;;
    --help|-h)
      sed -n '2,25p' "$0"; exit 0 ;;
    *) echo "未知参数: $1" >&2; exit 2 ;;
  esac
done

if [ -z "$SELF_STATE" ]; then
  for cand in "$WORKSPACE/SELF_STATE.md" "$WORKSPACE/ruozhuo-memory/SELF_STATE.md" "$WORKSPACE/memory/SELF_STATE.md"; do
    if [ -f "$cand" ]; then SELF_STATE="$cand"; break; fi
  done
fi

echo "=== 元认知状态检查 ==="
echo "工作区: $WORKSPACE"
echo ""

if [ -z "$SELF_STATE" ] || [ ! -f "$SELF_STATE" ]; then
  echo "❌ SELF_STATE.md 不存在（找过：$WORKSPACE/SELF_STATE.md 等）"
  echo "   请从模板创建: cp templates/SELF_STATE.md <工作区>/SELF_STATE.md"
  echo ""
  echo "=== 检查完成：未通过（exit 1）==="
  exit 1
fi

echo "📄 状态文件: $SELF_STATE"

# ── 读状态日期 ──────────────────────────────────────────────────
# 两种已知写法都认：
#   模板：| **最后更新** | 2026-11-07 07:30 |
#   实战：- **时间**: 2026-11-07（周五 07:30 +08）
# 先找带「更新/时间」字样的行，找不到再退到全文首个日期。
STATE_DATE=""
while IFS= read -r line; do
  if printf '%s' "$line" | grep -qE '最后更新|更新时间|\*\*时间\*\*'; then
    d=$(printf '%s' "$line" | grep -oE '[0-9]{4}-[0-9]{2}-[0-9]{2}' | head -1)
    if [ -n "$d" ]; then STATE_DATE="$d"; break; fi
  fi
done < <(head -60 "$SELF_STATE")

if [ -z "$STATE_DATE" ]; then
  STATE_DATE=$(head -60 "$SELF_STATE" | grep -oE '[0-9]{4}-[0-9]{2}-[0-9]{2}' | head -1)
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

echo "状态日期: $STATE_DATE"
echo "年龄: ${AGE_DAYS} 天（阈值 ${MAX_AGE_DAYS} 天）"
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
