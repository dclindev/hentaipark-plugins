# hsck（黄色仓库）插件 —— 结构勘察与验证报告

插件文件：[sources/hsck.js](../sources/hsck.js)（v0.0.4） · 已装进 `upstream/assets/sources/hsck.js`

## 0.0 v0.0.4：去掉「站点域名」设置，改自动探测镜像

插件不再提供任何设置项（站点页没有「站点设置」区块）。镜像处理改成内部逻辑：

1. 候选顺序：`store` 里记住的 → `https://444.1mck.cc` → `https://hsck.net` → `https://hsck.pw` → `https://hsck.us`；
2. 每个候选先用 `GET /api.php/provide/vod/?ac=list&pg=1`（8 秒超时）探活，返回 `{list:[...]}` 才算可用；
3. 成功的 origin 写进插件私有 `store`（`origin` 键），下次直接用，省掉探测；
4. 候选只接受声明域下的 HTTPS 443、无端口、无凭据地址；全部失败抛 `NETWORK`（显示「站点暂时无法访问」+ 重试）。

## 0.1 v0.0.3：分类标签修正

**症状**：前四个标签（日韩AV / 国产系列 / 欧美 / 成人动漫）点进去是空的，而且名字和后面的标签重复。

**根因**（实测接口）：`t=1` 这类父分类没有直属作品 —

```
GET /api.php/provide/vod/?ac=list&t=1&pg=1   → {"pagecount":1,"total":0,"list":[]}
GET /api.php/provide/vod/?ac=list&t=26&pg=2  → {"pagecount":2191,"total":43803,...}
```

而且多选不被支持：`t=7,8,9,10` 的 `total` 仍是 96805（= 只有 7 的数量），说明逗号列表只取第一个 id。
父分类没法靠接口合并，所以直接去掉这四个父标签，改成有真实内容的叶子分类 + 一个「最近更新」（不带 `t`，全站按更新时间）。

| 标签 | t | 站点计数 |
| --- | --- | --- |
| 最近更新 | （不带 t） | total 296058 |
| 日本有码 | 7 | 96805 |
| 无码中文字幕 | 8 | 5113 |
| 有码中文字幕 | 9 | 36184 |
| 日本无码 | 10 | 21415 |
| 骑兵破解 | 26 | 43803 |
| 国产视频 | 15 | 47891 |
| 欧美高清 | 21 | 44590 |
| 动漫剧情 | 22 | 261 |

顺带加了 `playdata.php` 兜底：`GET /playdata.php?id=<id>&sid=1&nid=1` 返回 `{ok:true,p:{url}}`，
当接口没给 `vod_play_url` 时用它取播放地址（这条路不需要 `count.php` 的手势校验）。

## 0.2 v0.0.2：封面与播放的根因修复

**症状**：卡片只有标题和时长，没有海报。

**根因**：真实卡片的封面属性是

```html
<a class="stui-vodlist__thumb lazyload" href="/v5/297648-1-1.html"
   data-original="https://23.225.11.173:8443/video/m3u8/2026/12/04/3a96178c/vod.jpg">
```

`IP + 8443 端口`。App 的图片走原生 HTTP（`HttpService._httpUri` 只校验 scheme/host/userinfo，所以 URL 本身不被拒），但这台主机是按域名签发证书的，
用 IP 访问时主机名校验失败，移动网络下 8443 也常被拦，结果就是封面静默失败。

**修复**：站点开了 maccms 采集接口 `GET /api.php/provide/vod/?ac=detail`，其 `vod_pic` 和 `vod_play_url` **共用同一个 hash 目录**：

```
vod_pic       https://23.225.11.173:8443/video/m3u8/2026/12/04/3a96178c/vod.jpg
vod_play_url  https://t36.cdn2020.com/video/m3u8/2026/12/04/3a96178c/index.m3u8
```

实测 `https://t36.cdn2020.com/video/m3u8/2026/12/04/3a96178c/vod.jpg` → **200 image/jpeg**。
所以插件把 `/video/` 开头的封面改写到**该条目自己播放地址的主机**上（主机不写死，CDN 轮换 t35/t36 也自动跟随）。
`/images/<日期>/<md5>.jpg` 这类在 CDN 上 404（实测），保持原地址；如果你的网络到 `23.225.11.173:8443` 不通，这类仍显示占位图。

**顺带把播放也换掉了**：`ac=detail` 直接返回 `vod_play_url`（HLS 直链），不再需要 `POST /static/count.php` 的手势/时间差校验，
播放链路从「GET 详情 → 正则抠 AK → POST → base64 解码」简化成「一次接口 → m3u8」。

## 1. 站点事实（实测）

| 项 | 结论 | 证据 |
| --- | --- | --- |
| 主域 | `hsck.net` → 302 → `444.1mck.cc`（镜像轮换） | 直接请求 `hsck.net` 被重定向 |
| CMS / 模板 | 苹果CMS V10 + **首涂(stui)** 模板 | `/statics/css/stui_default.css`、`/static/js/home.js`、`var maccms={...}` |
| 分类列表 | `/vodtype/{tid}-{page}.html` | `/vodtype/1.html` 分页器指向 `1-2.html` … `1-5083.html` |
| 搜索 | `/vodsearch/{关键词}----------{page}---.html` | `丝袜` → 20 页，第 2 页 `…----------2---.html` |
| 详情 | `/v5/{id}-1-1.html` | `canonical` 与站内链接一致 |
| 列表卡片 | `.stui-vodlist__box` > `a.stui-vodlist__thumb[href][data-original]` + `h4.title a` + `.pic-text` | 抓到真实 outerHTML |
| 广告卡 | 同结构但 `href` 指向站外 → 必须按 `/v5/` 过滤 | 首页首屏 13 张卡片全是站外广告 |
| 详情页海报 | **没有作品海报**，正文只有广告图 | 详情页正文抓取，图片全是广告域 |
| 关联列表 | 详情页「精选内容」含 10 条，**第一条是作品自己** | 详情页正文抓取 |
| 播放地址 | 页面内联脚本 `AID/ASID/ANID/AK` + **POST `/static/count.php`** → `{ok:true,u:"<base64 URL>"}` | 详情页内联脚本原文 |
| 播放器 | `atob(u)` 后塞进 `/static/player/dplayer.html` 的 iframe | 同上 |

