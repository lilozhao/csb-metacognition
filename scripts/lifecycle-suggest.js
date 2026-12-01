#!/usr/bin/env node
/**
 * lifecycle-suggest.js — 把「3 次/7 天晋升、30 天降级、90 天归档」变成会说话的清单
 *
 * 起因（知薇 2026-11-29 评审 MC-02）：
 *   SKILL 写着「HOT/WARM/COLD 三层记忆**自动**升降级」，阈值明确（3 次/7 天、30 天、90 天），
 *   但 self-improving/ 下只有一份 README —— 没有实体、没有脚本、没有任何东西会去读 mtime。
 *   写在文档里的阈值等于没有阈值。评审给的修法不是"造一套自动搬家"，而是"先让它会说话"。
 *
 * 本脚本只做三件事：读、算、**建议**。不移动、不删除、不改任何文件。
 * 「自动」二字在 SKILL 里已改为「建议」—— 诚实优先于漂亮。
 *
 * 层级与阈值（与 SKILL.md「记忆分层」一致）：
 *   HOT  self-improving/memory.md           ≤100 行   · 30 天未用 → 建议降级 WARM
 *   WARM self-improving/projects|domains/   ≤200 行/文件 · 90 天未用 → 建议归档 COLD
 *   COLD self-improving/archive/            无上限
 *   晋升  某条 WARM 记忆 7 天内被用 ≥3 次 → 建议晋升 HOT
 *
 * 「用了几次」从哪来（按可靠性排序）：
 *   1. self-improving/usage.json —— {"relative/path": {"count": 3, "lastUsed": "2026-12-01"}}
 *      脚本自己**不写**这个文件；由调用方/心跳在真正引用某条记忆时累加（本脚本只读）
 *   2. 没有 usage.json 时退化为 mtime —— 输出里会明确标注「仅按 mtime 推断」，
 *      不假装知道使用次数
 *
 * 用法：
 *   node scripts/lifecycle-suggest.js --instance ~/.openclaw/workspace [--json] [--strict]
 *   默认 instance = 当前目录
 *   --strict：有建议时 exit 1（给 CI / 心跳用）；默认 exit 0（纯建议）
 */
'use strict';
const fs = require('fs');
const path = require('path');

function arg(name, fallback) {
  const i = process.argv.indexOf('--' + name);
  if (i === -1) return fallback;
  const v = process.argv[i + 1];
  return v && !v.startsWith('--') ? v : fallback;
}
const hasFlag = (n) => process.argv.includes('--' + n);

const instance = path.resolve(arg('instance', process.cwd()));
const asJson = hasFlag('json');
const strict = hasFlag('strict');

const LIMITS = { HOT_LINES: 100, WARM_LINES: 200, HOT_IDLE_DAYS: 30, WARM_IDLE_DAYS: 90, PROMOTE_USES: 3, PROMOTE_WINDOW_DAYS: 7 };
const DAY = 86400000;
const today = new Date();

const SI = path.join(instance, 'self-improving');
const HOT_FILES = ['self-improving/memory.md', 'MEMORY.md'].map((p) => path.join(instance, p)).filter(fs.existsSync);
const WARM_DIRS = ['self-improving/projects', 'self-improving/domains'].map((p) => path.join(instance, p)).filter(fs.existsSync);
const COLD_DIR = path.join(SI, 'archive');
const USAGE_FILE = path.join(SI, 'usage.json');

const countLines = (f) => {
  try { return fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n').split('\n').length; } catch { return 0; }
};
const daysSince = (ts) => Math.floor((today - new Date(ts)) / DAY);
const rel = (f) => path.relative(instance, f);

let usage = null;
let usageSource = 'mtime（无 usage.json，**不知道真实使用次数**）';
if (fs.existsSync(USAGE_FILE)) {
  try {
    usage = JSON.parse(fs.readFileSync(USAGE_FILE, 'utf8'));
    usageSource = 'usage.json（真实计数）';
  } catch (e) {
    usageSource = `usage.json 解析失败，退回 mtime（${e.message}）`;
  }
}

function usageOf(relPath) {
  if (!usage) return null;
  const u = usage[relPath];
  if (!u) return null;
  return { count: Number(u.count) || 0, lastUsed: u.lastUsed || null };
}

const suggestions = [];
const add = (o) => suggestions.push(o);

// ---------- WARM：晋升 / 归档 ----------
const warmFiles = [];
for (const dir of WARM_DIRS) {
  const walk = (d) => {
    for (const ent of fs.readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, ent.name);
      if (ent.isDirectory()) walk(full);
      else if (ent.name.endsWith('.md')) warmFiles.push(full);
    }
  };
  walk(dir);
}

