#!/usr/bin/env node
// 发布前预检本地 skill 目录，并生成 push_files 的参数文件。用法见同目录上一级 SKILL.md。
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join, relative, sep } from 'node:path';

const NAME_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const OK_LICENSES = ['MIT', 'Apache-2.0', 'BSD-2-Clause', 'BSD-3-Clause', 'MPL-2.0'];
const MAX_NAME = 64, MAX_DESC = 1024, MAX_LINES = 500;
const SKIP = ['.DS_Store', '.git', 'node_modules'];

function unquote(v) { return v.replace(/^(['"])(.*)\1$/, '$2'); }

// 只解析 name / description / license 三个标量；description 支持 | 与 > 块写法。
function parseFrontmatter(text) {
  const lines = text.split('\n');
  if (lines[0].trim() !== '---') return null;
  const end = lines.findIndex(function (l, i) { return i > 0 && l.trim() === '---'; });
  if (end < 0) return null;
  const fm = lines.slice(1, end);
  function field(key) {
    const i = fm.findIndex(function (l) { return l.startsWith(key + ':'); });
    if (i < 0) return undefined;
    const inline = fm[i].slice(key.length + 1).trim();
    if (!/^[|>][-+]?\d*$/.test(inline)) return unquote(inline);
    const block = [];
    for (const l of fm.slice(i + 1)) {
      if (l.trim() === '') continue;
      if (!/^\s/.test(l)) break;
      block.push(l.trim());
    }
    return block.join(inline[0] === '>' ? ' ' : '\n');
  }
  return { name: field('name'), description: field('description'), license: field('license'), bodyLines: lines.length - end - 1 };
}

function check(model) {
  const errors = [], warnings = [];
  const skill = model.skill;
  if (!model.hasSkillMd) errors.push('目录里没有 SKILL.md');
  else if (!skill) errors.push('SKILL.md 没有合法的 frontmatter（首行 --- 且有闭合 ---）');
  else {
    const name = skill.name, desc = skill.description;
    if (!name) errors.push('frontmatter 缺 name');
    else {
      if (name.length > MAX_NAME) errors.push('name 超过 ' + MAX_NAME + ' 字符');
      if (!NAME_RE.test(name)) errors.push('name "' + name + '" 不符合 ^[a-z0-9]+(-[a-z0-9]+)*$');
      if (name !== model.dirName) errors.push('name "' + name + '" 与目录名 "' + model.dirName + '" 不一致，索引器按目录名定位');
    }
    if (!desc) errors.push('frontmatter 缺 description');
    else if (desc.length > MAX_DESC) errors.push('description ' + desc.length + ' 字符，超过 ' + MAX_DESC);
    if (skill.license) {
      if (/^(A?GPL|LGPL)/i.test(skill.license)) errors.push('license ' + skill.license + ' 是强传染协议，自动索引平台会拒收；用 MIT / Apache-2.0 / BSD / MPL-2.0');
      else if (!OK_LICENSES.includes(skill.license)) warnings.push('license "' + skill.license + '" 不是标准 SPDX 标识符，索引器可能忽略');
    }
    if (skill.bodyLines > MAX_LINES) warnings.push('正文 ' + skill.bodyLines + ' 行，超过建议的 ' + MAX_LINES + ' 行；大段资料移到 references/');
  }
  for (const f of model.files) {
    if (f.binary) errors.push(f.path + ' 是二进制文件，push_files 只能传文本');
    else if (/^(README|CHANGELOG|INSTALLATION)\.md$|^\.env/.test(f.path)) warnings.push(f.path + ' 不属于 skill 执行内容（文档或凭证），发布前确认是否真的需要');
  }
  return { errors: errors, warnings: warnings };
}

function walk(dir, out) {
  out = out || [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.includes(entry.name)) continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.isFile()) out.push(full);
  }
  return out;
}

function readText(full) {
  const buf = readFileSync(full);
  if (buf.includes(0)) return null;
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { return null; }
}

function selftest() {
  const fail = [];
  const ok = function (cond, msg) { if (!cond) fail.push(msg); };
  const fm = parseFrontmatter(['---', 'name: demo-skill', 'description: |', '  Use when X.', '  Does Y.', 'license: MIT', '---', 'body', ''].join('\n'));
  ok(fm && fm.name === 'demo-skill', 'name 解析');
  ok(fm && fm.description === 'Use when X.\nDoes Y.', '块状 description 解析');
  ok(fm && fm.license === 'MIT', 'license 解析');
  ok(parseFrontmatter('no frontmatter') === null, '无 frontmatter 应返回 null');
  const good = check({ dirName: 'demo-skill', hasSkillMd: true, skill: fm, files: [{ path: 'SKILL.md', binary: false }] });
  ok(good.errors.length === 0, '合规 skill 不应有 error: ' + good.errors.join('; '));
  const bad = check({ dirName: 'other-dir', hasSkillMd: true, skill: { name: 'Demo_Skill', description: 'x'.repeat(1025), license: 'GPL-3.0', bodyLines: 10 }, files: [{ path: 'logo.png', binary: true }] });
  ok(bad.errors.length === 5, '应报 5 个 error，实际 ' + bad.errors.length + ': ' + bad.errors.join('; '));
  const warn = check({ dirName: 'demo-skill', hasSkillMd: true, skill: { name: 'demo-skill', description: 'd', bodyLines: 501 }, files: [{ path: 'README.md', binary: false }] });
  ok(warn.errors.length === 0 && warn.warnings.length === 2, '应报 2 个 warning，实际 ' + warn.warnings.length);
  if (fail.length) { console.error('SELFTEST FAILED\n' + fail.join('\n')); process.exit(1); }
  console.log('selftest ok');
}

function main(argv) {
  if (argv[0] === '--selftest') return selftest();
  const dir = argv[0];
  if (!dir) {
    console.error('usage: node preflight.mjs <skill-dir> [--owner O --repo R --branch B --message M] [--root <repoPath>=<localPath>]... [--out push-args.json]\n       node preflight.mjs --selftest');
    process.exit(2);
  }
  const opt = { root: [] };
  for (let i = 1; i < argv.length; i += 2) {
    if (argv[i + 1] === undefined) break;
    const key = argv[i].replace(/^--/, '');
    if (key === 'root') opt.root.push(argv[i + 1]); else opt[key] = argv[i + 1];
  }
  const dirName = basename(dir);
  const files = walk(dir)
    .map(function (p) { return relative(dir, p).split(sep).join('/'); })
    .sort()
    .map(function (path) { const text = readText(join(dir, path)); return { path: path, text: text, binary: text === null }; });
  const skillMd = files.find(function (f) { return f.path === 'SKILL.md'; });
  const skill = skillMd && !skillMd.binary ? parseFrontmatter(skillMd.text) : null;
  const result = check({ dirName: dirName, hasSkillMd: !!skillMd, skill: skill, files: files });
  const report = {
    name: skill ? skill.name : null,
    files: files.map(function (f) { return { path: f.path, chars: f.text === null ? null : f.text.length }; }),
    errors: result.errors,
    warnings: result.warnings
  };
  if (result.errors.length) { console.log(JSON.stringify(report, null, 2)); process.exit(1); }
  if (opt.out) {
    const missing = ['owner', 'repo', 'branch', 'message'].filter(function (k) { return !opt[k]; });
    if (missing.length) { console.error('缺少 ' + missing.join(', ')); process.exit(2); }
    const pushFiles = files.map(function (f) { return { path: 'skills/' + dirName + '/' + f.path, content: f.text }; });
    for (const r of opt.root) {
      const eq = r.indexOf('=');
      pushFiles.push({ path: r.slice(0, eq), content: readFileSync(r.slice(eq + 1), 'utf8') });
    }
    writeFileSync(opt.out, JSON.stringify({ owner: opt.owner, repo: opt.repo, branch: opt.branch, message: opt.message, files: pushFiles }, null, 2));
    report.push = { out: opt.out, files: pushFiles.length };
  }
  console.log(JSON.stringify(report, null, 2));
}

main(process.argv.slice(2));
