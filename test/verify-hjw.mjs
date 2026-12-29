#!/usr/bin/env node
/*
 * hjw 插件——不依赖网络的那部分逻辑验证。
 *   node test/verify-hjw.mjs
 *
 * 覆盖：清单与媒体权限、镜像探活与地址页刷新、列表卡片、分页、分类/标签目录、
 * 搜索与链接直达、作者主页、正文顺序（文字/图片/视频）、公告页兜底、封面与加密声明、index.json 同步。
 */
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadPlugin, parseDoc, belongs, createStore, createHttp } from '../tools/harness.mjs';
import { sha256 } from '../tools/manifest.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const { manifest, ctx } = loadPlugin(resolve(ROOT, 'sources/hjw.js'));
const SITE = 'https://haijiaowang.com';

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

const LIST_HTML = `<!doctype html><html><head>
<link rel="next" href="/category/hjcg/2/">
</head><body>
<div class="xqbj-main-menu">
  <a href="/tag/%E5%BF%BD%E7%95%A5/">忽略</a>
  <a href="/category/hjcg/">热门吃瓜</a>
  <a href="/category/hjll/">海角乱伦</a>
</div>
<div class="meritvideo-list">
  <div class="xqbj-list-rows">
    <div class="xqbj-list-rows-image">
      <a href="/archives/199732/" title="甲标题">
        <div class="xqbj-list-rows-image-title text-line-ellipsis-2"><h3>甲标题</h3></div>
        <div class="xqbj-list-rows-placard-item"><div class="xqbj-list-rows-image-group-item image_one_item is-video">
          <img data-image-preview="true" z-image-loader-url="\`https://pic.example.com/a.jpeg\`" src="https://pic.example.com/plain.jpeg">
        </div></div>
      </a>
      <div class="xqbj-list-rows-bottom"><div class="xqbj-list-rows-bottom-tags">
        <div class="xqbj-list-rows-bottom-tags-left">
          <a href="/author/930995/new/" class="xqbj-list-rows-bottom-tags-tag">
            <div class="user-avatar"><img z-image-loader-url="\`https://pic.example.com/avatar.jpeg\`"></div>
            <div class="xqbj-list-rows-bottom-tags-text">反差吃瓜</div>
          </a>
          <a href="/archives/199732/" class="xqbj-list-rows-bottom-tags-tag">
            <svg class="xqbj-icon-view icon-small"><use href="#icon-view"></use></svg>
            <div class="xqbj-list-rows-bottom-tags-text">664K+</div>
          </a>
        </div>
        <a href="/tag/%E5%90%8E%E5%85%A5/" class="xqbj-list-rows-bottom-tags-tag xqbj-list-rows-bottom-tags-btn"> 后入 </a>
      </div></div>
    </div>
  </div>
  <div class="xqbj-list-rows">
    <div class="xqbj-list-rows-image">
      <a href="/archives/199733/" title="乙标题">
        <div class="xqbj-list-rows-image-title text-line-ellipsis-2">乙标题</div>
        <div class="xqbj-list-rows-placard-item"><div class="xqbj-list-rows-image-group-item image_one_item is-video">
          <img src="https://pic.example.com/b.jpeg">
        </div></div>
      </a>
    </div>
  </div>
  <div class="xqbj-list-rows"><a class="rank-card" href="/user/1/">广告 / 用户卡</a></div>
  <div class="xqbj-list-rows"><a class="rank-card" href="/archives/199799/">没有封面容器的卡片</a></div>
</div>
<nav class="van-pagination1"><ul>
  <li class="van-pagination__item van-pagination__item--page total"><a href="/category/hjcg/155/">155</a></li>
  <li class="van-pagination__item next"><a href="/category/hjcg/2/"><i></i></a></li>
</ul></nav>
<form class="xqbj-list-rows"><input name="x"></form>
</body></html>`;

