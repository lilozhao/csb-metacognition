#!/usr/bin/env node
/**
 * sync-version.js — 版本只有一个源：VERSION
 *
 * 起因（知薇 2026-11-29 评审 MC-06）：
 *   VERSION / package.json / SKILL metadata 是 2.2.0，SKILL 正文自称 v2.0；
 *   文件树还列着一个不存在的 update_reflection.sh。版本号不可信，
 *   任何"按版本判断新旧"的外部检查都会读错。
 *
 * 做法：VERSION 是唯一源。改版本 → 改 VERSION → 跑本脚本 → 其余全部对齐。
 *   · package.json            version
 *   · SKILL.md                frontmatter metadata.version / 「本文件（vX）」/ 文件树里的版本注记
 *   · README.md               文件结构注记里的版本
 *   · CHANGELOG.md            不自动改（历史条目不该被改写）
 *
 * 用法：
 *   node scripts/sync-version.js            # 只检查，不一致 → exit 1
 *   node scripts/sync-version.js --write    # 按 VERSION 改写
 */
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const write = process.argv.includes('--write');
const versionFile = path.join(ROOT, 'VERSION');

if (!fs.existsSync(versionFile)) {
  console.error('❌ 缺 VERSION 文件 —— 版本没有源，先建它。');
  process.exit(1);
}
const V = fs.readFileSync(versionFile, 'utf8').trim();
if (!/^\d+\.\d+\.\d+/.test(V)) {
  console.error(`❌ VERSION 内容不是语义化版本：${JSON.stringify(V)}`);
  process.exit(1);
}

const changes = [];
const problems = [];

function edit(rel, transform, label) {
  const full = path.join(ROOT, rel);
  if (!fs.existsSync(full)) { problems.push(`${rel} 不存在`); return; }
  const before = fs.readFileSync(full, 'utf8');
  const after = transform(before);
  if (after === before) return;
  changes.push(`${rel}：${label}`);
  if (write) fs.writeFileSync(full, after, 'utf8');
}

// package.json
edit('package.json', (s) => {
  const pkg = JSON.parse(s);
  if (pkg.version === V) return s;
  return JSON.stringify({ ...pkg, version: V }, null, 2) + '\n';
}, 'version → ' + V);

// SKILL.md：metadata.version / 本文件（vX）/ 文件树注记
edit('SKILL.md', (s) => {
  let t = s.replace(/("version"\s*:\s*")[^"]+(")/, `$1${V}$2`);
  t = t.replace(/(SKILL\.md\s+#\s*本文件（v)[^）]+(）)/, `$1${V}$2`);
  return t;
}, 'metadata.version / 本文件（vX）→ ' + V);

// README.md：文件结构注记
edit('README.md', (s) => {
  let t = s.replace(/(README\.md\s+#\s*本文件（v)[^）]+(）)/, `$1${V}$2`);
  t = t.replace(/(SKILL\.md\s+#\s*元认知技能详细说明（v)[^）]+(）)/, `$1${V}$2`);
  return t;
}, '文件结构版本注记 → ' + V);

// 交叉核对：正文里残留的旧版本号
const corpus = ['SKILL.md', 'README.md']
  .filter((f) => fs.existsSync(path.join(ROOT, f)))
  .map((f) => ({ f, s: fs.readFileSync(path.join(ROOT, f), 'utf8') }));
const stale = [];
corpus.forEach(({ f, s }) => {
  const re = /v(\d+\.\d+\.\d+)/g;
  let m;
  while ((m = re.exec(s))) {
    if (m[1] !== V) stale.push(`${f}: v${m[1]}`);
  }
});
// CHANGELOG 里的历史版本号是合法的，不参与
const staleFiltered = stale.filter((x) => !x.startsWith('CHANGELOG'));

console.log(`VERSION = ${V}`);
if (changes.length) {
  console.log(write ? '\n已写入：' : '\n不一致：');
  changes.forEach((c) => console.log('  ' + (write ? '✏️  ' : '❌ ') + c));
}
if (staleFiltered.length) {
  console.log('\n正文里仍有旧版本号（需人工确认是历史引用还是漏改）：');
  [...new Set(staleFiltered)].slice(0, 12).forEach((s) => console.log('  · ' + s));
}

if (!write) {
  const bad = changes.length > 0;
  if (bad) { console.log('\n修法：node scripts/sync-version.js --write'); process.exit(1); }
  console.log('\n✅ 三处版本一致（VERSION / package.json / SKILL metadata）');
  process.exit(0);
}
console.log('\n✅ 已按 VERSION 对齐。下一步：npm test 复核。');
process.exit(0);
