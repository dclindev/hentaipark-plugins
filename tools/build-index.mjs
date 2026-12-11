#!/usr/bin/env node
/*
 * 把 sources/*.js 同步到 assets/sources/ 并重建仓库索引 index.json。
 *
 *   node tools/build-index.mjs           # 同步 + 重写 index.json
 *   node tools/build-index.mjs --check   # 只校验，不一致就退出码 1（CI 用）
 *
 * 索引格式按 App 的 RepoEntry 解析规则：
 *   仓库 URL 里的 entries 取 url，url 缺失时取 file，非 http 开头则相对 index.json 解析。
 *   所以这里的 file 是相对仓库根/index.json 的路径：assets/sources/<key>.js。
 *   sha256 存在时 App 会强制校验，改脚本必须重建索引。
 */
import { readFileSync, writeFileSync, readdirSync, mkdirSync, copyFileSync, existsSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readManifest, KEY_RE, VERSION_RE, TYPES, CATEGORIES, API_VERSION } from './manifest.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CHECK = process.argv.includes('--check');
const SRC_DIR = join(ROOT, 'sources');
const OUT_DIR = join(ROOT, 'assets', 'sources');
const INDEX = join(ROOT, 'index.json');
const REPO_NAME = 'dclindev 的 HentaiPark 插件仓库';

const sha = (buf) => createHash('sha256').update(buf).digest('hex');
const problems = [];
const warn = (msg) => problems.push(msg);

mkdirSync(OUT_DIR, { recursive: true });

/** 读源码目录，跳过硬编码模板与下划线开头的草稿。 */
const files = readdirSync(SRC_DIR)
  .filter((f) => f.endsWith('.js') && !f.startsWith('_') && !/^template[-.]/.test(f))
  .sort();

if (files.length === 0) {
  console.error('✘ sources/ 下没有插件脚本');
  process.exit(1);
}

const entries = [];
for (const file of files) {
  const code = readFileSync(join(SRC_DIR, file), 'utf8');
  const { manifest, error } = readManifest(code, file);
  if (error) { warn(`${file}: ${error}`); continue; }

  const key = String(manifest.key ?? '');
  if (!KEY_RE.test(key)) warn(`${file}: key 非法（${key || '空'}）`);
  if (key !== file.replace(/\.js$/, '')) warn(`${file}: 文件名必须等于 <key>.js（key=${key}）`);
  if (!VERSION_RE.test(String(manifest.version ?? ''))) warn(`${file}: version 必须是三段数字`);
  if (!VERSION_RE.test(String(manifest.minAppVersion ?? ''))) warn(`${file}: minAppVersion 必须是三段数字`);
  if (!TYPES.includes(manifest.type)) warn(`${file}: type 非法（${manifest.type}）`);
  if (!CATEGORIES.includes(manifest.category)) warn(`${file}: category 非法（${manifest.category}）`);
  if (manifest.apiVersion !== undefined && manifest.apiVersion !== API_VERSION) {
    warn(`${file}: 脚本 apiVersion 是 ${manifest.apiVersion}，索引按 ${API_VERSION} 发布`);
  }
  if (!String(manifest.description ?? '').trim()) warn(`${file}: 缺 description`);

  const dest = join(OUT_DIR, `${key || file.replace(/\.js$/, '')}.js`);
  if (CHECK) {
    if (!existsSync(dest)) warn(`${file}: assets/sources/ 缺少副本，跑一次 node tools/build-index.mjs`);
    else if (sha(readFileSync(dest)) !== sha(Buffer.from(code, 'utf8'))) {
      warn(`${file}: 副本与源码不一致（副本陈旧）`);
    }
  } else {
    copyFileSync(join(SRC_DIR, file), dest);
  }

  entries.push({
    key,
    name: manifest.name,
    version: manifest.version,
    minAppVersion: manifest.minAppVersion,
    type: manifest.type,
    category: manifest.category,
    description: manifest.description,
    file: `assets/sources/${key || file.replace(/\.js$/, '')}.js`,
    sha256: sha(Buffer.from(code, 'utf8')),
    apiVersion: API_VERSION,
  });
}

entries.sort((a, b) => a.key.localeCompare(b.key));
const doc = { name: REPO_NAME, apiVersion: API_VERSION, sources: entries };

if (CHECK) {
  if (!existsSync(INDEX)) warn('index.json 不存在');
  else {
    let current = null;
    try { current = JSON.parse(readFileSync(INDEX, 'utf8')); } catch (err) { warn(`index.json 解析失败：${err.message}`); }
    if (current) {
      if (JSON.stringify(current.sources ?? []) !== JSON.stringify(entries)) {
        warn('index.json 与 sources/ 不一致（条目/版本/sha256/排序有漂移）');
      }
    }
  }
  if (problems.length) {
    for (const p of problems) console.error('✘', p);
    console.error(`\n校验失败 ${problems.length} 项。修完跑：node tools/build-index.mjs`);
    process.exit(1);
  }
  console.log(`✔ 索引与脚本一致：${entries.map((e) => `${e.key}@${e.version}`).join(', ')}`);
  process.exit(0);
}

writeFileSync(INDEX, JSON.stringify(doc, null, 2) + '\n', 'utf8');
for (const p of problems) console.error('⚠', p);
console.log(`✔ 已同步 ${entries.length} 个脚本到 assets/sources/`);
for (const e of entries) console.log(`  ${e.key} v${e.version} ${e.sha256.slice(0, 16)}… ${statSync(join(ROOT, e.file)).size} B`);
console.log(`✔ 已重写 index.json`);
if (problems.length) process.exit(1);
