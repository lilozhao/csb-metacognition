#!/usr/bin/env node
/**
 * check-reflection.js — 验「六问是不是真答过」（行为判据，不是文案判据）
 *
 * 起因（知薇 2026-11-29 评审 MC-04）：
 *   evomap-validate / check-template-sync 加起来只证明"文档里有这些字、模板里有这三问"。
 *   SKILL 写着「④⑤⑥ 三问必须落盘，空答=未通过」—— 这条最关键的判定，
 *   不在任何检查里。于是 13/13 PASS 的绿，对"机制是否存在"零信息。
 *
 * 兼容两种落盘格式（v2.2.2）：
 *   A. 标记式 —— 行内出现 ④ ⑤ ⑥（模板 / SELF_STATE 直接写题号）
 *   B. 别名式 —— 小节标题带日期，正文用「修法 / diff 证据 / 附带教训」这类标签
 *                （corrections.md 的历史格式；对应关系见 GROUPS.aliases）
 *   同一文件内可混用：切片按「带日期的标题」，组内两种写法都认。
 *
 * 用法：
 *   node scripts/check-reflection.js --instance ~/.openclaw/workspace [--days 7] [--verbose]
 *
 * 判据（机械可核）：
 *   ① 一条记录 = 一个带 YYYY-MM-DD 的段落（无日期标题的文件按 ④ 分组）
 *   ② 三组（④改了什么 / ⑤证据 / ⑥副作用）各要有一条实质答案：
 *      去空白 ≥10 字、不是 [占位符]、不是只有问句
 *   ③ 记录日期在 --days 天内
 *   至少一条记录满足 ②+③ → exit 0；否则 exit 1（并列出每条缺什么）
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
const hasFlag = (name) => process.argv.includes('--' + name);

const instance = path.resolve(arg('instance', process.cwd()));
const days = parseInt(arg('days', '7'), 10) || 7;
const verbose = hasFlag('verbose');
const MIN_CHARS = 10;

// 别名式允许历史写法，但语义必须对得上：
// ④ = 具体动作/改动对象；⑤ = 可复核的读数/commit/文件；⑥ = 连带影响与回滚
const GROUPS = [
  { id: '④ 改了什么', sym: '④', aliases: ['改了什么', '修法', '修正', '改动', '做法', '硬性做法', '已修正', '处置'] },
  { id: '⑤ 证据', sym: '⑤', aliases: ['diff 证据', '证据', '验证', '实测', '读数', '补验', '复跑', '复现'] },
  { id: '⑥ 副作用', sym: '⑥', aliases: ['副作用', '附带教训', '同源教训', '教训条', '回滚', '连带影响'] },
];
const FILES = ['SELF_STATE.md', 'self-improving/corrections.md', 'self-improving/lessons.md'];

const squash = (s) => s.replace(/\s/g, '');
const isPlaceholder = (s) => /^\[[^\]]*\]$/.test(squash(s));
const isLabelOnly = (s) =>
  /^(我)?(改了什么|做了什么|证据是什么|证据|副作用是什么|副作用)$/.test(
    squash(s).replace(/[？?：:。.,，]/g, '')
  );

/** 「**标签**：答案」→ { label, value } */
const LABEL_RE = /^\s*(?:[-*>]\s*)?(?:\d+\.\s*)?(?:\*\*)?([^：:]{1,16}?)(?:\*\*)?\s*[：:]\s*(.*)$/;
function parseLabelLine(line) {
  const m = line.match(LABEL_RE);
  if (!m) return null;
  const label = m[1].replace(/[🔴🆕📌✅❌⚠️]/g, '').trim();
  return { label, value: m[2].trim() };
}

function matchGroup(label) {
  const l = squash(label);
  for (const g of GROUPS) {
    if (l.includes(g.sym)) return g.id;
    for (const a of g.aliases) {
      // 标签要短，避免长句里偶然出现「证据」二字就被算作证据栏
      if (l.includes(squash(a)) && l.length <= squash(a).length + 4) return g.id;
    }
  }
  return null;
}

/** 从若干行里收集三组答案；两种写法都认 */
function collectGroups(lines) {
  const answers = {};
  const push = (id, v) => { (answers[id] = answers[id] || []).push(v); };

  lines.forEach((line) => {
    // A. 标记式：行内含 ④⑤⑥ —— 取**最先出现**的那个，
    //    否则「⑥ 副作用……（0 条完整 ④⑤⑥ 记录）」会被误判成 ④
    let g = null;
    let at = Infinity;
    for (const x of GROUPS) {
      const i = line.indexOf(x.sym);
      if (i !== -1 && i < at) { at = i; g = x; }
    }
    if (g) {
      const v = line
        .slice(line.indexOf(g.sym) + 1)
        .replace(/^\s*\**\s*/, '')
        .replace(/^[？?:：]\s*/, '')
        .replace(/🔴?\s*落盘必答/g, '')
        .trim();
      push(g.id, v);
      return;
    }
    // B. 别名式
    const parsed = parseLabelLine(line);
    if (!parsed) return;
    const gid = matchGroup(parsed.label);
    if (gid) push(gid, parsed.value);
  });
  return answers;
}

const DATE_HEAD_RE = /^#{1,3}\s+.*?(\d{4}-\d{2}-\d{2})/;

