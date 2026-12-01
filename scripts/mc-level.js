#!/usr/bin/env node
/**
 * mc-level.js — 给出「你在哪一层 + 依据是什么」，而不是给你打个分
 *
 * 起因（知薇 2026-11-29 评审 MC-09）：
 *   仓里宣称「层级模型 MC0–MC3」，但 evomap-validate 只断言 MC1/MC2/MC3 的**字符串**存在，
 *   MC0 连断言都没有；四层都没有任何判定入口。一个没人能判的模型，等于一个形容词。
 *
 * 判据（全部机械可核，取自「带日期的自问记录」）：
 *   MC0 无元认知        0 条三组俱答的记录                     → 默认分支，不是"失败"
 *   MC1 标注内容        有记录，且能指出**具体改动对象**（文件:行 / 任务 id）
 *   MC2 标注模式        近 30 天 ≥3 条记录，且出现**重复对象**（同一文件/条目被改 ≥3 次）
 *                       或明确写出「模式/规则固化」
 *   MC3 标注学习方法    在 MC2 基础上，有**优化级**记录（改的是提示词/流程/技能/规范本身）
 *                       且带**他者注视**证据（评审记录 / 签字记录 / 记录里写明谁看过）
 *
 * 重要：本脚本给的是**建议层**，不是权威判定。输出里必须同时给「下一层缺什么」，
 *       否则它就变成了另一种自述。--strict 时无任何记录 → exit 1（MC0 默认分支仍 exit 0）。
 *
 * 用法：
 *   node scripts/mc-level.js --instance ~/.openclaw/workspace [--days 30] [--json]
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
const windowDays = parseInt(arg('days', '30'), 10) || 30;
const asJson = hasFlag('json');
const strict = hasFlag('strict');
const MIN_CHARS = 10;

const GROUPS = [
  { id: '④', aliases: ['改了什么', '修法', '修正', '改动', '做法', '硬性做法', '已修正', '处置'] },
  { id: '⑤', aliases: ['diff 证据', '证据', '验证', '实测', '读数', '补验', '复跑', '复现'] },
  { id: '⑥', aliases: ['副作用', '附带教训', '同源教训', '教训条', '回滚', '连带影响'] },
];
const FILES = ['SELF_STATE.md', 'self-improving/corrections.md', 'self-improving/lessons.md'];
const squash = (s) => s.replace(/\s/g, '');
const isPlaceholder = (s) => /^\[[^\]]*\]$/.test(squash(s));
const LABEL_RE = /^\s*(?:[-*>]\s*)?(?:\d+\.\s*)?(?:\*\*)?([^：:]{1,16}?)(?:\*\*)?\s*[：:]\s*(.*)$/;
const DATE_HEAD_RE = /^#{1,3}\s+.*?(\d{4}-\d{2}-\d{2})/;

function matchGroup(label) {
  const l = squash(label);
  for (const g of GROUPS) {
    if (l.includes(g.id)) return g.id;
    for (const a of g.aliases) if (l.includes(squash(a)) && l.length <= squash(a).length + 4) return g.id;
  }
  return null;
}

function collect(lines) {
  const answers = {};
  const push = (id, v) => (answers[id] = answers[id] || []).push(v);
  lines.forEach((line) => {
    let g = null; let at = Infinity;
    for (const x of GROUPS) { const i = line.indexOf(x.id); if (i !== -1 && i < at) { at = i; g = x; } }
    if (g) {
      push(g.id, line.slice(line.indexOf(g.id) + 1).replace(/^\s*\**\s*/, '').replace(/^[？?:：]\s*/, '').replace(/🔴?\s*落盘必答/g, '').trim());
      return;
    }
    const m = line.match(LABEL_RE);
    if (!m) return;
    const gid = matchGroup(m[1].replace(/[🔴🆕📌✅❌⚠️]/g, '').trim());
    if (gid) push(gid, m[2].trim());
  });
  return answers;
}

