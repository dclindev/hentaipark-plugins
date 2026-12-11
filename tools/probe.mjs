#!/usr/bin/env node
/*
 * hsck 端到端探活：用真实网络跑一遍插件本体，一条命令看出「站点还活不活」。
 *
 *   node tools/probe.mjs                # 自动取首页第一条作品
 *   node tools/probe.mjs --id 300932    # 指定作品 id
 *
 * 检查项：镜像探活（含 30x 自愈）→ 首页 → 分类分页 → 搜索 → 详情 → 播放直链 → 封面 → m3u8 可达。
 * 任何一项失败退出码 1，适合放进 CI 或手动巡检；不发版也能提前发现镜像又换了。
 */
import { readFileSync } from 'node:fs';
import { createContext, runInContext } from 'node:vm';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE = join(ROOT, 'sources', 'hsck.js');
const idFlag = process.argv.indexOf('--id');
const argId = idFlag >= 0 ? (process.argv[idFlag + 1] || '').trim() : '';

let manifest = null;
const logs = [];
const Park = {
  register(m) { manifest = m; return m; },
  error(code, message, extra) {
    const err = new Error(message || code);
    err.code = code;
    if (extra && extra.params) err.params = extra.params;
    return err;
  },
  html: { parse: (html) => ({ html }), text: (tree) => String(tree?.html || '').replace(/<[^>]+>/g, ' ').trim() },
  url: { parse: () => null, site: () => null, response: () => null },
};

const sandbox = {
  Park, console, URL, URLSearchParams, Date, Math, JSON, RegExp, Object, Array, String, Number,
  setTimeout, clearTimeout, TextEncoder, TextDecoder, fetch,
  atob: (v) => Buffer.from(String(v), 'base64').toString('binary'),
  btoa: (v) => Buffer.from(String(v), 'binary').toString('base64'),
};
sandbox.globalThis = sandbox;
runInContext(readFileSync(SOURCE, 'utf8'), createContext(sandbox), { filename: 'hsck.js', timeout: 5000 });
if (!manifest) {
  console.error('✘ 脚本没有调用 Park.register');
  process.exit(1);
}

const box = {};
const store = {
  get: (k, d) => (k in box ? box[k] : d),
  set: (k, v) => { box[k] = v; },
  flush: () => Promise.resolve(),
};
const http = {
  async get(url, opts = {}) {
    const target = new URL(url);
    for (const [k, v] of Object.entries(opts.params || {})) target.searchParams.set(k, String(v));
    const res = await fetch(target, {
      headers: opts.headers || {},
      redirect: opts.followRedirects === false ? 'manual' : 'follow',
      signal: AbortSignal.timeout(opts.timeout || 20000),
    });
    const text = await res.text();
    const headers = {};
    res.headers.forEach((v, k) => { headers[k.toLowerCase()] = v; });
    return { ok: res.ok, status: res.status, headers, url: res.url, text: () => text, json: () => JSON.parse(text) };
  },
};
const ctx = { ...manifest, _base: '', store, http, log: (entry) => logs.push(entry) };

const results = [];
const belongs = (host, list) => list.some((entry) => {
  const wildcard = entry.startsWith('*.');
  const domain = entry.replace(/^\*\./, '');
  return wildcard
    ? host.endsWith(`.${domain}`) && host.split('.').length === domain.split('.').length + 1
    : host === domain || host.endsWith(`.${domain}`);
});
async function step(label, fn) {
  const started = Date.now();
  try {
    const note = await fn();
    const ms = Date.now() - started;
    console.log(`✔ ${label}${note ? ` — ${note}` : ''} (${ms}ms)`);
    results.push({ label, ok: true });
    return note;
  } catch (err) {
    const ms = Date.now() - started;
    console.log(`✘ ${label} — ${err.code || 'ERROR'} ${err.message} (${ms}ms)`);
    results.push({ label, ok: false });
    return null;
  }
}

console.log(`插件 ${manifest.key} v${manifest.version} · 镜像家族 ${manifest.domains.join(' / ')}\n`);

