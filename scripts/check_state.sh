#!/usr/bin/env bash
# check_state.sh — 元认知状态巡检（能当闸门用的版本）
#
# 起因（知薇 2026-11-29 评审 MC-05 / MC-11）：
#   旧版三处问题：① WORKSPACE 硬编码 /home/node/...，换平台即失效
#   ② grep 中文标题取第一条 → 抓到无关行（实测「最后更新:」后为空）
#   ③ 文件缺失打印 ❌ 但 exit 0 → 无法用于 CI
#   ④ 修复提示指向本仓不存在的路径
#
# v2.2.2 兼容两种实例格式（实测本 workspace 用的是「会话交接式」）：
#   A. 模板式   —— | **最后更新** | ... | / | **模型** | ... | / ## 待办承诺
#   B. 交接式   —— H1「本班刷新 2026-11-30 09:4x」/「> **最后更新** … · **模型** …」
#                  / ## 当前真正在等的
#   取不到就退到「文件头 20 行第一个日期」，并在输出里写明来源 —— 不静默猜。
#
# 判据（机械可核）：
#   文件不存在 / 取不到日期 → exit 1
#   有日期 → exit 0；缺模型段、缺待办段只 WARN（不算失败，但会点名）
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

# ---------- 日期：四条来源，按可靠性排序 ----------
UPDATED=""; SOURCE=""
# 1) 模板式表格行 | **最后更新** | 2026-12-01 15:5x |
UPDATED="$(grep -m1 -E '^\|[^|]*最后更新[^|]*\|' "$SELF_STATE" | grep -oE '[0-9]{4}-[0-9]{2}-[0-9]{2}' | head -1)"
[ -n "$UPDATED" ] && SOURCE="表格「最后更新」"
# 2) 交接式注记 | > **最后更新** 2026-12-01 15:5x · **模型** …
if [ -z "$UPDATED" ]; then
  UPDATED="$(grep -m1 -E '^>?[[:space:]]*\*\*最后更新\*\*|^>?[[:space:]]*上次更新' "$SELF_STATE" | grep -oE '[0-9]{4}-[0-9]{2}-[0-9]{2}' | head -1)"
  [ -n "$UPDATED" ] && SOURCE="注记「最后更新/上次更新」"
fi
# 3) H1「本班刷新 2026-11-30 09:4x」
if [ -z "$UPDATED" ]; then
  UPDATED="$(head -3 "$SELF_STATE" | grep -E '刷新|更新' | grep -oE '[0-9]{4}-[0-9]{2}-[0-9]{2}' | head -1)"
  [ -n "$UPDATED" ] && SOURCE="H1「本班刷新」"
fi
# 4) 兜底：文件头第一个日期
if [ -z "$UPDATED" ]; then
  UPDATED="$(head -20 "$SELF_STATE" | grep -oE '[0-9]{4}-[0-9]{2}-[0-9]{2}' | head -1)"
  [ -n "$UPDATED" ] && SOURCE="文件头首个日期（无显式字段）"
fi

if [ -z "$UPDATED" ]; then
  echo "❌ 无法解析日期：全文前 20 行没有 YYYY-MM-DD，也没有「最后更新」字段"
  echo "   格式不对等于没有记录 —— 请补一行：> **最后更新** YYYY-MM-DD HH:MM · **模型** <model>"
  exit 1
fi
echo "最后更新: $UPDATED（$SOURCE）"

# ---------- 模型 ----------
MODEL=""
# 1) 表格行 | **模型** | xxx |
MODEL="$(grep -m1 -E '^\|[^|]*模型[^|]*\|' "$SELF_STATE" | sed -E 's/^\|[^|]*\|//; s/\|.*$//; s/^[[:space:]]+//; s/[[:space:]]+$//')"
# 2) 注记 **模型** xxx / 模型：xxx
if [ -z "$MODEL" ]; then
  MODEL="$(grep -m1 -oE '(\*\*模型\*\*|模型[:：])[[:space:]]*[A-Za-z0-9._/-]+' "$SELF_STATE" | sed -E 's/^(\*\*模型\*\*|模型[:：])[[:space:]]*//' | head -1)"
fi
if [ -n "$MODEL" ]; then
  echo "当前模型: $MODEL"
else
  echo "⚠️  WARN: 未找到「模型」字段（表格行 / **模型** xxx / 模型：xxx）"
fi

# ---------- 待办（多种小标题别名） ----------
PENDING="$(awk '
  /^#+[[:space:]]*.*(待办承诺|待办|当前真正在等|进行中|未闭环|下一步|在等的)/ { inside = 1; next }
  inside && /^#+[[:space:]]/ { inside = 0 }
  inside && NF { print; n++ }
  n >= 6 { exit }
' "$SELF_STATE")"
if [ -n "$PENDING" ]; then
  echo "待办（前 6 行）:"
  printf '%s\n' "$PENDING" | sed 's/^/  /'
else
  echo "⚠️  WARN: 未找到待办段（标题含：待办承诺/待办/当前真正在等/进行中/未闭环/下一步）"
fi

echo "=== 检查完成 · exit 0 ==="
exit 0