function scanFile(lines) {
  const heads = [];
  lines.forEach((l, i) => {
    const m = l.match(DATE_HEAD_RE);
    if (m) heads.push({ line: i, date: m[1] });
  });

  if (heads.length) {
    return heads.map((h, i) => {
      const end = i + 1 < heads.length ? heads[i + 1].line : lines.length;
      return { startLine: h.line, date: h.date, answers: collectGroups(lines.slice(h.line, end)) };
    });
  }

  // 无日期标题：按 ④ 分组（模板 / 单段式）
  const starts = [];
  lines.forEach((l, i) => { if (l.includes('④')) starts.push(i); });
  if (!starts.length) return [];
  return starts.map((s, i) => {
    const end = i + 1 < starts.length ? starts[i + 1] : lines.length;
    return { startLine: s, date: null, answers: collectGroups(lines.slice(s, end)) };
  });
}

function evaluate(entry, lines) {
  const ctx = lines.slice(Math.max(0, entry.startLine - 3), entry.startLine + 1).join(' ');
  const date = entry.date || (ctx.match(/\d{4}-\d{2}-\d{2}/) || [])[0] || null;
  const gaps = [];
  GROUPS.forEach((g) => {
    const ok = (entry.answers[g.id] || []).some((a) => {
      const t = (a || '').trim();
      return t && !isPlaceholder(t) && !isLabelOnly(t) && squash(t).length >= MIN_CHARS;
    });
    if (!ok) gaps.push(g.id);
  });
  return { date, gaps, filled: GROUPS.length - gaps.length };
}

console.log('=== 元认知行为检查（六问落盘）===');
console.log(`instance: ${instance}`);
console.log(`窗口: ${days} 天\n`);

const today = new Date();
let anyUsable = false;
let scanned = 0;
const problems = [];

for (const rel of FILES) {
  const full = path.join(instance, rel);
  if (!fs.existsSync(full)) { console.log(`·  ${rel} 不存在，跳过`); continue; }
  const lines = fs.readFileSync(full, 'utf8').replace(/\r\n/g, '\n').split('\n');
  const all = scanFile(lines).filter((e) => Object.keys(e.answers).length > 0);

  const marker = all.filter((e) => lines.slice(e.startLine).some((l) => l.includes('④')));
  const mode = marker.length === all.length && all.length ? '标记式' : all.length ? '混合（④⑤⑥ + 别名）' : '—';
  console.log(`📄 ${rel} — ${mode}，可判定记录 ${all.length} 条`);
  if (!all.length) {
    console.log('   （没有带日期或 ④ 的落盘记录 —— 这一段不算"通过"，算"没东西可验"）');
    continue;
  }

  all.forEach((e) => {
    const { date, gaps, filled } = evaluate(e, lines);
    scanned++;
    let age = null;
    if (date) {
      const d = new Date(date + 'T00:00:00');
      age = Number.isNaN(d.getTime()) ? NaN : Math.floor((today - d) / 86400000);
    }
    const stale = age !== null && !Number.isNaN(age) && age > days;
    const usable = gaps.length === 0 && date && !stale && !Number.isNaN(age);
    if (usable) anyUsable = true;

    const why = [
      gaps.length ? '缺 ' + gaps.join(' / ') : null,
      !date ? '缺日期' : null,
      stale ? `过期 ${age} 天` : null,
    ].filter(Boolean).join('；');
    const line = `   ${usable ? '✅' : '✗ '} ${date || '无日期'} · ${filled}/${GROUPS.length}${why ? ' — ' + why : ''}`;
    if (verbose || !usable) console.log(line);

    if (!usable) {
      problems.push(`${rel} · ${date || '无日期'}：${[
        gaps.length ? '缺 ' + gaps.join(' / ') : null,
        !date ? '缺日期（无法判断新旧）' : null,
        stale ? `已过期 ${age} 天（窗口 ${days} 天）` : null,
      ].filter(Boolean).join('；')}`);
    }
  });
}

if (!scanned) {
  console.error('❌ 三个候选文件里没有任何可判定的记录。');
  console.error('   → 这不是"通过"，是"没东西可验"。');
  process.exit(1);
}

if (anyUsable) {
  console.log(`\n✅ 通过：存在 ${days} 天内三组俱答的落盘记录。`);
  if (problems.length) console.log(`（另有 ${problems.length} 条未达标，未计为通过；--verbose 看全部）`);
  process.exit(0);
}

console.error(`\n❌ 未通过 —— ${scanned} 条记录里没有一条同时满足「三组俱答 + 未过期」：`);
problems.slice(0, 8).forEach((p) => console.error('   - ' + p));
if (problems.length > 8) console.error(`   … 其余 ${problems.length - 8} 条略`);
console.error('\n判定口径：④ 改了什么（动作+对象）· ⑤ 证据（读数/commit/文件）· ⑥ 副作用（连带影响+回滚点）。');
console.error('别名同样算数：修法/修正/硬性做法 = ④，diff 证据/补验/复跑 = ⑤，附带教训/回滚 = ⑥。');
console.error('这条检查存在的意义：让「答了没有」变成会报红的事，而不只是模板里的一句话。');
process.exit(1);