let baseOrigin = '';
const base = await step('镜像探活（跟随镜像家族内 30x）', async () => {
  const hit = await ctx.base();
  baseOrigin = hit;
  const cached = box.origin || '(未写 store)';
  return `${hit}，store=${cached}`;
});
if (!base) {
  console.log('\n镜像全挂：站点换家族了，或本机到这些域名不通。');
  process.exit(1);
}

let pickId = argId;
await step('首页 latest', async () => {
  const r = await ctx.feed('latest', { page: 1 });
  if (!r.items.length) throw new Error('没有条目');
  if (!pickId) pickId = r.items[0].id;
  return `${r.items.length} 条，hasNext=${r.hasNext}，首条 ${String(r.items[0].title).slice(0, 24)}`;
});

await step('分类分页 crack p2', async () => {
  const r = await ctx.feed('crack', { page: 2 });
  return `${r.items.length} 条，page=${r.page}`;
});

await step('搜索 wd=STAR', async () => {
  const r = await ctx.search({ keyword: 'STAR', page: 1 });
  return `${r.items.length} 条`;
});

const detail = await step(`详情 id=${pickId}`, async () => {
  const d = await ctx.detail(pickId);
  const cover = typeof d.cover === 'string' ? d.cover : (d.cover && d.cover.url) || '';
  return `${String(d.title).slice(0, 24)} · 封面主机 ${cover ? new URL(cover).host : '无'}`;
});

let mediaUrl = '';
let mediaReferer = '';
await step('播放直链', async () => {
  const list = await ctx.videos(pickId);
  const first = list[0];
  if (!first) throw new Error('没有可播地址');
  mediaUrl = first.url;
  mediaReferer = first.headers?.Referer ?? first.headers?.referer ?? '';
  return `${first.format || 'unknown'} ${new URL(first.url).host}`;
});

/* 这一项直接照 App 原生播放器的规则校验：origin 和 Referer 必须落在 manifest.domains 内，
   否则手机上只会看到“站点没有声明有效的媒体权限”，接口再通也放不了。 */
await step('媒体权限（App 原生播放器规则）', async () => {
  const media = manifest.media || {};
  if (media.mode !== 'native' || media.scope !== 'session') {
    throw new Error(`media 应为 native + session，实际 ${media.mode}/${media.scope}`);
  }
  const origin = new URL(media.origin).hostname;
  if (!belongs(origin, manifest.domains)) throw new Error(`media.origin=${origin} 不在 domains 内`);
  if (!mediaReferer) throw new Error('videos() 没有返回 Referer');
  const refererHost = new URL(mediaReferer).hostname;
  if (!belongs(refererHost, manifest.domains)) throw new Error(`Referer=${mediaReferer} 不在 domains 内`);
  return `origin=${origin}，Referer=${refererHost}`;
});

if (detail) {
  await step('封面可取（带 Referer，取 1 字节）', async () => {
    const d = await ctx.detail(pickId);
    const cover = typeof d.cover === 'string' ? d.cover : (d.cover && d.cover.url) || '';
    if (!cover) throw new Error('没有封面地址');
    const res = await http.get(cover, { headers: manifest.imageHeaders || {}, followRedirects: true, timeout: 15000 });
    if (!res.ok && res.status !== 206) throw new Error(`HTTP ${res.status}`);
    return `${cover.slice(0, 56)}…`;
  });
}

if (mediaUrl) {
  await step('m3u8 可取', async () => {
    const res = await http.get(mediaUrl, { headers: mediaReferer ? {Referer: mediaReferer} : {}, timeout: 20000 });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const head = res.text().split('\n')[0].trim();
    if (!head.startsWith('#EXTM3U')) throw new Error('不是 m3u8 内容');
    return head;
  });
}

if (logs.length) console.log(`\n插件日志：${logs.map((l) => l.code || JSON.stringify(l)).join(', ')}`);
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} 通过${failed.length ? ' — 需要发版修复' : ' — 站点正常'}`);
process.exit(failed.length ? 1 : 0);
