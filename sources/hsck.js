/*
 * 黄色仓库（hsck）—— 苹果CMS V10 / 首涂(stui) 模板。
 *
 * 走站点自带的 maccms 采集接口 /api.php/provide/vod/：
 *   ac=detail&pg=N&t=TID   分类分页（含封面与播放地址）
 *   ac=detail&pg=N&wd=词    搜索
 *   ac=detail&ids=ID        单条详情
 *
 * 媒体权限：App 的原生播放器只接受「声明域内」的 media.origin，并且
 * videos() 里的 Referer 也必须落在 domains（或 media.referrerDomains）内，
 * 否则直接报“站点没有声明有效的媒体权限”。站点镜像会在家族内换号
 * （444.009hsck.cc → 444.010hsck.cc），带编号的镜像地址不能写进权限声明。
 * 因此权限与 Referer 固定用稳定主域 https://hsck.net；真正的媒体地址交给
 * scope: 'session' 按当次接口返回的 URL 逐跳授权（实测 CDN 不校验 Referer）。
 *
 * 封面坑：站点 vod_pic 指向 https://23.225.11.173:8443/...（IP + 8443），
 * 而播放地址在 https://t36.cdn2020.com/video/m3u8/<日期>/<hash>/index.m3u8。
 * 同一个 hash 目录下的 vod.jpg 在 CDN 域名上是可取的（实测 200 image/jpeg），
 * 所以 /video/ 开头的图改写到播放地址的主机上，其余保持原样。
 */
const SITE = 'https://hsck.net';