const DETAIL_HTML = `<!doctype html><html><body>
<div class="xqbj-main-container details">
  <h1 class="novel-title">测试标题</h1>
  <div class="detail-info-desc">
    <span class="is-desktop">2026-12-11 16:30:00发布</span>
    <span>3K+浏览</span>
    <span><a href="/category/hjcg/">热门吃瓜</a></span>
  </div>
  <div class="novel-info">
    <a href="/author/930995/new/"><div class="nav-user">
      <a class="title" href="/author/930995/new/"><h2>反差吃瓜</h2></a>
    </div></a>
  </div>
  <div class="tags-group2">
    <a href="/tag/%E5%90%8E%E5%85%A5/">后入</a>
    <a href="/tag/%E5%8F%8D%E5%B7%AE/">反差</a>
    <a href="https://evil.example/tag/x/">站外标签</a>
  </div>
  <div class="text text-content">
    <h2>小标题</h2>
    <p>第一段文字 &amp; 更多</p>
    <div class="defaultimg"><img z-image-loader-url="https://pic.example.com/1.jpeg" alt="1"></div>
    <p>第二段</p>
    <div class="videoplayer dplayer" data-video_id="199732" data-config='{"video":{"url":"https://hls.example.com/a/index.m3u8?auth=1","type":"hls","pic":"https://pic.example.com/poster.jpeg"}}'></div>
    <div class="videoplayer dplayer" data-video_id="199732" data-config='{"video":{"url":"https://hls.example.com/b/index.m3u8","type":"hls"}}'></div>
    <p>结尾</p>
    <script>alert(1)</script>
  </div>
  <div class="recommend-container">
    <div class="list"><a href="/archives/200001/"><div class="img"><img src="https://pic.example.com/r1.jpeg"></div><div class="text"><h3>推荐一</h3></div></a></div>
    <div class="list"><a href="/archives/200002/"><div class="img"><img src="https://pic.example.com/r2.jpeg"></div><div class="text"><h3>推荐二</h3></div></a></div>
  </div>
</div>
</body></html>`;

const NOTICE_HTML = `<!doctype html><html><body>
<h1 class="novel-title">回家的路</h1>
<div class="home-road">首页 / 回家的路</div>
<div class="home-road">
  <div class="home-road__row"><div class="home-road__label">最新地址：</div><a href="https://hjwang48.com/">https://hjwang48.com/</a></div>
  <div class="home-road__row"><div class="home-road__label">备用地址：</div><a href="https://hjwang47.com/">https://hjwang47.com/</a></div>
</div>
</body></html>`;

const TAGS_HTML = `<!doctype html><html><body>
<a href="/tag/%E5%90%8E%E5%85%A5/">后入(2365)</a>
<a href="/tag/%E4%B9%B1%E4%BC%A6/">乱伦(3203)</a>
<a href="/tag/%E5%90%8E%E5%85%A5/">后入(2365)</a>
</body></html>`;

const CHALLENGE_SEED = '0123456789abcdef01234567';
const CHALLENGE_SEED_2 = '89abcdef0123456789abcdef';
const CHALLENGE_HTML = `<!doctype html><html><head><meta charset="utf-8"><title>Loading</title></head><body>
<script>
/* 站点 2026-12 启用的工作量验证页（结构照实测页面，种子换成本地固定值）。 */
var c="${CHALLENGE_SEED}",n=0,r=0,t=Date.now();
try{var v=(sessionStorage.getItem("hjchn")||"0|0").split("|");}catch(e){}
for(;n<50000000;n++){if(sha256(c+":"+n).slice(0,3)==="000")break;}
document.cookie="hjv="+n; path=/; max-age=86400; SameSite=Lax"+(location.protocol==="https:"?"; Secure":"");
location.reload();
</script></body></html>`;
const challengeHtml = (seed) => CHALLENGE_HTML.replace(CHALLENGE_SEED, seed);

const authorListHtml = (ids, page, total) => `<!doctype html><html><body>
<div class="meritvideo-list">
${ids.map((id) => `<div class="xqbj-list-rows"><div class="xqbj-list-rows-image">
  <a href="/archives/${id}/" title="作者作品${id}"><div class="xqbj-list-rows-image-title">作者作品${id}</div></a>
</div></div>`).join('\n')}
</div>
<nav class="van-pagination1"><ul>
  <li class="van-pagination__item van-pagination__item--page total"><a href="/author/930996/new/page/${total}/">${total}</a></li>
  ${page < total ? `<li class="van-pagination__item next"><a href="/author/930996/new/page/${page + 1}/"><i></i></a></li>` : ''}
</ul></nav>
</body></html>`;

const PROMO_HTML = `<!doctype html><html><body><div class="text text-content">
<p>正文第一段</p>
<div class="defaultimg"><img src="https://pic.example.com/body.jpeg" alt="正图"></div>
<p>关键词：#测试</p>
<p>点击下方⬇️观看热门吃瓜相关视频</p>
<p><a href="/archives/200001/">底部推荐跳转</a></p>
<p></p>
<div class="defaultimg"><img src="https://pic.example.com/promo.jpeg" alt="推广图"></div>
<p style="text-align:right">最后编辑于: 2026 年 12 月 29 日</p>
</div></body></html>`;

const detailDoc = parseDoc(DETAIL_HTML);
const listDoc = parseDoc(LIST_HTML);
const withDoc = (doc, extra = {}) => ({...ctx, document: async () => doc, ...extra});

