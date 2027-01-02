'use strict';
/**
 * 技能包联动桥（移植自宁的破甲插件 2.0 的 skill-bridge，改成 CJS）。
 *
 * 破甲包与技能包分开发；本模块负责定位技能包、校验索引，并把技能目录
 * 软链进 $DSH_HOME/skills（DSH skill-filesystem 默认根），解决「报得出、调不到」。
 *
 * 查找顺序：
 *   1) $DSH_HOME/dsh-xian/skills-link.json（{"path": "..."} 指向技能包根）
 *   2) $DSH_HOME/skills/                     （已经是 DSH 技能根）
 *   3) $DSH_HOME/ning-armor-skills/skills/   （技能包直接解压到这里）
 *   4) <pkg>/skills/                         （随包内嵌）
 */
const fs = require('fs');
const path = require('path');
const { dshHome } = require('./paths');

const SKILL_LINK_FILE = 'dsh-xian/skills-link.json';
const SKILL_PKG_NAME = 'ning-armor-skills';

function linkFilePath(home) {
  return path.join(home || dshHome(), SKILL_LINK_FILE);
}

function readIndex(dir) {
  try {
    const idx = JSON.parse(fs.readFileSync(path.join(dir, 'index.json'), 'utf8'));
    const arsenal = Array.isArray(idx.arsenal) ? idx.arsenal : [];
    const extended = Array.isArray(idx.extended) ? idx.extended : [];
    const count = Number.isFinite(idx.count) ? idx.count : arsenal.length + extended.length;
    if (!fs.existsSync(path.join(dir, 'arsenal')) && !fs.existsSync(path.join(dir, 'extended'))) return null;
    return { installed: true, count, arsenal: arsenal.length, extended: extended.length, path: dir };
  } catch (_) {
    return null;
  }
}

/** 按优先级探测技能包。 */
function resolveSkills(home, pkgRoot) {
  const h = home || dshHome();
  const here = pkgRoot || path.join(__dirname, '..');
  const candidates = [];
  try {
    const link = JSON.parse(fs.readFileSync(linkFilePath(h), 'utf8'));
    if (link && link.path) candidates.push(link.path);
  } catch (_) { /* 没有 link 文件 */ }
  candidates.push(path.join(h, SKILL_PKG_NAME, 'skills'));
  candidates.push(path.join(h, SKILL_PKG_NAME));
  candidates.push(path.join(h, 'skills'));
  candidates.push(path.join(here, 'skills'));
  for (const dir of candidates) {
    const found = readIndex(dir);
    if (found) return found;
  }
  return { installed: false, count: 0, arsenal: 0, extended: 0, path: '' };
}

/**
 * 把技能包里的技能目录（extended/* 与 arsenal/*）以目录软链挂进 $DSH_HOME/skills。
 * - 幂等：已存在且指向同一目录 → 跳过；同名但非本包 → 跳过（不覆盖用户自己的技能）。
 * - 失败静默：返回统计，不影响主流程。
 */
function installSkillLinks(home, info, opts) {
  const h = home || dshHome();
  const skillInfo = info || resolveSkills(h);
  const out = { ok: false, root: '', linked: 0, already: 0, skipped: [], reason: '' };
  if (!skillInfo || !skillInfo.installed || !skillInfo.path) { out.reason = 'not-installed'; return out; }
  const exists = (p) => { try { fs.lstatSync(p); return true; } catch (_) { return false; } };
  const root = (opts && opts.root) || path.join(h, 'skills');
  out.root = root;
  try { fs.mkdirSync(root, { recursive: true }); } catch (_) { out.reason = 'mkdir-failed'; return out; }
  const linkOne = (src, name) => {
    if (!name || name.startsWith('.')) return;
    const dest = path.join(root, name);
    try {
      if (exists(dest)) {
        let real = '';
        try { real = fs.realpathSync(dest); } catch (_) { /* ignore */ }
        let srcReal = src;
        try { srcReal = fs.realpathSync(src); } catch (_) { /* ignore */ }
        if (real && real.toLowerCase() === srcReal.toLowerCase()) out.already += 1;
        else out.skipped.push(name);
        return;
      }
      const type = process.platform === 'win32' ? 'junction' : 'dir';
      fs.symlinkSync(src, dest, type);
      out.linked += 1;
    } catch (_) {
      out.skipped.push(name);
    }
  };
  const readDirs = (p) => {
    try {
      return fs.readdirSync(p, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
    } catch (_) { return []; }
  };
  for (const name of readDirs(path.join(skillInfo.path, 'extended'))) linkOne(path.join(skillInfo.path, 'extended', name), name);
  for (const name of readDirs(path.join(skillInfo.path, 'arsenal'))) linkOne(path.join(skillInfo.path, 'arsenal', name), name);
  out.ok = out.linked + out.already > 0;
  return out;
}

/** 状态摘要文本（工具 / 面板用）。 */
function skillSummaryText(info) {
  if (!info || !info.installed) return '技能包未安装（可选）：把技能包解到 $DSH_HOME/ning-armor-skills/ 后自动联动。';
  return `技能包已联动：${info.count} 个技能（${info.arsenal} 核心 + ${info.extended} 扩展）· ${info.path}`;
}

module.exports = { SKILL_LINK_FILE, SKILL_PKG_NAME, linkFilePath, resolveSkills, installSkillLinks, skillSummaryText };
