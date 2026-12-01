#!/usr/bin/env node
/**
 * check-reflection.js — 验「六问是不是真答过」（行为判据，不是文案判据）
 *
 * 起因（知薇 2026-11-29 评审 MC-04）：
 *   evomap-validate / check-template-sync 加起来只证明"文档里有这些字、模板里有这三问"。
 *   SKILL 写着「④⑤⑥ 三问必须落盘，空答=未通过」—— 这条最关键的判定，
 *   不在任何检查里。于是 13/13 PASS 的绿，对"机制是否存在"零信息。
 *
 * 本脚本补的就是这条：读**实例**（不是本仓）的落盘记录，看 ④改了什么 / ⑤证据 /
 * ⑥副作用 是不是非空、日期是不是新的。空答 / 占位符 / 缺项 / 过期 → exit 1。
 *
 * 用法：
 *   node scripts/check-reflection.js --instance ~/.openclaw/workspace [--days 7]
 *   默认 instance = 当前目录，days = 7
 *
 * 判据（机械可核）：
 *   1. 在 SELF_STATE.md / self-improving/corrections.md / self-improving/lessons.md
 *      里找到 ④⑤⑥ 三问成组的记录
 *   2. 三问答案去掉标签后，各 ≥10 个非空白字符，且不是 [占位符]
 *   3. 记录带 YYYY-MM-DD 日期，且距今 ≤ --days 天
 *   任一不满足 → exit 1（且该条记录不会被算作"最新可用"）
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

const instance = path.resolve(arg('instance', process.cwd()));
const days = parseInt(arg('days', '7'), 10) || 7;
const MIN_CHARS = 10;

const MARKERS = [
  { id: '④ 改了什么', ch: '④', label: /改了什么/ },
  { id: '⑤ 证据是什么', ch: '⑤', label: /证据/ },
  { id: '⑥ 副作用是什么', ch: '⑥', label: /副作用/ },
];
const FILES = ['SELF_STATE.md', 'self-improving/corrections.md', 'self-improving/lessons.md'];

console.log(`=== 元认知行为检查（六问落盘）===`);
console.log(`instance: ${instance}`);
console.log(`窗口: ${days} 天\n`);

const squash = (s) => s.replace(/\s/g, '');
const nonEmptyLen = (s) => squash(s).length;
const isPlaceholder = (s) => /^\[[^\]]*\]$/.test(squash(s));
const isLabelOnly = (text) => {
  const t = squash(text).replace(/[？?：:。.,，]/g, '');
  return /^(我)?(改了什么|做了什么|证据是什么|证据|副作用是什么|副作用)$/.test(t);
};

/** 从一行里剥出答案：去掉 bullet / 标记 / 问句标签，返回剩余部分 */
function stripLabel(line) {
  let s = line.replace(/^\s*(?:[-*>]\s*)?(?:\d+\.\s*)?/, '');
  s = s.replace(/[④⑤⑥]\s*/, '');
  s = s.replace(/\*\*/g, '');
  s = s.replace(/🔴?\s*落盘必答/g, '');
  // 「我改了什么？答案」/「改了什么：答案」→ 取第一个问号/冒号之后
  const m = s.match(/^[^？?：:]{0,24}[？?：:]\s*(.*)$/);
  if (m) return m[1].trim();
  // 「④ 我改了什么」后面没有标点：整句都算标签
  if (/^(我)?(改了什么|做了什么|证据是什么|副作用是什么)\s*$/.test(s.trim())) return '';
  return s.trim();
}

