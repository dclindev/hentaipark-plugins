# HentaiPark 第三方插件仓库（个人维护）

这是 [twobirdsfly/Hentai-Park](https://github.com/twobirdsfly/Hentai-Park) 的**第三方站点插件仓库**，独立于官方主仓维护。
目标应用 0.15.5+86，插件协议 `apiVersion: 2`。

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

App 侧解析规则（`repoEntry.url`）：条目里 `url` 优先，没有 `url` 时取 `file`，且 `file` 是**相对 index.json** 的路径；
`sha256` 一旦存在就强制校验，所以本仓库所有条目都带 sha256。

## 安装

1. App：**我的 → 站点 → 添加站点**；
2. 粘贴上面的 `index.json` 地址 → 下一步；
3. 列表里选插件 → 安装 → 在「信任并安装」对话框里核对标识、版本、声明域名、SHA-256；
4. 单脚本也可以直接装：把 `<raw 地址>/assets/sources/hsck.js` 贴进去，效果一样（只是没有仓库级更新提示）。

## 插件

| key | 名称 | 类型 | 版本 | 最低应用 | 说明 |
| --- | --- | --- | --- | --- | --- |
| `hsck` | 黄色仓库 | video / adult | 0.0.4 | 0.13.6 | 苹果CMS V10 + 首涂模板（`hsck.net` 及轮换镜像）。8 个叶子分类 + 最近更新、搜索、详情、原生 HLS 播放；`vod_pic` 的 `IP:8443` 封面自动改写到播放 CDN 主机；镜像自动探活并记忆，无设置项 |

站点结构勘察、已验证/未验证清单见 [docs/hsck-验证报告.md](docs/hsck-验证报告.md)。

## 目录

```
index.json                 仓库索引（App 入口，tools/build-index.mjs 生成）
assets/sources/hsck.js     发布副本，App 实际下载的文件
sources/hsck.js            源码（手写在这里）
tools/build-index.mjs      同步副本 + 重写索引（--check 只校验）
tools/manifest.mjs         隔离 context 读 manifest（不联网、不执行方法）
test/verify-hsck.mjs       离线逻辑验证 18 项（不联网、无 DOM）
test/dom-hsck.html         选择器回归页
docs/hsck-验证报告.md        站点勘察与实现记录
```

## 维护流程

改插件（**任何改动都要 patch +1，包括只改 i18n**，App 不降版）：

```powershell
# 1) 改 sources/hsck.js，manifest.version 0.0.x → 0.0.x+1
# 2) 重建索引（同步 assets/sources/ + 重写 sha256/version）
node tools/build-index.mjs
# 3) 自检
node tools/build-index.mjs --check
node test/verify-hsck.mjs
# 4) 提交并推送
git add -A; git commit -m "hsck 0.0.x: ..."; git push
```

CI 里跑 `node tools/build-index.mjs --check` 就能拦住「改了脚本忘了同步 sha256/版本」这类事故。
`--check` 会校验：文件名 = `<key>.js`、key/version 格式、type/category 白名单、副本与源码逐字节一致、index.json 与 sources 完全同步。

## 约定

- 一个插件一个文件，`sources/<key>.js`，`Park.register({...})` 自包含，不依赖任何本地构建产物；
- 索引里的 `file` 固定是 `assets/sources/<key>.js`；
- 脚本不写死站点规则以外的东西：不改界面、不改播放器逻辑（那是 fork 本体的事）；
- 只发布我能在真机上复验的站点；站点长期挂掉就撤条目，不保留死链；
- 不收录他人的插件脚本副本。

## 说明

- 内容来自第三方站点，插件按 `apiVersion: 2` 运行在独立无界面 WebView + 独立 Cookie 罐里。
- 本仓库内容仅供成年人在其所在地区合法的前提下使用；应用本身也要求 18+ 确认。
- 工作区不是官方仓的分支，也不会向后兼容官方内部的任何非公开约定。