await check('清单：article / feed，名称、版本与最低本体版本合法', () => {
  assert(manifest.key === 'hjw', `key=${manifest.key}`);
  assert(manifest.name === '海角网', `name=${manifest.name}`);
  assert(manifest.type === 'article' && manifest.category === 'feed', `${manifest.type}/${manifest.category}`);
  assert(/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(manifest.version), `version=${manifest.version}`);
  assert(/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(manifest.minAppVersion), `minAppVersion=${manifest.minAppVersion}`);
  assert(manifest.defaultFeed === 'home', `defaultFeed=${manifest.defaultFeed}`);
  assert(manifest.feeds.some((feed) => feed.key === manifest.defaultFeed), 'defaultFeed 不在 feeds 中');
  const order = (manifest.settings || []).find((setting) => setting.key === 'authorOrder');
  assert(order?.type === 'select' && order.default === 'desc' && order.values.length === 2, '作者页排序设置无效');
});

await check('媒体权限：session + 稳定主域，Referer 落在声明域内', () => {
  const media = manifest.media || {};
  assert(media.mode === 'native' && media.scope === 'session', `${media.mode}/${media.scope}`);
  const origin = new URL(media.origin).hostname;
  assert(belongs(origin, manifest.domains), `media.origin=${media.origin} 不在 domains 内`);
  const referer = new URL(manifest.imageHeaders.Referer).hostname;
  assert(belongs(referer, manifest.domains), `Referer=${referer} 不在 domains 内`);
  assert(!media.domains || media.domains.length === 0, 'session 播放不应声明固定 CDN domains');
});

await check('加密图片：AES-CBC 密钥 16 字节、IV 16 字节', () => {
  const decrypt = manifest.imageDecrypt || {};
  assert(decrypt.type === 'aes-cbc', `type=${decrypt.type}`);
  assert(Buffer.byteLength(decrypt.key || '', 'utf8') === 16, `key=${decrypt.key}`);
  assert(Buffer.byteLength(decrypt.iv || '', 'utf8') === 16, `iv=${decrypt.iv}`);
});

await check('镜像候选：接受官方地址家族，拒绝站外 / http / 端口 / 凭据', () => {
  for (const origin of [SITE, 'https://www.hjw01.com', 'https://hjw01.com',
    'https://hjwang47.com', 'https://hjwang48.com', 'https://hjwang99.com']) {
    assert(ctx.hostOfOrigin.call(ctx, origin) === origin, `${origin} 应被接受`);
  }
  for (const origin of ['https://evil.example', 'http://haijiaowang.com',
    'https://haijiaowang.com:8443', 'https://user:pw@haijiaowang.com',
    'https://haijiaowang.com/?a=1', 'https://hjwang48.com.evil.example',
    'https://evil-hjwang48.com']) {
    assert(ctx.hostOfOrigin.call(ctx, origin) === '', `${origin} 应被拒绝`);
  }
});

await check('自动探测：跳过不可用候选，选中可用镜像并写进 store', async () => {
  const store = createStore();
  const http = createHttp(async (url) => {
    if (String(url).startsWith('https://hjwang48.com/')) {
      return new Response(LIST_HTML, {status: 200, headers: {'Content-Type': 'text/html'}});
    }
    throw new Error('offline');
  });
  const base = await ctx.base.call({...ctx, _base: '', store, http});
  assert(base === 'https://hjwang48.com', `实际 ${base}`);
  assert(store.box.origin === 'https://hjwang48.com', 'store 未记住镜像');
});

await check('自动探测：优先用 store 里记住的镜像', async () => {
  const store = createStore({origin: 'https://hjw01.com'});
  const http = createHttp(async (url) => {
    if (String(url).startsWith('https://hjw01.com/')) {
      return new Response(LIST_HTML, {status: 200, headers: {'Content-Type': 'text/html'}});
    }
    throw new Error('offline');
  });
  const base = await ctx.base.call({...ctx, _base: '', store, http});
  assert(base === 'https://hjw01.com', `实际 ${base}`);
});

await check('自动探测：跟随镜像家族内 30x（换号自愈）', async () => {
  const store = createStore();
  const http = createHttp(async (url) => {
    const value = String(url);
    if (value.startsWith('https://haijiaowang.com/')) {
      return new Response('', {status: 301, headers: {location: 'https://hjwang48.com/'}});
    }
    if (value.startsWith('https://hjwang48.com/')) {
      return new Response(LIST_HTML, {status: 200, headers: {'Content-Type': 'text/html'}});
    }
    throw new Error('offline');
  });
  const base = await ctx.base.call({...ctx, _base: '', store, http});
  assert(base === 'https://hjwang48.com', `实际 ${base}`);
});

