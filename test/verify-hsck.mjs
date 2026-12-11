#!/usr/bin/env node
/*
 * hsck 插件——不依赖网络与 DOM 的那部分逻辑验证。
 *   node test/verify-hsck.mjs
 *
 * 覆盖：镜像候选校验与自动探测、媒体权限声明、播放地址解析、封面主机改写、条目映射、分页、feeds 表、清单一致性。
 * 数据取自真实接口响应（/api.php/provide/vod/）。
 */
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readManifest, sha256 } from '../tools/manifest.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const code = readFileSync(resolve(ROOT, 'sources/hsck.js'), 'utf8');
const { manifest, error } = readManifest(code, 'hsck.js');
if (error) {
  console.error('✘', error);
  process.exit(1);
}

const ctx = {
  ...manifest,
  _base: 'https://444.1mck.cc',
  logs: [],
  log(entry) { this.logs.push(entry); },
};

const checks = [];
const assert = (cond, msg) => { if (!cond) throw new Error(msg); };
async function check(name, fn) {
  try {
    await fn();
    checks.push({name, ok: true});
  } catch (err) {
    checks.push({name, ok: false, detail: err.message});
  }
}

// 真实接口行（节选）
const rowVod = {
  vod_id: 297648,
  vod_name: '新版破解HMN-924 赤ちゃんプレイ、ワンちゃんプレイ、S女プレイ… 僕好みの中出しプレイに全部付き合ってくれた彼女 新井リマ',
  vod_pic: 'https://23.225.11.173:8443/video/m3u8/2026/12/04/3a96178c/vod.jpg',
  vod_remarks: '1:59:01',
  vod_hits: 58399, vod_up: 29,
  vod_time: '2026-12-04 07:09:24',
  vod_play_url: 'https://t36.cdn2020.com/video/m3u8/2026/12/04/3a96178c/index.m3u8',
  vod_content: '',
  type_name: '骑兵破解',
};

const store = () => {
  const box = {};
  return {
    box,
    get(k, d) { return k in box ? box[k] : d; },
    set(k, v) { box[k] = v; },
    flush() { box.flushed = true; return Promise.resolve(); },
  };
};
const httpOk = (origin) => ({
  async get(url) {
    if (String(url).startsWith(origin)) return {ok: true, status: 200, json: () => ({list: []})};
    throw new Error('offline');
  },
});
const httpDead = {async get() { throw new Error('offline'); }};

/* App 原生播放器的权限规则（native/park-media/src/video_source.rs）：
   media.origin 与 videos().headers.Referer 的 host 必须落在 manifest.domains 内。
   镜像地址（444.009hsck.cc 的注册域是 009hsck.cc）不在声明域内，会直接被拒。 */
const belongs = (host, list) => list.some((entry) => {
  const wildcard = entry.startsWith('*.');
  const domain = entry.replace(/^\*\./, '');
  return wildcard
    ? host.endsWith(`.${domain}`) && host.split('.').length === domain.split('.').length + 1
    : host === domain || host.endsWith(`.${domain}`);
});
const hostOfUrl = (url) => new URL(url).hostname;

await check('没有站点域名设置项（用户零配置）', () => {
  assert(manifest.settings === undefined || (Array.isArray(manifest.settings) && manifest.settings.length === 0),
    `settings 应为空，实际 ${JSON.stringify(manifest.settings)}`);
});

await check('镜像候选：接受声明域家族下的 HTTPS 443 地址', () => {
  for (const origin of ['https://444.1mck.cc', 'https://444.009hsck.cc', 'https://444.010hsck.cc',
    'https://hsck.cc', 'https://hsck.net', 'https://www.hsck.pw', 'https://hsck.us', 'https://hscangku.com']) {
    assert(ctx.hostOfOrigin.call(ctx, origin) === origin.replace(/\/$/, ''), `${origin} 应被接受`);
  }
});

await check('镜像候选：拒绝站外 / http / 带端口 / 带凭据 / 仿冒名', () => {
  for (const origin of ['https://evil.example', 'http://444.1mck.cc', 'https://444.1mck.cc:8443',
    'https://user:pw@444.1mck.cc', 'https://444.1mck.cc/?a=1',
    'https://evilhsck.cc', 'https://hsck.cc.evil.com', 'https://444.009hsck.cc.evil.example']) {
    assert(ctx.hostOfOrigin.call(ctx, origin) === '', `${origin} 应被拒绝`);
  }
});

await check('自动探测：跳过不可用候选，选中可用镜像并写进 store', async () => {
  const s = store();
  const base = await ctx.base.call({...ctx, _base: '', store: s, http: httpOk('https://hsck.pw')});
  assert(base === 'https://hsck.pw', `实际 ${base}`);
  assert(s.box.origin === 'https://hsck.pw', 'store 未记住镜像');
});