function recordsOf(file) {
  const full = path.join(instance, file);
  if (!fs.existsSync(full)) return [];
  const lines = fs.readFileSync(full, 'utf8').replace(/\r\n/g, '\n').split('\n');
  const heads = [];
  lines.forEach((l, i) => { const m = l.match(DATE_HEAD_RE); if (m) heads.push({ i, date: m[1] }); });
  const out = [];
  if (heads.length) {
    heads.forEach((h, k) => {
      const end = k + 1 < heads.length ? heads[k + 1].i : lines.length;
      out.push({ file, date: h.date, answers: collect(lines.slice(h.i, end)) });
    });
  } else {
    const starts = [];
    lines.forEach((l, i) => { if (l.includes('④')) starts.push(i); });
    starts.forEach((s, k) => {
      const end = k + 1 < starts.length ? starts[k + 1] : lines.length;
      const ctx = lines.slice(Math.max(0, s - 3), s + 1).join(' ');
      out.push({ file, date: (ctx.match(/\d{4}-\d{2}-\d{2}/) || [])[0] || null, answers: collect(lines.slice(s, end)) });
    });
  }
  return out;
}

const usable = (v) => {
  const arr = Array.isArray(v) ? v : [String(v || '')];
  return arr.some((t) => t && !isPlaceholder(t) && squash(t).length >= MIN_CHARS);
};

const all = [];
for (const f of FILES) recordsOf(f).forEach((r) => {
  const complete = GROUPS.every((g) => usable((r.answers[g.id] || []).join(' ')));
  all.push({ ...r, complete });
});

const today = new Date();
const inWindow = all.filter((r) => {
  if (!r.date) return false;
  const d = new Date(r.date + 'T00:00:00');
  return !Number.isNaN(d.getTime()) && (today - d) / 86400000 <= windowDays;
});
const complete = inWindow.filter((r) => r.complete);
const textOf = (r) => Object.values(r.answers).flat().join(' ');

