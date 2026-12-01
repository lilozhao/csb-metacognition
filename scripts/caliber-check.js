#!/usr/bin/env node
/**
 * caliber-check.js — 让「均分」必须先声明口径，否则算不出来
 *
 * 起因（知薇薇 2026-11-29《CSB 八子系统代码评审报告》末节观察 6）：
 *   同一个仓库集合，在四周内报出过四个均分：九层 5.08 → 八层 5.15 → 三层补深 5.0 → 4.95。
 *   底层 findings 几乎没变，变的只是「层集合 / 权重 / 归一口径」。
 *   与此同时，本层 113 行与 aep 22,862 行同权计分，0–10 与 0–100 又曾直接平均（AEP-34）。
 *   结论：**均分本身是口径的产物，不是系统的属性。** 不声明口径的均分，读者无法判断它度量了什么。
 *
 * 本脚本做的事只有一件：拿一份「评分记录」对一份「口径声明」验票。
 *   声明不全 → 不算分（exit 1）
 *   层集合不同 → 拒绝比较（exit 2）
 *   数据缺层/量纲不符 → 不算分（exit 3）
 *   合规 → 输出**双轨分**（等权 + 加权），并附各层贡献
 *
 * 它不会、也不该替你决定权重 —— 权重写在 caliber JSON 里，由人来签（signedBy）。
 * 未签字的草稿口径仍可算「草案分」，但输出会明确标注 DRAFT，且不允许进对外结论。
 *
 * 用法：
 *   node scripts/caliber-check.js --caliber scoring/caliber-v1.json --scores scoring/scores-2026-11-29.json
 *        [--compare scoring/scores-old.json] [--json]
 */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

function arg(name, fallback) {
  const i = process.argv.indexOf('--' + name);
  if (i === -1) return fallback;
  const v = process.argv[i + 1];
  return v && !v.startsWith('--') ? v : fallback;
}
const hasFlag = (n) => process.argv.includes('--' + n);
const asJson = hasFlag('json');

const ROOT = path.join(__dirname, '..');
const readJson = (p, label) => {
  const full = path.isAbsolute(p) ? p : path.join(process.cwd(), p);
  if (!fs.existsSync(full)) {
    console.error(`❌ ${label} 不存在：${full}`);
    process.exit(1);
  }
  try {
    return JSON.parse(fs.readFileSync(full, 'utf8'));
  } catch (e) {
    console.error(`❌ ${label} 不是合法 JSON：${e.message}`);
    process.exit(1);
  }
};

const caliberPath = arg('caliber', path.join(ROOT, 'scoring', 'caliber-v1.json'));
const scoresPath = arg('scores', null);
if (!scoresPath) {
  console.error('❌ 缺 --scores（没有评分记录，不算分）');
  process.exit(1);
}
const caliber = readJson(caliberPath, 'caliber');
const record = readJson(scoresPath, 'scores');
const comparePath = arg('compare', null);

const fail = (code, msg, extra) => {
  if (asJson) {
    console.log(JSON.stringify({ ok: false, code, error: msg, ...(extra || {}) }, null, 2));
  } else {
    console.error(`❌ ${msg}`);
  }
  process.exit(code);
};

// ---------- 1. 声明完整性 ----------
const missing = [];
if (!Array.isArray(caliber.layers) || caliber.layers.length === 0) missing.push('layers');
if (!caliber.tiers || !Object.keys(caliber.tiers).length) missing.push('tiers');
if (!caliber.scale || caliber.scale.max == null) missing.push('scale');
if (!caliber.normalization || !caliber.normalization.rule) missing.push('normalization.rule');
if (!caliber.comparability || !caliber.comparability.rule) missing.push('comparability.rule');
if (missing.length) fail(1, `口径声明不全，缺：${missing.join(' / ')} —— 不声明就不算分。`);

if (record.caliberVersion !== caliber.caliberVersion) {
  fail(
    1,
    `评分记录按 caliber v${record.caliberVersion} 打分，当前口径是 v${caliber.caliberVersion} —— 版本不对齐，分数不能混用。`
  );
}

// ---------- 2. 层集合与权重 ----------
const declared = caliber.layers.map((l) => l.id);
const scored = Object.keys(record.scores || {});
const setHash = (ids) => crypto.createHash('sha256').update([...ids].sort().join(',')).digest('hex').slice(0, 12);

const unknown = scored.filter((id) => !declared.includes(id));
const absent = declared.filter((id) => !scored.includes(id));
if (unknown.length) fail(3, `评分记录里出现口径外的层：${unknown.join(', ')}`);
if (absent.length) fail(3, `口径声明了但没打分：${absent.join(', ')} —— 缺层不得算均分（缺了就该报 unknown，不是静默略过）。`);

if (Array.isArray(record.layerSet)) {
  const declaredSorted = [...declared].sort().join(',');
  const recordSorted = [...record.layerSet].sort().join(',');
  if (declaredSorted !== recordSorted) {
    fail(3, `记录自报的层集合与口径不一致：记录 ${record.layerSet.length} 层 / 口径 ${declared.length} 层`);
  }
}

// 权重
const tierIds = Object.keys(caliber.tiers);
const weightSum = tierIds.reduce((s, t) => s + Number(caliber.tiers[t].weight), 0);
const tierAssign = {};
for (const t of tierIds) (caliber.tiers[t].layers || []).forEach((id) => (tierAssign[id] = t));
const noTier = declared.filter((id) => !tierAssign[id]);
if (noTier.length) fail(1, `这些层没有归入任何权重档：${noTier.join(', ')} —— 无档即无权重，不许默认给 1。`);

