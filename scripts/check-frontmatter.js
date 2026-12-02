#!/usr/bin/env node
/**
 * check-frontmatter.js — 让「装不上」这件事在提交时就报红
 *
 * 起因（知薇 2026-11-29《csb-metacognition 详细评审报告》MC-01）：
 *   SKILL.md:3 的 description 单引号未闭合，compatibility: 被拼进同一行。
 *   严格解析器（pyyaml 等）直接 ParserError → Skill 装不上；宽松解析器静默丢掉
 *   compatibility → 平台声明消失。修它只要一个换行，但它活到了 v2.2.0 ——
 *   因为 scripts = {}，没有任何 CI 会去解析自己的 frontmatter。
 *
 * 2026-12-02 追加（同报告 MC-07）：安装步骤里硬编码 /home/node/.openclaw/workspace/。
 *   对作者本机可用，对所有人不可用 —— 而「照着做」是这个仓唯一的产出方式。
 *   frontmatter 合法 ≠ 装得上：路径写死同样让人装不上，所以一并在这里判。
 *
 * 零依赖实现（不要求装 pyyaml / js-yaml）：只校验语法形态，不解释语义。
 * 跑法：node scripts/check-frontmatter.js [SKILL.md 路径]
 *   默认 SKILL.md；exit 0 = 合法，1 = 非法
 */
'use strict';
const fs = require('fs');
const path = require('path');

const file = process.argv[2] || path.join(__dirname, '..', 'SKILL.md');
const KEY_RE = /^([A-Za-z][\w-]*):[ \t]*(.*)$/;
const CONTINUATION_RE = /^(?:[ \t]+\S|[ \t]*$|- )/;

const errors = [];
const versionProblems = [];
const warns = [];

if (!fs.existsSync(file)) {
  console.error(`❌ 找不到文件: ${file}`);
  process.exit(1);
}

const text = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
const m = text.match(/^---\n([\s\S]*?)\n---\n/);
if (!m) {
  console.error(`❌ ${file}: 没有合法的 frontmatter（文件必须以 --- 开头，并有闭合 ---）`);
  process.exit(1);
}

const lines = m[1].split('\n');
const keys = new Map();
let lastKey = null;

