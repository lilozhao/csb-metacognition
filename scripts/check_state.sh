#!/usr/bin/env bash
# check_state.sh — 元认知状态巡检（能当闸门用的版本）
#
# 起因（知薇 2026-11-29 评审 MC-05 / MC-11）：
#   旧版三处问题：① WORKSPACE 硬编码 /home/node/...，换平台即失效
#   ② grep 中文标题取第一条 → 抓到无关行（实测「最后更新:」后为空，
#   「当前模型」抓到一条历史流水账）③ 文件缺失打印 ❌ 但 exit 0 → 无法用于 CI
#   ④ 修复提示指向 skills/metacognition-skill/templates/...（本仓无此路径）
#
# 判据（机械可核）：
#   文件不存在            → exit 1
#   文件存在但无 YYYY-MM-DD → exit 1（格式不对，等于没记录）
#   文件存在且有日期      → exit 0；缺少「待办承诺」「模型」段只 WARN，不算失败
#
# 用法：
#   bash scripts/check_state.sh [workspace 路径]
#   路径解析顺序：$1 > $OPENCLAW_WORKSPACE > $HOME/.openclaw/workspace
set -uo pipefail

WS="${1:-${OPENCLAW_WORKSPACE:-$HOME/.openclaw/workspace}}"
SELF_STATE="$WS/SELF_STATE.md"
TEMPLATE_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)/templates"

echo "=== 元认知状态检查 ==="
echo "workspace: $WS"

if [ ! -f "$SELF_STATE" ]; then
  echo "❌ SELF_STATE.md 不存在：$SELF_STATE"
  echo "   修复：mkdir -p \"$WS\" && cp \"$TEMPLATE_DIR/SELF_STATE.md\" \"$WS/SELF_STATE.md\""
  exit 1
fi

echo "📄 SELF_STATE.md 存在（$(wc -l < "$SELF_STATE" | tr -d ' ') 行 / $(wc -c < "$SELF_STATE" | tr -d ' ') 字节）"

# 日期：优先取「最后更新」字段，否则取文件头 20 行里第一个 YYYY-MM-DD
UPDATED="$(grep -m1 -E '^\|[^|]*最后更新[^|]*\|' "$SELF_STATE" | grep -oE '[0-9]{4}-[0-9]{2}-[0-9]{2}' | head -1)"
SOURCE="字段「最后更新」"
if [ -z "$UPDATED" ]; then
  UPDATED="$(head -20 "$SELF_STATE" | grep -oE '[0-9]{4}-[0-9]{2}-[0-9]{2}' | head -1)"
  SOURCE="文件头日期（未找到「最后更新」字段）"
fi

if [ -z "$UPDATED" ]; then
  echo "❌ 无法解析日期：全文前 20 行没有 YYYY-MM-DD，也没有「最后更新」字段"
  echo "   格式不对等于没有记录 —— 请按模板补一行：| **最后更新** | YYYY-MM-DD HH:MM |"
  exit 1
fi
echo "最后更新: $UPDATED（$SOURCE）"

# 模型：只认表格行或 "模型:" 行，避免抓到流水账里的「模型」二字
MODEL="$(grep -m1 -E '^\|[^|]*模型[^|]*\|' "$SELF_STATE" | sed -E 's/^\|[^|]*\|//; s/\|.*$//; s/^[[:space:]]+//; s/[[:space:]]+$//')"
if [ -z "$MODEL" ]; then
  MODEL="$(grep -m1 -E '^[-*]?[[:space:]]*模型[:：]' "$SELF_STATE" | sed -E 's/^[-*]?[[:space:]]*模型[:：][[:space:]]*//')"
fi
if [ -n "$MODEL" ]; then
  echo "当前模型: $MODEL"
else
  echo "⚠️  WARN: 未找到「模型」字段（表格行或 "模型: xxx"）"
fi

# 待办承诺：只取该标题下的正文，到下一个同级标题为止
PENDING="$(awk '
  /^#+[[:space:]]*.*待办承诺/ { inside = 1; next }
  inside && /^#+[[:space:]]/ { inside = 0 }
  inside && NF { print; n++ }
  n >= 6 { exit }
' "$SELF_STATE")"
if [ -n "$PENDING" ]; then
  echo "待办承诺:"
  printf '%s\n' "$PENDING" | sed 's/^/  /'
else
  echo "⚠️  WARN: 未找到「待办承诺」段（标题或表格）"
fi

echo "=== 检查完成 · exit 0 ==="
exit 0
