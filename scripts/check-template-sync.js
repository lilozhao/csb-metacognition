#!/usr/bin/env node
/**
 * check-template-sync.js — 模板必须跟上规范（结构闸，不是纪律约束）
 *
 * 起因（澄 2026-11-21《复审·下篇》csb-metacognition 条目）：
 *   规范 v2.2.0 升到 6 问 + 落盘判据，但 templates/ 两份模板与 SKILL 安装步骤
 *   仍是旧的 4 问 —— 新装实例照官方指引装出来，天生低于自家规范。
 *   「规范升级只落文档不落模板等于白升」，且这种落后没有任何东西会报红。
 *
 * 这个脚本就是让它在 CI / 提交前报红。
 * 跑法：node scripts/check-template-sync.js            （exit 0 = 同步，1 = 落后）
 *       node scripts/check-template-sync.js --root <dir>（对夹具跑，测试用）
 */
'use strict';
const fs = require('fs');
const path = require('path');

const argRoot = (() => {
  const i = process.argv.indexOf('--root');
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : null;
})();
const ROOT = argRoot ? path.resolve(argRoot) : path.join(__dirname, '..');

// 规范要求的 6 问（按关键字判，不按编号 —— 编号会变，语义不会）
// mustPersist: 该问必须在同一行标出「落盘」——只写问句、不带落盘判据，等于没落盘
const REQUIRED = [
  { key: '在做什么', label: '① 我现在在做什么', mustPersist: false },
  { key: '做得怎么样', label: '② 我做得怎么样', mustPersist: false },
  { key: '承诺', label: '③ 我承诺的事做了吗', mustPersist: false },
  { key: '改了什么', label: '④ 我改了什么', mustPersist: true },
  { key: '证据', label: '⑤ 证据是什么', mustPersist: true },
  { key: '副作用', label: '⑥ 副作用是什么', mustPersist: true },
];
// 已作废的第 4 问：模板里若还以「需要改进什么」当第 4 问，就是旧版
const FORBIDDEN = /^\s*(?:[-*>]\s*)?(?:\d+\.\s*)?\**我需要改进什么/m;

const FILES = ['templates/HEARTBEAT.md', 'templates/SELF_STATE.md', 'SKILL.md'];
let bad = 0;

for (const rel of FILES) {
  const full = path.join(ROOT, rel);
  if (!fs.existsSync(full)) { console.log(`❌ 缺文件: ${rel}`); bad++; continue; }
  const text = fs.readFileSync(full, 'utf8');
  const lines = text.split('\n');
  const missing = [];
  for (const r of REQUIRED) {
    const hit = lines.find((l) => l.includes(r.key));
    if (!hit) { missing.push(r.label); continue; }
    // ④⑤⑥ 必须与「落盘」同行 —— 只出现问句不算
    if (r.mustPersist && !/落盘/.test(hit)) missing.push(r.label + '（缺落盘必答标记）');
  }
  const stale = FORBIDDEN.test(text);

  if (missing.length === 0 && !stale) {
    console.log(`✅ ${rel} — 6 问齐全，无作废问法`);
  } else {
    if (missing.length) console.log(`❌ ${rel} — 缺 ${missing.join(' / ')}`);
    if (stale) console.log(`❌ ${rel} — 仍以「我需要改进什么」作自问（v2.2 已作废）`);
    bad++;
  }
}

if (bad) {
  console.log('\n判据：规范 v2.2 的 6 问必须同时出现在 templates/ 与 SKILL 安装步骤里。');
  console.log('为什么：模板落后 = 新装实例天生低于自家规范，而没有任何东西会报红。');
  process.exit(1);
}
console.log('\n通过：模板与规范同步。');