await check('自动探测：优先用 store 里记住的镜像', async () => {
  const s = store();
  s.box.origin = 'https://hsck.us';
  const base = await ctx.base.call({...ctx, _base: '', store: s, http: httpOk('https://hsck.us')});
  assert(base === 'https://hsck.us', `实际 ${base}`);
});

await check('自动探测：全部失败抛 NETWORK', async () => {
  let code = '';
  try {
    await ctx.base.call({...ctx, _base: '', store: store(), http: httpDead});
  } catch (err) {
    code = err.code;
  }
  assert(code === 'NETWORK', `期望 NETWORK，实际 ${code || '未抛错'}`);
});

await check('自动探测：跟随 30x 到新镜像域名（轮换自愈）', async () => {
  const s = store();
  const http = {
    async get(url) {
      const u = String(url);
      if (u.startsWith('https://444.1mck.cc')) {
        return {ok: false, status: 301, headers: {location: 'https://444.009hsck.cc/api.php/provide/vod/?ac=list&pg=1'}};
      }
      if (u.startsWith('https://444.009hsck.cc')) return {ok: true, status: 200, json: () => ({list: []})};
      throw new Error('offline');
    },
  };
  const base = await ctx.base.call({...ctx, _base: '', store: s, http});
  assert(base === 'https://444.009hsck.cc', `实际 ${base}`);
  assert(s.box.origin === 'https://444.009hsck.cc', 'store 未记住新镜像');
});

await check('自动探测：拒绝跳到声明域外的 30x', async () => {
  let code = '';
  const http = {async get() { return {ok: false, status: 301, headers: {location: 'https://evil.example/x'}}; }};
  try {
    await ctx.base.call({...ctx, _base: '', store: store(), http});
  } catch (err) {
    code = err.code;
  }
  assert(code === 'NETWORK', `期望 NETWORK，实际 ${code || '未抛错'}`);
});

await check('自动探测：多跳轮换也能跟上（家族内 30x 链）', async () => {
  const s = store();
  const http = {
    async get(url) {
      const u = String(url);
      if (u.includes('444.1mck.cc')) return {ok: false, status: 301, headers: {location: 'https://444.009hsck.cc/api.php/provide/vod/?ac=list&pg=1'}};
      if (u.includes('444.009hsck.cc')) return {ok: false, status: 301, headers: {location: 'https://444.010hsck.cc/'}};
      if (u.includes('444.010hsck.cc')) return {ok: true, status: 200, json: () => ({list: []})};
      throw new Error('offline');
    },
  };
  const base = await ctx.base.call({...ctx, _base: '', store: s, http});
  assert(base === 'https://444.010hsck.cc', `实际 ${base}`);
});

await check('播放地址：单条直链', () => {
  assert(ctx.playUrlOf(rowVod) === rowVod.vod_play_url, '直链解析失败');
});

await check('播放地址：命名分段取第一条', () => {
  const raw = '第1集$https://cdn.example/a/index.m3u8$$$第2集$https://cdn.example/b/index.m3u8';
  assert(ctx.playUrlOf({vod_play_url: raw}) === 'https://cdn.example/a/index.m3u8', '分段解析失败');
});

await check('播放地址：空值返回空串', () => {
  assert(ctx.playUrlOf({}) === '' && ctx.playUrlOf({vod_play_url: '无'}) === '', '空值处理失败');
});

await check('媒体权限：media.origin 在声明域内（否则 App 报“站点没有声明有效的媒体权限”）', () => {
  const media = manifest.media || {};
  assert(media.mode === 'native', `mode 应为 native，实际 ${media.mode}`);
  assert(media.scope === 'session', `scope 应为 session，实际 ${media.scope}`);
  assert(belongs(hostOfUrl(media.origin), manifest.domains),
    `media.origin=${media.origin} 不在 domains 内（镜像地址换号后必不在，应使用稳定主域）`);
  assert(!media.domains || media.domains.length === 0, 'session 播放不应声明固定 CDN domains');
});

await check('媒体权限：videos() 的 Referer 在声明域内', async () => {
  const obj = {...ctx, api: async () => ({list: [rowVod]})};
  const [first] = await ctx.videos.call(obj, String(rowVod.vod_id));
  assert(first && first.format === 'hls', 'HLS 格式未标记');
  const headers = first.headers || {};
  const referer = headers.Referer ?? headers.referer;
  assert(!!referer, 'videos() 未返回 Referer');
  assert(belongs(hostOfUrl(referer), manifest.domains), `Referer=${referer} 不在 domains 内`);
});