Park.register({
  i18n: {
    'zh-Hant': {
      '黄色仓库聚合视频，支持分类、搜索与原生播放': '黃色倉庫聚合影片，支援分類、搜尋與原生播放',
      '站点返回 HTTP {status}': '站點返回 HTTP {status}',
      '接口数据无效': '介面資料無效',
      '内容不存在': '內容不存在',
      '未找到作品': '找不到作品',
      '站点未返回播放地址 {reason}': '站點未返回播放位址 {reason}',
      '作品编号无效': '作品編號無效',
      '未知分类': '未知分類',
      '站点暂时无法访问': '網站暫時無法存取',
      '未解析到作品列表': '未解析到作品列表',
    },
    ja: {
      '黄色仓库聚合视频，支持分类、搜索与原生播放': '黄色倉庫の動画まとめ。カテゴリ・検索・ネイティブ再生に対応',
      '站点返回 HTTP {status}': 'サイトが HTTP {status} を返しました',
      '接口数据无效': 'API のデータが無効です',
      '内容不存在': 'コンテンツが見つかりません',
      '未找到作品': '作品が見つかりません',
      '站点未返回播放地址 {reason}': 'サイトが再生 URL を返しませんでした {reason}',
      '作品编号无效': '作品 ID が無効です',
      '未知分类': '不明なカテゴリです',
      '站点暂时无法访问': 'サイトに一時的に接続できません',
      '未解析到作品列表': '作品一覧を解析できませんでした',
    },
    ko: {
      '黄色仓库聚合视频，支持分类、搜索与原生播放': '황색창고 동영상 모음, 카테고리·검색·기본 재생 지원',
      '站点返回 HTTP {status}': '사이트가 HTTP {status}를 반환했습니다',
      '接口数据无效': 'API 데이터가 올바르지 않습니다',
      '内容不存在': '콘텐츠를 찾을 수 없습니다',
      '未找到作品': '작품을 찾지 못했습니다',
      '站点未返回播放地址 {reason}': '사이트가 재생 주소를 반환하지 않았습니다 {reason}',
      '作品编号无效': '작품 번호가 올바르지 않습니다',
      '未知分类': '알 수 없는 카테고리입니다',
      '站点暂时无法访问': '사이트에 일시적으로 접속할 수 없습니다',
      '未解析到作品列表': '작품 목록을 찾지 못했습니다',
    },
    en: {
      '黄色仓库聚合视频，支持分类、搜索与原生播放': 'Huangse Cangku video aggregator with categories, search and native playback',
      '站点返回 HTTP {status}': 'The site returned HTTP {status}',
      '接口数据无效': 'The API returned invalid data',
      '内容不存在': 'Content not found',
      '未找到作品': 'Work not found',
      '站点未返回播放地址 {reason}': 'The site returned no playback URL {reason}',
      '作品编号无效': 'Invalid work id',
      '未知分类': 'Unknown category',
      '站点暂时无法访问': 'The site is temporarily unreachable',
      '未解析到作品列表': 'No works were parsed from the list',
    },
    es: {
      '黄色仓库聚合视频，支持分类、搜索与原生播放': 'Agregador de vídeos Huangse Cangku con categorías, búsqueda y reproducción nativa',
      '站点返回 HTTP {status}': 'El sitio devolvió HTTP {status}',
      '接口数据无效': 'La API devolvió datos no válidos',
      '内容不存在': 'Contenido no encontrado',
      '未找到作品': 'Obra no encontrada',
      '站点未返回播放地址 {reason}': 'El sitio no devolvió ninguna URL de reproducción {reason}',
      '作品编号无效': 'ID de obra no válido',
      '未知分类': 'Categoría desconocida',
      '站点暂时无法访问': 'El sitio no está disponible temporalmente',
      '未解析到作品列表': 'No se pudo analizar la lista de obras',
    },
    ru: {
      '黄色仓库聚合视频，支持分类、搜索与原生播放': 'Агрегатор видео Huangse Cangku: категории, поиск и нативное воспроизведение',
      '站点返回 HTTP {status}': 'Сайт вернул HTTP {status}',
      '接口数据无效': 'API вернул некорректные данные',
      '内容不存在': 'Содержимое не найдено',
      '未找到作品': 'Работа не найдена',
      '站点未返回播放地址 {reason}': 'Сайт не вернул адрес воспроизведения {reason}',
      '作品编号无效': 'Некорректный идентификатор работы',
      '未知分类': 'Неизвестная категория',
      '站点暂时无法访问': 'Сайт временно недоступен',
      '未解析到作品列表': 'Не удалось разобрать список работ',
    },
    ar: {
      '黄色仓库聚合视频，支持分类、搜索与原生播放': 'مجمّع فيديو Huangse Cangku مع التصنيفات والبحث والتشغيل الأصلي',
      '站点返回 HTTP {status}': 'أعاد الموقع HTTP {status}',
      '接口数据无效': 'أعادت الواجهة بيانات غير صالحة',
      '内容不存在': 'المحتوى غير موجود',
      '未找到作品': 'لم يتم العثور على العمل',
      '站点未返回播放地址 {reason}': 'لم يُعِد الموقع عنوان تشغيل {reason}',
      '作品编号无效': 'معرّف العمل غير صالح',
      '未知分类': 'تصنيف غير معروف',
      '站点暂时无法访问': 'الموقع غير متاح مؤقتًا',
      '未解析到作品列表': 'لم يتم تحليل قائمة الأعمال',
    },
  },
  key: 'hsck', name: '黄色仓库', version: '0.0.7', minAppVersion: '0.13.6',
  type: 'video', category: 'adult',
  color: '#F2990D',
  description: '黄色仓库聚合视频，支持分类、搜索与原生播放',
  homepage: SITE, domains: ['hsck.net', 'hsck.pw', 'hsck.us', 'hsck.cc', '1mck.cc', 'hscangku.com'], language: 'zh',
  network: {mode: 'native', vpnHint: true},
  /*
   * 权限声明必须用稳定主域：镜像换号（444.009hsck.cc）不在 domains 内，
   * App 会拒绝整个媒体会话。session 范围内媒体 URL 由本次播放逐跳授权。
   */
  media: {mode: 'native', scope: 'session', origin: SITE},
  imageHeaders: {Referer: SITE + '/'},
  linkPatterns: ['1mck\\.cc/v5/(\\d+)-', 'hsck\\.(?:net|pw|us|cc)/v5/(\\d+)-', 'hscangku\\.(?:com|cc)/v5/(\\d+)-'],
  idPattern: '^\\d{1,9}$', idExample: '297660',
  searchHint: '支持片名、番号与关键词，例如 STAR-666、丝袜',
  defaultFeed: 'latest',
  /*
   * 只放「叶子分类」：t=1..4（日韩AV/国产系列/欧美/成人动漫）是父分类，
   * 接口对它们返回 total: 0（实测），放上去就是空标签；它们的作品都在下面这些子分类里。
   * 逗号多选也不被支持（t=7,8,9,10 只取第一个），所以不做合并查询。
   */
  feeds: [
    {key: 'latest', label: '最近更新'},
    {key: 'jpyes', label: '日本有码'},
    {key: 'cnsub', label: '无码中文字幕'},
    {key: 'jpsub', label: '有码中文字幕'},
    {key: 'jpno', label: '日本无码'},
    {key: 'crack', label: '骑兵破解'},
    {key: 'cnvid', label: '国产视频'},
    {key: 'euhd', label: '欧美高清'},
    {key: 'animeplot', label: '动漫剧情'},
  ],

  // ---- 镜像自动探测（不提供用户设置） -----------------------------
  /* 镜像家族：站点轮换常用同一家族下的新号（444.009hsck.cc → 444.010hsck.cc），
     这些不需要发版；只有换到新家族名才要更新插件。 */
  families() {
    return [
      /^(?:[a-z0-9-]+\.)*\d*hsck\.(?:net|pw|us|cc)$/,
      /^(?:[a-z0-9-]+\.)*(?:1mck|hscangku)\.(?:cc|com)$/,
    ];
  },

  /* 只接受声明域家族下的 HTTPS 443 地址；不合格返回空串。 */
  hostOfOrigin(value) {
    let url;
    try {
      url = new URL(String(value || '').trim());
    } catch (_) {
      return '';
    }
    if (url.protocol !== 'https:' || url.port || url.username || url.password || url.search || url.hash) return '';
    const host = url.hostname.toLowerCase();
    return this.families().some(re => re.test(host)) ? url.origin : '';
  },

  /* 主域会 30x 到轮换镜像：依次试候选，成功的那个记进插件私有 store。
     镜像换号时（如 1mck.cc → 009hsck.cc）先读原始 30x 的 Location，
     只跟到镜像家族内的地址（最多三跳），这样换号不必等插件更新。 */
  async base() {
    if (this._base) return this._base;
    const cached = this.hostOfOrigin(this.store?.get?.('origin', '') || '');
    const candidates = [...new Set([
      cached,
      'https://444.009hsck.cc',
      'https://444.1mck.cc',
      SITE,
      'https://hsck.pw',
      'https://hsck.us',
      'https://hscangku.com',
    ].filter(Boolean))];
    for (const origin of candidates) {
      const hit = await this.probe(origin);
      if (!hit) continue;
      this._base = hit;
      if (hit !== cached) {
        this.store?.set?.('origin', hit);
        this.store?.flush?.();
      }
      return hit;
    }
    throw Park.error('NETWORK', '站点暂时无法访问');
  },

  /* 探一个候选：不自动跟随跳转，读到 30x 的 Location 后只接受镜像家族内的地址，最多三跳。 */
  async probe(origin) {
    let target = this.hostOfOrigin(origin);
    for (let hop = 0; target && hop < 3; hop++) {
      try {
        const res = await this.http.get(`${target}/api.php/provide/vod/`, {
          params: {ac: 'list', pg: 1},
          headers: {Referer: target + '/', Accept: 'application/json'},
          timeout: 8000,
          followRedirects: false,
        });
        if (res.ok) {
          const probe = res.json();
          return probe && Array.isArray(probe.list) ? target : '';
        }
        if (res.status < 300 || res.status >= 400) return '';
        const raw = res.headers?.location ?? res.headers?.Location ?? '';
        let next = '';
        try {
          next = this.hostOfOrigin(new URL(String(raw), target + '/').origin);
        } catch (_) {
          return '';
        }
        if (!next || next === target) return '';
        target = next;
      } catch (_) {
        return '';
      }
    }
    return '';
  },

  async api(params) {
    const base = await this.base();
    const res = await this.http.get(`${base}/api.php/provide/vod/`, {
      params,
      headers: {Referer: base + '/', Accept: 'application/json'},
      timeout: 25000,
    });
    if (res.status === 404) throw Park.error('NOT_FOUND', '内容不存在');
    if (!res.ok) throw Park.error('HTTP', '站点返回 HTTP {status}', {params: {status: res.status}, status: res.status});
    let data;
    try {
      data = res.json();
    } catch (_) {
      throw Park.error('PARSE', '接口数据无效');
    }
    if (!data || !Array.isArray(data.list)) throw Park.error('PARSE', '接口数据无效');
    return data;
  },

  // ---- 封面与播放地址 ---------------------------------------------
  playUrlOf(row) {
    const raw = String(row?.vod_play_url || '');
    for (const group of raw.split('$$$')) {
      for (const part of group.split('$')) {
        const value = part.trim();
        if (/^https?:\/\//i.test(value)) return value;
      }
    }
    return '';
  },

  hostOf(value) {
    try {
      const url = new URL(String(value || ''));
      return url.hostname;
    } catch (_) {
      return '';
    }
  },

  /* 封面：CDN 域名上的同路径 vod.jpg 实测可用；IP+8443 的地址在部分网络与证书校验下会失败。 */
  coverOf(row) {
    const pic = String(row?.vod_pic || '').trim();
    if (!pic) return '';
    let url;
    try {
      url = new URL(pic);
    } catch (_) {
      return '';
    }
    if (url.protocol !== 'https:') return '';
    const playHost = this.hostOf(this.playUrlOf(row));
    const cdnPath = /^\/video\//.test(url.pathname);
    if (playHost && cdnPath) return `https://${playHost}${url.pathname}`;
    return pic;
  },

  item(row) {
    const id = String(row?.vod_id ?? '');
    if (!/^\d{1,9}$/.test(id)) return null;
    const name = String(row.vod_name || '').trim() || id;
    const remark = String(row.vod_remarks || '').trim();
    const hits = Number(row.vod_hits);
    const ups = Number(row.vod_up);
    return {
      id,
      title: name,
      cover: this.coverOf(row),
      coverAspect: 16 / 9,
      duration: /^\d{1,2}:\d{2}(?::\d{2})?$/.test(remark) ? remark : '',
      views: Number.isFinite(hits) && hits > 0 ? hits : undefined,
      likes: Number.isFinite(ups) && ups > 0 ? ups : undefined,
      uploaded: String(row.vod_time || '') || undefined,
      workCode: (/\b([A-Z]{2,6}-?\d{2,5})\b/.exec(name) || [])[1],
      url: `${this._base || SITE}/v5/${id}-1-1.html`,
      mediaKind: 'video',
    };
  },

  pageResult(data, requested) {
    const items = data.list.map(row => this.item(row)).filter(Boolean);
    if (!items.length) this.log({code: 'UPSTREAM_EMPTY'});
    const page = Number(data.page) || requested;
    const total = Number(data.pagecount) || 0;
    return {
      items,
      page,
      hasNext: total ? page < total : items.length >= 20,
      totalPages: total || undefined,
      total: Number(data.total) || undefined,
    };
  },

  // ---- 协议方法 ---------------------------------------------------
  async feed(key, {page = 1} = {}) {
    const types = {jpyes: 7, cnsub: 8, jpsub: 9, jpno: 10, crack: 26, cnvid: 15, euhd: 21, animeplot: 22};
    const name = String(key || '');
    const current = Math.max(1, Math.floor(Number(page) || 1));
    const params = {ac: 'detail', pg: current};
    if (name !== 'latest') {
      const tid = types[name];
      if (!tid) throw Park.error('CONFIG', '未知分类');
      params.t = tid;
    }
    const data = await this.api(params);
    return this.pageResult(data, current);
  },

  async search({keyword, page = 1} = {}) {
    const word = String(keyword || '').trim();
    const current = Math.max(1, Math.floor(Number(page) || 1));
    if (!word) return {items: [], page: 1, hasNext: false};
    const data = await this.api({ac: 'detail', pg: current, wd: word});
    return this.pageResult(data, current);
  },

  async detail(value) {
    const id = String(value ?? '').trim();
    if (!/^\d{1,9}$/.test(id)) throw Park.error('NOT_FOUND', '作品编号无效');
    const data = await this.api({ac: 'detail', ids: id});
    const row = data.list.find(entry => String(entry?.vod_id) === id);
    if (!row) throw Park.error('NOT_FOUND', '未找到作品');
    const base = this.item(row);
    const html = String(row.vod_content || '');
    const plain = html ? Park.html.text(Park.html.parse(html)) : '';
    return {
      ...base,
      description: plain,
      authors: [],
      tags: [],
      chapters: null,
      singleChapterId: '_',
    };
  },

  /* 接口没给 vod_play_url 时，退回站点的 playdata.php（免手势，返回 {ok, p:{url}}）。 */
  async playDataUrl(id) {
    const base = await this.base();
    try {
      const res = await this.http.get(`${base}/playdata.php`, {
        params: {id, sid: 1, nid: 1, _: Date.now(), r: 0},
        headers: {Referer: `${base}/v5/${id}-1-1.html`, 'X-Requested-With': 'XMLHttpRequest'},
        timeout: 20000,
      });
      if (!res.ok) return '';
      const data = res.json();
      if (!data || data.ok !== true) return '';
      const url = String(data?.p?.url || '').replace(/\\\//g, '/');
      return /^https?:\/\//i.test(url) ? url : '';
    } catch (_) {
      return '';
    }
  },

  async videos(value) {
    const id = String(value ?? '').trim();
    if (!/^\d{1,9}$/.test(id)) throw Park.error('NOT_FOUND', '作品编号无效');
    const data = await this.api({ac: 'detail', ids: id});
    const row = data.list.find(entry => String(entry?.vod_id) === id);
    if (!row) throw Park.error('NOT_FOUND', '未找到作品');
    const target = this.playUrlOf(row) || await this.playDataUrl(id);
    if (!target) {
      this.log({code: 'NO_VIDEO'});
      throw Park.error('UNSUPPORTED', '站点未返回播放地址 {reason}', {params: {reason: 'play_url'}});
    }
    let parsed;
    try {
      parsed = new URL(target);
    } catch (_) {
      throw Park.error('PARSE', '接口数据无效');
    }
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) {
      throw Park.error('UNSUPPORTED', '站点未返回播放地址 {reason}', {params: {reason: parsed.protocol}});
    }
    const hls = /\.m3u8(\?|$)/i.test(parsed.pathname + parsed.search);
    return [{
      label: '原画',
      url: parsed.href,
      /* Referer 必须落在 manifest.domains 内；用稳定主域，不跟镜像换号。 */
      headers: {Referer: SITE + '/'},
      preferred: true,
      ...(hls ? {format: 'hls'} : {}),
    }];
  },

  // 接口不可用时退回站内网页播放器
  async webVideo(value) {
    const id = String(value ?? '').trim();
    if (!/^\d{1,9}$/.test(id)) throw Park.error('NOT_FOUND', '作品编号无效');
    const base = await this.base();
    return {url: `${base}/v5/${id}-1-1.html`, navigationDomains: [], frameDomains: []};
  },
});