await check('自动探测：拒绝声明家族外的 30x', async () => {
  let code = '';
  const store = createStore();
  const http = createHttp(async () => new Response('', {status: 301, headers: {location: 'https://evil.example/'}}));
  try {
    await ctx.base.call({...ctx, _base: '', store, http});
  } catch (err) {
    code = err.code;
  }
  assert(code === 'NETWORK', `期望 NETWORK，实际 ${code || '未抛错'}`);
});

await check('自动探测：全部失败抛 NETWORK', async () => {
  let code = '';
  const store = createStore();
  const http = createHttp(async () => { throw new Error('offline'); });
  try {
    await ctx.base.call({...ctx, _base: '', store, http});
  } catch (err) {
    code = err.code;
  }
  assert(code === 'NETWORK', `期望 NETWORK，实际 ${code || '未抛错'}`);
});

await check('访问验证：识别 Loading 工作量验证页，普通页面不误判', () => {
  assert(ctx.challengeOf(CHALLENGE_HTML) === CHALLENGE_SEED, '未提取挑战种子');
  assert(ctx.challengeOf(LIST_HTML) === '', '普通列表页被误判为验证页');
  assert(ctx.challengeOf('<html><head><title>Just a moment...</title></head></html>') === '', '其它验证页被误判为站点工作量验证');
});

await check('访问验证：种子切换时连续重算 nonce、更新 hjv Cookie，探活恢复', async () => {
  let challenges = 0;
  let rootRequests = 0;
  const nodeSeeds = [CHALLENGE_SEED, CHALLENGE_SEED_2, CHALLENGE_SEED_2];
  const http = createHttp(async (url, opts) => {
    const target = new URL(url);
    if (target.origin !== SITE) throw new Error('offline');
    if (target.pathname !== '/') return new Response('<html><body></body></html>', {status: 200, headers: {'Content-Type': 'text/html'}});
    const nodeSeed = nodeSeeds[Math.min(rootRequests, nodeSeeds.length - 1)];
    rootRequests += 1;
    const cookie = String(opts.headers?.Cookie || '');
    const nonce = /(?:^|;\s*)hjv=(\d+)/.exec(cookie)?.[1] || '';
    const valid = nonce !== '' && createHash('sha256').update(`${nodeSeed}:${nonce}`).digest('hex').startsWith('000');
    if (!valid) {
      challenges += 1;
      return new Response(challengeHtml(nodeSeed), {status: 403, headers: {'Content-Type': 'text/html; charset=utf-8'}});
    }
    return new Response(LIST_HTML, {status: 200, headers: {'Content-Type': 'text/html; charset=utf-8'}});
  });
  const cookies = {
    async get(url) { return http.getCookies(url); },
    async set(url, values) { http.setCookies(url, values); },
    async clear(url) { http.clearCookies(url); },
  };
  const store = createStore();
  const base = await ctx.base.call({...ctx, _base: '', store, http, cookies});
  assert(base === SITE, `实际 ${base}`);
  assert(store.box.origin === SITE, 'store 未记住镜像');
  assert(challenges === 2, `应连续处理两轮挑战，实际 ${challenges}`);
  assert(rootRequests === 3, `首页共请求 3 次（两次挑战 + 一次成功），实际 ${rootRequests}`);
  const saved = http.getCookies(SITE + '/').hjv || '';
  assert(saved !== '', 'hjv Cookie 未保存');
  assert(createHash('sha256').update(`${CHALLENGE_SEED_2}:${saved}`).digest('hex').startsWith('000'), '保存的 nonce 不满足最新种子的 000 前缀');
});

await check('地址页刷新：只收镜像家族地址并记入 store', async () => {
  const store = createStore();
  const http = createHttp(async () => new Response(`
    <a href="https://hjwang48.com/">https://hjwang48.com/</a>
    <a href="https://www.hjw01.com/">https://www.hjw01.com/</a>
    <a href="https://evil.example/">https://evil.example/</a>
  `, {status: 200, headers: {'Content-Type': 'text/html'}}));
  await ctx.refreshMirrors.call({...ctx, store, http}, 'https://haijiaowang.com');
  const mirrors = store.box.mirrors || [];
  assert(mirrors.includes('https://hjwang48.com'), `mirrors=${mirrors}`);
  assert(mirrors.includes('https://www.hjw01.com'), `mirrors=${mirrors}`);
  assert(!mirrors.includes('https://evil.example'), '收进了站外地址');
  assert(Number(store.box.mirrorsAt) > 0, 'mirrorsAt 未写入');
});

