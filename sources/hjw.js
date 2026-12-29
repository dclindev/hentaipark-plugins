/*
 * 海角网（hjw）—— WordPress + 海角3主题，吃瓜图文。
 *
 * 列表走服务端渲染的站内页面（不是 maccms 接口）：
 *   /                     首页（分页 /page/N/）
 *   /order/hot[/page/N/]  热门          /order/hot-week/ 周榜 /order/hot-month/ 月榜
 *   /order/today[/page/N/] 今日更新
 *   /category/<slug>[/N/] 分类           /tag/<标签>[/N/] 标签
 *   /search_contents/<词>[/N/] 文章搜索
 *   /archives/<id>/        详情，正文 .text.text-content 内含图片与 DPlayer
 *
 * 站点同一份内容有多个官方地址（hjwang47/48.com、hjw01.com、haijiaowang.com），
 * 官方在 /hjdl.html 持续更新地址。插件按候选地址逐个探活并把可用的记进 store，
 * 再从 /hjdl.html 取回新的 hjwangNN.com 候选；镜像家族内最多跟三跳 30x。
 * 媒体权限固定声明稳定主域 haijiaowang.com（/hjdl.html 上的永久地址），
 * 实际媒体地址交给 media.scope: 'session' 逐跳授权。
 *
 * 图片：列表卡片的 z-image-loader-url 常被写成 `https://…`（带反引号），
 * 需要剥掉；CDN 返回 AES-CBC 密文，密钥与 IV 与同主题站点一致，
 * 由 manifest.imageDecrypt 在格式检查前解密（实测解出 JPEG）。
 *
 * 视频：.videoplayer 的 data-config.video.url 是带 auth_key 的 m3u8，
 * 播放地址有时效，videos() 每次重新取详情解析。
 *
 * 访问验证：2026-12-29 起主域对无 JS 请求返回 403「Loading」页。页面脚本要求
 * 计算 sha256(c + ":" + n) 以 "000" 开头的 nonce，并写入 Cookie hjv。插件用
 * Park.crypto.sha256Hex 原生计算，通过 this.cookies 保存后重试；Cookie 过期时
 * getPage() 会重新完成验证。
 *
 * 作者主页：详情 .novel-info 的作者链接输出 authorSearch；resolveContentLink
 * 识别 /author/<id>/new|hot/，searchLink 按 /author/<id>/<tab>/page/N/ 翻页。
 * 作者页可选升序：设置 authorOrder=asc 时反向映射“最新发布”的分页与页内顺序。
 * 正文尾部“点击下方…”推广块（提示、推荐链接、空段与配图）在解析时整段跳过。
 */
const SITE = 'https://haijiaowang.com';
const IMG_KEY = 'f5d965df75336270';
const IMG_IV = '97b60394abc2fbe1';
const FAMILY = /^(?:www\.)?(?:haijiaowang|hjw01|hjwang\d+)\.com$/;
const catalogCache = new Map();
const proofCache = new Map();
const authorPagesCache = new Map();
const text = (node) => {
  if (!node) return '';
  const value = Park.html && typeof Park.html.text === 'function'
    ? Park.html.text(node)
    : (node.textContent || '');
  return String(value || '').replace(/\s+/g, ' ').trim();
};

