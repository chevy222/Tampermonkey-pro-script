// ==UserScript==
// @name         色花堂
// @namespace    http://98tang.com/
// @version      5.43
// @description  色花堂：去广告；PC 列表页注入移动版缩略图（默认 4:3 横框，竖图加载完成后切 3:4 竖框，均居中裁切不拉伸；每行最多 5 张；右上角图片总数角标；宽屏单列，日期并到标题行右侧；移动版无图的帖子从详情页补图）；图片按队列节奏加载（默认 10 张/秒、在途≤10、首屏突发 10，缩略图显式带 origin Referer 绕过图床 Cloudflare 人机挑战），"新帖瀑布流"右边有队列模式开关（关闭即一次性全量加载，状态存本地）；详情页宽屏、正文图去懒加载；检索页/导读页宽屏单列 + 栏目过滤 + 按筛选结果自动翻页补齐（凑不满一页就往后抓原站，最多 12 页）+ 拦截原因分类重试（验证码/未登录不重试，限频按原站给的等待秒数）；排行榜页宽屏适配 + 列表内注入详情页缩略图（首页两栏列表与"更多"表格两种版式共用，版块排行无帖子链接自动跳过）；右下角加载进度胶囊（翻页重算，继续补齐累加）。
// @author       Chevy Yang
// @match        https://ianx.t5zcq.com/*
// @grant        GM.xmlHttpRequest
// @noframes
// ==/UserScript==

