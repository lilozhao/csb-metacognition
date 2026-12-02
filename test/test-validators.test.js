#!/usr/bin/env node
/**
 * test-validators.test.js — 元认知仓两个校验器的负例测试
 *
 * ── 为什么这个文件存在（2026-11-29 自查）────────────────────────
 * 本仓此前**没有任何测试文件**。也就是说：
 *   check-template-sync.js 的绿、check_state.sh 的绿，**都没法被证明有效**——
 *   没有测试可变异，就没有东西能抓住「改坏了但还是绿的」。
 * 而实查发现 check_state.sh 更糟：它打印「❌ SELF_STATE.md 不存在」却 **exit 0**，
 *   即「检查失败」被算成「检查通过」——一个**永远不会红**的校验器。
 *
 * 本文件要锁住三条：
 *   ① 模板少一问 → 必须红（删掉规范里的必答项，判据要能抓到）
 *   ② 落盘标记没了 → 必须红（只写问句不算落盘）
 *   ③ 状态文件缺失 / 陈旧 / 读不出日期 → 必须**非零退出**（不能假绿）
 *
 * 判据自检：每个负例都对应一次真实变异，不是「喂个坏输入看它崩不崩」。
 */
'use strict';

const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const REPO = path.join(__dirname, '..');
const TEMPLATE_CHECK = path.join(REPO, 'scripts', 'check-template-sync.js');
const STATE_CHECK = path.join(REPO, 'scripts', 'check_state.sh');
const FM_CHECK = path.join(REPO, 'scripts', 'check-frontmatter.js');

let passed = 0;
let failed = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
    console.log(`  ✅ ${name}`);
  } catch (e) {
    failed++;
    console.log(`  ❌ ${name}: ${e.message}`);
  }
}

console.log('=== 元认知校验器测试 ===\n');

// ── 夹具 ────────────────────────────────────────────────────────
/** 造一份「六问齐全」的模板（从真模板抄，改动可控） */
function fixtureFiles(mutate) {
  const src = fs.readFileSync(path.join(REPO, 'templates', 'HEARTBEAT.md'), 'utf8');
  const files = {
    'templates/HEARTBEAT.md': src,
    'templates/SELF_STATE.md': fs.readFileSync(path.join(REPO, 'templates', 'SELF_STATE.md'), 'utf8'),
    'SKILL.md': fs.readFileSync(path.join(REPO, 'SKILL.md'), 'utf8'),
  };
  if (mutate) mutate(files);
  return files;
}

function makeRoot(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'csb-meta-'));
  for (const [rel, content] of Object.entries(files)) {
    const p = path.join(dir, rel);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, content, 'utf8');
  }
  return dir;
}

function runTemplateCheck(root) {
  const r = spawnSync('node', [TEMPLATE_CHECK, '--root', root], { encoding: 'utf8', timeout: 20000 });
  return { code: r.status, out: (r.stdout || '') + (r.stderr || '') };
}

function runStateCheck(args) {
  const r = spawnSync('bash', [STATE_CHECK, ...args], { encoding: 'utf8', timeout: 20000 });
  return { code: r.status, out: (r.stdout || '') + (r.stderr || '') };
}

// ── 模板同步闸 ──────────────────────────────────────────────────