Park.register({
  i18n: {
    'zh-Hant': {
      '海角网': '海角網',
      '海角网吃瓜图文，支持分类、标签、搜索与视频': '海角網吃瓜圖文，支援分類、標籤、搜尋與影片',
      '首页': '首頁',
      '作者页排序': '作者頁排序',
      '最新在前（降序）': '最新在前（降序）',
      '最早在前（升序）': '最早在前（升序）',
      '热门': '熱門',
      '周榜': '週榜',
      '月榜': '月榜',
      '今日更新': '今日更新',
      '分类': '分類',
      '标签': '標籤',
      '标签页': '標籤頁',
      '支持标题、标签与关键词，例如 反差、后入': '支援標題、標籤與關鍵詞，例如 反差、後入',
      '站点返回 HTTP {status}': '站點返回 HTTP {status}',
      '内容不存在': '內容不存在',
      '作品编号无效': '作品編號無效',
      '页面解析失败': '頁面解析失敗',
      '未解析到作品列表': '未解析到作品列表',
      '未知分类': '未知分類',
      '站点暂时无法访问': '站點暫時無法訪問',
      '站点需要验证': '站點需要驗證',
      '访问受限': '存取受限',
      '该内容没有可播放的视频': '該內容沒有可播放的影片',
    },
    ja: {
      '海角网': '海角網',
      '海角网吃瓜图文，支持分类、标签、搜索与视频': '海角網のゴシップ記事。カテゴリ・タグ・検索・動画に対応',
      '首页': 'ホーム',
      '作者页排序': '投稿者ページの並び順',
      '最新在前（降序）': '新しい順（降順）',
      '最早在前（升序）': '古い順（昇順）',
      '热门': '人気',
      '周榜': '週間',
      '月榜': '月間',
      '今日更新': '今日の更新',
      '分类': 'カテゴリ',
      '标签': 'タグ',
      '标签页': 'タグページ',
      '支持标题、标签与关键词，例如 反差、后入': 'タイトル・タグ・キーワードに対応。例：反差、後入',
      '站点返回 HTTP {status}': 'サイトが HTTP {status} を返しました',
      '内容不存在': 'コンテンツが見つかりません',
      '作品编号无效': '作品 ID が無効です',
      '页面解析失败': 'ページの解析に失敗しました',
      '未解析到作品列表': '作品一覧を解析できませんでした',
      '未知分类': '不明なカテゴリです',
      '站点暂时无法访问': 'サイトに一時的に接続できません',
      '站点需要验证': 'サイトの確認が必要です',
      '访问受限': 'アクセスが制限されています',
      '该内容没有可播放的视频': 'このコンテンツには再生可能な動画がありません',
    },
    ko: {
      '海角网': '海角網',
      '海角网吃瓜图文，支持分类、标签、搜索与视频': '海角網 고십 기사. 카테고리·태그·검색·동영상 지원',
      '首页': '홈',
      '作者页排序': '작성자 페이지 정렬',
      '最新在前（降序）': '최신순(내림차순)',
      '最早在前（升序）': '오래된순(오름차순)',
      '热门': '인기',
      '周榜': '주간',
      '月榜': '월간',
      '今日更新': '오늘 업데이트',
      '分类': '카테고리',
      '标签': '태그',
      '标签页': '태그 페이지',
      '支持标题、标签与关键词，例如 反差、后入': '제목·태그·키워드 검색 지원. 예: 反差, 后入',
      '站点返回 HTTP {status}': '사이트가 HTTP {status}를 반환했습니다',
      '内容不存在': '콘텐츠를 찾을 수 없습니다',
      '作品编号无效': '작품 번호가 올바르지 않습니다',
      '页面解析失败': '페이지를 분석하지 못했습니다',
      '未解析到作品列表': '작품 목록을 찾지 못했습니다',
      '未知分类': '알 수 없는 카테고리입니다',
      '站点暂时无法访问': '사이트에 일시적으로 접속할 수 없습니다',
      '站点需要验证': '사이트 확인이 필요합니다',
      '访问受限': '접근이 제한되었습니다',
      '该内容没有可播放的视频': '이 콘텐츠에는 재생 가능한 동영상이 없습니다',
    },
    en: {
      '海角网': 'Haijiao',
      '海角网吃瓜图文，支持分类、标签、搜索与视频': 'Haijiao gossip articles with categories, tags, search and video',
      '首页': 'Home',
      '作者页排序': 'Author page order',
      '最新在前（降序）': 'Newest first (descending)',
      '最早在前（升序）': 'Oldest first (ascending)',
      '热门': 'Popular',
      '周榜': 'Weekly',
      '月榜': 'Monthly',
      '今日更新': 'Today',
      '分类': 'Categories',
      '标签': 'Tags',
      '标签页': 'Tag page',
      '支持标题、标签与关键词，例如 反差、后入': 'Search titles, tags and keywords, e.g. 反差 or 后入',
      '站点返回 HTTP {status}': 'The site returned HTTP {status}',
      '内容不存在': 'Content not found',
      '作品编号无效': 'Invalid work id',
      '页面解析失败': 'Failed to parse the page',
      '未解析到作品列表': 'No works were parsed from the list',
      '未知分类': 'Unknown category',
      '站点暂时无法访问': 'The site is temporarily unreachable',
      '站点需要验证': 'The site requires verification',
      '访问受限': 'Access restricted',
      '该内容没有可播放的视频': 'This content has no playable video',
    },
    es: {
      '海角网': 'Haijiao',
      '海角网吃瓜图文，支持分类、标签、搜索与视频': 'Artículos de cotilleo de Haijiao con categorías, etiquetas, búsqueda y vídeo',
      '首页': 'Inicio',
      '作者页排序': 'Orden de la página del autor',
      '最新在前（降序）': 'Más recientes primero (descendente)',
      '最早在前（升序）': 'Más antiguos primero (ascendente)',
      '热门': 'Popular',
      '周榜': 'Semanal',
      '月榜': 'Mensual',
      '今日更新': 'Hoy',
      '分类': 'Categorías',
      '标签': 'Etiquetas',
      '标签页': 'Página de etiquetas',
      '支持标题、标签与关键词，例如 反差、后入': 'Busca títulos, etiquetas y palabras clave, p. ej. 反差 o 后入',
      '站点返回 HTTP {status}': 'El sitio devolvió HTTP {status}',
      '内容不存在': 'Contenido no encontrado',
      '作品编号无效': 'ID de obra no válido',
      '页面解析失败': 'No se pudo analizar la página',
      '未解析到作品列表': 'No se pudo analizar la lista de obras',
      '未知分类': 'Categoría desconocida',
      '站点暂时无法访问': 'El sitio no está disponible temporalmente',
      '站点需要验证': 'El sitio requiere verificación',
      '访问受限': 'Acceso restringido',
      '该内容没有可播放的视频': 'Este contenido no tiene vídeo reproducible',
    },
    ru: {
      '海角网': 'Хайцзяо',
      '海角网吃瓜图文，支持分类、标签、搜索与视频': 'Госсплетни Хайцзяо: категории, теги, поиск и видео',
      '首页': 'Главная',
      '作者页排序': 'Порядок на странице автора',
      '最新在前（降序）': 'Сначала новые (по убыванию)',
      '最早在前（升序）': 'Сначала старые (по возрастанию)',
      '热门': 'Популярное',
      '周榜': 'Неделя',
      '月榜': 'Месяц',
      '今日更新': 'Сегодня',
      '分类': 'Категории',
      '标签': 'Теги',
      '标签页': 'Страница тегов',
      '支持标题、标签与关键词，例如 反差、后入': 'Поиск по заголовкам, тегам и ключевым словам, например 反差 или 后入',
      '站点返回 HTTP {status}': 'Сайт вернул HTTP {status}',
      '内容不存在': 'Содержимое не найдено',
      '作品编号无效': 'Некорректный идентификатор работы',
      '页面解析失败': 'Не удалось разобрать страницу',
      '未解析到作品列表': 'Не удалось разобрать список работ',
      '未知分类': 'Неизвестная категория',
      '站点暂时无法访问': 'Сайт временно недоступен',
      '站点需要验证': 'Сайт требует проверки',
      '访问受限': 'Доступ ограничен',
      '该内容没有可播放的视频': 'В этом материале нет воспроизводимого видео',
    },
    ar: {
      '海角网': 'هايجياو',
      '海角网吃瓜图文，支持分类、标签、搜索与视频': 'مقالات القيل والقال من هايجياو مع التصنيفات والوسوم والبحث والفيديو',
      '首页': 'الرئيسية',
      '作者页排序': 'ترتيب صفحة المؤلف',
      '最新在前（降序）': 'الأحدث أولاً (تنازلي)',
      '最早在前（升序）': 'الأقدم أولاً (تصاعدي)',
      '热门': 'رائج',
      '周榜': 'الأسبوعي',
      '月榜': 'الشهري',
      '今日更新': 'تحديثات اليوم',
      '分类': 'التصنيفات',
      '标签': 'الوسوم',
      '标签页': 'صفحة الوسوم',
      '支持标题、标签与关键词，例如 反差、后入': 'ابحث في العناوين والوسوم والكلمات المفتاحية، مثل 反差 أو 后入',
      '站点返回 HTTP {status}': 'أعاد الموقع HTTP {status}',
      '内容不存在': 'المحتوى غير موجود',
      '作品编号无效': 'معرّف العمل غير صالح',
      '页面解析失败': 'فشل تحليل الصفحة',
      '未解析到作品列表': 'لم يتم تحليل قائمة الأعمال',
      '未知分类': 'تصنيف غير معروف',
      '站点暂时无法访问': 'الموقع غير متاح مؤقتًا',
      '站点需要验证': 'يتطلب الموقع التحقق',
      '访问受限': 'الوصول مقيد',
      '该内容没有可播放的视频': 'لا يحتوي هذا المحتوى على فيديو قابل للتشغيل',
    },
  },
  key: 'hjw', name: '海角网', version: '0.0.4', minAppVersion: '0.13.6',
  type: 'article', category: 'feed',
  color: '#D6434B',
  description: '海角网吃瓜图文，支持分类、标签、搜索与视频',
  homepage: SITE,
  domains: ['haijiaowang.com', 'hjw01.com', 'hjwang28.com', 'hjwang47.com', 'hjwang48.com'],
  language: 'zh',
  network: {mode: 'native', vpnHint: true},
  /*
   * 权限声明必须用稳定主域：镜像换号（hjwang49.com 之类）不在 domains 内，
   * App 会拒绝整个媒体会话。session 范围内的媒体 URL 由本次播放逐跳授权。
   */
  media: {mode: 'native', scope: 'session', origin: SITE},
  imageHeaders: {Referer: SITE + '/'},
  imageDecrypt: {type: 'aes-cbc', key: IMG_KEY, iv: IMG_IV},
  linkPatterns: ['(?:haijiaowang\\.com|(?:www\\.)?hjw01\\.com|hjwang\\d+\\.com)/archives/([1-9]\\d{0,8})/?'],
  idPattern: '^[1-9]\\d{0,8}$',
  searchHint: '支持标题、标签与关键词，例如 反差、后入',
  defaultFeed: 'home',
  feeds: [
    {key: 'home', label: '首页'},
    {key: 'hot', label: '热门'},
    {key: 'week', label: '周榜'},
    {key: 'month', label: '月榜'},
    {key: 'today', label: '今日更新'},
    {key: 'category', label: '分类', options: [
      {key: 'category', label: '分类', type: 'multi', default: [], dynamic: true, values: []},
    ]},
    {key: 'tag', label: '标签', options: [
      {key: 'tagPage', label: '标签页', type: 'number', default: 1, min: 1, max: 1000},
      {key: 'tag', label: '标签', type: 'multi', default: [], dynamic: true, values: [], dependsOn: ['tagPage']},
    ]},
  ],
  settings: [
    {key: 'authorOrder', label: '作者页排序', type: 'select', default: 'desc', values: [
      {value: 'desc', label: '最新在前（降序）'},
      {value: 'asc', label: '最早在前（升序）'},
    ]},
  ],

  // ---- 镜像探活（不提供用户设置） ---------------------------------
  /* 只接受声明域家族下的 HTTPS 443 地址；不合格返回空串。 */
  hostOfOrigin(value) {
    let url;
    try {
      url = new URL(String(value || '').trim());
    } catch (_) {
      return '';
    }
    if (url.protocol !== 'https:' || url.port || url.username || url.password || url.search || url.hash) return '';
    return FAMILY.test(url.hostname.toLowerCase()) ? url.origin : '';
  },

  /* 识别站点的 JS 工作量验证页，返回种子 c；普通 403 或其它验证页返回空串。 */
  challengeOf(html) {
    if (typeof html !== 'string' || html.length < 160 || html.length > 16384) return '';
    if (!/<title>\s*Loading\s*<\/title>/i.test(html) ||
        !/document\.cookie\s*=\s*["']hjv=["']\s*\+\s*n/.test(html) ||
        !/sha256\(c\+":"\+n\)\.slice\(0,3\)==="000"/.test(html)) return '';
    const match = /var\s+c\s*=\s*["']([0-9a-f]{16,128})["']/.exec(html);
    return match ? match[1] : '';
  },

  /* 批量调用原生 SHA-256，找到第一个使十六进制摘要以 000 开头的 n。 */
  async proofNonce(seed) {
    const hash = Park.crypto && Park.crypto.sha256Hex;
    if (typeof hash !== 'function' || !/^[0-9a-f]{16,128}$/i.test(String(seed || ''))) return '';
    const limit = 50000000;
    const batch = 128;
    try {
      for (let start = 0; start < limit; start += batch) {
        const end = Math.min(start + batch, limit);
        const pending = [];
        for (let n = start; n < end; n++) pending.push(Promise.resolve(hash(`${seed}:${n}`)));
        const hashes = await Promise.all(pending);
        for (let i = 0; i < hashes.length; i++) {
          if (typeof hashes[i] === 'string' && hashes[i].toLowerCase().startsWith('000')) {
            return String(start + i);
          }
        }
      }
    } catch (_) { /* 原生哈希不可用时按普通 403 处理。 */ }
    return '';
  },

  /* 发起 GET；遇到站点工作量验证时先写 hjv Cookie，再原样重试。
     站点轮换验证种子或负载均衡落到不同节点时，最多重试 8 次；同一 seed 的 nonce 缓存复用。 */
  async getPage(origin, path, options = {}) {
    const url = origin + path;
    let res;
    for (let attempt = 0; attempt < 9; attempt++) {
      res = await this.http.get(url, options);
      if (res.status !== 403 || attempt === 8) return res;
      const seed = this.challengeOf(this.bodyOf(res));
      if (!seed) return res;
      let nonce = proofCache.get(seed) || '';
      if (!nonce) {
        nonce = await this.proofNonce(seed);
        if (nonce) {
          if (proofCache.size >= 16) proofCache.delete(proofCache.keys().next().value);
          proofCache.set(seed, nonce);
        }
      }
      if (!nonce || !this.cookies || typeof this.cookies.set !== 'function') return res;
      await this.cookies.set(origin + '/', {hjv: nonce});
    }
    return res;
  },

  isSite(html) {
    return typeof html === 'string' && html.length > 0 && html.length <= 4194304 &&
      /xqbj-(?:main|header|list)/.test(html) && /\/archives\/\d+\//.test(html);
  },

  bodyOf(res) {
    try {
      if (typeof res?.body === 'string') return res.body;
      if (typeof res?.text === 'function') return res.text();
    } catch (_) { /* 非 2xx 时部分运行时不允许读取文本。 */ }
    return '';
  },

  /* 探一个候选：不自动跟随跳转，读到 30x 的 Location 后只接受镜像家族内的地址，最多三跳。 */
  async probe(origin) {
    let target = this.hostOfOrigin(origin);
    for (let hop = 0; target && hop < 3; hop++) {
      try {
        const res = await this.getPage(target, '/', {
          headers: {Accept: 'text/html'},
          timeout: 12000,
          followRedirects: false,
        });
        if (res.ok) return this.isSite(this.bodyOf(res)) ? target : '';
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

  /* 主域会换号，也可能 30x 到新镜像：先探记住的地址，再并行试两个主域，最后才逐个试备用镜像。 */
  async base() {
    if (this._base) return this._base;
    const cached = this.hostOfOrigin(this.store?.get?.('origin', '') || '');
    const stored = this.store?.get?.('mirrors', []);
    const known = (Array.isArray(stored) ? stored : [])
      .map((value) => this.hostOfOrigin(value))
      .filter(Boolean);
    const candidates = [...new Set([
      cached,
      ...known,
      SITE,
      'https://www.hjw01.com',
      'https://hjwang48.com',
      'https://hjwang47.com',
      'https://hjwang28.com',
    ].filter(Boolean))];

    // 先单独确认上次可用的镜像，正常启动只花一个请求。
    let hit = cached ? await this.probe(cached) : '';
    // 首选地址不可用时，只并行试两个主域；不要一上来就打满所有候选，避免触发站点限流。
    if (!hit) {
      hit = await new Promise((resolve) => {
        const primary = [SITE, 'https://www.hjw01.com'];
        let pending = primary.length;
        let settled = false;
        const miss = () => {
          if (settled) return;
          pending -= 1;
          if (pending <= 0) {
            settled = true;
            resolve('');
          }
        };
        for (const origin of primary) {
          this.probe(origin).then((found) => {
            if (settled) return;
            if (found) {
              settled = true;
              resolve(found);
              return;
            }
            miss();
          }).catch(miss);
        }
      });
    }
    // 主域都不可用（或换到了新号）时，才顺序试 store 里和固定的备用地址。
    if (!hit) {
      const skip = new Set([cached, SITE, 'https://www.hjw01.com']);
      for (const origin of candidates) {
        if (skip.has(origin)) continue;
        hit = await this.probe(origin);
        if (hit) break;
      }
    }
    if (!hit) throw Park.error('NETWORK', '站点暂时无法访问');
    this._base = hit;
    if (hit !== cached) {
      try {
        this.store?.set?.('origin', hit);
        this.store?.flush?.();
      } catch (_) { /* store 不可用时仍然继续本次请求。 */ }
    }
    if (this.mirrorsStale()) this.refreshMirrors(hit).catch(() => {});
    return hit;
  },

  mirrorsStale() {
    try {
      const at = Number(this.store?.get?.('mirrorsAt', 0) || 0);
      return !at || Date.now() - at > 12 * 3600 * 1000;
    } catch (_) {
      return true;
    }
  },

  /* 官方 /hjdl.html 是持续更新的地址发布页，只从中取镜像家族内的地址。 */
  async refreshMirrors(origin) {
    try {
      const res = await this.getPage(origin, '/hjdl.html', {
        headers: {Accept: 'text/html'},
        timeout: 8000,
      });
      const html = res.ok ? this.bodyOf(res) : '';
      const found = [];
      const pattern = /https:\/\/(?:www\.)?(?:haijiaowang|hjw01|hjwang\d+)\.com\b/gi;
      let match;
      while ((match = pattern.exec(html)) !== null) {
        const hit = this.hostOfOrigin(match[0]);
        if (hit && !found.includes(hit)) found.push(hit);
      }
      if (html) {
        try {
          if (found.length) this.store?.set?.('mirrors', found.slice(0, 16));
          this.store?.set?.('mirrorsAt', Date.now());
          this.store?.flush?.();
        } catch (_) { /* 仅影响下次启动的候选顺序。 */ }
      }
    } catch (_) { /* 地址页失败不影响已经探活的镜像。 */ }
  },

  // ---- 页面与列表 ---------------------------------------------------
  async document(path) {
    const base = await this.base();
    const res = await this.getPage(base, path, {
      headers: {Referer: base + '/', Accept: 'text/html'},
      timeout: 25000,
    });
    if (res.status === 404) throw Park.error('NOT_FOUND', '内容不存在');
    if (!res.ok) throw Park.error('HTTP', '站点返回 HTTP {status}', {params: {status: res.status}, status: res.status});
    const html = this.bodyOf(res);
    if (!html || html.length > 4194304) throw Park.error('PARSE', '页面解析失败');
    if (!/xqbj-/.test(html) && /Just a moment|cf-browser-verification|challenge-platform/i.test(html)) {
      throw Park.error('CLOUDFLARE', '站点需要验证');
    }
    const doc = Park.html.parse(html);
    doc.__origin = base;
    return doc;
  },

  idOf(value) {
    const id = String(value ?? '').trim();
    if (!/^[1-9]\d{0,8}$/.test(id)) throw Park.error('NOT_FOUND', '作品编号无效');
    return id;
  },

  itemIdOf(href, base) {
    try {
      const url = new URL(String(href || ''), base);
      if (!this.hostOfOrigin(url.origin) || url.search || url.hash) return '';
      const match = /^\/archives\/([1-9]\d{0,8})\/?$/.exec(url.pathname);
      return match ? match[1] : '';
    } catch (_) {
      return '';
    }
  },

  imageUrlOf(value, base) {
    const raw = String(value || '').trim().replace(/^`+/, '').replace(/`+$/, '').trim();
    if (!raw || /^(?:data:|javascript:)/i.test(raw)) return '';
    let url;
    try {
      url = new URL(raw, base);
    } catch (_) {
      return '';
    }
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return '';
    try {
      if (Park.url && typeof Park.url.parse === 'function') {
        return Park.url.parse(url.href, base, [url.hostname])?.href || '';
      }
    } catch (_) {
      return '';
    }
    return url.href;
  },

  mediaUrlOf(value, base) {
    try {
      const url = new URL(String(value || '').replace(/\\\//g, '/'), base);
      if (url.protocol !== 'https:' || url.username || url.password || url.port) return '';
      return url.href;
    } catch (_) {
      return '';
    }
  },

  countOf(value) {
    const match = /^\s*([\d.]+)\s*([KMkm万Ww]?)\+?\s*$/.exec(String(value || ''));
    if (!match) return undefined;
    const number = Number(match[1]);
    if (!Number.isFinite(number) || number <= 0) return undefined;
    const unit = match[2];
    const scale = /[万Ww]/.test(unit) ? 10000 : /[Kk]/.test(unit) ? 1000 : /[Mm]/.test(unit) ? 1000000 : 1;
    return Math.round(number * scale) || undefined;
  },

  viewsOf(value) {
    const match = /([\d.]+)\s*([KMkm万Ww]?)\+?\s*浏览/.exec(String(value || ''));
    return match ? this.countOf(match[1] + match[2]) : undefined;
  },

  pageOf(value) {
    const page = Number(value ?? 1);
    if (!Number.isSafeInteger(page) || page < 1 || page > 100000) throw Park.error('CONFIG', '访问受限');
    return page;
  },

  pathFor(key, page, value) {
    if (key === 'category' || key === 'tag') {
      if (!value) throw Park.error('CONFIG', '未知分类');
      return value + (page === 1 ? '' : `${page}/`);
    }
    if (key === 'home') return page === 1 ? '/' : `/page/${page}/`;
    if (key === 'hot') return page === 1 ? '/order/hot/' : `/order/hot/page/${page}/`;
    if (key === 'week') return page === 1 ? '/order/hot-week/' : `/order/hot-week/page/${page}/`;
    if (key === 'month') return page === 1 ? '/order/hot-month/' : `/order/hot-month/page/${page}/`;
    if (key === 'today') return page === 1 ? '/order/today/' : `/order/today/page/${page}/`;
    throw Park.error('CONFIG', '未知分类');
  },

  coverOf(card, base) {
    const covers = [...card.querySelectorAll('.xqbj-list-rows-image-group-item img')];
    const nodes = covers.length ? covers : card.querySelectorAll('img');
    for (const node of nodes) {
      for (const name of ['z-image-loader-url', 'data-src', 'data-original', 'src']) {
        const raw = node.getAttribute(name);
        if (!raw || /\/(?:placeholder|zw)\.(?:png|gif|svg)/i.test(raw)) continue;
        const url = this.imageUrlOf(raw, base);
        if (url) return url;
      }
    }
    return '';
  },

  nextPageOf(doc, base) {
    const node = doc.querySelector('link[rel="next"]') ||
      doc.querySelector('.van-pagination__item.next a[href]');
    const href = node?.getAttribute('href') || '';
    if (!href || /^javascript:/i.test(href)) return 0;
    let url;
    try {
      url = new URL(href, base);
    } catch (_) {
      return 0;
    }
    if (!this.hostOfOrigin(url.origin)) return 0;
    const match = /\/(\d+)\/?$/.exec(url.pathname);
    return match ? Number(match[1]) || 0 : 0;
  },

  totalPagesOf(doc, base) {
    const node = doc.querySelector('.van-pagination__item.total a[href]');
    const href = node?.getAttribute('href') || '';
    if (!href || /^javascript:/i.test(href)) return undefined;
    try {
      const url = new URL(href, base);
      const match = /\/(\d+)\/?$/.exec(url.pathname);
      return match ? Number(match[1]) || undefined : undefined;
    } catch (_) {
      return undefined;
    }
  },

  cards(doc, page) {
    const base = doc.__origin || SITE;
    const root = doc.querySelector('.meritvideo-list') || doc.querySelector('.xqbj-list');
    if (!root) throw Park.error('PARSE', '未解析到作品列表');
    const items = [];
    const seen = new Set();
    for (const card of root.querySelectorAll('.xqbj-list-rows')) {
      const image = card.querySelector('.xqbj-list-rows-image');
      if (!image) continue;
      const link = image.querySelector('a[href*="/archives/"]');
      const id = this.itemIdOf(link?.getAttribute('href'), base);
      if (!id || seen.has(id)) continue;
      const title = text(card.querySelector('.xqbj-list-rows-image-title')) ||
        String(link?.getAttribute('title') || '').trim();
      if (!title) continue;
      seen.add(id);
      const author = text(card.querySelector('a[href*="/author/"] .xqbj-list-rows-bottom-tags-text'));
      const viewsNode = card.querySelector('svg.xqbj-icon-view')?.parentElement;
      const views = this.countOf(text(viewsNode?.querySelector('.xqbj-list-rows-bottom-tags-text')));
      const tags = [];
      for (const node of card.querySelectorAll('a.xqbj-list-rows-bottom-tags-btn[href*="/tag/"]')) {
        const name = text(node);
        if (name) tags.push(name);
      }
      items.push({
        id,
        title,
        cover: this.coverOf(card, base),
        url: `${base}/archives/${id}/`,
        mediaKind: 'article',
        authors: author ? [author] : [],
        tags,
        views,
      });
    }
    if (!items.length) this.log({code: 'UPSTREAM_EMPTY'});
    return {
      items,
      page,
      hasNext: this.nextPageOf(doc, base) > page,
      totalPages: this.totalPagesOf(doc, base),
    };
  },

  // ---- 分类 / 标签目录（动态筛选项） -------------------------------
  async catalog(kind, page = 1) {
    const key = `${kind}:${page}`;
    const cached = catalogCache.get(key);
    if (cached && Date.now() - cached.at < 120000) return cached.values;
    if (kind !== 'category' && kind !== 'tag') throw Park.error('CONFIG', '访问受限');
    const path = kind === 'category' ? '/' : (page === 1 ? '/tags/' : `/tags/page/${page}/`);
    const doc = await this.document(path);
    const base = doc.__origin || SITE;
    const selector = kind === 'category'
      ? '.xqbj-main-menu a[href^="/category/"]'
      : 'a[href^="/tag/"]';
    const pattern = kind === 'category' ? /^\/category\/[a-z0-9_-]+\/$/i : /^\/tag\/[^/]+\/$/;
    const found = new Map();
    for (const node of doc.querySelectorAll(selector)) {
      let url;
      try {
        url = new URL(node.getAttribute('href'), base);
      } catch (_) {
        continue;
      }
      if (!this.hostOfOrigin(url.origin) || url.search || url.hash || !pattern.test(url.pathname)) continue;
      let label = text(node);
      if (kind === 'tag') label = label.replace(/\s*\(\d+\)\s*$/, '');
      if (!label || label.length > 256 || /[\x00-\x1f\x7f]/.test(label)) continue;
      if (!found.has(url.pathname)) found.set(url.pathname, label);
    }
    const values = [...found].map(([value, label]) => ({value, label}));
    if (!values.length || values.length > 500) throw Park.error('PARSE', '未解析到作品列表');
    catalogCache.set(key, {at: Date.now(), values});
    return values;
  },

  async filterOptions(request) {
    if (!request || request.scope !== 'feed' || request.feed !== request.filter) {
      throw Park.error('CONFIG', '访问受限');
    }
    if (request.filter === 'category') return this.catalog('category', 1);
    if (request.filter === 'tag') return this.catalog('tag', this.pageOf(request.values?.tagPage));
    throw Park.error('CONFIG', '访问受限');
  },

  // ---- 协议方法 ---------------------------------------------------
  async feed(key, {page = 1, cursor, options = {}} = {}) {
    page = this.pageOf(page);
    const name = String(key || 'home');
    if (['home', 'hot', 'week', 'month', 'today'].includes(name)) {
      return this.cards(await this.document(this.pathFor(name, page)), page);
    }
    if (name !== 'category' && name !== 'tag') throw Park.error('CONFIG', '未知分类');

    const raw = options?.[name];
    if (raw !== undefined && !Array.isArray(raw)) throw Park.error('CONFIG', '访问受限');
    const values = raw || [];
    if (values.some((value) => typeof value !== 'string')) throw Park.error('CONFIG', '访问受限');
    if (!values.length) {
      return this.cards(await this.document(this.pathFor('home', page)), page);
    }

    const choices = await this.catalog(name, name === 'tag' ? this.pageOf(options?.tagPage) : 1);
    if (values.some((value) => !choices.some((choice) => choice.value === value))) {
      throw Park.error('CONFIG', '访问受限');
    }
    const paths = [...new Set(values)];
    // 只选一个分类/标签时就是普通列表，直接按页号翻页；多选才需要游标合并分支。
    if (paths.length === 1) {
      return this.cards(await this.document(this.pathFor(name, page, paths[0])), page);
    }
    let state = {paths, pages: paths.map(() => 1), seen: []};
    if (cursor) {
      try {
        state = JSON.parse(cursor);
      } catch (_) {
        throw Park.error('CONFIG', '访问受限');
      }
      if (JSON.stringify(state.paths) !== JSON.stringify(paths) ||
          !Array.isArray(state.pages) || state.pages.length !== paths.length ||
          state.pages.some((value) => !Number.isSafeInteger(value) || value < 0 || value > 10000) ||
          !Array.isArray(state.seen) || state.seen.some((id) => !/^[1-9]\d{0,8}$/.test(id))) {
        throw Park.error('CONFIG', '访问受限');
      }
    } else if (page !== 1) {
      throw Park.error('CONFIG', '访问受限');
    }
    const seen = new Set(state.seen);
    const items = [];
    // 一次请求只取一个分支，交替分页，避免同时打满镜像与响应体积。
    const nextPage = Math.min(...state.pages.filter((value) => value > 0));
    const branch = state.pages.findIndex((value) => value > 0 && value === nextPage);
    if (branch < 0) return {items, page, hasNext: false};
    const branchPage = state.pages[branch];
    const result = this.cards(await this.document(this.pathFor(name, branchPage, paths[branch])), page);
    for (const item of result.items) {
      if (!seen.has(item.id)) {
        seen.add(item.id);
        items.push(item);
      }
    }
    state.pages[branch] = result.hasNext ? branchPage + 1 : 0;
    state.seen = [...seen];
    const hasNext = state.pages.some((value) => value > 0);
    return {items, page, hasNext, cursor: hasNext ? JSON.stringify(state) : undefined};
  },

  async search({keyword, page = 1} = {}) {
    page = this.pageOf(page);
    const word = String(keyword || '').trim();
    if (!word || word.length > 200) return {items: [], page: 1, hasNext: false};
    const path = `/search_contents/${encodeURIComponent(word)}/` + (page === 1 ? '' : `${page}/`);
    return this.cards(await this.document(path), page);
  },

  /* 只认本站镜像家族下的作者页，返回规范路径 /author/<id>/new|hot/；可分页地址先剥掉 /page/N/。 */
  authorPathOf(value, base = SITE) {
    let url;
    try {
      url = new URL(String(value || ''), base);
    } catch (_) {
      return '';
    }
    if (!this.hostOfOrigin(url.origin) || url.search || url.hash) return '';
    const path = url.pathname.replace(/\/page\/\d+\/$/, '/');
    const match = /^\/author\/([1-9]\d{0,8})\/(new|hot)\/$/.exec(path);
    return match ? `/author/${match[1]}/${match[2]}/` : '';
  },

  resolveContentLink(value) {
    const path = this.authorPathOf(value);
    return path ? {type: 'search', url: SITE + path} : null;
  },

  /* 作者“最新发布”默认降序；asc 时把 App 的第 N 页映射到站点倒数第 N 页，并反转页内条目。 */
  async authorList(path, page) {
    if (!path.endsWith('/new/') || this.config?.authorOrder !== 'asc') {
      return this.cards(await this.document(path + (page === 1 ? '' : `page/${page}/`)), page);
    }
    const now = Date.now();
    let cached = authorPagesCache.get(path);
    let first = null;
    if (!cached || now - cached.at > 5 * 60 * 1000) {
      first = this.cards(await this.document(path), 1);
      const totalPages = Number.isSafeInteger(first.totalPages) && first.totalPages > 0 ? first.totalPages : 1;
      cached = {at: now, totalPages};
      if (authorPagesCache.size >= 16) authorPagesCache.delete(authorPagesCache.keys().next().value);
      authorPagesCache.set(path, cached);
    }
    const totalPages = cached.totalPages;
    if (page > totalPages) return {items: [], page, hasNext: false, totalPages};
    const sitePage = totalPages - page + 1;
    const result = first && sitePage === 1
      ? first
      : this.cards(await this.document(path + (sitePage === 1 ? '' : `page/${sitePage}/`)), sitePage);
    return {
      ...result,
      items: [...result.items].reverse(),
      page,
      hasNext: page < totalPages,
      totalPages,
    };
  },

  async searchLink(value, {page = 1} = {}) {
    page = this.pageOf(page);
    let url;
    try {
      url = new URL(String(value || ''), SITE);
      if (!this.hostOfOrigin(url.origin) || url.search || url.hash) throw new Error('blocked');
    } catch (_) {
      throw Park.error('CONFIG', '访问受限');
    }
    const authorPath = this.authorPathOf(url.href);
    if (authorPath) {
      return this.authorList(authorPath, page);
    }
    const path = url.pathname.replace(/\/\d+\/$/, '/');
    if (!/^\/(?:tag|category)\/[^/]+\/$/.test(path)) throw Park.error('CONFIG', '访问受限');
    return this.cards(await this.document(path + (page === 1 ? '' : `${page}/`)), page);
  },

  // ---- 详情：正文顺序、图片、播放器 ---------------------------------
  playerOf(node, base) {
    const rawId = String(node.getAttribute('data-video_id') || '').trim();
    let data = {};
    try {
      data = JSON.parse(node.getAttribute('data-config') || '{}');
    } catch (_) { /* 缺少配置时仍展示视频占位，播放时报告无地址。 */ }
    const url = this.mediaUrlOf(data?.video?.url, base);
    let format = '';
    if (url) {
      const parsed = new URL(url);
      const path = parsed.pathname + parsed.search;
      if (String(data?.video?.type || '').toLowerCase() === 'hls' || /\.m3u8(\?|$)/i.test(path)) format = 'hls';
      else if (/\.mp4(\?|$)/i.test(path)) format = 'mp4';
    }
    const preview = this.imageUrlOf(
      data?.video?.pic || data?.video?.poster || data?.pic || data?.poster ||
      node.getAttribute('data-poster') || node.getAttribute('poster'),
      base,
    );
    return {id: rawId, url, format, preview};
  },

  articleBody(doc, base) {
    let root = doc.querySelector('.text.text-content');
    if (!root) {
      /* 公告页（如 /archives/195418/ 的「回家的路」）不走正文模板，
         取文字最多的 .home-road 作为兜底，至少能读到地址与说明。 */
      const candidates = [...doc.querySelectorAll('.home-road')];
      root = candidates.sort((a, b) => text(b).length - text(a).length)[0] ||
        doc.querySelector('.article-preview-container');
      if (!root) throw Park.error('PARSE', '页面解析失败');
      const notice = text(root);
      return {root, blocks: notice ? [{type: 'text', text: notice}] : [], videos: new Map()};
    }
    const blocks = [];
    const videos = new Map();
    let pending = '';
    const flush = () => {
      const value = pending.replace(/\s+/g, ' ').trim();
      if (value) blocks.push({type: 'text', text: value});
      pending = '';
    };
    const walk = (node, inText = false) => {
      if (node.nodeType === 3) {
        if (inText) pending += node.textContent || '';
        return;
      }
      if (node.nodeType !== 1) return;
      const tag = String(node.tagName || '').toUpperCase();
      if (/^(SCRIPT|STYLE|IFRAME|NAV|FORM|TEMPLATE|NOSCRIPT|SVG)$/.test(tag)) return;
      if (typeof node.matches === 'function' && node.matches('.videoplayer, [data-video_id][data-config]')) {
        flush();
        const video = this.playerOf(node, base);
        let id = video.id || '_';
        if (videos.has(id)) {
          let index = 2;
          while (videos.has(`${id}_${index}`)) index++;
          id = `${id}_${index}`;
        }
        videos.set(id, video);
        blocks.push({type: 'video', id, ...(video.preview ? {preview: video.preview} : {})});
        return;
      }
      if (tag === 'IMG') {
        flush();
        const url = this.imageUrlOf(
          node.getAttribute('z-image-loader-url') || node.getAttribute('data-src') || node.getAttribute('src'),
          base,
        );
        if (url) blocks.push({type: 'image', url});
        return;
      }
      if (inText && tag === 'BR') {
        pending += ' ';
        return;
      }
      const paragraph = /^(P|H[1-6]|LI|BLOCKQUOTE)$/.test(tag);
      if (paragraph) flush();
      for (const child of node.childNodes || []) walk(child, inText || paragraph);
      if (paragraph) flush();
    };
    /* 站点在正文末尾插入“点击下方…相关视频”的推广块：提示段 + 站内推荐链接 +
       空段 + 一张配图。整段跳过，保留之前的正文图片和之后的编辑时间。 */
    const children = [...(root.children || [])];
    const skipped = new Set();
    for (let i = 0; i < children.length; i++) {
      const node = children[i];
      if (String(node.tagName || '').toUpperCase() !== 'P') continue;
      const label = text(node);
      if (!/^点击下方/.test(label) || !/(?:观看|查看|进入).*相关(?:视频|内容)/.test(label)) continue;
      skipped.add(node);
      let next = i + 1;
      while (next < children.length && !text(children[next]) &&
        !children[next].querySelector?.('img, video, a')) {
        skipped.add(children[next]);
        next++;
      }
      const linkNode = children[next];
      if (!linkNode || String(linkNode.tagName || '').toUpperCase() !== 'P' ||
          !linkNode.querySelector?.('a[href*="/archives/"]')) continue;
      skipped.add(linkNode);
      next++;
      while (next < children.length && !text(children[next]) &&
        !children[next].querySelector?.('img, video, a')) {
        skipped.add(children[next]);
        next++;
      }
      if (next < children.length && children[next].classList?.contains('defaultimg')) {
        skipped.add(children[next]);
        i = next;
      } else {
        i = next - 1;
      }
    }
    for (const child of children) if (!skipped.has(child)) walk(child);
    return {root, blocks, videos};
  },

  async detail(value) {
    const id = this.idOf(value);
    const path = `/archives/${id}/`;
    const doc = await this.document(path);
    const base = doc.__origin || SITE;
    const title = text(doc.querySelector('h1.novel-title'));
    const {blocks} = this.articleBody(doc, base);
    if (!title || !blocks.length) throw Park.error('PARSE', '页面解析失败');

    const images = blocks.filter((block) => block.type === 'image').map((block) => block.url);
    const info = text(doc.querySelector('.detail-info-desc'));
    const uploaded = (/(\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2})/.exec(info) || [])[1] || '';
    const authorAnchor = doc.querySelector('.novel-info a[href*="/author/"]');
    const author = text(doc.querySelector('.novel-info a[href*="/author/"] h2')) ||
      text(doc.querySelector('.novel-info h2'));
    const authorPath = authorAnchor ? this.authorPathOf(authorAnchor.getAttribute('href'), base) : '';

    const tagLinks = [];
    for (const node of doc.querySelectorAll('.tags-group2 a[href*="/tag/"]')) {
      let url;
      try {
        url = new URL(node.getAttribute('href'), base);
      } catch (_) {
        continue;
      }
      const name = text(node);
      if (!name || !this.hostOfOrigin(url.origin) || !/^\/tag\/[^/]+\/$/.test(url.pathname)) continue;
      if (!tagLinks.some((tag) => tag.url.endsWith(url.pathname))) {
        tagLinks.push({name, url: SITE + url.pathname});
      }
    }

    const related = [];
    const seenRelated = new Set([id]);
    for (const card of doc.querySelectorAll('.recommend-container .list')) {
      const link = card.querySelector('a[href*="/archives/"]');
      const relatedId = this.itemIdOf(link?.getAttribute('href'), base);
      if (!relatedId || seenRelated.has(relatedId)) continue;
      const relatedTitle = text(card.querySelector('.text h3')) ||
        String(link?.getAttribute('title') || '').trim();
      if (!relatedTitle) continue;
      seenRelated.add(relatedId);
      related.push({
        id: relatedId,
        title: relatedTitle,
        cover: this.coverOf(card, base),
        url: `${base}/archives/${relatedId}/`,
        mediaKind: 'article',
      });
    }

    return {
      id,
      title,
      cover: images[0] || '',
      coverImages: images.slice(0, 6),
      mediaKind: 'article',
      url: `${base}${path}`,
      authors: author ? [author] : [],
      ...(author && authorPath ? {authorSearch: {url: SITE + authorPath}} : {}),
      tags: tagLinks.map((tag) => tag.name),
      tagLinks,
      uploaded: uploaded || undefined,
      views: this.viewsOf(info),
      blocks,
      related: related.length ? related : undefined,
    };
  },

  async videos(value, episodeId = '_') {
    const id = this.idOf(value);
    const doc = await this.document(`/archives/${id}/`);
    const base = doc.__origin || SITE;
    const {videos} = this.articleBody(doc, base);
    const episode = String(episodeId || '_');
    const chosen = episode === '_' ? videos.values().next().value : videos.get(episode);
    if (!chosen || !chosen.url) {
      this.log({code: 'NO_VIDEO'});
      throw Park.error('UNSUPPORTED', '该内容没有可播放的视频');
    }
    return [{
      quality: 0,
      label: '原画',
      url: chosen.url,
      preferred: true,
      ...(chosen.format === 'hls' || chosen.format === 'mp4' ? {format: chosen.format} : {}),
      /* Referer 必须落在 manifest.domains 内；用稳定主域，不跟镜像换号。 */
      headers: {Referer: SITE + '/'},
    }];
  },
});