// ---------- 3. 量纲 ----------
const { min, max } = caliber.scale;
const unitProblems = [];
const values = {};
for (const [id, rec] of Object.entries(record.scores)) {
  const v = typeof rec === 'number' ? rec : rec.score;
  const unit = typeof rec === 'number' ? caliber.scale.unit : rec.unit;
  if (typeof v !== 'number' || Number.isNaN(v)) unitProblems.push(`${id}: 分数不是数字`);
  else if (v < min || v > max) unitProblems.push(`${id}: ${v} 超出 ${min}–${max}`);
  if (typeof rec === 'object' && rec.criterionVersion == null) unitProblems.push(`${id}: 缺 criterionVersion`);
  if (unit && !String(unit).includes(String(max)) && !String(unit).includes('层分')) {
    unitProblems.push(`${id}: 量纲 "${unit}" 与口径 ${min}–${max} 不一致（须先归一）`);
  }
  values[id] = v;
}
if (unitProblems.length) fail(3, '量纲/数据问题：\n   - ' + unitProblems.join('\n   - '));

// ---------- 4. 双轨分 ----------
const n = declared.length;
const equal = declared.reduce((s, id) => s + values[id], 0) / n;
const wSum = declared.reduce((s, id) => s + Number(caliber.tiers[tierAssign[id]].weight), 0);
const weighted = declared.reduce((s, id) => s + values[id] * Number(caliber.tiers[tierAssign[id]].weight), 0) / wSum;
const round = (x) => Math.round(x * 100) / 100;

// ---------- 5. 跨版本比较 ----------
let comparison = null;
if (comparePath) {
  const prev = readJson(comparePath, 'compare');
  const prevSet = Array.isArray(prev.layerSet) ? prev.layerSet : Object.keys(prev.scores || {});
  const sameSet = setHash(prevSet) === setHash(declared);
  if (!sameSet && caliber.rules.forbidCrossSetComparison !== false) {
    fail(
      2,
      `不可比：上次 ${prevSet.length} 层（${setHash(prevSet)}），本次 ${declared.length} 层（${setHash(declared)}）。\n` +
        `   层集合一变，均分就不是同一样东西 —— 只能各自陈述，不能并列说「涨了/跌了」。`,
      { prevLayerSet: prevSet, layerSet: declared }
    );
  }
  const prevEqual = prev.reported && prev.reported.equal != null
    ? prev.reported.equal
    : prevSet.reduce((s, id) => s + (typeof prev.scores[id] === 'number' ? prev.scores[id] : prev.scores[id].score), 0) / prevSet.length;
  comparison = { prevSetSize: prevSet.length, prevEqual: round(prevEqual), delta: round(equal - prevEqual) };
}

// ---------- 6. 输出 ----------
const draft = caliber.status !== 'signed' || !caliber.signedBy;

if (asJson) {
  console.log(JSON.stringify({
    ok: true,
    draft,
    caliberVersion: caliber.caliberVersion,
    status: caliber.status,
    signedBy: caliber.signedBy || null,
    label: record.label,
    layerSet: declared,
    layerSetHash: setHash(declared),
    weights: Object.fromEntries(tierIds.map((t) => [t, caliber.tiers[t].weight])),
    reported: { equal: round(equal), weighted: round(weighted) },
    comparison,
    perLayer: declared.map((id) => ({
      id, score: values[id], tier: tierAssign[id],
      weight: Number(caliber.tiers[tierAssign[id]].weight),
    })),
    caveat: '等权与加权都只是口径的产物；不同层判据不同，层分之间不能读作「谁更好」。',
  }, null, 2));
  process.exit(0);
}

console.log('=== 评分口径校验 ===');
console.log(`口径: v${caliber.caliberVersion} · ${caliber.status}${draft ? ' · ⚠️ DRAFT（未签字，不得进对外结论）' : ' · 已签 ' + caliber.signedBy}`);
console.log(`记录: ${record.label} · ${record.scoredAt}`);
console.log(`层集合: ${n} 层 · hash ${setHash(declared)}`);
console.log(`权重档: ${tierIds.map((t) => `${t}=${caliber.tiers[t].weight}`).join(' ')}（合计 ${wSum}）\n`);

console.log('| 层 | 档 | 权重 | 分 | 加权贡献 |');
console.log('|---|---|---|---|---|');
declared.forEach((id) => {
  const w = Number(caliber.tiers[tierAssign[id]].weight);
  const contrib = (values[id] * w) / wSum;
  console.log(`| ${id} | ${tierAssign[id]} | ${w} | ${values[id]} | ${round(contrib)} |`);
});

console.log(`\n等权均分:   ${round(equal)}（口径的产物之一，不是"系统水平"）`);
console.log(`承重加权分: ${round(weighted)}（A 档失效会放大，故权重更高）`);

const gap = Math.abs(round(equal) - round(weighted));
if (gap >= 0.3) {
  console.log(`\n⚠️  两轨相差 ${round(gap)} —— 说明"哪几层权重大"会实质改变结论，报单一数字时必须说明用的是哪轨。`);
}

if (comparison) {
  console.log(`\n与上次（${comparison.prevSetSize} 层，等权 ${comparison.prevEqual}）比：${comparison.delta >= 0 ? '+' : ''}${comparison.delta}`);
}

console.log('\n不可做的事（口径明令）：');
console.log('  · 跨层横比：不同层的判据不同，4.0 与 6.5 不能读作"谁更好"');
console.log('  · 跨层集合比较：层集合变了，均分不是同一样东西');
if (draft) console.log('\n⚠️  口径未签字：本输出仅供内部推演，不得写进对外评审结论。');
process.exit(0);