(function () {
  'use strict';

  // 哨兵版本值，与元数据 @version 保持一致
  const VERSION = '5.43';

  // 小米平板浏览器：GM 请求会被原站 safeid 安全页拦，改用页面上下文 fetch
  const IS_MIUI = /XiaoMi\/MiuiBrowser/i.test(navigator.userAgent);

  // ============================ 哨兵 ============================

  // 防双注入：同版本已占位则退出；不同版本号不阻止新版接管
  if (document.documentElement.getAttribute('data-sehua') === VERSION) return;
  document.documentElement.setAttribute('data-sehua', VERSION);

  // ============================ 可调参数 ============================

  // 移动版 User-Agent，服务端据此分发触屏模板
  const MOBILE_UA = 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Mobile Safari/537.36';

  // GM 请求超时（毫秒）
  const REQUEST_TIMEOUT = 15000;

  // 取图池并发上限（检索页逐帖取图、列表页回捞共用）
  const MAX_CONCURRENT = 5;

  // 搜索繁忙自动刷新的次数上限
  const MAX_BUSY_RETRY = 5;

  // 从详情页取图时单帖最多取几张
  const MAX_DETAIL_IMGS = 5;

  // 移动版映射的请求次数上限（含首次，不是"重试几次"）与退避间隔
  const MOBILE_MAX_TRIES = 2;
  const MOBILE_RETRY_DELAY = 1500;

  // 列表页每页条数：PC 30 条、移动版 20 条；
  // 两边同一 page 号不是同一批帖子，取图前按行号换算页码
  const PC_PER_PAGE = 30;
  const MOBILE_PER_PAGE = 20;

  // 详情页取图的请求次数上限（含首次）与退避间隔
  const DETAIL_MAX_TRIES = 2;
  const DETAIL_RETRY_DELAY = 2000;

  // 缩略图之间的间距
  const THUMB_GAP = 8;

  // 进度胶囊全部结算后延迟多久淡出
  const PILL_HIDE_DELAY = 2500;

  // 检索页默认隐藏的栏目（同时是过滤开关的栏目清单）。
  // 名字必须和页面上板块链接的 textContent 完全一致（过滤是精确匹配），改名前先核对站点
  const BLOCK_FORUMS = ['求片问答悬赏区', '资源出售区', 'AI专区', '国产自拍', 'TXT小说下载', 'VR视频区', '激情都市'];

  // 过滤开关状态的 localStorage 键名
  const FILTER_KEY = 'sehuaFilterState';

  // 搜索繁忙重试计数的 sessionStorage 键名
  const BUSY_KEY = 'sehuaBusyRetry';

  // 搜索页每页条数（原站一页 30 条，合并分页按它算"补满一页"的目标）
  const SEARCH_PER_PAGE = 30;

  // 合并分页：两次抓页的最小间隔，以及单轮最多自动补抓几页。
  // 间隔必须 ≥5 秒，更短会被原站限频；单轮最多 12 页
  const SEARCH_FILL_GAP = 5000;
  const SEARCH_FILL_MAX = 12;

  // 图片加载节奏：最大在途 10 路，每秒最多发起 10 张，首屏突发 10 张；
  // 令牌桶滚动发放，完成即抢下一张，不等整批。
  // 2026-12 实测图床 tu.jhdnsd1.courses 带 Referer 直接 200（CF 缓存 HIT），
  // 单张 TTFB 约 1.3s、100~220KB；原来 4张/秒+在途6 会让 60 张图至少排 15s，
  // 且 10s 超时会把排队/慢图批量打成"等待中"，所以放宽并发与起始速率、超时改 15s
  const IMG_INFLIGHT_MAX = 10;
  const IMG_START_PER_SEC = 10;
  const IMG_TOKEN_CAP = 10;

  // 单张图最多占用池内并发/令牌配额多久就释放（防图床黑洞挂起占满并发槽，挡住后面的图）。
  // 只释放配额，不判定成败：之后图迟到落地照常补结算，永不落地则一直显示"等待中"等用户介入
  const IMG_HOLD_TIMEOUT = 15000;

  // 队列模式开关状态的 localStorage 键名（'0'=关闭，改为一次性全量加载）
  const QUEUE_KEY = 'sehuaQueueMode';

  // ============================ 工具函数 ============================

  // 判"这个地址不可能是图"，只认明确的坏特征，不做"没有扩展名就拒绝"：
  //   1. 站内装饰图：静态图标、用户头像、占位图
  //   2. 站内被截断的附件路径：/data/attachment/h 这种末段只有 1-2 个字符、没有文件名的残址
  // 不按扩展名白名单判：图床每出一个新格式（avif/heic/…）就得补一次，而 query 里带扩展名的
  // 地址（/resize?url=/photo/x.jpg）和无扩展名的 CDN（/i/8899）也会被误杀
  const isPlaceholder = url => {
    if (['static/image', 'uc_server', 'none.gif', 'thumb-ing'].some(m => url.includes(m))) return true;
    try { return /\/data\/attachment\/[^/.]{0,2}$/.test(new URL(url, location.href).pathname); } catch (e) { return true; }
  };

  // val 为 null 时 new URL 会把它串成 "null" 并返回合法假地址，必须先挡
  const normalizeHttpUrl = val => { if (!val) return null; try { const u = new URL(val, location.href); return u.protocol.startsWith('http') ? u.href : null; } catch (e) { return null; } };

  // 卡片头 / 楼层头有 <img class="user_avatar">，头像不是帖子图。
  // class 和地址特征两条都判：模板改类名时地址特征还兜得住，换头像 CDN 时 class 还兜得住
  const isAvatarUrl = url => /\/avatar\/|noavatar/i.test(url);

  // 从 img 上取真实图片地址（依次探测 data 属性，最后退回 src）
  function getRealSrc(img) {
    if (/user_avatar/.test(img.getAttribute('class') || '')) return null;
    for (const a of ['file', 'zoomfile', 'data-original']) { const u = normalizeHttpUrl(img.getAttribute(a)); if (u && !isPlaceholder(u) && !isAvatarUrl(u)) return u; }
    const u = normalizeHttpUrl(img.getAttribute('src') || img.currentSrc);
    return u && !isPlaceholder(u) && !isAvatarUrl(u) ? u : null;
  }

  const sleep = ms => new Promise(r => setTimeout(r, ms));
  // 同一段 CSS 只注入一次：拦截重试成功后会再调一次 searchPageMain()，
  // 不判重的话每次重试都往 head 里堆一份完整的样式表
  const injectedCss = new Set();
  const addStyle = css => {
    if (injectedCss.has(css)) return;
    injectedCss.add(css);
    document.head.insertAdjacentHTML('beforeend', `<style>${css}</style>`);
  };

  // sessionStorage 在"禁用站点数据"、隐私模式等情况下连 getItem 都会抛 SecurityError。
  // searchBusyRetry 是 onDomReady 的前置步骤，那里抛一次错就会让缩略图、去广告、详情页全部停摆，
  // 所以所有 sessionStorage 访问都走这层包装
  const ss = {
    get: k => { try { return sessionStorage.getItem(k); } catch (e) { return null; } },
    set: (k, v) => { try { sessionStorage.setItem(k, v); } catch (e) {} },
    del: k => { try { sessionStorage.removeItem(k); } catch (e) {} }
  };

  // ============================ 网络请求 ============================

  // 统一请求工具：GM.xmlHttpRequest 优先，脚本管理器没给 GM 时退回同源 fetch。
  // 统一返回 { status, text, headers }；status 0 = 请求没打通（超时 / 连接中断 / DNS 失败），
  // 到底是网络抖动还是原站拒绝，交给调用方按 status 自己判。
  //
  // ⚠️ onerror / ontimeout 必须显式给：篡改猴的 Promise 版 GM.xmlHttpRequest 在
  //    没提供这两个回调时会 reject 而不是 resolve，失败会变成未捕获异常。
  // ⚠️ GM 分支不能自己加定时器：超时交给 details.timeout。
  //    内部定时器会把"挂起不回调"的请求提前结算，破坏调用方"挂起时不重发"的假设。
  //
  // gmOnly     拿不到 GM 时直接判失败、不退 fetch。给依赖自定义头的调用用 ——
  //            fetch 会丢弃 User-Agent / Cookie（forbidden header），
  //            兜底只会静默拿到另一种模板，不如让调用方走重试。
  // forceFetch 跳过 GM 直接走页面上下文 fetch（小米平板：GM 请求会被原站 safeid 拦）。
  function request(url, opt) {
    const o = opt || {};
    const timeout = o.timeout || REQUEST_TIMEOUT;
    return new Promise(resolve => {
      const gm = (typeof GM !== 'undefined' && GM && typeof GM.xmlHttpRequest === 'function')
        ? GM.xmlHttpRequest.bind(GM) : null;

      if (!o.forceFetch && gm) {
        const details = {
          method: 'GET',
          url,
          timeout,
          onload: resp => resolve({
            status: resp.status || 0,
            text: resp.responseText || '',
            headers: resp.responseHeaders || ''
          }),
          onerror: () => resolve({ status: 0, text: '', headers: '' }),
          ontimeout: () => resolve({ status: 0, text: '', headers: '' })
        };
        if (o.headers) details.headers = o.headers;
        gm(details);
        return;
      }

      if (o.gmOnly) { resolve({ status: 0, text: '', headers: '' }); return; }

      // fetch 分支必须自己兜超时：只握手不回数据时 Promise 永不落地，
      // 队列的并发计数就减不掉，名额漏光后整页永久卡死
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), timeout);
      const init = { credentials: 'same-origin', signal: ctl.signal };
      if (o.cache) init.cache = o.cache;
      fetch(url, init)
        .then(r => r.text().then(t => ({ status: r.status, text: t, headers: rawHeaders(r.headers) })))
        .catch(() => ({ status: 0, text: '', headers: '' }))
        .then(v => { clearTimeout(timer); resolve(v); });
    });
  }

  // fetch 的 Headers 遍历成原始响应头串，让 classifySearchFailure 的
  // /^retry-after:\s*(.+)$/im 在 fetch 分支上同样命中（GM 分支本来就是这个格式）
  function rawHeaders(h) {
    try { return [...h].map(([k, v]) => k + ': ' + v).join('\r\n'); } catch (e) { return ''; }
  }

  // 带移动 UA 的 GET；被 safeid 挑战页拦下或解析抛错都返回 null。
  // 需带 Cookie: mobile=2 才能切到触屏模板，仅改 UA 不够 —— 这两个头 fetch 发不出去，
  // 所以 gmOnly：没有 GM 就判失败让调用方重试，不拿 PC 模板冒充触屏模板。
  // 不按 status 过滤：原站偶发的 4xx/5xx 也照常解析，与改造前一致
  const gmGet = async (url, parse) => {
    const res = await request(url, { headers: { 'User-Agent': MOBILE_UA, 'Cookie': 'mobile=2' }, gmOnly: true });
    if (!res.status) return null;
    try { return res.text.includes('safeid') ? null : parse(res.text); } catch (e) { return null; }
  };

  // 搜索页/导读页专用 GET：保留状态码与响应头（gmGet 把失败原因吞成 null，分类重试需要它们）。
  // 刻意不带移动 UA —— 触屏模板里没有 #threadlist，合并分页只认 PC 模板。
  // 小米平板：GM 请求会被原站 safeid 拦，强制走页面上下文 fetch（带同源 Cookie/Referer）
  const gmFetchRaw = url => request(url, { cache: 'no-store', forceFetch: IS_MIUI });

  // 把一次失败的搜索响应归类：能不能重试、要等多久、给人看什么话。
  // 调用方必须先确认"页面里没有结果条目"再调它 —— 成功页正文里也可能出现"等待 N 秒"字样
  function classifySearchFailure(res) {
    const text = res.text || '', headers = res.headers || '';
    // status 0 = 请求根本没打通（超时 / 连接被拒 / DNS 失败），属于网络抖动，值得重试
    if (!res.status) return { retry: true, waitMs: 3000, msg: '请求原站失败（超时或连接中断）' };
    if (res.status === 429 || res.status === 408 || res.status >= 500) {
      const ra = (headers.match(/^retry-after:\s*(.+)$/im) || [])[1];
      let wait = 5000;
      if (ra) {
        const v = ra.trim();
        wait = /^\d+$/.test(v) ? (+v) * 1000 : Date.parse(v) - Date.now();
      }
      return { retry: true, waitMs: Math.min(Math.max(wait, 1000), 60000), msg: '原站返回 HTTP ' + res.status };
    }
    if (/验证码|安全验证|人机验证|checking your browser|just a moment|captcha/i.test(text))
      return { retry: false, msg: '原站要求验证，请手动打开搜索结果页处理' };
    if (/请先登录|尚未登录|需要登录|您需要登录/.test(text))
      return { retry: false, msg: '原站要求登录，请重新登录后再搜' };
    // 冷却类提示按原站给的秒数等。原站实际文案是"搜索过于频繁，请30秒后再试"——
    // "请"后面直接跟数字，所以不能只认"等待/请等/间隔"开头
    const sm = text.match(/(\d+)\s*秒(?:后|内|之后)/) || text.match(/(?:等待|请等|间隔)\s*(\d+)\s*秒/);
    if (sm) return { retry: true, waitMs: Math.max(1000, (+sm[1]) * 1000), msg: `原站要求等待 ${sm[1]} 秒` };
    if (/搜索繁忙/.test(text)) return { retry: true, waitMs: 4000, msg: '搜索繁忙' };
    if (/过于频繁|频率|稍后再|too many|rate.?limit/i.test(text))
      return { retry: true, waitMs: 10000, msg: '原站限制访问频率' };
    return { retry: false, msg: '搜索结果页没有结果条目' };
  }

  // 下一页地址：只认原站自己的 nxt 链接，别自己拼参数（searchid / searchmd5 会变）。
  // 有的模板（导读页）不给 class，退化成按文案找「下一页」
  const searchNextUrl = doc => {
    let a = doc.querySelector('.pg a.nxt, .pages a.next, a.nxt');
    if (!a) a = [...doc.querySelectorAll('a')].find(x => (x.textContent || '').trim() === '下一页');
    if (!a) return null;
    try { return new URL(a.getAttribute('href'), location.href).href; } catch (e) { return null; }
  };

  // 原站总页数：分页条只列当前页附近的几个页码 + 末尾页，取其中最大的 page 值即可。
  // 页面没有"共 N 页"文案，只能这么算
  const searchTotalPages = doc => {
    const pg = doc.querySelector('.pg, .pages');
    if (!pg) return 0;
    let max = 0;
    pg.querySelectorAll('a').forEach(a => {
      const m = (a.getAttribute('href') || '').match(/[?&]page=(\d+)/);
      if (m) max = Math.max(max, +m[1]);
    });
    return max;
  };

  // 把「下次该从原站第几页开始读」写进 URL 的 page 参数。
  // 刷新时服务端直接返回那一页，脚本接着往后补，不用从第 1 页重来。
  // 注意：这个 page 是原站页码，不是脚本自己的筛选结果页码，两者不是一个维度。
  // 用 replaceState 而不是 pushState——翻页不该在浏览器历史里堆一堆记录
  function syncUrlPage() {
    try {
      const url = new URL(location.href);
      url.searchParams.set('page', String(searchState.readPages + 1));
      history.replaceState(null, '', url);
    } catch (e) {}
  }

  // 抓一页搜索结果。成功判据是「解析出结果条目」而不是文案，避免被正文里的"等待/频繁"字样误杀
  async function fetchSearchPage(url) {
    const res = await gmFetchRaw(url);
    let doc = null, items = [];
    try {
      doc = new DOMParser().parseFromString(res.text || '', 'text/html');
      items = [...doc.querySelectorAll('#threadlist li.pbw')];
    } catch (e) { doc = null; }
    if (items.length) return { ok: true, doc, items, next: searchNextUrl(doc) };
    const info = classifySearchFailure(res);
    // 连 #threadlist 容器都没有、也没有任何提示文案 —— 这是 Discuz 搜索快照过期后的静默空壳页。
    // 这种情况重试没用（同一个 searchmd5 已经作废），只能重新搜索；要单独标出来给用户一条出路
    if (doc && !doc.getElementById('threadlist') && info.msg === '搜索结果页没有结果条目') {
      return { ok: false, retry: false, expired: true, msg: '搜索快照已失效（原站时效限制，隔太久不翻页就会过期）' };
    }
    return Object.assign({ ok: false, doc: null, items: [], next: null }, info);
  }

  // 移动版触屏模板取图（筛选参数透传）。
  // 返回 {map, fallback, totals}：map=tid->图址列表；fallback=有卡无图的 tid；
  // totals=tid->该帖图片总数（卡片右上角 .zttpsz，用于列表角标）。
  // null=被拦/失败由调用方重试；空页返回空对象，不重试
  const fetchMobileThumbs = (fid, page) => {
    const pairs = ['mobile=2'], sp = new URLSearchParams(location.search);
    ['filter', 'orderby', 'typeid', 'specialtype'].forEach(k => { if (sp.get(k)) pairs.push(k + '=' + encodeURIComponent(sp.get(k))); });
    return gmGet(`https://${location.hostname}/forum-${fid}-${page}.html?${pairs.join('&')}`, text => {
      const map = {}, fallback = [], totals = {};
      new DOMParser().parseFromString(text, 'text/html').querySelectorAll('.n5_htmk').forEach(el => {
        const tid = (el.querySelector('a[href*=viewthread]')?.href.match(/tid=(\d+)/) || [])[1];
        if (!tid) return;
        const urls = [];
        el.querySelectorAll('img').forEach(img => { const s = getRealSrc(img); if (s && !urls.includes(s)) urls.push(s); });
        const total = +(el.querySelector('.zttpsz')?.textContent || '').trim() || 0;
        if (urls.length) { map[tid] = urls; if (total) totals[tid] = total; } else fallback.push(tid);
      });
      return { map, fallback, totals };
    });
  };

  // 详情页抽图；null=被拦/超时（可重试），[]=帖子里没图（终态）。
  // gmGet 带的是移动 UA，站点会返回**触屏模板**——它没有 .t_f / .pcb（PC 版容器），
  // 正文图挂在 .plc（楼层）里，所以两套模板的选择器都要覆盖
  const fetchDetailImages = tid => (async () => {
    for (let i = 0; i < DETAIL_MAX_TRIES; i++) {
      const r = await gmGet(`https://${location.hostname}/forum.php?mod=viewthread&tid=${tid}`, text => {
        const urls = [];
        new DOMParser().parseFromString(text, 'text/html').querySelectorAll('.t_f img, .pcb img, .message img, .plc img').forEach(img => {
          const u = getRealSrc(img);
          if (u && !urls.includes(u) && urls.length < MAX_DETAIL_IMGS) urls.push(u);
        });
        return urls;
      });
      if (r) return r;
      if (i < DETAIL_MAX_TRIES - 1) await sleep(DETAIL_RETRY_DELAY);
    }
    return null;
  })();

  // ============================ 图片加载池 ============================
  // 图片加载池：同时在途 ≤6、每秒最多发起 4 张、首屏突发 6 张；完成即释放配额抢下一张

  const imgLoader = (() => {
    let tokens = IMG_TOKEN_CAP, inflight = 0, queue = [], timer = null;
    const pump = () => {
      while (queue.length && tokens > 0 && inflight < IMG_INFLIGHT_MAX) {
        tokens--; inflight++;
        queue.shift()(() => { inflight--; pump(); });
      }
      if (queue.length && !timer) timer = setInterval(() => { tokens = Math.min(IMG_TOKEN_CAP, tokens + 1); pump(); }, 1000 / IMG_START_PER_SEC);
      if (!queue.length && timer) { clearInterval(timer); timer = null; }
    };
    const load = task => { queue.push(task); pump(); };
    // 关闭队列时把剩余任务立即放行（不占池配额）
    const flushAll = () => {
      if (timer) { clearInterval(timer); timer = null; }
      queue.splice(0).forEach(task => task(() => {}));
    };
    return { load, flushAll };
  })();

  // 列队与否只影响发请求的节奏：开=走加载池（对齐移动端），关=每张图立即发请求
  let queueEnabled = true;

  function setQueueMode(on) {
    queueEnabled = on;
    if (!on) imgLoader.flushAll();
  }

  // 队列模式开关：插在"新帖瀑布流"导航项（#mn_portal）右边。
  // queueEnabled 的初始化在 onDomReady 里无条件做——不能依赖本函数，否则没有导航项的页面上开关状态会失效
  function injectQueueSwitch() {
    const li = document.getElementById('mn_portal');
    if (!li || document.getElementById('sehua-queue-switch')) return;
    const box = document.createElement('li');
    box.id = 'sehua-queue-switch';
    box.innerHTML = '<label style="display:inline-flex;align-items:center;gap:4px;cursor:pointer;user-select:none;color:#fff;font-size:14px;font-weight:700;padding:0 10px;white-space:nowrap;"><input type="checkbox"' + (queueEnabled ? ' checked' : '') + '>队列模式</label>';
    li.insertAdjacentElement('afterend', box);
    box.querySelector('input').addEventListener('change', e => {
      try { localStorage.setItem(QUEUE_KEY, e.target.checked ? '1' : '0'); } catch (err) {}
      setQueueMode(e.target.checked);
    });
  }

  // 让一张图计入胶囊并开始加载：建节点时立即计数（分母一次定型），
  // 队列模式走加载池（对齐移动端节奏），关闭队列则立即发请求
  // url 为 null 表示图已由站点直出真址、脚本只接管计数与结算（不改 src，避免重发请求）
  // 结算路径：load/error 正常结算；超时只释放池配额并转入"等待中"，迟到落地后补结算；
  // 黑洞图保持等待，由用户刷新
  function trackImage(img, url) {
    if (img.dataset.watched) return;   // 同一节点只计一次
    img.dataset.watched = '1';
    const ep = pill.epoch;             // 绑定当前代际：翻页重置后这批图的迟到回调会被丢弃
    pill.add(1, ep);
    // settledHere：这张图是否已结算。load/error 只结算一次，重复事件仅释放配额。
    // 超时不置位：超时只转为"等待中"，迟到落地由 resolveUndecided 补结算。
    let settledHere = false, timedOut = false;
    // 默认框即 4:3 横框（横图/方图加载前后不跳框）；只有竖图在加载完成后切 3:4 竖框（裁上下）
    const markOrientation = () => {
      const a = img.closest('a');
      if (a && img.naturalWidth && img.naturalWidth < img.naturalHeight) a.classList.add('sehua-port');
    };
    const start = poolDone => {
      let released = false;
      const release = () => { if (released) return; released = true; clearTimeout(to); if (poolDone) poolDone(); };
      const to = setTimeout(() => { timedOut = true; pill.markUndecided(ep); release(); }, IMG_HOLD_TIMEOUT);
      img.addEventListener('load', () => {
        if (settledHere) { release(); return; }
        settledHere = true;
        markOrientation();
        if (timedOut) pill.resolveUndecided(true, ep); else pill.settle(false, ep);   // 迟到成功：补结算，不计失败
        release();
      }, { once: true });
      img.addEventListener('error', () => {
        if (settledHere) { release(); return; }
        settledHere = true;
        if (timedOut) pill.resolveUndecided(false, ep); else pill.settle(true, ep);   // 迟到明确失败：补结算 + 计失败
        release();
      }, { once: true });
      if (url) img.setAttribute('src', url);
      // 设 src（或接管直出图）后若图已完成（缓存命中），load 事件不会再触发，需同步结算
      if (img.complete) { settledHere = true; if (img.naturalWidth > 0) markOrientation(); pill.settle(img.naturalWidth === 0, ep); release(); }
    };
    if (!url) start(null);
    else if (queueEnabled) imgLoader.load(start); else start(null);
  }

  // ============================ 缩略图 ============================

  // 宽度规则：1-2 张均分半行，3 张及以上每行最多 5 张换行
  const thumbWidthRule = n => {
    const cols = Math.min(Math.max(n, 1), 5);
    return n <= 1 ? '50%' : `calc((100% - ${(cols - 1) * THUMB_GAP}px) / ${cols})`;
  };

  // DOM-API 构造缩略图容器——不能 innerHTML 拼 URL，图址含引号会破坏结构。
  // total=该帖图片总数（移动版角标值），有则右上角显示角标（对齐移动端语义）。
  // img 保留移动端的 data-original / class 结构；站点 .lazy 无隐藏样式
  function createThumbWrap(tid, urls, total) {
    const wrap = document.createElement('div');
    wrap.className = 'sehua-thumb';
    wrap.style.setProperty('--img-width', thumbWidthRule(urls.length));
    urls.forEach(u => {
      const a = document.createElement('a');
      a.href = `https://${location.hostname}/thread-${tid}-1-1.html`;
      a.target = '_blank';
      a.rel = 'noopener';
      const img = document.createElement('img');
      img.className = 'lazy imagelist';
      img.setAttribute('data-original', u);
      // 图床（Cloudflare）对无 Referer 的直链返回 403 人机挑战，带 ianx 的 Referer 直接 200。
      // 显式声明 origin，防止以后页面/站点改 Referrer-Policy 后图片请求丢掉 Referer
      img.referrerPolicy = 'origin';
      // 站点详情页的 lazyload 用该标记跳过已处理的图；列表页当前没有 lazyload，
      // 但若站点将来加上，这个标记能防止注入图被提前设 src、绕过加载池节流
      img.setAttribute('lazyloaded', 'true');
      img.decoding = 'async';
      a.appendChild(img);
      wrap.appendChild(a);
      trackImage(img, u);   // 计数立即定型 + src 由加载池按移动端节奏设置
    });
    if (total > urls.length) {
      const num = Object.assign(document.createElement('span'), { className: 'sehua-num', textContent: total });
      // 单图只占半行且居中，角标要跟着图走（容器右侧退 25% 才是那张图的右边缘）；
      // 多图时整行铺满，贴容器右侧即可
      if (urls.length <= 1) num.style.right = 'calc(25% + 8px)';
      wrap.appendChild(num);
    }
    return wrap;
  }

  // ============================ 样式 ============================

  // 宽屏：三层容器撑满 + 首页轮播撑满
  const WIDE_CSS = `
    .wp { width: 100% !important; margin: 0 !important; box-sizing: border-box !important; }
    #nv { width: 100% !important; left: 0 !important; right: 0 !important; }
    #ct { width: auto !important; margin: 0 !important; padding: 0 10px !important; box-sizing: border-box !important; }
    body { overflow-x: hidden !important; }
    #diy_chart { width: 100% !important; margin: 0 !important; box-sizing: border-box !important; }
    #diy_chart .slideshow li { width: 100% !important; }
    #diy_chart .slideshow li img { width: 100% !important; height: 100% !important; object-fit: cover !important; }
  `;

  // 缩略图版式（含宽屏底）
  const THUMB_CSS = WIDE_CSS + `
    .sehua-thumb { --img-width: 50%; position: relative; display: flex; flex-wrap: wrap; justify-content: center; align-items: center; gap: ${THUMB_GAP}px; margin-top: 8px; }
    /* 比例用伪元素的百分比 padding 撑，不用 aspect-ratio。
       aspect-ratio 定容器高 + img height:100% 这条链在 Safari 上百分比高度可能解析失败，
       img 会退回自身比例渲染，object-fit 的裁切基准随之错位（表现为只裁某一边）。 */
    .sehua-thumb > a { display: block; position: relative; overflow: hidden; width: var(--img-width) !important; border-radius: 4px; border: 1px solid #ddd; background: #f5f5f5; box-sizing: border-box; text-decoration: none; }
    .sehua-thumb > a:before { content: ''; display: block; padding-top: 75%; }
    .sehua-thumb > a.sehua-port:before { padding-top: 133.3333%; }
    .sehua-thumb img { position: absolute; top: 0; left: 0; width: 100% !important; height: 100% !important; object-fit: cover; object-position: center; display: block; }
    .sehua-num { position: absolute; right: 8px; top: 8px; z-index: 1; padding: 0 6px; height: 18px; line-height: 18px; font-size: 11px; color: #fff; background: rgba(0, 0, 0, 0.55); border-radius: 3px; pointer-events: none; }
    .sehua-date { display: inline-block; margin: 4px 0 0 8px; font-size: 12px; color: #999; }
  `;

  // 检索页宽屏单列：结果列表整列撑满
  const SEARCH_CSS = `
    .slst.mtw { width: 100% !important; box-sizing: border-box !important; }
    #threadlist { width: 100% !important; }
    #threadlist li.pbw { width: 100% !important; box-sizing: border-box !important; }
    .sehua-pager { display: flex; align-items: center; flex-wrap: wrap; gap: 10px; margin: 12px 0 4px; font-size: 12px; color: #666; }
    .sehua-pager button { padding: 3px 12px; border: 1px solid #ccc; background: #fff; border-radius: 3px; cursor: pointer; font-size: 12px; color: #333; }
    .sehua-pager button:disabled { opacity: .45; cursor: not-allowed; }
    .sehua-pager .sehua-pager-state { color: #888; }
  `;

  // 排行榜页宽屏：侧栏(.appl)留固定宽，主区(.mn)吃掉剩余全部宽度。
  // 原站 .ct2_a .mn 是 float:right;width:800px 的定宽版式，宽屏下右边一大片空白；
  // 改成 flex 两栏后主区自动撑满，版块排行页（type=forum）没有帖子链接，不注入图但同样受益。
  // .ct2_a 在"首页"挂在 #ct 上、在"更多"页是独立 div（无 id），所以不能只靠 WIDE_CSS 的 #ct 规则
  const RANK_CSS = `
    .ct2_a { display: flex !important; align-items: flex-start; gap: 10px; width: 100% !important; box-sizing: border-box !important; }
    .ct2_a .mn { flex: 1 1 auto; min-width: 0; float: none !important; width: auto !important; margin-right: 0 !important; }
    /* 原站是 .appl 左浮动 + .mn 右浮动，视觉上侧栏在左；DOM 里 .mn 在前，
       改 flex 后默认会变成"主区在左、侧栏在右"，用 order 还原原站的左右关系 */
    .ct2_a .appl { flex: 0 0 auto; float: none !important; order: -1; }
    /* 首页的两栏列表（.xl2 li 是 float:left;width:50%;height:1.5em;overflow:hidden）改单列：
       去掉中间竖线背景与定高，否则注入的缩略图会被 1.5em 的高度裁掉 */
    .xl2 { background: none !important; }
    .xl2 li, .xl2 li.xl2_r { float: none !important; width: 100% !important; height: auto !important; overflow: visible !important; margin: 0 !important; padding: 6px 0 !important; border-bottom: 1px dashed #CDCDCD; }
    .xl2 li:last-child { border-bottom: none; }
    /* 作者名是 float:right 的 em，缩略图容器要 clear 掉，否则会被挤到右边一列 */
    .xl2 li .sehua-thumb { clear: both; }
    /* 更多页删掉版块/作者/回复三列后，标题格吃满整行（名次列 .icn 仍是 25px 定宽） */
    .mn .tl table { width: 100% !important; table-layout: fixed !important; }
    .mn .tl th { padding-right: 12px; }
    /* 并进标题格的版块/作者/日期/回复：沿用 .sehua-date 的灰字小号，链接也压成同色 */
    .mn .tl .sehua-date a { color: #999; }
    .mn .tl .sehua-date a:hover { color: #369; }
  `;

  // 进度胶囊样式
  const PILL_CSS = `
    #sehua-progress { position: fixed; right: 14px; bottom: 14px; z-index: 99999; padding: 7px 14px; border-radius: 999px; background: rgba(0, 0, 0, 0.75); color: #fff; font-size: 12px; line-height: 1.4; box-shadow: 0 2px 10px rgba(0, 0, 0, 0.25); transition: opacity 0.3s ease; pointer-events: none; }
    #sehua-progress.sehua-done { background: rgba(35, 120, 60, 0.85); }
    #sehua-progress.sehua-partial { background: rgba(150, 70, 20, 0.88); }
  `;

  // ============================ 加载进度胶囊 ============================
  // 只统计脚本触发加载的图：原生 load/error 即结算，全部完成后延迟淡出

  const pill = {
    total: 0, settled: 0, failed: 0, undecided: 0, el: null, timer: null,
    // 代际号：翻页时 reset() 会 +1。上一页的图还在飞，load/error 照样会回调，
    // 靠它把这些迟到事件丢掉 —— 否则重置后 settled 会超过 total，显示"成功 5 · 共 0"
    epoch: 0,

    add(n, ep) {
      if (ep !== this.epoch) return;
      this.total += n;
      clearTimeout(this.timer); this.timer = null;   // 新图入账，撤销淡出计时
      if (this.el) this.el.style.opacity = '';
      this.render();
    },

    settle(failed, ep) {
      if (ep !== this.epoch) return;
      this.settled++; if (failed) this.failed++; this.render();
    },

    // 超时只释放池配额，图仍在等待：记为"未决"，不算失败（失败只认明确的 error：404/拒绝/解码失败）。
    // 未决不计入完成、不触发淡出，文案显示"N 张等待中"，直到图落地或用户刷新。
    markUndecided(ep) {
      if (ep !== this.epoch) return;
      this.undecided++;
      this.render();
    },

    // 未决图迟到落地：补结算。lateOk=true 迟到成功（不计失败），false 迟到明确失败。
    // 没有未决记录时直接返回，避免 settled 超过 total。
    resolveUndecided(lateOk, ep) {
      if (ep !== this.epoch) return;
      if (!this.undecided) return;
      this.undecided--;
      this.settled++;
      if (!lateOk) this.failed++;
      this.render();
    },

    // 翻页（换成另一批内容）时清零重算，代际号 +1 让上一页的迟到回调失效。
    // 「继续补齐」是同一批继续往后加载，不调这里，计数继续累加
    reset() {
      this.epoch += 1;
      this.total = 0; this.settled = 0; this.failed = 0; this.undecided = 0;
      clearTimeout(this.timer); this.timer = null;
      if (this.el) { this.el.remove(); this.el = null; }
    },

    // 四段固定文案：成功、等待、失败语义固定，各段数字含义不随状态改变
    render() {
      if (!this.total) return;
      const el = this.mount(); if (!el) return;
      const done = this.settled >= this.total && this.undecided === 0;
      el.classList.toggle('sehua-done', done && !this.failed);
      el.classList.toggle('sehua-partial', done && this.failed > 0);
      const parts = [`成功 ${this.settled - this.failed}`];
      if (this.undecided) parts.push(`等待 ${this.undecided}`);
      if (this.failed) parts.push(`失败 ${this.failed}`);
      parts.push(`共 ${this.total}`);
      el.textContent = `缩略图：${parts.join(' · ')}`;
      if (done && !this.timer) this.timer = setTimeout(() => { this.timer = null; this.hide(); }, PILL_HIDE_DELAY);
    },

    mount() {
      if (this.el && this.el.isConnected) return this.el;
      const parent = document.body || document.documentElement; if (!parent) return null;
      this.el = Object.assign(document.createElement('div'), { id: 'sehua-progress' });
      parent.appendChild(this.el);
      return this.el;
    },

    hide() {
      const el = this.el; if (!el) return;
      el.style.opacity = '0';
      // 这 400ms 里若又有新图入账（add 会把 opacity 复原），就不能再把节点摘掉
      setTimeout(() => {
        if (this.el !== el || el.style.opacity !== '0') return;
        el.remove(); this.el = null;
      }, 400);   // 只摘节点不清计数：后续再注入图时胶囊能重建
    }
  };

  // ============================ 去广告 ============================

  // 垃圾元素 + 表格里非帖子行（公告/空表头/广告行）。
  // #autopbn 是 autoloadpage 插件的 AJAX 翻页浮动按钮：很少点、且和宽屏单列版式冲突，
  // 随广告一并清掉；翻页用页面里的标准分页链接（.pg 内的页码/下一页，整页跳转脚本会正常处理）
  // .show-text2 是列表/页脚里的赌博广告链（不是"查看新帖"入口——那由站点 AJAX 动态插入 #forumnewshow），随广告一并清
  function removeUnused() {
    document.querySelectorAll('#autopbn, .show-text.cl, .show-text2, .show-text4, #f_pst, .wp.mtn, .h10, #newspecial, #newspecialtmp').forEach(el => el.remove());
    document.querySelectorAll('#threadlisttableid tbody:not([id^=normalthread_]):not([id^=stickthread_])').forEach(tb => {
      // 保留：分页行、"今日新帖"分隔行（站点 forumchecknew 依赖 #separatorline，删了 console 报 parentNode 错）
      if (tb.querySelector('.pg') || tb.id === 'separatorline') return;
      tb.remove();
    });
    // 非帖子行里的多列行删掉，防止 table-layout:fixed 把标题列压窄
    document.querySelectorAll('#threadlisttableid > tbody > tr').forEach(tr => {
      if (tr.closest('tbody[id^=normalthread_], tbody[id^=stickthread_]')) return;   // 帖子行不动
      if (tr.children.length > 1) tr.remove();
    });
  }

  // ============================ 列表页 ============================

  // 发帖日期并到标题行（标题右侧）：外层 span 担纲样式，em 原类名保留
  function relocateDate(tr, th) {
    const em = tr.querySelector('td.by em');
    if (!em) return;
    const box = document.createElement('span');
    box.className = 'sehua-date';
    th.appendChild(box).appendChild(em);
  }

  // PC 第 N 页 = 全表第 30(N-1)+1 条起；折算到移动版是第 ⌊30(N-1)/20⌋+1 页起。
  // 30:20 = 3:2，所以一页 PC 要 2 页移动端才盖得住（第 N 页取 1,2 / 2,3 / 4,5 / 5,6 …）
  function mobilePageRange(pcPage) {
    const firstRow = (pcPage - 1) * PC_PER_PAGE + 1;
    const a = Math.floor((firstRow - 1) / MOBILE_PER_PAGE) + 1;
    const b = Math.floor((firstRow + PC_PER_PAGE - 2) / MOBILE_PER_PAGE) + 1;
    return { a, b };
  }

  async function listPageMain() {
    const m = location.href.match(/forum-(\d+)-(\d+)\.html/), p = new URLSearchParams(location.search);
    const fid = m ? m[1] : p.get('fid');
    if (!fid || !document.getElementById('threadlisttableid')) return;

    addStyle(THUMB_CSS + PILL_CSS + ' #threadlisttableid { table-layout: fixed !important; width: 100% !important; } #threadlisttableid th { width: 100% !important; padding-right: 12px; }');
    removeUnused();   // 顺带清掉 #autopbn 浮动翻页按钮（见函数注释）

    // 先把行规整好（日期并入标题行、单列化），顺手记下本页普通帖的 tid 顺序。
    // 置顶帖和版务公告只做排版整理，不进取图名单：它们不占每页 30/20 条的名额，
    // 也不该为它们发详情页回捞 —— 版务公告本来就没图
    const pageTids = [], threadTh = new Map(), stickyTids = new Set();
    document.querySelectorAll('#threadlisttableid tr').forEach(tr => {
      const tbody = tr.closest('tbody[id^=normalthread_], tbody[id^=stickthread_]'), th = tr.querySelector('th');
      if (!tbody || !th) return;
      relocateDate(tr, th);
      tr.querySelectorAll('td').forEach(td => td.remove());   // 单列化：删掉作者/回复等列
      const tid = (tbody.id.match(/\d+/) || [])[0];
      if (!tid) return;
      if (tbody.id.indexOf('stickthread_') === 0) { stickyTids.add(tid); return; }   // 置顶不取图
      // 版务公告的「版务」是类型标签，不一定在置顶表里（如长期置顶的【新人必看】），
      // 按类型标签单独排除；只判标签链接，避免标题里带「版务」二字的普通帖被误伤
      const typeTag = tr.querySelector('a[href*="filter=typeid"]');
      if (typeTag && /版务/.test(typeTag.textContent)) { stickyTids.add(tid); return; }
      pageTids.push(tid);
      threadTh.set(tid, th);
    });
    if (!pageTids.length) return;

    const pcPage = m ? +m[2] : (+p.get('page') || 1);
    const map = {}, totals = {}, fallback = [], fetched = new Set();

    // 取一页移动端并入总表；同一页只取一次（失败也记下，避免重试风暴）
    const takeMobile = async mp => {
      if (fetched.has(mp)) return null;
      fetched.add(mp);
      let r = null;
      for (let i = 0; i < MOBILE_MAX_TRIES && !r; i++) { if (i) await sleep(MOBILE_RETRY_DELAY); r = await fetchMobileThumbs(fid, mp); }
      if (!r) return null;
      Object.assign(map, r.map);
      Object.assign(totals, r.totals || {});
      // 移动版里的置顶卡也不回捞
      r.fallback.forEach(t => { if (!stickyTids.has(t) && !fallback.includes(t)) fallback.push(t); });
      return r;
    };

    // 按 30:20 换算，一页 PC 取 2 页移动端（第 N 页 = 移动版 1,2 / 2,3 / 4,5 / 5,6 …）
    const { a, b } = mobilePageRange(pcPage);
    for (let mp = a; mp <= b; mp++) await takeMobile(mp);

    pageTids.forEach(tid => {
      const th = threadTh.get(tid);
      if (map[tid] && th && !th.querySelector('.sehua-thumb')) th.appendChild(createThumbWrap(tid, map[tid], totals[tid]));
    });

    // 回捞：移动版有卡无图的帖子，从详情页补图（与检索页共用取图池）
    if (fallback.length) await loadFallbackThumbs(fallback);
  }

  // ============================ 详情页 ============================

  // 详情页去懒加载（占位图立即换真址 + lazyloaded 标记，站点滚动加载器跳过）+ 宽屏、正文撑满、图居中
  function detailPageMain() {
    if (!document.getElementById('postlist')) return;
    addStyle(WIDE_CSS + PILL_CSS + ' #postlist { width: 100% !important; } #postlist ignore_js_op { text-align: center; } #postlist ignore_js_op img.zoom { display: block; margin-left: auto; margin-right: auto; } #postlist div[style*="loading.gif"] { margin: 0 auto; }');
    removeUnused();
    document.querySelectorAll('#postlist img[file]').forEach(img => {
      const file = img.getAttribute('file'), cur = img.getAttribute('src');
      if (!file) return;
      // 占位图换址走加载池；站点已直出真址的图只计入胶囊（不重设 src，避免重发请求）
      trackImage(img, (!cur || isPlaceholder(cur)) ? file : null);
      img.setAttribute('lazyloaded', 'true');
    });
  }

  // ==================== 列表类页面（检索 / 导读）共用层 ====================
  // 两边的流程是同一套：收条目 → 按栏目过滤 → 自己分页 → 不够就往后抓 → 逐帖补缩略图。
  // 跟站点结构绑定的只有"怎么找条目、抓到的新页往哪塞"，那部分留在各自的适配函数里。
  //
  // 状态形状：
  // { items:[{ el, tid, forum, target, extra?, matches }], page, perPage, nextUrl, totalPages,
  //   readPages, filling, fetched, error, expired, timer }
  // el=整行（显隐用）、target=缩略图容器、extra=要跟着显示/隐藏的附加行（导读页的缩略图行）

  // 分页条：三个按钮 + 一行状态（两边同一套外观和行为）
  function makePagerBar(onPrev, onNext, onMore) {
    const bar = Object.assign(document.createElement('div'), { className: 'sehua-pager' });
    const prev = Object.assign(document.createElement('button'), { type: 'button', textContent: '上一页' });
    const next = Object.assign(document.createElement('button'), { type: 'button', textContent: '下一页' });
    const more = Object.assign(document.createElement('button'), { type: 'button', textContent: '继续补齐' });
    const label = Object.assign(document.createElement('span'), { className: 'sehua-pager-state' });
    prev.addEventListener('click', onPrev);
    next.addEventListener('click', onNext);
    more.addEventListener('click', onMore);
    bar.append(prev, next, more, label);
    return { bar, prev, next, more, label };
  }

  // 当前页该显示哪一段
  function pagerView(st) {
    const matched = st.items.filter(it => it.matches);
    const start = (st.page - 1) * st.perPage;
    return {
      matched, start,
      shown: Math.max(0, Math.min(st.perPage, matched.length - start)),
      full: matched.length >= st.page * st.perPage
    };
  }

  // 能不能往后翻：本页已满才可以翻；刚好满一页时，只要原站还有下一页也允许
  // （翻过去先空着，由自动补齐填满；否则"筛选后正好 30 条、原站还有货"会卡在第一页）
  function canGoNext(st, matchedCount) {
    const need = st.page * st.perPage;
    return matchedCount > need || (matchedCount === need && !!st.nextUrl);
  }

  function paintPager(st, ui) {
    if (!ui) return;
    const v = pagerView(st);
    ui.prev.disabled = st.page <= 1 || st.filling;
    // 下一页必须有东西才让点：matched 要够本页，或者原站还有下一页
    ui.next.disabled = st.filling || !canGoNext(st, v.matched.length);
    // 只有正在请求时才禁用：nextUrl 一被清空就锁死的话，用户连重试都点不到
    ui.more.disabled = st.filling;
    ui.more.textContent = st.expired ? '重新搜索' : '继续补齐';
    let tail;
    if (st.filling) tail = '正在读取原站下一页…';
    else if (st.expired) tail = st.error + '，点「重新搜索」用同一个关键词从头再搜';
    else if (st.error) tail = st.error + (st.nextUrl ? '（点「继续补齐」重试）' : '');
    else if (!st.nextUrl) tail = '已到底';
    else if (v.full) tail = '本页已满';
    // 补到单轮上限时定时器已经不排了，必须单独说明，否则一直显示"正在补齐"却没请求
    else if (st.fetched >= SEARCH_FILL_MAX) tail = `本轮已补 ${SEARCH_FILL_MAX} 页，点「继续补齐」再抓`;
    else tail = '5 秒后继续补齐…';
    const totalTxt = st.totalPages ? ` / ${st.totalPages}` : '';
    ui.label.textContent = `第 ${st.page} 页 · 本页 ${v.shown} / ${st.perPage} 条 · 筛选后共 ${v.matched.length} 条 · 已读原站 ${st.readPages}${totalTxt} 页 · ${tail}`;
    ui.label.title = '「筛选后共」= 已经抓下来的全部原始结果里，没被栏目过滤掉的总条数。'
      + '「已读原站」= 为了凑够这一页，一共往后翻了多少个原站页面（斜杠后面是原站总页数）。';
  }

  // 按过滤开关切页：只显示"命中条目里的第 page 页那一段"
  function applyListFilter(st, ui) {
    const hidden = {};
    document.querySelectorAll('.sehua-forum-switch input:checked').forEach(cb => hidden[cb.dataset.forum] = 1);
    const matched = [];
    st.items.forEach(it => { it.matches = !hidden[it.forum]; if (it.matches) matched.push(it); });
    const start = (st.page - 1) * st.perPage;
    const on = new Set(matched.slice(start, start + st.perPage));
    st.items.forEach(it => {
      const show = on.has(it);
      it.el.style.display = show ? '' : 'none';
      // 导读页的缩略图行：没图就整行收起，别留一条空白
      if (it.extra) it.extra.style.display = (show && it.target.querySelector('.sehua-thumb')) ? '' : 'none';
    });
    paintPager(st, ui);
  }

  // 逐帖取详情图注入 item.target；只处理当前显示、还没取过的条目
  let loadingThumbs = false, pendingReload = false, thumbsState = null;

  async function loadListThumbs(st) {
    thumbsState = st;
    if (loadingThumbs) { pendingReload = true; return; }
    loadingThumbs = true;
    try {
      const tasks = st.items
        .filter(it => it.target && it.el.style.display !== 'none' && !it.target.querySelector('.sehua-thumb') && !it.target.dataset.sehuaChecked)
        .map(it => ({ tid: it.tid, target: it.target }))
        .filter(t => t.tid);
      await runThumbPool(tasks);
      // 有的帖子本来就没图：把它的附加行收起来
      st.items.forEach(it => {
        if (it.extra) it.extra.style.display = (it.el.style.display !== 'none' && it.target.querySelector('.sehua-thumb')) ? '' : 'none';
      });
    } finally {
      loadingThumbs = false;
      if (pendingReload) { pendingReload = false; loadListThumbs(thumbsState); }
    }
  }

  // 补齐：抓下一页 → 追加 → 重新过滤 → 继续排定时器
  function scheduleListFill(st, ui, opts) {
    clearTimeout(st.timer);
    if (st.filling || !st.nextUrl) return;
    if (st.fetched >= SEARCH_FILL_MAX) return;
    if (st.items.filter(it => it.matches).length >= st.page * st.perPage) return;
    st.timer = setTimeout(() => fillListStep(st, ui, opts), SEARCH_FILL_GAP);
  }

  async function fillListStep(st, ui, opts) {
    if (st.filling || !st.nextUrl) return;
    st.filling = true;
    paintPager(st, ui);
    let r;
    try { r = await opts.fetchPage(st.nextUrl); }
    catch (e) { r = { ok: false, retry: true, msg: '抓取下一页失败：' + ((e && e.message) || e) }; }
    finally { st.filling = false; }
    if (!r.ok) {
      st.error = r.msg || '抓取下一页失败';
      if (r.expired) st.expired = true;
      if (!r.retry) st.nextUrl = null;   // 验证码/未登录这类不可重试，别再自动试
      paintPager(st, ui);
      return;
    }
    opts.append(r);
    st.nextUrl = r.next;
    st.fetched += 1;
    st.readPages += 1;
    st.error = '';
    applyListFilter(st, ui);
    loadListThumbs(st);
    if (opts.afterFill) opts.afterFill();   // 把"读到第几页"写进 URL
    scheduleListFill(st, ui, opts);
  }

  // 过滤开关的公共零件（检索页插进 .sttl，导读页插进自建工具条）
  function createForumSwitchWrap() {
    const wrap = Object.assign(document.createElement('div'), { className: 'sehua-forum-switch', style: 'display:flex;gap:12px;align-items:center;font-size:12px;flex-wrap:wrap;' });
    let saved = {}; try { saved = JSON.parse(localStorage.getItem(FILTER_KEY) || '{}'); } catch (e) {}
    BLOCK_FORUMS.forEach(name => {
      wrap.insertAdjacentHTML('beforeend', `<label style="display:flex;align-items:center;gap:4px;cursor:pointer;user-select:none;"><input type="checkbox" data-forum="${name}"${(saved[name] ?? true) ? ' checked' : ''}><span>隐藏${name}</span></label>`);
    });
    return wrap;
  }

  function saveForumSwitchState() {
    const st = {};
    document.querySelectorAll('.sehua-forum-switch input').forEach(c => st[c.dataset.forum] = c.checked);
    try { localStorage.setItem(FILTER_KEY, JSON.stringify(st)); } catch (e) {}
  }

  // ============================ 检索页 ============================

  // 栏目过滤开关：勾选的栏目隐藏对应结果，状态记在本地
  function addForumSwitches() {
    const sttl = document.querySelector('.sttl.mbn');
    if (!sttl) return null;
    sttl.style.cssText = 'display:flex; align-items:center; flex-wrap:wrap; gap:8px;';
    const wrap = createForumSwitchWrap();
    sttl.appendChild(wrap);
    return wrap;
  }

  // 检索页状态：已抓到的全部条目（含自动补齐进来的）、脚本自己的页码、下一页地址。
  // 原站一页固定 30 条，过滤掉隐藏栏目后常只剩几条，所以不跟着原站翻页，
  // 而是自己维护页码，不够就往后抓页补满
  const searchState = {
    items: [],        // [{ el, tid, target, forum, matches }]
    page: 1,          // 脚本自己的页码（筛选结果分页），和原站页码无关
    perPage: SEARCH_PER_PAGE,
    nextUrl: null,
    totalPages: 0,    // 原站一共多少页（从分页条最大页码推）
    readPages: 1,     // 已经读到原站第几页，刷新后从这页继续
    filling: false,
    fetched: 0,       // 本轮已经补抓了几页（只管限流保护，点「继续补齐」会清零）
    error: '',
    expired: false,   // 搜索快照失效：重试没意义，只能重新搜索
    timer: null
  };

  // 把 DOM 里所有结果条目收进 items（已在 items 里的跳过）
  function collectSearchItems() {
    const seen = new Set(searchState.items.map(it => it.el));
    document.querySelectorAll('#threadlist li.pbw').forEach(li => {
      if (seen.has(li)) return;
      const fl = li.querySelector('a[href*=forum-]');
      searchState.items.push({
        el: li,
        tid: (li.id.match(/\d+/) || [])[0],
        target: li,
        forum: fl ? fl.textContent.trim() : '',
        matches: true
      });
    });
  }

  // 追加抓回来的条目，按 li 的 id（tid）去重，避免跨页重复
  function appendSearchItems(items) {
    const host = document.querySelector('#threadlist ul.ml') || document.querySelector('#threadlist ul') || document.getElementById('threadlist');
    if (!host) return 0;
    const seen = new Set(searchState.items.map(it => it.el.id));
    const frag = document.createDocumentFragment();
    let added = 0;
    items.forEach(li => {
      if (!li.id || seen.has(li.id)) return;
      seen.add(li.id);
      frag.appendChild(li);
      added += 1;
    });
    host.appendChild(frag);
    collectSearchItems();
    return added;
  }

  let searchUi = null;

  // 原站分页条隐藏（内容已跨页合并），换成脚本自己的分页条
  function mountSearchPager() {
    if (searchUi) return;
    const ui = makePagerBar(
      () => gotoSearchPage(-1),
      () => gotoSearchPage(1),
      () => {
        // 快照失效后重试同一个 searchmd5 没用，只能拿同一个关键词重新发起一次搜索
        if (searchState.expired) { reSearchFromCurrent(); return; }
        searchState.error = ''; searchState.fetched = 0;
        scheduleFill();
      }
    );
    const pg = document.querySelector('.pg');
    if (pg) { pg.style.display = 'none'; pg.insertAdjacentElement('beforebegin', ui.bar); }
    else {
      const list = document.getElementById('threadlist');
      if (!list) return;
      list.insertAdjacentElement('afterend', ui.bar);
    }
    searchUi = ui;
  }

  // 用当前关键词重新发起搜索（会拿到新的 searchid/searchmd5）。
  // 代价是从第 1 页重来，但搜索快照失效后这是唯一能继续读下去的路
  function reSearchFromCurrent() {
    const sp = new URLSearchParams(location.search);
    const kw = sp.get('kw') || sp.get('srchtxt');
    if (!kw) { location.reload(); return; }
    location.href = `search.php?mod=forum&srchtxt=${encodeURIComponent(kw)}&searchsubmit=yes`;
  }

  function gotoSearchPage(delta) {
    const st = searchState;
    if (st.filling) return;
    const before = st.page + delta;
    if (before < 1) return;
    // 本页还没满时不许往后翻，先让补齐跑完
    if (delta > 0 && !canGoNext(st, st.items.filter(it => it.matches).length)) return;
    st.page = before;
    applyFilter();
    // 换页等于换一批内容：胶囊清零重算，只统计这一页的图。
    // 「继续补齐」是同一批继续往后加载，不重置 —— 那里保持累加
    pill.reset();
    // 新一页的帖子还没取过图，不在这里触发的话翻过去只有一排光标题
    loadDetailThumbs();
    const list = document.getElementById('threadlist');
    if (list && list.scrollIntoView) list.scrollIntoView({ block: 'start', behavior: 'smooth' });
    syncUrlPage();
    scheduleFill();
  }

  // 检索页在这套共用层上只是薄薄一层适配：状态 + 三件站点相关的事（抓页、追加、记 URL）
  const searchOpts = {
    fetchPage: fetchSearchPage,
    append: r => appendSearchItems(r.items),
    afterFill: () => syncUrlPage()   // 把"读到第几页"写进 URL，刷新后从这页接着读
  };

  const applyFilter = () => applyListFilter(searchState, searchUi);
  const scheduleFill = () => scheduleListFill(searchState, searchUi, searchOpts);
  const loadDetailThumbs = () => loadListThumbs(searchState);

  // 取图池核心：并发逐帖取详情图，注入 target 并计入胶囊
  async function runThumbPool(tasks) {
    let i = 0;
    const ep = pill.epoch;   // 本批所属代际：翻页 pill.reset() 后失效，上一页任务不再注入/计入新页
    await Promise.all(Array.from({ length: MAX_CONCURRENT }, async () => {
      while (i < tasks.length) {
        if (ep !== pill.epoch) break;   // 已翻页：整批作废，不再发新请求
        const task = tasks[i++];
        const tip = task.target.appendChild(Object.assign(document.createElement('div'), { className: 'sehua-loading', textContent: '加载中...' }));
        try {
          const urls = await fetchDetailImages(task.tid);
          if (ep !== pill.epoch) continue;              // 请求在途时翻了页：丢弃迟到结果
          if (urls === null) continue;                  // 被拦：不标记，下次刷新再试
          task.target.dataset.sehuaChecked = '1';
          if (urls.length && !task.target.querySelector('.sehua-thumb')) {
            task.target.appendChild(createThumbWrap(task.tid, urls));
          }
        } finally { tip.remove(); }
      }
    }));
  }

  // 列表页回捞：移动版映射里没给出图的帖子，从详情页补图
  async function loadFallbackThumbs(tids) {
    const tasks = [...document.querySelectorAll('#threadlisttableid tbody[id^=normalthread_], #threadlisttableid tbody[id^=stickthread_]')]
      .map(tb => ({ tid: (tb.id.match(/\d+/) || [])[0], target: tb.querySelector('th') }))
      .filter(t => tids.includes(t.tid) && t.target && !t.target.querySelector('.sehua-thumb') && !t.target.dataset.sehuaChecked);
    if (tasks.length) await runThumbPool(tasks);
  }

  async function searchPageMain() {
    addStyle(THUMB_CSS + SEARCH_CSS + PILL_CSS + ' div.sehua-loading { color: #999; font-size: 12px; text-align: center; padding: 8px; }');
    removeUnused();
    if (!document.querySelector('#threadlist li.pbw')) return;   // 空结果页直接退出

    // 拦截重试换过 DOM 后会再进来一次：开关、分页条、状态都要重置
    document.querySelectorAll('.sehua-forum-switch, .sehua-pager').forEach(el => el.remove());
    searchUi = null;
    // URL 带 page 就说明上次读到这儿了，从这页接着读；fetched 单独归零，只用于限流保护
    const urlPage = Math.max(1, +(new URLSearchParams(location.search).get('page') || 1));
    Object.assign(searchState, { items: [], page: 1, perPage: SEARCH_PER_PAGE, totalPages: 0, readPages: urlPage, filling: false, fetched: 0, error: '', timer: null });
    collectSearchItems();
    searchState.nextUrl = searchNextUrl(document);
    searchState.totalPages = searchTotalPages(document);

    // 过滤开关找不到容器（.sttl 结构变了）不该拖累分页条和补齐 —— 两件事互不依赖
    const bar = addForumSwitches();
    if (bar) bar.querySelectorAll('input').forEach(cb => cb.addEventListener('change', () => {
      searchState.page = 1;   // 换过滤条件回到第一页
      applyFilter();
      saveForumSwitchState();
      loadDetailThumbs();
      scheduleFill();
    }));
    mountSearchPager();
    applyFilter();
    scheduleFill();
    await loadDetailThumbs();
  }

  // ============================ 导读页 ============================
  // forum.php?mod=guide：一行一帖躺在表格里，没有 #threadlist。
  // 除了"怎么找行 / 抓回来往哪塞"，其余全部走上面的共用层。

  const guideState = {
    items: [], page: 1, perPage: SEARCH_PER_PAGE,
    nextUrl: null, totalPages: 0, readPages: 1,
    filling: false, fetched: 0, error: '', expired: false, timer: null
  };

  let guideUi = null;

  // 用标题链接 thread-123-1-1.html 反推行。一行里有好几个同类链接（图标 / 标题 / 回复数），
  // 靠 seen 去重保证一行只收一次
  function scanGuideRows(root, seen) {
    const out = [];
    root.querySelectorAll('a[href*="thread-"]').forEach(a => {
      const m = (a.getAttribute('href') || '').match(/thread-(\d+)-/);
      if (!m) return;
      const tid = m[1];
      if (seen.has(tid)) return;
      const tr = a.closest('tr');
      if (!tr) return;
      seen.add(tid);
      const fl = tr.querySelector('a[href*="forum-"]');
      out.push({ tr, tid, forum: fl ? fl.textContent.trim() : '' });
    });
    return out;
  }

  // 给一行配一条"缩略图行"（整行 colspan），并登记成 item。
  // 先隐藏，等真取到图再展开 —— 没图的帖子不该留一条空白
  function decorateGuideRow(row) {
    const cell = document.createElement('td');
    cell.colSpan = Math.max(row.tr.children.length, 1);
    cell.style.cssText = 'padding:6px 10px 8px;background:#f7f8f9;';
    const thumbRow = Object.assign(document.createElement('tr'), { className: 'sehua-guide-thumb' });
    thumbRow.style.display = 'none';
    thumbRow.appendChild(cell);
    row.tr.insertAdjacentElement('afterend', thumbRow);
    const item = { el: row.tr, tid: row.tid, forum: row.forum, target: cell, extra: thumbRow, matches: true };
    guideState.items.push(item);
    return item;
  }

  function collectGuideItems() {
    const seen = new Set(guideState.items.map(it => it.tid));
    scanGuideRows(document, seen).forEach(decorateGuideRow);
  }

  // 抓导读页的下一页：只关心带帖子链接的行
  async function fetchGuidePage(url) {
    const res = await gmFetchRaw(url);
    let doc = null, trs = [];
    try {
      doc = new DOMParser().parseFromString(res.text || '', 'text/html');
      doc.querySelectorAll('tr').forEach(tr => { if (tr.querySelector('a[href*="thread-"]')) trs.push(tr); });
    } catch (e) { doc = null; }
    if (trs.length) return { ok: true, doc, trs, next: searchNextUrl(doc) };
    const info = classifySearchFailure(res);
    // 没有任何帖子行、也没命中拦截特征：当作翻到底了，别一直重试
    if (info.msg === '搜索结果页没有结果条目') return { ok: false, retry: false, msg: '已到底' };
    return Object.assign({ ok: false, retry: true, trs: [], next: null }, info);
  }

  // 把抓回来的行接到列表末尾，并补上各自的缩略图行
  function appendGuideRows(r) {
    const seen = new Set(guideState.items.map(it => it.tid));
    const last = guideState.items[guideState.items.length - 1];
    let anchor = last ? last.extra : null;
    r.trs.forEach(tr => {
      const a = tr.querySelector('a[href*="thread-"]');
      const m = (a && a.getAttribute('href') || '').match(/thread-(\d+)-/);
      if (!m || seen.has(m[1]) || !anchor) return;
      seen.add(m[1]);
      const node = document.importNode(tr, true);
      anchor.insertAdjacentElement('afterend', node);
      const fl = node.querySelector('a[href*="forum-"]');
      const item = decorateGuideRow({ tr: node, tid: m[1], forum: fl ? fl.textContent.trim() : '' });
      anchor = item.extra;
    });
  }

  function syncGuideUrl() {
    try {
      const url = new URL(location.href);
      url.searchParams.set('page', String(guideState.readPages + 1));
      history.replaceState(null, '', url);
    } catch (e) {}
  }

  const guideOpts = { fetchPage: fetchGuidePage, append: appendGuideRows, afterFill: syncGuideUrl };

  function mountGuidePager(table) {
    const ui = makePagerBar(
      () => gotoGuidePage(-1),
      () => gotoGuidePage(1),
      () => { guideState.error = ''; guideState.fetched = 0; scheduleListFill(guideState, guideUi, guideOpts); paintPager(guideState, guideUi); }
    );
    if (table) table.insertAdjacentElement('afterend', ui.bar);
    else document.body.appendChild(ui.bar);
    guideUi = ui;
  }

  function gotoGuidePage(delta) {
    const st = guideState;
    if (st.filling) return;
    const target = st.page + delta;
    if (target < 1) return;
    if (delta > 0 && !canGoNext(st, st.items.filter(it => it.matches).length)) return;
    st.page = target;
    applyListFilter(st, guideUi);
    pill.reset();       // 换页等于换一批内容，胶囊清零重算
    loadListThumbs(st); // 新一页还没取过图
    syncGuideUrl();
    scheduleListFill(st, guideUi, guideOpts);
    if (st.items[0]) st.items[0].el.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }

  function guidePageMain(tries) {
    // 站点偶尔先返回空壳再回填，这里给几秒钟的重试窗口
    if (!document.querySelector('a[href*="thread-"]')) {
      if ((tries || 0) < 20) setTimeout(() => guidePageMain((tries || 0) + 1), 250);
      return;
    }
    addStyle(THUMB_CSS + WIDE_CSS + SEARCH_CSS + PILL_CSS + ' div.sehua-loading { color:#999; font-size:12px; text-align:center; padding:8px; } .sehua-guide-thumb td { padding:6px 10px 8px !important; background:#f7f8f9 !important; } .sehua-guide-thumb .sehua-thumb { width:100% !important; }');
    removeUnused();

    document.querySelectorAll('.sehua-forum-switch, .sehua-pager').forEach(el => el.remove());
    // 重跑时先拆掉上次包的 flex 行，并把「发新帖」按钮放回原位，避免越套越深
    document.querySelectorAll('.sehua-guide-toolbar').forEach(row => {
      const a = row.querySelector('a[href*="mod=misc"]');
      if (a && row.parentNode) row.parentNode.insertBefore(a, row);
      row.remove();
    });
    guideUi = null;
    const st = guideState;
    Object.assign(st, {
      items: [], page: 1, totalPages: 0, filling: false, fetched: 0, error: '', expired: false, timer: null,
      // URL 带 page 就说明上次读到这儿了，从这页接着读
      readPages: Math.max(1, +(new URLSearchParams(location.search).get('page') || 1))
    });

    collectGuideItems();
    if (!st.items.length) return;
    st.nextUrl = searchNextUrl(document);
    st.totalPages = searchTotalPages(document);

    // 过滤开关：放到「发新帖」按钮右边；找不到那个按钮才退回表格上方一条。
    // 用一层 flex 行把按钮和开关框在一起 —— 按钮本身可能是块级 / 浮动，直接插在后面不保证同一行
    const table = st.items[0].el.closest('table');
    const wrap = createForumSwitchWrap();
    const post = [...document.querySelectorAll('a[href*="mod=misc"]')]
      .find(a => /发新帖/.test(a.textContent) && /action=nav/.test(a.getAttribute('href') || ''));
    if (post && post.parentNode) {
      const row = document.createElement('div');
      row.className = 'sehua-guide-toolbar';
      row.style.cssText = 'display:flex;align-items:center;gap:16px;flex-wrap:wrap;';
      post.parentNode.insertBefore(row, post);
      row.appendChild(post);
      row.appendChild(wrap);
    } else {
      const bar = document.createElement('div');
      bar.style.cssText = 'display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin:10px 0 6px;';
      bar.appendChild(wrap);
      if (table && table.parentNode) table.parentNode.insertBefore(bar, table);
      else document.body.insertBefore(bar, document.body.firstChild);
    }
    wrap.querySelectorAll('input').forEach(cb => cb.addEventListener('change', () => {
      st.page = 1;
      saveForumSwitchState();
      applyListFilter(st, guideUi);
      loadListThumbs(st);
      scheduleListFill(st, guideUi, guideOpts);
    }));

    // 原站分页条藏掉，改用我们自己的（内容已跨页合并）
    document.querySelectorAll('.pg').forEach(el => el.style.display = 'none');

    mountGuidePager(table);
    applyListFilter(st, guideUi);
    scheduleListFill(st, guideUi, guideOpts);
    loadListThumbs(st);
  }

  // ============================ 排行榜页 ============================
  // misc.php?mod=ranklist 有两种版式，取图逻辑完全一样，只是"条目在哪、图往哪塞"不同：
  //   首页（全部）：.mn .bm_c > ul.xl2 > li，每条 = <em>作者</em> + <a href="thread-TID-1-1.html">标题</a>
  //   更多页（type=thread）：.mn .tl table > tr，每行 = td.icn 名次 + th 标题 + td.frm 版块 + td.by 作者
  // 版块排行（type=forum）整行只有 forum-N 链接、取不到 tid，自然收不到任务，不注入图。
  // 取图本身直接复用检索页/导读页那套：runThumbPool（并发池 + 胶囊 + 翻页代际）+
  // fetchDetailImages（详情页取图）+ createThumbWrap（缩略图 DOM），不另起一套

  // 更多页：把「版块 / 作者 / 回复」三列并进标题格并删掉这三列，缩略图才能吃满整行。
  // 原站 .tl 是 table-layout:fixed + .frm{150px}/.by{105px}/末列 width=60 的定宽表，
  // 标题格只占中间一截，不删列的话图再大也被这两列压着。
  // 只动有 thread- 链接的行：版块排行（type=forum）的 th 里是 forum-N 链接，原样不动。
  // 表头 tr.th 必须同步删列 —— fixed 布局按首行列数排版，表头多留三列正文行会错位
  function mergeRankColumns() {
    document.querySelectorAll('.mn .tl tr').forEach(tr => {
      const th = tr.querySelector('th');
      if (!th || !th.querySelector('a[href*="thread-"]')) return;
      const meta = document.createElement('span');
      meta.className = 'sehua-date';   // 复用列表页"日期并入标题行"的那个样式类
      const put = (el, label) => {
        if (!el) return;
        if (meta.childNodes.length) meta.appendChild(document.createTextNode(' · '));
        if (label) meta.appendChild(document.createTextNode(label));
        meta.appendChild(el);
      };
      put(tr.querySelector('td.frm a'));           // 版块
      put(tr.querySelector('td.by cite a'));       // 作者
      put(tr.querySelector('td.by em'));           // 发帖日期
      put(tr.querySelector('td a.xi2'), '回复 ');  // 回复数（末列唯一带 .xi2 的链接）
      // 先摘列再挂 meta：上面取到的节点都还在 td 里，摘列会把它们一起带走
      tr.querySelectorAll('td').forEach(td => { if (!td.classList.contains('icn')) td.remove(); });
      th.appendChild(meta);
    });
    document.querySelectorAll('.mn .tl tr.th').forEach(tr => {
      tr.querySelectorAll('td').forEach(td => { if (!td.classList.contains('icn')) td.remove(); });
    });
  }

  function collectRankItems() {
    const tasks = [], seen = new Set();
    const push = (a, target) => {
      const tid = ((a.getAttribute('href') || '').match(/thread-(\d+)-/) || [])[1];
      if (!tid || seen.has(tid) || !target) return;
      seen.add(tid);
      tasks.push({ tid, target });
    };
    // 首页两栏列表：整条 li 当容器（图挂在作者/标题下面）
    document.querySelectorAll('.mn .bm_c ul.xl li').forEach(li => {
      const a = li.querySelector('a[href*="thread-"]');
      if (a) push(a, li);
    });
    // 更多页表格：图挂标题格 th，与列表页（#threadlisttableid th）同一处
    document.querySelectorAll('.mn .tl tr').forEach(tr => {
      const th = tr.querySelector('th');
      const a = th && th.querySelector('a[href*="thread-"]');
      if (a) push(a, th);
    });
    return tasks;
  }

  function ranklistPageMain() {
    addStyle(THUMB_CSS + RANK_CSS + PILL_CSS + ' div.sehua-loading { color:#999; font-size:12px; text-align:center; padding:8px; }');
    removeUnused();   // 排行榜页没有 #threadlisttableid，这里的选择器全部落空，只做兜底清理
    mergeRankColumns();   // 必须在取图之前：标题格定宽后才能算出缩略图的实际宽度
    const tasks = collectRankItems();
    if (!tasks.length) return;   // 版块排行 / 空榜单：宽屏样式已生效，不需要取图
    runThumbPool(tasks);
  }

  // ============================ 搜索拦截重试 ============================

  // 拦截页用 fetch 当前 URL 增量替换结果区，不整页 reload。
  // 失败原因走 classifySearchFailure：验证码/未登录直接提示不重试，
  // "等待 N 秒"按原站说的等，HTTP 5xx 看 Retry-After。计数存 sessionStorage 跨刷新累计
  const showBusyTip = text => {
    const tip = document.body.appendChild(document.createElement('div'));
    tip.style.cssText = 'position:fixed;top:50%;left:50%;transform:translate(-50%,-50%);background:rgba(0,0,0,.8);color:#fff;padding:16px 24px;border-radius:8px;font-size:14px;z-index:99999;text-align:center;max-width:80vw;line-height:1.6;';
    tip.textContent = text;
    return tip;
  };

  const countdown = (tip, ms, msg, n) => new Promise(done => {
    let left = Math.max(1, Math.ceil(ms / 1000));
    const paint = () => { tip.textContent = `${msg}，${left} 秒后重试（第 ${n}/${MAX_BUSY_RETRY} 次）…`; };
    paint();
    const t = setInterval(() => { left -= 1; if (left <= 0) { clearInterval(t); done(); } else paint(); }, 1000);
  });

  // 彻底失败（或本来就不该重试）时的提示必须能关掉：
  // 只改文字不移除的话，fixed + z-index:99999 的黑框会一直盖在页面正中
  const dismissTip = (tip, text) => {
    tip.textContent = text + '（点击关闭）';
    tip.style.cursor = 'pointer';
    tip.addEventListener('click', () => tip.remove(), { once: true });
    setTimeout(() => { if (tip.isConnected) tip.remove(); }, 12000);
  };

  // 只换 #threadlist 和分页条，页面其余部分与脚本闭包状态都保留
  function replaceSearchResults(doc) {
    const fresh = doc && doc.getElementById('threadlist');
    const old = document.getElementById('threadlist');
    if (!fresh || !old) return false;
    old.replaceWith(fresh);
    const freshPg = doc.querySelector('.pg'), oldPg = document.querySelector('.pg');
    if (freshPg && oldPg) oldPg.replaceWith(freshPg);
    return true;
  }

  function searchBusyRetry() {
    if (location.pathname.indexOf('/search.php') === -1) { ss.del(BUSY_KEY); return false; }
    if (document.querySelector('#threadlist li.pbw')) { ss.del(BUSY_KEY); return false; }   // 有结果就不是拦截页
    const box = document.getElementById('messagetext') || document.querySelector('.alert_error, .alert_info');
    if (!box) { ss.del(BUSY_KEY); return false; }

    const info = classifySearchFailure({ status: 200, headers: '', text: document.body.textContent || '' });
    if (!info.retry) {
      ss.del(BUSY_KEY);
      // 没命中任何拦截特征（正常无结果页）就直接放行，别弹框拦路
      if (info.msg === '搜索结果页没有结果条目') return false;
      dismissTip(showBusyTip(''), info.msg);
      return true;
    }
    const n = (+ss.get(BUSY_KEY) || 0) + 1;
    if (n > MAX_BUSY_RETRY) { ss.del(BUSY_KEY); return false; }
    ss.set(BUSY_KEY, n);

    const tip = showBusyTip('');
    (async () => {
      let at = n, cur = info;
      for (;;) {
        await countdown(tip, cur.waitMs || 4000, cur.msg || '搜索繁忙', at);
        tip.textContent = '正在重新请求搜索结果…';
        const r = await fetchSearchPage(location.href);
        if (r.ok && replaceSearchResults(r.doc)) {
          ss.del(BUSY_KEY);
          tip.remove();
          searchPageMain();
          return;
        }
        cur = r;
        at += 1;
        if (!r.retry) { ss.del(BUSY_KEY); dismissTip(tip, r.msg || '重试失败，请手动刷新'); return; }
        if (at > MAX_BUSY_RETRY) { ss.del(BUSY_KEY); dismissTip(tip, `${r.msg}，已重试 ${MAX_BUSY_RETRY} 次仍失败`); return; }
        ss.set(BUSY_KEY, at);
      }
    })();
    return true;
  }

  // ============================ 路由 ============================

  function onDomReady() {
    // 队列模式初始化无条件做：没有"新帖瀑布流"导航项的页面也要同步 localStorage 状态
    try { queueEnabled = localStorage.getItem(QUEUE_KEY) !== '0'; } catch (e) {}
    injectQueueSwitch();   // 有"新帖瀑布流"导航项的页面才可见
    if (searchBusyRetry()) return;   // 任何页面都先过一遍：非搜索页清零计数，繁忙页进入倒计时
    if (location.pathname.includes('/search.php')) searchPageMain();
    else if (location.search.includes('mod=guide')) guidePageMain();   // 导读页：表格一行一帖
    else if (location.pathname.includes('/thread-') || location.search.includes('mod=viewthread')) detailPageMain();
    else if (location.search.includes('mod=ranklist')) ranklistPageMain();   // 排行榜：首页两栏 + 更多页表格两种版式
    else if (location.pathname.includes('/forum.php') && !location.search) { addStyle(WIDE_CSS); removeUnused(); }
    else listPageMain();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', onDomReady, { once: true });
  else onDomReady();
})();