await check('分页路径：首页 / 热门 / 周榜 / 月榜 / 今日 / 分类 / 标签', () => {
  const cases = [
    ['home', 1, '', '/'],
    ['home', 3, '', '/page/3/'],
    ['hot', 2, '', '/order/hot/page/2/'],
    ['week', 2, '', '/order/hot-week/page/2/'],
    ['month', 1, '', '/order/hot-month/'],
    ['today', 2, '', '/order/today/page/2/'],
    ['category', 2, '/category/hjcg/', '/category/hjcg/2/'],
    ['tag', 2, '/tag/%E5%90%8E%E5%85%A5/', '/tag/%E5%90%8E%E5%85%A5/2/'],
  ];
  for (const [key, page, value, expected] of cases) {
    assert(ctx.pathFor.call(ctx, key, page, value) === expected, `${key} p${page} 实际 ${ctx.pathFor.call(ctx, key, page, value)}`);
  }
  let code = '';
  try { ctx.pathFor.call(ctx, 'nope', 1); } catch (err) { code = err.code; }
  assert(code === 'CONFIG', '未知分类未抛 CONFIG');
});

await check('列表卡片：id / 标题 / 封面（剥反引号）/ 作者 / 浏览量 / 标签', () => {
  const page = ctx.cards.call(withDoc(listDoc), listDoc, 1);  assert(page.items.length === 2, `items=${page.items.length}`);
  const first = page.items[0];
  assert(first.id === '199732', `id=${first.id}`);
  assert(first.title === '甲标题', `title=${first.title}`);
  assert(first.cover === 'https://pic.example.com/a.jpeg', `cover=${first.cover}`);
  assert(first.authors[0] === '反差吃瓜', `authors=${first.authors}`);
  assert(first.views === 664000, `views=${first.views}`);
  assert(first.tags[0] === '后入', `tags=${first.tags}`);
  assert(first.mediaKind === 'article', `mediaKind=${first.mediaKind}`);
  assert(page.items[1].cover === 'https://pic.example.com/b.jpeg', `第二张 cover=${page.items[1].cover}`);
  assert(page.hasNext === true, 'hasNext 错');
  assert(page.totalPages === 155, `totalPages=${page.totalPages}`);
});

await check('列表卡片：无作品列表容器抛 PARSE，空列表只记日志', () => {
  let code = '';
  try { ctx.cards.call(withDoc(parseDoc('<html><body></body></html>')), parseDoc('<html><body></body></html>'), 1); } catch (err) { code = err.code; }
  assert(code === 'PARSE', `期望 PARSE，实际 ${code || '未抛错'}`);
  const emptyDoc = parseDoc('<html><body><div class="meritvideo-list"></div></body></html>');
  const page = ctx.cards.call(withDoc(emptyDoc), emptyDoc, 1);
  assert(page.items.length === 0 && page.hasNext === false, '空列表返回错');
});

await check('搜索：文章搜索路径与分页', async () => {
  const seen = [];
  const obj = {
    ...ctx,
    document: async (path) => { seen.push(path); return listDoc; },
  };
  const page = await ctx.search.call(obj, {keyword: '反差', page: 2});
  assert(seen[0] === '/search_contents/%E5%8F%8D%E5%B7%AE/2/', `path=${seen[0]}`);
  assert(page.items.length === 2 && page.page === 2, '搜索分页错');
  const empty = await ctx.search.call(obj, {keyword: '   ', page: 1});
  assert(empty.items.length === 0 && empty.hasNext === false, '空关键词未返回空列表');
});

await check('作者主页：resolveContentLink 只识别声明家族内的作者页', () => {
  const current = ctx.resolveContentLink.call(ctx, 'https://www.hjw01.com/author/930995/new/');
  assert(current?.type === 'search' && current.url === SITE + '/author/930995/new/', JSON.stringify(current));
  const hot = ctx.resolveContentLink.call(ctx, SITE + '/author/930995/hot/');
  assert(hot?.type === 'search' && hot.url === SITE + '/author/930995/hot/', JSON.stringify(hot));
  assert(ctx.resolveContentLink.call(ctx, 'https://evil.example/author/930995/new/') === null, '站外作者页未拒绝');
  assert(ctx.resolveContentLink.call(ctx, SITE + '/author/930995/new/?x=1') === null, '带查询参数未拒绝');
  assert(ctx.resolveContentLink.call(ctx, SITE + '/archives/199732/') === null, '非作者页应返回 null');
});