test('模板六问齐全 → 通过（exit 0）', () => {
  const dir = makeRoot(fixtureFiles());
  const r = runTemplateCheck(dir);
  assert.strictEqual(r.code, 0, `应通过，实际 exit ${r.code}\n${r.out}`);
  assert.match(r.out, /通过/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('删掉第 ⑤ 问 → 必须红（规范降级不能悄悄过）', () => {
  const dir = makeRoot(fixtureFiles((f) => {
    f['templates/HEARTBEAT.md'] = f['templates/HEARTBEAT.md']
      .split('\n').filter((l) => !l.includes('证据是什么')).join('\n');
  }));
  const r = runTemplateCheck(dir);
  assert.strictEqual(r.code, 1, `缺一问必须 exit 1，实际 ${r.code}\n${r.out}`);
  assert.match(r.out, /证据是什么/, '应点名缺哪一问');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('删掉第 ④ 问的「落盘」标记 → 必须红（只写问句不算落盘）', () => {
  const dir = makeRoot(fixtureFiles((f) => {
    f['templates/HEARTBEAT.md'] = f['templates/HEARTBEAT.md']
      .split('\n').map((l) => (l.includes('我改了什么') ? l.replace(/落盘/g, '') : l)).join('\n');
  }));
  const r = runTemplateCheck(dir);
  assert.strictEqual(r.code, 1, `落盘标记被抹掉必须 exit 1，实际 ${r.code}\n${r.out}`);
  assert.match(r.out, /落盘/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('把作废的「我需要改进什么」放回来 → 必须红（v2.2 已作废）', () => {
  const dir = makeRoot(fixtureFiles((f) => {
    f['templates/SELF_STATE.md'] += '\n\n## 自问\n\n- 我需要改进什么\n';
  }));
  const r = runTemplateCheck(dir);
  assert.strictEqual(r.code, 1, `作废问法必须 exit 1，实际 ${r.code}\n${r.out}`);
  assert.match(r.out, /我需要改进什么/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('缺文件 → 必须红（不能「文件不在就算过」）', () => {
  const dir = makeRoot(fixtureFiles());
  fs.rmSync(path.join(dir, 'SKILL.md'));
  const r = runTemplateCheck(dir);
  assert.strictEqual(r.code, 1, `缺文件必须 exit 1，实际 ${r.code}\n${r.out}`);
  assert.match(r.out, /缺文件/);
  fs.rmSync(dir, { recursive: true, force: true });
});

// ── 状态新鲜度闸 ────────────────────────────────────────────────

test('状态文件新鲜 → 通过（exit 0），并报出年龄', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'csb-meta-state-'));
  const today = new Date().toISOString().slice(0, 10);
  fs.writeFileSync(path.join(dir, 'SELF_STATE.md'), `# SELF_STATE\n\n## 当前状态\n| **最后更新** | ${today} 07:30 |\n`);
  const r = runStateCheck(['--workspace', dir]);
  assert.strictEqual(r.code, 0, `新鲜状态必须 exit 0，实际 ${r.code}\n${r.out}`);
  assert.match(r.out, /年龄/);
  assert.match(r.out, /✅/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('状态文件缺失 → 必须**非零**退出（旧版这里是假绿：打印 ❌ 却 exit 0）', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'csb-meta-missing-'));
  const r = runStateCheck(['--workspace', dir]);
  assert.notStrictEqual(r.code, 0, `状态缺失绝不能 exit 0，实际 ${r.code}\n${r.out}`);
  assert.strictEqual(r.code, 1, `应为 exit 1，实际 ${r.code}`);
  assert.match(r.out, /不存在/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('状态文件陈旧（超过阈值）→ 必须非零退出，并报出年龄', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'csb-meta-stale-'));
  const old = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
  fs.writeFileSync(path.join(dir, 'SELF_STATE.md'), `# SELF_STATE\n\n## 当前状态\n| **最后更新** | ${old} 07:30 |\n`);
  const r = runStateCheck(['--workspace', dir]);
  assert.strictEqual(r.code, 1, `陈旧状态必须 exit 1，实际 ${r.code}\n${r.out}`);
  assert.match(r.out, /陈旧/);
  assert.match(r.out, /30 天/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('读不出日期 → exit 2（判不了 ≠ 判绿）', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'csb-meta-nodate-'));
  fs.writeFileSync(path.join(dir, 'SELF_STATE.md'), '# SELF_STATE\n\n## 当前状态\n| **最后更新** | [日期时间] |\n');
  const r = runStateCheck(['--workspace', dir]);
  assert.strictEqual(r.code, 2, `读不出日期应为 exit 2，实际 ${r.code}\n${r.out}`);
  assert.match(r.out, /无法判定/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('实战写法「**时间**: 2026-11-07（周五 07:30 +08）」也能读出日期', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'csb-meta-real-'));
  fs.writeFileSync(path.join(dir, 'SELF_STATE.md'), '# SELF_STATE\n\n## 当前状态\n- **时间**: 2026-11-07（周五 07:30 +08）\n- **情绪**: 平静\n');
  const r = runStateCheck(['--workspace', dir]);
  assert.match(r.out, /状态日期: 2026-11-07/, `应识别实战写法，实际：\n${r.out}`);
  assert.match(r.out, /年龄: \d+ 天/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('判据自检：把陈旧阈值改成永不报警 → 本测试必须红', () => {
  // 变异：把 AGE_DAYS > MAX_AGE_DAYS 改成 AGE_DAYS > 99999
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'csb-meta-mut-'));
  const src = fs.readFileSync(STATE_CHECK, 'utf8');
  const mutated = src.replace('if [ "$AGE_DAYS" -gt "$MAX_AGE_DAYS" ]; then', 'if [ "$AGE_DAYS" -gt 99999 ]; then');
  assert.notStrictEqual(mutated, src, '变异没生效');
  const mutPath = path.join(dir, 'check_state.sh');
  fs.writeFileSync(mutPath, mutated, 'utf8');

  const stale = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
  const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'csb-meta-mut-ws-'));
  fs.writeFileSync(path.join(ws, 'SELF_STATE.md'), `# SELF_STATE\n\n| **最后更新** | ${stale} |\n`);
  const r = spawnSync('bash', [mutPath, '--workspace', ws], { encoding: 'utf8', timeout: 20000 });
  assert.strictEqual(r.status, 0, '变异后陈旧状态不再报警 → 说明本判据真的在盯阈值');

  fs.rmSync(dir, { recursive: true, force: true });
  fs.rmSync(ws, { recursive: true, force: true });
});

// ── MC-07：安装步骤写死本机路径 ─────────────────────────
function writeFm(dir, body) {
  const p = path.join(dir, 'SKILL.md');
  fs.writeFileSync(p, body, 'utf8');
  return p;
}
function runFm(file) {
  const r = spawnSync(process.execPath, [FM_CHECK, file], { encoding: 'utf8', timeout: 20000 });
  return { code: r.status, out: (r.stdout || '') + (r.stderr || '') };
}

const FM_OK = [
  '---',
  'name: t',
  "description: 'demo'",
  'compatibility: OpenClaw',
  'metadata: {"version": "0.0.0"}',
  '---',
  '',
  '## 安装',
  '',
].join('\n');

test('frontmatter 合法 → exit 0', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'csb-fm-ok-'));
  const r = runFm(writeFm(dir, FM_OK));
  assert.strictEqual(r.code, 0, r.out);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('引号未闭合（MC-01 原样）→ exit 1', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'csb-fm-q-'));
  const bad = FM_OK.replace("description: 'demo'", "description: 'demo'compatibility: OpenClaw");
  const r = runFm(writeFm(dir, bad));
  assert.strictEqual(r.code, 1, r.out);
  assert.match(r.out, /引号未闭合|粘进了/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('安装步骤写死 /home/<user>/ → exit 1（MC-07）', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'csb-fm-abs-'));
  const bad = FM_OK + '\n```bash\ncp templates/SELF_STATE.md /home/node/.openclaw/workspace/\n```\n';
  const r = runFm(writeFm(dir, bad));
  assert.strictEqual(r.code, 1, r.out);
  assert.match(r.out, /写死了本机绝对路径/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('用 $OPENCLAW_WORKSPACE 占位 → exit 0（正例，防误报）', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'csb-fm-var-'));
  const ok = FM_OK + '\n```bash\nWS="${OPENCLAW_WORKSPACE:-$HOME/.openclaw/workspace}"\ncp templates/SELF_STATE.md "$WS"/\n```\n';
  const r = runFm(writeFm(dir, ok));
  assert.strictEqual(r.code, 0, r.out);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('判据自检：拆掉绝对路径检查 → 上面的 MC-07 用例必须红', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'csb-fm-mut-'));
  const src = fs.readFileSync(FM_CHECK, 'utf8');
  const mutated = src.replace('if (absHits.size) {', 'if (false) {');
  assert.notStrictEqual(mutated, src, '变异没生效');
  const mutPath = path.join(dir, 'check-frontmatter.js');
  fs.writeFileSync(mutPath, mutated, 'utf8');

  const sk = path.join(dir, 'SKILL.md');
  fs.writeFileSync(sk, FM_OK + '\n```bash\ncp x /home/node/.openclaw/workspace/\n```\n', 'utf8');
  const r = spawnSync(process.execPath, [mutPath, sk], { encoding: 'utf8', timeout: 20000 });
  assert.strictEqual(r.status, 0, '变异后写死路径不再报红 → 说明新增判据真的在起作用');

  fs.rmSync(dir, { recursive: true, force: true });
});

console.log(`\n通过: ${passed}\n失败: ${failed}\n`);
process.exit(failed > 0 ? 1 : 0);
