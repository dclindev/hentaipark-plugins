#!/usr/bin/env node
/*
 * 从 sources/*.js 重建仓库索引 index.json。
 *
 *   node tools/build-index.mjs           # 重写 index.json
 *   node tools/build-index.mjs --check   # 只校验，不一致就退出码 1（CI 用）
 *
 * 索引格式按 App 的 RepoEntry 解析规则：
 *   条目取 url，缺 url 时取 file；非 http 开头则相对 index.json 解析。
 *   所以这里的 file 是相对仓库根的路径：sources/<key>.js。
 *   sha256 一旦存在 App 会强制校验，改脚本必须重建索引。
 *
 * 只有一个脚本副本：index.json 直接指向 sources/<key>.js，没有发布拷贝这一步。
 */
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readManifest, KEY_RE, VERSION_RE, TYPES, CATEGORIES, API_VERSION } from './manifest.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CHECK = process.argv.includes('--check');
const SRC_DIR = join(ROOT, 'sources');
const INDEX = join(ROOT, 'index.json');
const REPO_NAME = 'dclindev 的 HentaiPark 插件仓库';

const sha = (buf) => createHash('sha256').update(buf).digest('hex');
const problems = [];
const warn = (msg) => problems.push(msg);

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

  entries.push({
    key,
    name: manifest.name,
    version: manifest.version,
    minAppVersion: manifest.minAppVersion,
    type: manifest.type,
    category: manifest.category,
    description: manifest.description,
    file: `sources/${key || file.replace(/\.js$/, '')}.js`,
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
      for (const e of current.sources ?? []) {
        if (e.file && !existsSync(join(ROOT, e.file))) warn(`index.json 指向的文件不存在：${e.file}`);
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
console.log(`✔ 已重写 index.json（${entries.length} 个插件）`);
for (const e of entries) console.log(`  ${e.key} v${e.version} ${e.sha256.slice(0, 16)}… → ${e.file}`);
if (problems.length) process.exit(1);