for (const f of warmFiles) {
  const lines = countLines(f);
  const u = usageOf(rel(f));
  const mtimeDays = daysSince(fs.statSync(f).mtime);
  const lastUsedDays = u && u.lastUsed ? daysSince(u.lastUsed) : mtimeDays;

  if (u && u.count >= LIMITS.PROMOTE_USES && lastUsedDays <= LIMITS.PROMOTE_WINDOW_DAYS) {
    add({
      action: 'promote',
      file: rel(f),
      reason: `7 天内使用 ${u.count} 次（阈值 ≥${LIMITS.PROMOTE_USES}）`,
      target: 'HOT（self-improving/memory.md 或 MEMORY.md）',
      note: '先确认 HOT 不超 100 行，超了得先蒸馏再晋升',
    });
  } else if (!u && mtimeDays >= LIMITS.PROMOTE_USES && mtimeDays <= LIMITS.PROMOTE_WINDOW_DAYS) {
    add({
      action: 'review',
      file: rel(f),
      reason: `仅按 mtime：${mtimeDays} 天前改过，可能仍活跃`,
      target: '—（记录使用次数后才能判断晋升）',
      note: '建议在 self-improving/usage.json 里记 count/lastUsed，否则“3 次”永远无法判',
    });
  }

  if (lines > LIMITS.WARM_LINES) {
    add({ action: 'split', file: rel(f), reason: `${lines} 行 > WARM 上限 ${LIMITS.WARM_LINES}`, target: '拆到同目录子文件', note: '拆之前先看哪些段已过期' });
  }
  if (lastUsedDays >= LIMITS.WARM_IDLE_DAYS) {
    add({
      action: 'archive',
      file: rel(f),
      reason: `${lastUsedDays} 天未用（阈值 ≥${LIMITS.WARM_IDLE_DAYS}）${u ? '' : ' · 按 mtime 推断'}`,
      target: 'COLD（self-improving/archive/）',
      note: '归档是移动不是删除，保留原文',
    });
  }
}

// ---------- HOT：蒸馏 / 降级 ----------
for (const f of HOT_FILES) {
  const lines = countLines(f);
  const u = usageOf(rel(f));
  const mtimeDays = daysSince(fs.statSync(f).mtime);
  const lastUsedDays = u && u.lastUsed ? daysSince(u.lastUsed) : mtimeDays;

  if (lines > LIMITS.HOT_LINES) {
    add({
      action: 'distill',
      file: rel(f),
      reason: `${lines} 行 > HOT 上限 ${LIMITS.HOT_LINES}`,
      target: '下沉到 WARM / COLD，HOT 只留触发句',
      note: '蒸馏铁律：隐性关键词（反思/教训/纠正）不许随之丢失',
    });
  }
  if (lastUsedDays >= LIMITS.HOT_IDLE_DAYS) {
    add({
      action: 'demote',
      file: rel(f),
      reason: `${lastUsedDays} 天未用（阈值 ≥${LIMITS.HOT_IDLE_DAYS}）${u ? '' : ' · 按 mtime 推断'}`,
      target: 'WARM（self-improving/projects|domains/）',
      note: path.basename(f) === 'MEMORY.md'
        ? 'MEMORY.md 是注入文件，"未用"不等于该下线——需人判断'
        : '降级前确认没有别处引用它',
    });
  }
}

// ---------- 结论 ----------
const byAction = suggestions.reduce((m, s) => ((m[s.action] = (m[s.action] || 0) + 1), m), {});
const ARROW = { promote: '⬆️ 晋升', demote: '⬇️ 降级', archive: '📦 归档', distill: '🫧 蒸馏', split: '✂️ 拆分', review: '👀 复核' };

if (asJson) {
  console.log(JSON.stringify({
    ok: true, instance, usageSource, limits: LIMITS,
    layers: { hot: HOT_FILES.map(rel), warm: WARM_DIRS.map(rel), cold: fs.existsSync(COLD_DIR) ? rel(COLD_DIR) : null },
    counts: { hot: HOT_FILES.length, warm: warmFiles.length, byAction },
    suggestions,
  }, null, 2));
  process.exit(strict && suggestions.length ? 1 : 0);
}

console.log('=== 记忆分层 · 升降级建议 ===');
console.log(`instance: ${instance}`);
console.log(`计数来源: ${usageSource}`);
console.log(`层: HOT ${HOT_FILES.length} 个文件 · WARM ${warmFiles.length} 个文件 · COLD ${fs.existsSync(COLD_DIR) ? '存在' : '缺失'}`);

if (!HOT_FILES.length && !WARM_DIRS.length) {
  console.error('\n❌ 既没有 HOT 文件，也没有 WARM 目录 —— 这不是"无需调整"，是"分层没有实体"。');
  console.error('   修法：mkdir -p self-improving/{projects,domains,archive} && cp 模板 memory.md');
  process.exit(1);
}

if (!suggestions.length) {
  console.log('\n✅ 无建议：各层都在阈值内。');
  console.log('   （这只能说明"没有该动的"，不能说明"分层机制在跑"——它仍然只是建议器）');
  process.exit(0);
}

console.log(`\n${suggestions.length} 条建议：`);
suggestions.forEach((s, i) => {
  console.log(`\n${i + 1}. ${ARROW[s.action] || s.action}  ${s.file}`);
  console.log(`   理由: ${s.reason}`);
  console.log(`   去向: ${s.target}`);
  if (s.note) console.log(`   注意: ${s.note}`);
});
console.log('\n本脚本只给建议，不移动、不删除任何文件。');
process.exit(strict ? 1 : 0);