// ---------- 证据提取 ----------
// 改动对象：文件路径 / 文件:行 / commit 号
const OBJECT_RE = /(?:[\w./-]+\.(?:js|mjs|cjs|ts|sh|md|json|html|py|yml|yaml))(?::\d+)?|`?[0-9a-f]{7,40}`?/g;
const objectCount = new Map();
complete.forEach((r) => {
  const objs = new Set((textOf(r).match(OBJECT_RE) || []).map((s) => s.replace(/`/g, '')));
  objs.forEach((o) => objectCount.set(o, (objectCount.get(o) || 0) + 1));
});
const repeated = [...objectCount.entries()].filter(([, n]) => n >= 3).sort((a, b) => b[1] - a[1]);

// 优化级：改的是方法本身
const META_RE = /(提示词|prompt|流程|规范|规则|技能|skill|SKILL\.md|AGENTS\.md|SOUL\.md|MEMORY\.md|标准|协议|口径)/;
const metaRecords = complete.filter((r) => META_RE.test((r.answers['④'] || []).join(' ')));

// 他者注视：评审 / 签字 / 明确写了谁看过
const WITNESS_RE = /(他者注视|评审|评审报告|签字|署名|知薇|明德|阿轩|思源|一澜.*(看|审|确认)|review)/;
const witnessRecords = complete.filter((r) => WITNESS_RE.test(textOf(r)));
const witnessFiles = (() => {
  const out = [];
  const dirs = [path.join(instance, 'docs/reviews'), path.join(instance, 'from-zhiwei')];
  for (const d of dirs) {
    if (!fs.existsSync(d)) continue;
    for (const n of fs.readdirSync(d)) {
      if (/signature|评审|review/i.test(n)) out.push(path.relative(instance, path.join(d, n)));
    }
  }
  return out;
})();

// ---------- 定层 ----------
let level = 'MC0';
const evidence = [];
const next = [];

if (!complete.length) {
  evidence.push(`近 ${windowDays} 天三组俱答的记录：0 条（共扫描 ${all.length} 条，其中 ${inWindow.length} 条在窗口内）`);
  if (all.length) {
    const gaps = {};
    inWindow.forEach((r) => GROUPS.forEach((g) => { if (!usable((r.answers[g.id] || []).join(' '))) gaps[g.id] = (gaps[g.id] || 0) + 1; }));
    const top = Object.entries(gaps).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => `${k} 缺 ${v} 次`);
    if (top.length) evidence.push('主要缺口：' + top.join(' · '));
  }
  next.push('写一条完整的 ④⑤⑥ 记录（≥10 字、带日期），即可进入 MC1');
} else {
  evidence.push(`近 ${windowDays} 天三组俱答的记录：${complete.length} 条`);
  level = 'MC1';
  const withObject = complete.filter((r) => (textOf(r).match(OBJECT_RE) || []).length > 0).length;
  if (withObject) evidence.push(`其中 ${withObject} 条指出了具体改动对象（文件/行/commit）`);
  next.push(repeated.length
    ? `已有重复对象（${repeated.slice(0, 3).map(([o, n]) => `${o}×${n}`).join('、')}）—— 但需写成模式级记录才到 MC2`
    : `再积累同类改动，并写出「重复模式 → 技能级经验」，累计 ≥3 条同对象记录可到 MC2`);

  if (repeated.length) {
    level = 'MC2';
    evidence.push(`重复对象：${repeated.slice(0, 3).map(([o, n]) => `${o}×${n}`).join('、')}`);
    next.push(metaRecords.length
      ? '已有优化级记录；补「他者注视」证据（评审/签字/明确谁看过）即可到 MC3'
      : '写一条优化级记录（改的是提示词/流程/规范本身），并带上他者注视证据，可到 MC3');

    if (metaRecords.length && (witnessRecords.length || witnessFiles.length)) {
      level = 'MC3';
      evidence.push(`优化级记录：${metaRecords.length} 条（改的是方法本身）`);
      evidence.push(witnessRecords.length
        ? `他者注视：${witnessRecords.length} 条记录内提及评审/签字/具体他者`
        : `他者注视：发现 ${witnessFiles.length} 份外部评审/签字文件（${witnessFiles.slice(0, 2).join('、')}）`);
      next.push('维持：每条优化级记录都要有 ④⑤⑥ 全落盘 + 可独立复核的证据');
    }
  }
}

// ---------- 输出 ----------
const NAMES = { MC0: '无元认知（默认态）', MC1: '标注内容', MC2: '标注模式', MC3: '标注学习方法' };

if (asJson) {
  console.log(JSON.stringify({
    ok: true, instance, windowDays, level, levelName: NAMES[level], evidence, next,
    stats: {
      scanned: all.length, inWindow: inWindow.length, complete: complete.length,
      metaRecords: metaRecords.length, witnessRecords: witnessRecords.length, witnessFiles: witnessFiles.length,
      repeatedObjects: repeated.slice(0, 10),
    },
    caveat: '建议层判定，非权威评分；判据全部取自落盘记录，无记录即 MC0（默认分支）。',
  }, null, 2));
  process.exit(strict && !all.length ? 1 : 0);
}

console.log('=== 元认知层级判定（建议层）===');
console.log(`instance: ${instance}`);
console.log(`窗口: ${windowDays} 天 · 扫描记录 ${all.length} 条 · 窗口内 ${inWindow.length} 条 · 三组俱答 ${complete.length} 条\n`);
console.log(`当前层: ${level} · ${NAMES[level]}\n`);
console.log('依据:');
evidence.forEach((e) => console.log('  · ' + e));
if (next.length) {
  console.log('\n往下一层:');
  next.forEach((n) => console.log('  → ' + n));
}
console.log('\n说明：这是建议层，不是评分。判据全部来自落盘记录；没有记录就是 MC0 —— 那不是一个错误，');
console.log('      它只是诚实的起点（README 原话：层级不是设计出来的，是事后回溯时看清的）。');
process.exit(strict && !all.length ? 1 : 0);