await check('封面：/video/ 路径改写到播放主机（修复 IP+8443 不显示）', () => {
  const cover = ctx.coverOf(rowVod);
  assert(cover === 'https://t36.cdn2020.com/video/m3u8/2026/12/04/3a96178c/vod.jpg', `实际 ${cover}`);
});

await check('封面：/images/ 路径保持原地址', () => {
  const row = {...rowVod,
    vod_pic: 'https://23.225.11.173:8443/images/2026/12/03/a37fe44ee325454259e2f15589366162.jpg'};
  assert(ctx.coverOf(row) === row.vod_pic, `实际 ${ctx.coverOf(row)}`);
});

await check('封面：已经是域名时不动', () => {
  const row = {...rowVod, vod_pic: 'https://img.example.com/a/b/c.jpg'};
  assert(ctx.coverOf(row) === 'https://img.example.com/a/b/c.jpg', '被误改');
});

await check('封面：http 与非法地址返回空', () => {
  assert(ctx.coverOf({vod_pic: 'http://x/y.jpg'}) === '', 'http 未拒绝');
  assert(ctx.coverOf({vod_pic: 'not a url'}) === '', '非法地址未拒绝');
  assert(ctx.coverOf({}) === '', '缺字段未处理');
});

await check('条目映射：id/标题/封面/时长/播放量/点赞/番号', () => {
  const item = ctx.item(rowVod);
  assert(item.id === '297648', 'id');
  assert(item.cover.startsWith('https://t36.cdn2020.com/'), 'cover');
  assert(item.duration === '1:59:01', 'duration');
  assert(item.views === 58399 && item.likes === 29, 'views/likes');
  assert(item.workCode === 'HMN-924', `workCode=${item.workCode}`);
  assert(item.mediaKind === 'video' && item.coverAspect === 16 / 9, 'mediaKind/aspect');
});

await check('条目映射：非法 id 返回 null', () => {
  assert(ctx.item({vod_id: 'abc'}) === null, '应返回 null');
});

await check('分页：用接口 pagecount 判断 hasNext', () => {
  const data = {page: 2, pagecount: 2191, total: 43803, list: [rowVod]};
  const page = ctx.pageResult(data, 2);
  assert(page.page === 2 && page.hasNext === true, 'hasNext 错');
  assert(page.totalPages === 2191 && page.total === 43803, 'totalPages/total 错');
  assert(ctx.pageResult({...data, page: 2191}, 2191).hasNext === false, '末页仍为 true');
});

await check('分类表与 feeds 一一对应（父分类已剔除）', () => {
  const types = {jpyes: 7, cnsub: 8, jpsub: 9, jpno: 10, crack: 26, cnvid: 15, euhd: 21, animeplot: 22};
  const feedKeys = manifest.feeds.map(f => f.key).filter(k => k !== 'latest').sort();
  assert(JSON.stringify(feedKeys) === JSON.stringify(Object.keys(types).sort()), 'feeds 与类型表不一致');
  assert(manifest.defaultFeed === 'latest' || types[manifest.defaultFeed] !== undefined, 'defaultFeed 非法');
  for (const parent of [1, 2, 3, 4]) {
    assert(!Object.values(types).includes(parent), `父分类 ${parent} 不该出现在 feed 里（接口返回 total:0）`);
  }
});

await check('i18n：各语言键集合一致，且覆盖 description', () => {
  const locales = Object.keys(manifest.i18n || {});
  assert(locales.length > 0, '没有 i18n');
  const base = Object.keys(manifest.i18n[locales[0]]).sort().join('\n');
  for (const locale of locales) {
    assert(Object.keys(manifest.i18n[locale]).sort().join('\n') === base, `${locale} 的键与 ${locales[0]} 不一致`);
    assert(manifest.description in manifest.i18n[locale], `${locale} 缺少 description 翻译`);
  }
});

await check('清单与脚本一致（index.json）', () => {
  const index = JSON.parse(readFileSync(resolve(ROOT, 'index.json'), 'utf8'));
  const entry = index.sources.find(s => s.key === manifest.key);
  assert(!!entry, 'index.json 缺少条目');
  assert(entry.version === manifest.version, 'version 不一致');
  assert(entry.sha256 === sha256(code), 'sha256 未同步：node tools/build-index.mjs');
  assert(entry.apiVersion === 2, 'apiVersion 必须是 2');
  assert(entry.file === `sources/${manifest.key}.js`, 'file 必须指向 sources/<key>.js');
});

for (const c of checks) console.log(`${c.ok ? '✔' : '✘'} ${c.name}${c.ok ? '' : '\n    ' + c.detail}`);
const failed = checks.filter(c => !c.ok).length;
console.log(`\n${checks.length - failed}/${checks.length} 通过`);
process.exit(failed ? 1 : 0);
