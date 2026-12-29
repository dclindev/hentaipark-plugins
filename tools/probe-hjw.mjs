#!/usr/bin/env node
/*
 * hjw 端到端探活：用真实网络跑一遍插件本体。
 *
 *   node tools/probe-hjw.mjs                # 从热门吃瓜取第一条，自动挑带视频的帖子
 *   node tools/probe-hjw.mjs --id 199732    # 指定帖子
 *
 * 检查项：镜像探活 + 地址页刷新 → 首页 → 分类分页 → 标签 → 文章搜索 → 详情 →
 * 作者主页 → 封面解密（AES-CBC 解出 JPEG/PNG）→ 播放直链 → 媒体权限 → m3u8 可达。
 * 任何一项失败退出码 1，适合放进 CI 或手动巡检。
 */
import { readFileSync } from 'node:fs';
import { createDecipheriv } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadPlugin } from './harness.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE = join(ROOT, 'sources', 'hjw.js');
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const idFlag = process.argv.indexOf('--id');
const argId = idFlag >= 0 ? (process.argv[idFlag + 1] || '').trim() : '';

const { manifest, ctx, store, logs } = loadPlugin(SOURCE);
const results = [];

const belongs = (host, domains) => domains.some((entry) => {
  const wildcard = entry.startsWith('*.');
  const domain = entry.replace(/^\*\./, '');
  return wildcard
    ? host.endsWith(`.${domain}`) && host.split('.').length === domain.split('.').length + 1
    : host === domain || host.endsWith(`.${domain}`);
});