lines.forEach((line, i) => {
  const ln = i + 2; // frontmatter 从文件第 2 行开始
  if (!line.trim() || line.trim().startsWith('#')) return;

  const hit = line.match(KEY_RE);
  if (!hit) {
    if (!CONTINUATION_RE.test(line)) {
      errors.push(`第 ${ln} 行：既不是 "key: value" 也不是缩进续行 → ${JSON.stringify(line)}`);
    }
    return;
  }

  const key = hit[1];
  let value = hit[2];
  if (keys.has(key)) errors.push(`第 ${ln} 行：重复键 "${key}"`);
  keys.set(key, value);
  lastKey = key;

  // 引号闭合检查：值是单引号/双引号开头，就必须以同一个引号收尾
  const q = value[0];
  if (q === '\'' || q === '"') {
    const trimmed = value.trimEnd();
    if (trimmed.length < 2 || trimmed[trimmed.length - 1] !== q) {
      errors.push(
        `第 ${ln} 行：键 "${key}" 的${q === '\'' ? '单' : '双'}引号未闭合 → ${JSON.stringify(value.slice(0, 60))}…\n` +
        `   常见成因：引号闭合后的内容被当成同行垃圾（下一个键粘上来了）。修法：把下一个键另起一行。`
      );
    } else {
      // 闭合引号之后如果还有非注释内容，同样是非法的
      const inner = trimmed.slice(1, -1);
      if (/'\s*\S/.test(inner) && q === '\'') {
        // 单引号内出现 " ' 后面紧跟非空白" 属可疑，但 YAML 允许 '' 转义，故只告警
        warns.push(`第 ${ln} 行：键 "${key}" 的单引号内含疑似未转义引号（YAML 需写成 '' 才安全）`);
      }
      if (/\S['"]\s*(?:[A-Za-z][\w-]*):/.test(trimmed)) {
        errors.push(
          `第 ${ln} 行：引号闭合后又出现 "key:"（键被粘进了别的键的值里）→ ${JSON.stringify(value.slice(0, 60))}…`
        );
      }
    }
  } else if (/\s[A-Za-z][\w-]*:\s/.test(value) && !value.trim().startsWith('{')) {
    // 行内出现 " xxx: " 且不是 flow mapping → 大概率是两行被粘成一行
    warns.push(`第 ${ln} 行：键 "${key}" 的值里出现 "xxx:" 形态，检查是否两个键粘成了一行`);
  }
});

for (const required of ['name', 'description']) {
  if (!keys.has(required)) errors.push(`缺少必填键 "${required}"`);
}

// 版本一致性（三处必须一致：VERSION / package.json / frontmatter metadata.version）
try {
  const root = path.dirname(path.resolve(file));
  const versionFile = path.join(root, 'VERSION');
  const pkgFile = path.join(root, 'package.json');
  const vFile = fs.existsSync(versionFile) ? fs.readFileSync(versionFile, 'utf8').trim() : null;
  const pkg = fs.existsSync(pkgFile) ? JSON.parse(fs.readFileSync(pkgFile, 'utf8')) : null;
  const meta = (keys.get('metadata') || '').match(/"version"\s*:\s*"([^"]+)"/);
  const metaV = meta ? meta[1] : null;
  const seen = [
    ['VERSION', vFile],
    ['package.json', pkg && pkg.version],
    ['frontmatter metadata.version', metaV],
  ].filter(([, v]) => v);
  const distinct = new Set(seen.map(([, v]) => v));
  if (distinct.size > 1) {
    versionProblems.push('版本不一致：' + seen.map(([n, v]) => `${n}=${v}`).join(' · '));
  } else if (!metaV) {
    warns.push('frontmatter 未声明 metadata.version，外部无法核对版本');
  }
} catch (e) {
  warns.push(`版本一致性检查跳过：${e.message}`);
}

// ── 安装步骤不得写死某台机器的绝对路径（MC-07）───────────────
// 只查 /home/<user>/ 与 /Users/<user>/ 这类「一定是某人本机」的形态；
// /usr/local/... 这类系统路径不在此列（那是跨机器通用的）。
const ABS_HOME = /(?:\/home\/[A-Za-z0-9_.-]+|\/Users\/[A-Za-z0-9_.-]+)\//g;
const absHits = new Set();
let absm;
while ((absm = ABS_HOME.exec(text)) !== null) {
  // 报出行号，便于直接改
  const line = text.slice(0, absm.index).split('\n').length;
  absHits.add(`第 ${line} 行：${absm[0]}`);
}
if (absHits.size) {
  for (const h of absHits) {
    errors.push(
      `安装指令写死了本机绝对路径 → ${h}\n` +
      `   后果：除作者外所有人照着抄都会写到不存在的目录（或覆盖别人的）。\n` +
      `   修法：用 <workspace> 占位符或 $OPENCLAW_WORKSPACE 变量。`
    );
  }
}

if (warns.length) warns.forEach((w) => console.log(`⚠️  NOTE: ${w}`));
if (errors.length) errors.forEach((e) => console.error(`❌ FAIL: ${e}`));
if (versionProblems.length) versionProblems.forEach((e) => console.error(`❌ FAIL: ${e}`));
if (errors.length || versionProblems.length) {
  if (errors.length) console.error(`\n${errors.length} 项检查失败 —— 严格 YAML 解析器下装不上，或安装步骤照抄会失败。`);
  if (versionProblems.length) console.error(`\n${versionProblems.length} 项版本一致性失败 —— VERSION / package.json / SKILL metadata 必须三处相同。`);
  process.exit(1);
}
console.log(`✅ frontmatter 合法（${keys.size} 个键：${[...keys.keys()].join(', ')}）`);
