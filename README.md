# HentaiPark 第三方插件仓库（个人维护）

这是 [twobirdsfly/Hentai-Park](https://github.com/twobirdsfly/Hentai-Park) 的**第三方站点插件仓库**，独立于官方主仓维护。

本仓库只放我自己维护、并且自己长期在用、能周期复查的站点插件。收录标准按官方主仓的说法来：主仓只维护知名且长期运作的站点，其余站点走各自独立的第三方仓库。

## 仓库地址

把下面任一 URL 贴进 App 即可：

```
# GitHub raw（改了立刻生效）
https://raw.githubusercontent.com/dclindev/hentaipark-plugins/main/index.json

# GitHub Pages（走 CDN，国内更稳）
https://dclindev.github.io/hentaipark-plugins/index.json
```

仓库主页：<https://github.com/dclindev/hentaipark-plugins>

## 安装

1. App：**我的 → 站点 → 添加站点**；
2. 粘贴上面的 `index.json` 地址 → 下一步；
3. 列表里选插件 → 安装 → 在「信任并安装」对话框里核对标识、版本、声明域名、SHA-256；
4. 单脚本也可以直接装：把 `https://raw.githubusercontent.com/dclindev/hentaipark-plugins/main/sources/hsck.js` 贴进去，效果一样（只是没有仓库级更新提示）。

## 插件

| key | 名称 | 类型 | 版本 | 最低应用 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `hsck` | 黄色仓库 | video / adult | 0.0.7 | 0.13.6 | 苹果CMS V10 + 首涂模板。8 个叶子分类 + 最近更新、搜索、详情、原生 HLS 播放；`vod_pic` 的 `IP:8443` 封面自动改写到播放 CDN 主机；镜像自动探活并记忆，**镜像家族内换号自动跟随 30x 跳转（最多三跳，认 `hsck.cc` / `hscangku.com` 等家族）**；媒体权限固定声明 `hsck.net`（0.0.7 修复「站点没有声明有效的媒体权限」），无设置项 |

## 目录

```
index.json              仓库索引（App 入口，tools/build-index.mjs 生成）
sources/hsck.js         插件脚本（App 直接下载这个文件，索引的 file 就指向它）
tools/build-index.mjs   重写索引 / --check 校验
tools/probe.mjs         端到端探活（真实网络跑插件本体）
tools/manifest.mjs      隔离 context 读 manifest（不联网、不执行方法）
test/verify-hsck.mjs    离线逻辑验证 24 项（不联网、无 DOM）
.gitattributes          禁 CRLF 转换，保证 sha256 不漂
```

一个插件一个文件，索引直接指向 `sources/<key>.js`，没有发布副本这一步。

## 维护流程

改插件（**任何改动都要 patch +1，包括只改 i18n**，App 不降版）：

```powershell
# 1) 改 sources/hsck.js，manifest.version 0.0.x → 0.0.x+1
# 2) 重建索引（重写 version 与 sha256）
node tools/build-index.mjs
# 3) 自检
node tools/build-index.mjs --check
node test/verify-hsck.mjs
node tools/probe.mjs            # 真实网络探活：镜像 / 接口 / 播放 / 封面
# 4) 提交并推送
git add -A; git commit -m "hsck 0.0.x: ..."; git push
```

`--check` 会校验：文件名 = `<key>.js`、key/version 格式、type/category 白名单、`file` 指向的文件存在、index.json 与 sources 完全同步（版本 + sha256 + 排序）。
`node tools/probe.mjs` 会真连站点跑一遍：镜像探活 → 首页 → 分类分页 → 搜索 → 详情 → 播放直链 → 媒体权限 → 封面 → m3u8，**全绿才发版**；站点换域名时先跑它，比在手机上撞「无法访问」快。

媒体权限有一条容易踩的规则：App 原生播放器要求 `media.origin` 和 `videos()` 返回的 `Referer` 都落在 `manifest.domains` 内。镜像地址（如 `444.009hsck.cc`，注册域是 `009hsck.cc`）不在声明域里，写进去手机上只会报「站点没有声明有效的媒体权限」。所以权限与 Referer 固定用稳定主域 `https://hsck.net`，实际媒体地址交给 `media.scope: 'session'` 逐跳授权；`verify-hsck.mjs` 和 `probe.mjs` 都会校验这一点。

CI 里跑 `--check` 就能拦住「改了脚本忘了重建索引」这类事故。

## 约定

- 一个插件一个文件，`sources/<key>.js`，`Park.register({...})` 自包含；
- 索引里的 `file` 固定是 `sources/<key>.js`；
- 脚本只写站点规则相关的东西：不改界面、不改播放器逻辑（那是 fork 本体的事）；
- 只发布我能在真机上复验的站点；站点长期挂掉就撤条目，不保留死链；
- 不收录他人的插件脚本副本。

## 说明

- 内容来自第三方站点，插件按 `apiVersion: 2` 运行在独立无界面 WebView + 独立 Cookie 罐里。
- 本仓库内容仅供成年人在其所在地区合法的前提下使用；应用本身也要求 18+ 确认。
- 本仓库不是官方仓的分支，也不依赖官方内部的任何非公开约定。