function scanFile(rel) {
  const full = path.join(instance, rel);
  if (!fs.existsSync(full)) return { rel, exists: false, records: [] };
  const lines = fs.readFileSync(full, 'utf8').replace(/\r\n/g, '\n').split('\n');
  const records = [];
  let cur = null;

  const flush = () => { if (cur) records.push(cur); cur = null; };

  lines.forEach((line, idx) => {
    const marker = MARKERS.find((m) => line.includes(m.ch));

    if (marker) {
      if (marker.ch === '④') { flush(); cur = { answers: {}, line: idx }; }
      if (cur) cur.answers[marker.id] = stripLabel(line);
      return;
    }

    if (/^#{1,2}[ \t]/.test(line)) return; // 标题不打断成组记录
    if (cur) {
      const key = Object.keys(cur.answers).pop();
      if (key && line.trim()) {
        // 累积到当前问题（模板里答案是另起一行写的）
        cur.answers[key] = (cur.answers[key] ? cur.answers[key] + ' ' : '') + line.trim().replace(/^[>\-*]+\s*/, '');
      }
    }
  });
  flush();

  const complete = [];
  records.forEach((r) => {
    if (MARKERS.some((m) => !(m.id in r.answers))) return;
    const context = lines.slice(Math.max(0, r.line - 3), r.line + 1).join(' ');
    const dates = (context + ' ' + Object.values(r.answers).join(' ')).match(/\d{4}-\d{2}-\d{2}/g);
    complete.push({ answers: r.answers, date: dates ? dates[dates.length - 1] : null });
  });
  return { rel, exists: true, records: complete };
}

const results = FILES.map(scanFile);
if (!results.some((r) => r.exists)) {
  console.error('❌ 三个候选文件一个都不存在：' + FILES.join(' / '));
  console.error('   → 这不是"通过"，是"没东西可验"。');
  process.exit(1);
}

const all = [];
results.forEach((r) => {
  if (!r.exists) { console.log(`·  ${r.rel} 不存在，跳过`); return; }
  console.log(`📄 ${r.rel}: 完整 ④⑤⑥ 记录 ${r.records.length} 组`);
  r.records.forEach((rec) => all.push({ ...rec, rel: r.rel }));
});

if (!all.length) {
  console.error('\n❌ 没有任何一组完整的 ④⑤⑥ 落盘记录。');
  console.error('   规范说「空答 = 未通过」—— 现在连题都没答。');
  console.error('   修法：在 SELF_STATE.md 或 self-improving/corrections.md 里按模板补一次自问，');
  console.error('   每问写清对象/读数/回滚点，并在记录上方写日期 YYYY-MM-DD。');
  process.exit(1);
}

const today = new Date();
const problems = [];
let latest = null;

all.forEach((rec) => {
  const bad = [];
  MARKERS.forEach((m) => {
    const a = (rec.answers[m.id] || '').trim();
    if (!a) bad.push(`${m.id} 空答`);
    else if (isPlaceholder(a)) bad.push(`${m.id} 仍是占位符 ${a}`);
    else if (isLabelOnly(a)) bad.push(`${m.id} 只有问句、没有答案`);
    else if (nonEmptyLen(a) < MIN_CHARS) bad.push(`${m.id} 只有 ${nonEmptyLen(a)} 字（要求 ≥${MIN_CHARS}）`);
  });

  let age = null;
  if (!rec.date) bad.push('缺日期（无法判断新旧）');
  else {
    const d = new Date(rec.date + 'T00:00:00');
    age = Number.isNaN(d.getTime()) ? NaN : Math.floor((today - d) / 86400000);
    if (Number.isNaN(age)) bad.push(`日期无法解析：${rec.date}`);
    else if (age > days) bad.push(`已过期 ${age} 天（窗口 ${days} 天）`);
  }

  const tag = `${rec.rel} · ${rec.date || '无日期'}`;
  if (bad.length) problems.push(`${tag}：${bad.join('；')}`);
  else if (!latest || rec.date > latest) latest = rec.date;
});

if (latest) {
  console.log(`\n✅ 通过：存在 ${days} 天内三问俱答的落盘记录（最新 ${latest}）`);
  if (problems.length) {
    console.log(`（另有 ${problems.length} 组不合格，未被计为通过：`);
    problems.slice(0, 3).forEach((p) => console.log('   - ' + p));
    if (problems.length > 3) console.log(`   … 其余 ${problems.length - 3} 组略`);
    console.log('）');
  }
  process.exit(0);
}

console.error('\n❌ 未通过 —— 没有一组记录同时满足「三问俱答 + 未过期」：');
problems.forEach((p) => console.error('   - ' + p));
console.error('\n这条检查存在的意义：让「答了没有」变成会报红的事，而不只是模板里的一句话。');
process.exit(1);