await check('链接直达：标签 / 分类 / 作者链接按原路径分页，站外链接拒绝', async () => {
  const seen = [];
  const obj = {...ctx, document: async (path) => { seen.push(path); return listDoc; }};
  await ctx.searchLink.call(obj, 'https://haijiaowang.com/tag/%E5%90%8E%E5%85%A5/2/', {page: 1});
  assert(seen[0] === '/tag/%E5%90%8E%E5%85%A5/', `path=${seen[0]}`);
  await ctx.searchLink.call(obj, 'https://www.hjw01.com/category/hjcg/', {page: 3});
  assert(seen[1] === '/category/hjcg/3/', `path=${seen[1]}`);
  const author = await ctx.searchLink.call(obj, 'https://www.hjw01.com/author/930995/new/', {page: 2});
  assert(seen[2] === '/author/930995/new/page/2/', `path=${seen[2]}`);
  assert(author.items.length === 2 && author.page === 2, '作者页未复用列表卡片解析');
  await ctx.searchLink.call(obj, SITE + '/author/930995/hot/', {page: 1});
  assert(seen[3] === '/author/930995/hot/', `path=${seen[3]}`);
  let code = '';
  try { await ctx.searchLink.call(obj, 'https://evil.example/tag/x/', {page: 1}); } catch (err) { code = err.code; }
  assert(code === 'CONFIG', `站外链接应拒绝，实际 ${code || '未抛错'}`);
});

await check('作者主页升序：反向映射站点分页并反转页内条目', async () => {
  const docs = {
    '/author/930996/new/': parseDoc(authorListHtml([1006, 1005], 1, 3)),
    '/author/930996/new/page/3/': parseDoc(authorListHtml([1002, 1001], 3, 3)),
    '/author/930996/new/page/2/': parseDoc(authorListHtml([1004, 1003], 2, 3)),
  };
  const seen = [];
  const obj = {
    ...ctx,
    config: {authorOrder: 'asc'},
    document: async (path) => {
      seen.push(path);
      if (!docs[path]) throw Object.assign(new Error('missing'), {code: 'NOT_FOUND'});
      return docs[path];
    },
  };
  const first = await ctx.searchLink.call(obj, SITE + '/author/930996/new/', {page: 1});
  assert(seen.join('|') === '/author/930996/new/|/author/930996/new/page/3/', `首屏路径=${seen.join('|')}`);
  assert(first.items.map((item) => item.id).join(',') === '1001,1002', `首屏顺序=${first.items.map((item) => item.id)}`);
  assert(first.page === 1 && first.hasNext === true && first.totalPages === 3, JSON.stringify({page: first.page, hasNext: first.hasNext, totalPages: first.totalPages}));
  seen.length = 0;
  const second = await ctx.searchLink.call(obj, SITE + '/author/930996/new/', {page: 2});
  assert(seen.join('|') === '/author/930996/new/page/2/', `第二屏路径=${seen.join('|')}`);
  assert(second.items.map((item) => item.id).join(',') === '1003,1004', `第二屏顺序=${second.items.map((item) => item.id)}`);
  seen.length = 0;
  const last = await ctx.searchLink.call(obj, SITE + '/author/930996/new/', {page: 3});
  assert(seen.join('|') === '/author/930996/new/', `末屏路径=${seen.join('|')}`);
  assert(last.items.map((item) => item.id).join(',') === '1005,1006', `末屏顺序=${last.items.map((item) => item.id)}`);
  assert(last.hasNext === false, '末屏 hasNext 应为 false');
  seen.length = 0;
  const beyond = await ctx.searchLink.call(obj, SITE + '/author/930996/new/', {page: 4});
  assert(seen.length === 0 && beyond.items.length === 0 && beyond.hasNext === false, '超出总页数应直接返回空页');
});

await check('分类目录：从导航取 12 个叶子分类，忽略全部分类', async () => {
  const values = await ctx.catalog.call(withDoc(listDoc), 'category', 1);
  assert(values.length === 2, `values=${values.length}`);
  assert(values[0].value === '/category/hjcg/' && values[0].label === '热门吃瓜', JSON.stringify(values));
});

await check('标签目录：剥掉计数，路径保持编码，去重', async () => {
  const values = await ctx.catalog.call(withDoc(parseDoc(TAGS_HTML)), 'tag', 1);
  assert(values.length === 2, `values=${values.length}`);
  assert(values[0].value === '/tag/%E5%90%8E%E5%85%A5/' && values[0].label === '后入', JSON.stringify(values[0]));
  assert(values[1].label === '乱伦', JSON.stringify(values[1]));
});

await check('动态筛选项：只接受 feed 作用域与对应标签', async () => {
  const obj = withDoc(listDoc);
  const values = await ctx.filterOptions.call(obj, {scope: 'feed', feed: 'category', filter: 'category', values: {}});
  assert(values.length === 2, `values=${values.length}`);
  let code = '';
  try { await ctx.filterOptions.call(obj, {scope: 'feed', feed: 'tag', filter: 'category'}); } catch (err) { code = err.code; }
  assert(code === 'CONFIG', '错配未拒绝');
});

