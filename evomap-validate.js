#!/usr/bin/env node
/**
 * evomap-validate.js — csb-metacognition 结构校验
 *
 * 两档判据（知薇 2026-11-29 评审 MC-04 / MC-09）：
 *   FAIL — 文档里缺关键结构（层级定义、六问机制、记忆分层关键字）。缺了就红。
 *   NOTE — 仓库内文件存在性。这类断言在 git clone 上恒真，属"用 ls 当验证"，
 *          只作为提示输出，**不计入 PASS 数** —— 否则 13/13 全绿会被读成
 *          "这层有验证"。文件真缺了仍然是 FAIL。
 *
 * 行为判据不在本文件：见 scripts/check-reflection.js（对实例跑，验六问是否真答过）。
 * 用法: node evomap-validate.js
 */
const fs = require('fs');
const path = require('path');

let failures = 0;
let passes = 0;
let notes = 0;

function assert(cond, msg) {
  if (!cond) { failures++; console.error('❌ FAIL:', msg); }
  else { passes++; console.log('✅ PASS:', msg); }
}

// 存在性：在时只算 NOTE，不在时才是 FAIL
function note(cond, msg) {
  if (!cond) { failures++; console.error('❌ FAIL:', msg); }
  else { notes++; console.log('·  NOTE:', msg + '（存在性，不计入 PASS）'); }
}

const root = __dirname;
const skillPath = path.join(root, 'SKILL.md');
note(fs.existsSync(skillPath), 'SKILL.md 存在');

if (fs.existsSync(skillPath)) {
  const skill = fs.readFileSync(skillPath, 'utf8');
  // 四层元认知（MC0-MC3，旧称 L0-L3）。兼容旧称：实例引用了 L0-L3 也不会崩
  assert(skill.includes('**MC0**') || skill.includes('**L0**'), '包含 MC0 层级定义（兼容旧称 L0）');
  assert((skill.includes('**MC1**') || skill.includes('**L1**')) && (skill.includes('**MC2**') || skill.includes('**L2**')), '包含 MC1/MC2 元认知层级（兼容旧称 L1/L2）');
  assert(skill.includes('**MC3**') || skill.includes('**L3**'), '包含 MC3 元认知层级（兼容旧称 L3）');
  // 核心机制
  assert(skill.includes('承诺追踪'), '包含承诺追踪机制');
  assert(skill.includes('元认知自问'), '包含元认知自问机制');
  assert(skill.includes('HOT') && skill.includes('WARM') && skill.includes('COLD'), '包含 HOT/WARM/COLD 记忆分层');
  assert(skill.includes('MC3 需要他者注视') || skill.includes('L3 需要他者注视') || skill.includes('他者注视'), '包含 MC3（旧称 L3）他者注视触发机制');
} else {
  failures++;
}

// 模板与文档（存在性）
note(fs.existsSync(path.join(root, 'templates/SELF_STATE.md')), 'SELF_STATE.md 模板存在');
note(fs.existsSync(path.join(root, 'templates/HEARTBEAT.md')), 'HEARTBEAT.md 模板存在');
note(fs.existsSync(path.join(root, 'scripts/check_state.sh')), 'check_state.sh 状态检查脚本存在');
note(fs.existsSync(path.join(root, 'docs/碳硅契.md')), '碳硅契文档存在');
note(fs.existsSync(path.join(root, 'docs/羁绊系统.md')), '羁绊系统文档存在');

console.log(`\n合计：${passes} PASS · ${notes} NOTE · ${failures} FAIL`);
if (failures > 0) {
  console.error(`${failures} 项失败`);
  process.exit(1);
}
console.log('结构校验通过（注意：NOTE 项只证明文件在，不证明机制在；验行为请跑 scripts/check-reflection.js）');
process.exit(0);