function imageKind(buffer) {
  if (!buffer || buffer.length < 12) return '';
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'jpeg';
  if (buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP') return 'webp';
  if (buffer.subarray(0, 4).toString('ascii') === 'GIF8') return 'gif';
  return '';
}

async function fetchBytes(url, headers = {}) {
  const res = await fetch(url, {
    headers: {'User-Agent': UA, ...headers},
    redirect: 'follow',
    signal: AbortSignal.timeout(25000),
  });
  return {ok: res.ok, status: res.status, bytes: Buffer.from(await res.arrayBuffer())};
}

async function step(label, fn) {
  const started = Date.now();
  try {
    const note = await fn();
    const ms = Date.now() - started;
    console.log(`✔ ${label}${note ? ` — ${note}` : ''} (${ms}ms)`);
    results.push({label, ok: true});
    return note;
  } catch (err) {
    const ms = Date.now() - started;
    console.log(`✘ ${label} — ${err.code || 'ERROR'} ${err.message} (${ms}ms)`);
    results.push({label, ok: false});
    return null;
  }
}

console.log(`插件 ${manifest.key} v${manifest.version} · ${manifest.type}/${manifest.category}\n`);

const base = await step('镜像探活（含地址页刷新）', async () => {
  const hit = await ctx.base();
  return `${hit}，store=${store.box.origin || '(未写)'}`;
});
if (!base) {
  console.log('\n镜像全挂：站点换域名了，或本机到这些域名不通。');
  process.exit(1);
}

let homeCount = 0;
await step('首页 latest p1', async () => {
  const page = await ctx.feed('home', {page: 1});
  homeCount = page.items.length;
  if (!page.items.length) throw new Error('没有条目');
  return `${page.items.length} 条，hasNext=${page.hasNext}，首条 ${String(page.items[0].title).slice(0, 20)}`;
});

await step('首页 p2', async () => {
  const page = await ctx.feed('home', {page: 2});
  return `${page.items.length} 条，page=${page.page}`;
});

let catItems = [];
await step('分类：热门吃瓜 p1', async () => {
  const page = await ctx.feed('category', {page: 1, options: {category: ['/category/hjcg/']}});
  catItems = page.items;
  if (!page.items.length) throw new Error('没有条目');
  return `${page.items.length} 条，hasNext=${page.hasNext}`;
});

await step('分类：热门吃瓜 p2', async () => {
  const page = await ctx.feed('category', {page: 2, options: {category: ['/category/hjcg/']}});
  return `${page.items.length} 条，page=${page.page}`;
});

const catalog = await step('分类目录', async () => {
  const values = await ctx.catalog('category', 1);
  return `${values.length} 项：${values.map((item) => item.label).slice(0, 4).join(' / ')}…`;
});

const tags = await step('标签目录 p1', async () => {
  const values = await ctx.catalog('tag', 1);
  return `${values.length} 项：${values.map((item) => item.label).slice(0, 4).join(' / ')}…`;
});

if (tags) {
  await step('标签单选项', async () => {
    const value = await ctx.catalog('tag', 1);
    const page = await ctx.feed('tag', {page: 1, options: {tagPage: 1, tag: [value[0].value]}});
    if (!page.items.length) throw new Error('没有条目');
    return `${value[0].label}：${page.items.length} 条`;
  });
}

await step('文章搜索 反差', async () => {
  const page = await ctx.search({keyword: '反差', page: 1});
  return `${page.items.length} 条，hasNext=${page.hasNext}`;
});

if (catalog) {
  await step('分类链接直达', async () => {
    const page = await ctx.searchLink('https://haijiaowang.com/category/hjcg/', {page: 1});
    return `${page.items.length} 条`;
  });
}

/* 从分类列表里挑一条带视频的帖子；公告页没有视频，跳过。 */
let detail = null;
let detailId = argId || '';
const detailNote = await step('详情（自动选带视频的帖子）', async () => {
  const candidates = detailId
    ? [{id: detailId, title: '(指定)'}]
    : catItems.slice(0, 6).map((item) => ({id: item.id, title: item.title}));
  if (!candidates.length) throw new Error('分类没有可用的条目');
  let readable = null;
  for (const item of candidates) {
    let current;
    try {
      current = await ctx.detail(item.id);
    } catch (_) {
      continue;
    }
    if (!readable) readable = {id: item.id, detail: current};
    if (current.blocks.some((block) => block.type === 'video')) {
      detailId = item.id;
      detail = current;
      break;
    }
  }
  if (!detail) {
    if (!readable) throw new Error('详情全部失败');
    detailId = readable.id;
    detail = readable.detail;
  }
  if (detail.blocks.some((block) => block.type === 'text' && /^点击下方/.test(block.text))) {
    throw new Error('底部推广提示未清理');
  }
  const videos = detail.blocks.filter((block) => block.type === 'video').length;
  const images = detail.blocks.filter((block) => block.type === 'image').length;
  return `id=${detailId}，${String(detail.title).slice(0, 22)}，文字/图片/视频=${detail.blocks.length}/${images}/${videos}`;
});

let authorUrl = '';
let authorTotalPages = 0;
if (detail) {
  await step('作者主页（详情 → 作者作品列表）', async () => {
    if (!detail.authorSearch?.url) throw new Error('详情没有作者主页链接');
    const resolved = ctx.resolveContentLink(detail.authorSearch.url);
    if (!resolved || resolved.type !== 'search' || resolved.url !== detail.authorSearch.url) {
      throw new Error('作者主页链接无法识别');
    }
    const first = await ctx.searchLink(resolved.url, {page: 1});
    if (!first.items.length) throw new Error('作者主页没有作品');
    authorUrl = resolved.url;
    authorTotalPages = first.totalPages || 1;
    let note = `${first.items.length} 条，hasNext=${first.hasNext}`;
    if (first.hasNext) {
      const second = await ctx.searchLink(resolved.url, {page: 2});
      if (!second.items.length) throw new Error('作者主页第二页没有作品');
      note += `，p2 ${second.items.length} 条`;
    }
    return note;
  });

  await step('作者主页升序（站点设置）', async () => {
    if (!authorUrl) throw new Error('没有作者主页地址');
    if (authorTotalPages <= 1) return '只有一页，跳过升序翻页';
    const descLast = await ctx.searchLink(authorUrl, {page: authorTotalPages});
    const previous = ctx.config;
    ctx.config = {...(previous || {}), authorOrder: 'asc'};
    try {
      const first = await ctx.searchLink(authorUrl, {page: 1});
      const expected = [...descLast.items].reverse().map((item) => item.id).join(',');
      const actual = first.items.map((item) => item.id).join(',');
      if (!actual || actual !== expected) throw new Error('升序首屏与站点末页反向顺序不一致');
      if (first.hasNext !== (authorTotalPages > 1)) throw new Error('升序首屏 hasNext 错误');
      const second = await ctx.searchLink(authorUrl, {page: 2});
      if (!second.items.length) throw new Error('升序第二屏没有作品');
      return `总页数=${authorTotalPages}，升序首屏 ${first.items.length} 条，第二屏 ${second.items.length} 条`;
    } finally {
      ctx.config = previous;
    }
  });

  await step('封面可取且能解密', async () => {
    if (!detail.cover) throw new Error('详情没有封面');
    const {ok, status, bytes} = await fetchBytes(detail.cover, manifest.imageHeaders || {});
    if (!ok) throw new Error(`HTTP ${status}`);
    let plain = bytes;
    let kind = imageKind(plain);
    if (!kind && manifest.imageDecrypt) {
      const {key, iv} = manifest.imageDecrypt;
      try {
        const decipher = createDecipheriv('aes-128-cbc', Buffer.from(key, 'utf8'), Buffer.from(iv, 'utf8'));
        plain = Buffer.concat([decipher.update(bytes), decipher.final()]);
        kind = imageKind(plain);
      } catch (_) { /* 下面统一报错。 */ }
    }
    if (!kind) throw new Error(`解密后不是图片（${bytes.length} 字节）`);
    return `${kind} ${plain.length} 字节 · ${new URL(detail.cover).host}`;
  });
}

let mediaUrl = '';
let mediaReferer = '';
if (detail) {
  const videoBlock = detail.blocks.find((block) => block.type === 'video');
  if (!videoBlock) {
    console.log('⚠ 详情没有视频块：这帖只有图文，跳过播放检查');
  } else {
    await step(`播放直链（${videoBlock.id}）`, async () => {
      const list = await ctx.videos(detailId, videoBlock.id);
      const first = list[0];
      if (!first) throw new Error('没有可播地址');
      mediaUrl = first.url;
      mediaReferer = first.headers?.Referer ?? first.headers?.referer ?? '';
      return `${first.format || 'unknown'} ${new URL(first.url).host}`;
    });
  }
}

await step('媒体权限（App 原生播放器规则）', async () => {
  const media = manifest.media || {};
  if (media.mode !== 'native' || media.scope !== 'session') {
    throw new Error(`media 应为 native + session，实际 ${media.mode}/${media.scope}`);
  }
  const origin = new URL(media.origin).hostname;
  if (!belongs(origin, manifest.domains)) throw new Error(`media.origin=${origin} 不在 domains 内`);
  if (mediaUrl) {
    if (!mediaReferer) throw new Error('videos() 没有返回 Referer');
    const refererHost = new URL(mediaReferer).hostname;
    if (!belongs(refererHost, manifest.domains)) throw new Error(`Referer=${mediaReferer} 不在 domains 内`);
    return `origin=${origin}，Referer=${refererHost}`;
  }
  return `origin=${origin}（本次无视频）`;
});

if (mediaUrl) {
  await step('m3u8 可取', async () => {
    const res = await fetch(mediaUrl, {
      headers: {'User-Agent': UA, ...(mediaReferer ? {Referer: mediaReferer} : {})},
      signal: AbortSignal.timeout(25000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const head = (await res.text()).split('\n')[0].trim();
    if (!head.startsWith('#EXTM3U')) throw new Error('不是 m3u8 内容');
    return head;
  });
}

if (logs.length) console.log(`\n插件日志：${logs.map((entry) => entry.code || JSON.stringify(entry)).join(', ')}`);
const failed = results.filter((item) => !item.ok);
console.log(`\n${results.length - failed.length}/${results.length} 通过${failed.length ? ' — 需要修复' : ' — 站点正常'}`);
process.exit(failed.length ? 1 : 0);