await check('多选分类：校验目录成员，游标保留分支进度', async () => {
  const docs = {
    '/category/hjcg/': parseDoc(LIST_HTML),
    '/category/hjll/': parseDoc(LIST_HTML.replace(/19973[23]/g, (id) => id === '199732' ? '199742' : '199743')),
  };
  const obj = {...ctx, document: async (path) => {
    if (!docs[path]) throw Object.assign(new Error('missing'), {code: 'NOT_FOUND'});
    return docs[path];
  }};
  const first = await ctx.feed.call(obj, 'category', {page: 1, options: {category: ['/category/hjcg/', '/category/hjll/']}});
  assert(first.items.length === 2 && first.hasNext, '首屏错');
  const state = JSON.parse(first.cursor);
  assert(state.paths.length === 2 && state.pages.some((value) => value === 2), JSON.stringify(state));
  const second = await ctx.feed.call(obj, 'category', {page: 2, cursor: first.cursor, options: {category: ['/category/hjcg/', '/category/hjll/']}});
  assert(second.items.length === 2, `第二屏 ${second.items.length}`);
  let code = '';
  try {
    await ctx.feed.call(obj, 'category', {page: 1, options: {category: ['/category/nope/']}});
  } catch (err) { code = err.code; }
  assert(code === 'CONFIG', '目录外值未拒绝');
});

await check('正文顺序：文字 → 图片 → 文字 → 视频（重复 id 自动去重）→ 文字', () => {
  const body = ctx.articleBody.call(ctx, detailDoc, SITE);
  assert(body.blocks.map((block) => block.type).join(',') === 'text,text,image,text,video,video,text',
    body.blocks.map((block) => block.type).join(','));
  assert(body.blocks.filter((block) => block.type === 'image')[0].url === 'https://pic.example.com/1.jpeg', '图片地址错');
  assert(body.videos.has('199732') && body.videos.has('199732_2'), [...body.videos.keys()].join(','));
  assert(body.videos.get('199732').format === 'hls', 'HLS 格式未识别');
  assert(body.videos.get('199732').preview === 'https://pic.example.com/poster.jpeg', '播放器封面错');
});

await check('正文清理：移除“点击下方…”推广提示、推荐跳转与配图，保留正文图片', () => {
  const body = ctx.articleBody.call(ctx, parseDoc(PROMO_HTML), SITE);
  assert(body.blocks.map((block) => block.type).join(',') === 'text,image,text,text', body.blocks.map((block) => block.type).join(','));
  assert(body.blocks[1].url === 'https://pic.example.com/body.jpeg', `保留的图片=${body.blocks[1].url}`);
  const allText = body.blocks.filter((block) => block.type === 'text').map((block) => block.text).join('\n');
  assert(!allText.includes('点击下方') && !allText.includes('底部推荐跳转') && !allText.includes('推广图'), allText);
  assert(allText.includes('关键词：#测试') && allText.includes('最后编辑于: 2026 年 12 月 29 日'), '正文关键词或编辑时间被误删');
});

await check('详情：标题 / 正文 / 封面 / 作者 / 标签 / 日期 / 浏览量 / 推荐', async () => {
  const detail = await ctx.detail.call(withDoc(detailDoc), '199732');
  assert(detail.title === '测试标题', detail.title);
  assert(detail.blocks.length === 7, `blocks=${detail.blocks.length}`);
  assert(detail.cover === 'https://pic.example.com/1.jpeg', detail.cover);
  assert(detail.authors[0] === '反差吃瓜', detail.authors);
  assert(detail.authorSearch?.url === SITE + '/author/930995/new/', JSON.stringify(detail.authorSearch));
  assert(detail.tags.join(',') === '后入,反差', detail.tags);
  assert(detail.tagLinks[0].url === SITE + '/tag/%E5%90%8E%E5%85%A5/', detail.tagLinks[0].url);
  assert(detail.uploaded === '2026-12-11 16:30:00', detail.uploaded);
  assert(detail.views === 3000, detail.views);
  assert(detail.related.length === 2, `related=${detail.related && detail.related.length}`);
});

await check('详情：公告页（无正文模板）回退到 .home-road', async () => {
  const detail = await ctx.detail.call(withDoc(parseDoc(NOTICE_HTML)), '195418');
  assert(detail.blocks.length === 1 && detail.blocks[0].type === 'text', JSON.stringify(detail.blocks));
  assert(detail.blocks[0].text.includes('最新地址'), detail.blocks[0].text);
});