## 2. 插件做法（v0.0.3）

- **域名**：`hsck.net / hsck.pw / hsck.us / 1mck.cc` 声明在 `domains`；可用镜像由插件自动探测并记进 `store`，**没有站点设置项**（见第 0.0 节）。
- **数据源**：`/api.php/provide/vod/?ac=detail`（`pg`/`t`/`wd`/`ids`），一次拿到名称、封面、时长、播放量、点赞、发布时间、播放地址。
- **标签**：8 个叶子分类 + 「最近更新」（不带 `t`），父分类已剔除（见第 0.1 节）。
- **搜索**：同一接口带 `wd`，分页带 `pg`。
- **详情**：`ac=detail&ids=ID`；`chapters: null` + `singleChapterId: '_'`；正文取 `vod_content`（多为空）。
- **封面**：`/video/` 开头改写到该条目播放主机，其余保留原地址（见第 0.2 节）。
- **播放**：`vod_play_url` → `.m3u8` 标 `format:'hls'`；缺失时退回 `playdata.php`；再失败回落 `webVideo()` 的站内网页播放器。
- **`media`**：`{mode:'native', scope:'session'}`。

## 2.1 对照 dclindev/ckvideo 的旧实现

旧项目（Python）里 `src/hsck/scraper/video_scraper.py` 的做法：

- 列表用 BeautifulSoup 解析 `.stui-vodlist`，封面取 `a.stui-vodlist__thumb[data-original]`；
- `utils.normalize_thumb_url()` 只做三件事：`//x` 补 `https:`、绝对地址原样保留、相对路径拼 `fallback_host` ——
  **没有处理 IP+8443**，等于把 `https://23.225.11.173:8443/...` 原样存进 JSON（`media/*/<id>.json` 里就是这么存的）；
- `export_thumb_url(thumb, image_host)` 允许用一个全局 `image_host` 前缀覆盖相对地址，但绝对地址永远优先；
- 播放走 `GET /playdata.php?id=&sid=1&nid=1&_=<ts>&r=0` → `{ok, p:{url}}`，拿不到再抓详情页分层提取。

结论：旧项目没有为封面做域名改写（它自己的 Web 前端直接展示绝对 URL）。本次沿用它的 `playdata.php` 兜底，封面仍用 v0.0.2 的 CDN 同路径改写。

## 3. 已验证 / 未验证

已验证（可复现）：

```powershell
node tools/check-source.mjs sources/hsck.js     # 0 错误
node test/verify-hsck.mjs                       # 14/14 通过
node tools/install-to-upstream.mjs sources/hsck.js
node upstream/tools/publish_sources.mjs --commit (git -C upstream rev-parse HEAD) --output test/checks/official-source-index.json
# → 已离线验证并生成 85 个官方源
node test/verify-install.mjs http://127.0.0.1:8787   # 安装链路 7/7
```

`test/verify-hsck.mjs` 覆盖：域名白名单（放行/拒绝站外/拒绝 http 与端口）、`vod_play_url` 解析（直链/命名分段/空值）、
**封面主机改写**（/video/ 改写、/images/ 保持、已是域名不动、http 与非法地址返回空）、条目映射（id/封面/时长/播放量/点赞/番号）、
接口 `pagecount` 分页、feeds 与 tid 表一致、清单 sha256 同步。

`test/dom-hsck.html` 是 v0.0.1 留下的选择器回归页，v0.0.2 已改为接口解析，不再依赖 DOM 选择器。

**未验证**：

1. 插件在 WebView 运行时里、真机上加载封面与播放的真实表现（`npm ci --prefix upstream/tools/source-runner` 需要联网）。
2. CDN 封面主机是否长期跟随：改写用的是「该条目播放地址的主机」，`t36` 换号会自动跟随；但如果某天封面目录和播放目录不再同源，`/video/` 封面会 404。
3. `/images/` 那类封面仍指向 `23.225.11.173:8443`，能否加载取决于你的网络对该主机与证书的处理。
4. 镜像域名轮换后的可用性：默认 `444.1mck.cc` 只是当前一跳，失效时在站点设置里改。

真机收尾（有网络时）：

```powershell
npm ci --prefix upstream/tools/source-runner
# 临时脚本：loadSource('upstream/assets/sources/hsck.js')，逐个跑 feed('jp',{page:1})、
# feed('jp',{page:2})、search({keyword:'丝袜'})、detail('297660')、videos('297660')
```

## 4. 已知取舍

- 详情页不再硬编码空封面：v0.0.2 起与列表同一套 `coverOf()`，走 CDN 同路径。
- 站点没有推荐/排行/热门入口，`defaultFeed` 用「日韩AV」= 最新更新，未伪造榜单。
- 未实现 `comments` / `rankings` / `subscription`：站点没有可用接口，不声明就没有入口。
- 列表里混着站外广告卡片（同模板结构、href 指向外站），接口数据源天然避开了它们；v0.0.1 的 HTML 解析靠 `/v5/` 过滤。