await check('播放：默认取第一路，指定集数取对应地址', async () => {
  const obj = withDoc(detailDoc);
  const first = await ctx.videos.call(obj, '199732', '_');
  assert(first[0].format === 'hls', first[0].format);
  assert(first[0].url === 'https://hls.example.com/a/index.m3u8?auth=1', first[0].url);
  assert(belongs(new URL(first[0].headers.Referer).hostname, manifest.domains), 'Referer 不在声明域内');
  const second = await ctx.videos.call(obj, '199732', '199732_2');
  assert(second[0].url === 'https://hls.example.com/b/index.m3u8', second[0].url);
});

await check('播放：没有视频时抛 UNSUPPORTED', async () => {
  let code = '';
  try {
    await ctx.videos.call(withDoc(parseDoc(NOTICE_HTML)), '195418');
  } catch (err) {
    code = err.code;
  }
  assert(code === 'UNSUPPORTED', `期望 UNSUPPORTED，实际 ${code || '未抛错'}`);
});

await check('图片地址：剥反引号，拒绝 http / 端口 / IP / data', () => {
  assert(ctx.imageUrlOf.call(ctx, '`https://pic.example.com/a.jpeg`', SITE) === 'https://pic.example.com/a.jpeg', '反引号未剥');
  for (const value of ['http://pic.example.com/a.jpeg', 'https://pic.example.com:8443/a.jpeg',
    'https://1.2.3.4/a.jpeg', 'data:image/png;base64,xxx', 'javascript:alert(1)']) {
    assert(ctx.imageUrlOf.call(ctx, value, SITE) === '', `${value} 应被拒绝`);
  }
});

await check('播放地址：只接受 HTTPS、无凭据、无端口', () => {
  assert(ctx.mediaUrlOf.call(ctx, 'https://hls.example.com/a.m3u8?auth=1', SITE) === 'https://hls.example.com/a.m3u8?auth=1', '正常地址被拒');
  for (const value of ['http://hls.example.com/a.m3u8', 'https://user:pw@hls.example.com/a.m3u8', 'https://hls.example.com:8443/a.m3u8']) {
    assert(ctx.mediaUrlOf.call(ctx, value, SITE) === '', `${value} 应被拒绝`);
  }
});

await check('计数：K / M / 万 与非法值', () => {
  assert(ctx.countOf.call(ctx, '664K+') === 664000, '664K+');
  assert(ctx.countOf.call(ctx, '1M+') === 1000000, '1M+');
  assert(ctx.countOf.call(ctx, '1.2万') === 12000, '1.2万');
  assert(ctx.countOf.call(ctx, '3') === 3, '3');
  assert(ctx.countOf.call(ctx, '') === undefined && ctx.countOf.call(ctx, 'abc') === undefined, '非法值');
  assert(ctx.viewsOf.call(ctx, '3K+浏览') === 3000, 'viewsOf');
});

await check('i18n：各语言键集合一致，名称与 description 有翻译', () => {
  const locales = Object.keys(manifest.i18n || {});
  assert(locales.length === 7, `locales=${locales.length}`);
  const base = Object.keys(manifest.i18n[locales[0]]).sort().join('\n');
  for (const locale of locales) {
    assert(Object.keys(manifest.i18n[locale]).sort().join('\n') === base, `${locale} 键不一致`);
    assert(manifest.name in manifest.i18n[locale], `${locale} 缺名称翻译`);
    assert(manifest.description in manifest.i18n[locale], `${locale} 缺 description 翻译`);
  }
  for (const feed of manifest.feeds) {
    assert(feed.label in manifest.i18n.en, `feed ${feed.key} 缺翻译`);
  }
});

await check('index.json 与脚本一致（版本 + sha256 + file）', () => {
  const code = readFileSync(resolve(ROOT, 'sources/hjw.js'), 'utf8');
  const index = JSON.parse(readFileSync(resolve(ROOT, 'index.json'), 'utf8'));
  const entry = index.sources.find((item) => item.key === manifest.key);
  assert(!!entry, 'index.json 缺少条目');
  assert(entry.version === manifest.version, 'version 不一致');
  assert(entry.sha256 === sha256(code), 'sha256 未同步：node tools/build-index.mjs');
  assert(entry.apiVersion === 2, 'apiVersion 必须是 2');
  assert(entry.file === 'sources/hjw.js', `file=${entry.file}`);
  assert(entry.type === 'article' && entry.category === 'feed', `${entry.type}/${entry.category}`);
});

for (const result of checks) {
  console.log(`${result.ok ? '✔' : '✘'} ${result.name}${result.ok ? '' : '\n    ' + result.detail}`);
}
const failed = checks.filter((item) => !item.ok).length;
console.log(`\n${checks.length - failed}/${checks.length} 通过`);
process.exit(failed ? 1 : 0);
