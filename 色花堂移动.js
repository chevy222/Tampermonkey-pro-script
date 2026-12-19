// ==UserScript==
// @name         色花堂移动
// @namespace    http://98tang.com/
// @version      3.0
// @description  色花堂触屏版：清理列表页/详情页广告，去掉列表作者信息行（头像/作者名，发布时间挪到标题后）、列表底部统计行（回复/点赞/查看）、底部「发布主题/社区版块」栏、搜索页底部导航栏与返回顶部按钮，去掉详情页底部操作栏与回到顶部按钮；列表缩略图去懒加载；检索页：栏目过滤 + 自动往后补页直到当前页满 30 条 + 从详情页回捞缩略图（手机端一律走页面上下文 fetch，不用 GM 请求）。
// @author       Chevy Yang
// @match        https://ianx.t5zcq.com/*
// @grant        none
// @noframes
// ==/UserScript==

(function () {
  'use strict';

  // 哨兵版本值，与元数据 @version 保持一致；用独立属性，避免和 PC 版 data-sehua 互相顶掉
  const VERSION = '3.0';

  // ============================ 可调参数 ============================

  // 检索页默认隐藏的栏目（和 PC 版同一份清单，名字必须与版块链接文字完全一致）
  const BLOCK_FORUMS = ['求片问答悬赏区', '资源出售区', 'AI专区', '国产自拍', 'TXT小说下载', 'VR视频区', '激情都市'];

  // 过滤开关状态（和 PC 版共用同一个 localStorage 键，改一处两边同步）
  const FILTER_KEY = 'sehuaFilterState';

  // 检索结果每页目标条数（按筛选后的结果算）
  const SEARCH_PER_PAGE = 30;

  // 自动补抓：两次抓页最小间隔（太短会被原站限频），以及单轮最多补抓几页
  const SEARCH_FILL_GAP = 5000;
  const SEARCH_FILL_MAX = 12;

  // 检索页从详情页回捞缩略图：单帖最多取几张、并发数、取图失败重试
  const MAX_DETAIL_IMGS = 5;
  const MAX_CONCURRENT = 5;
  const DETAIL_MAX_TRIES = 2;
  const DETAIL_RETRY_DELAY = 2000;

  // 缩略图网格间距
  const THUMB_GAP = 8;

  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

  // ============================ 哨兵 ============================

  // 防双注入：同版本已占位则退出；不同版本号不阻止新版接管
  if (document.documentElement.getAttribute('data-sehua-mobile') === VERSION) return;
  document.documentElement.setAttribute('data-sehua-mobile', VERSION);

  // 页面加载时如果已经被 mobile=no 锁住，先清掉（即便当前是 PC 模板也执行，下次刷新即可回移动版）
  try {
    const locked = document.cookie.match(/(?:^|;\s*)([^=;\s]*mobile)=no(?:;|$)/);
    if (locked) document.cookie = locked[1] + '=; expires=Thu, 01 Jan 1970 00:00:00 GMT; max-age=0; path=/; secure';
  } catch (e) {}

  // 只处理触屏模板：PC 模板没有 .n5_tbys（触屏版导航条）
  if (!document.querySelector('.n5_tbys')) return;

  // 拿页面 jQuery（用于摘掉站点 lazyload 的 appear 处理器；@grant none 与页面同上下文）
  function getPageJQuery() {
    try { return window.jQuery || null; } catch (e) { return null; }
  }

  // ============================ 去广告 ============================

  // 列表卡片：先把发布时间从作者头行里摘出来，挪到标题行右侧（标题 .n5_htnrbt 里、标题链接后面），
  // 然后 removeUnused() 再把只剩头像/作者名的头行整行删掉
  function relocateDate() {
    document.querySelectorAll('.n5_htmk').forEach(card => {
      const date = card.querySelector('.n5_htmktb .n5_mktbsj');
      const title = card.querySelector('.n5_htnrbt');
      if (!date || !title) return;
      date.classList.add('sehua-mobile-date');
      title.appendChild(date);
    });
  }

  function removeUnused() {
    // 顶部/底部横幅广告（.items > .item 链接列表）
    document.querySelectorAll('.show-text.cl').forEach(el => el.remove());

    // 列表行右上角推广（每页 8 处，13y99.com 小胶囊）
    document.querySelectorAll('.show-text3').forEach(el => el.remove());

    // 详情页帖子之间的 AD 卡（“AD”头像 + 13y99.com 链接）。
    // 它外面裹着一层只装它的 .plc.cl（有下边框 + 15px 下边距），
    // 只删内层会留一条空楼层，所以连外壳一起去掉
    document.querySelectorAll('.show-text4').forEach(el => {
      const plc = el.parentElement;
      if (plc && plc.matches('.plc') && plc.children.length === 1) plc.remove();
      else el.remove();
    });

    // 详情页广告按钮卡：.card > .card-body > .show-text2#links（整张卡片删掉，别留空边框）
    document.querySelectorAll('.show-text2').forEach(el => {
      const card = el.closest('.card');
      (card || el).remove();
    });

    // 列表页置顶的 admin 广告主题：整条 .n5_htmk 里只有一个 p#links（10 条赌博链接）
    // 只删链接会留下“520/666/1024”空帖子行，所以整条删
    document.querySelectorAll('p#links').forEach(el => {
      const row = el.closest('.n5_htmk');
      (row || el).remove();
    });

    // 列表页右下角“返回顶部”浮动按钮
    document.querySelectorAll('.scrolltop').forEach(el => el.remove());

    // 列表卡片图片底部的统计行：回复数 / 点赞数 / 查看数
    document.querySelectorAll('.n5_htmk .n5_htnrxx').forEach(el => el.remove());

    // 列表页底部固定栏：「发布主题」「社区版块」
    document.querySelectorAll('#n5_fbhfcd').forEach(el => el.remove());

    // 搜索页底部导航栏：首页 / 论坛 / 发帖 / 我的
    document.querySelectorAll('.footer_menu').forEach(el => el.remove());

    // 详情页底部固定操作栏：「参与回复 / 举报 / 收藏」整行去掉
    document.querySelectorAll('#thread_btn_bar').forEach(el => el.remove());

    // 详情页 mescroll 的“回到顶部”圆形悬浮按钮（滚动后才动态插入，样式里也一并隐藏）
    document.querySelectorAll('.mescroll-totop').forEach(el => el.remove());

    // 列表卡片顶部的作者信息行（头像 / 作者名）：发布时间已先挪到标题后面，这里整行删掉
    document.querySelectorAll('.n5_htmktb').forEach(el => el.remove());

    // 注入样式（只注入一次）
    if (!document.getElementById('sehua-mobile-style')) {
      const style = document.createElement('style');
      style.id = 'sehua-mobile-style';
      style.textContent = '.n5_htmk > .n5_htnrys { padding-top: 10px; }'
        // 标题 .n5_htnrbt 原来用 -webkit-box 做两行截断；挪进来的时间当第二个子项会被竖着挤到下一行/截掉。
        // 改成 flex 横向排：标题链接自己两行截断，时间固定在标题行右侧（与 PC 版“日期并到标题行右侧”一致）
        + ' .n5_htmk .n5_htnrys .n5_htnrwz .n5_htnrbt { display: flex !important; align-items: flex-start; -webkit-box-orient: initial !important; -webkit-line-clamp: none !important; overflow: visible !important; }'
        + ' .n5_htmk .n5_htnrys .n5_htnrwz .n5_htnrbt > a { flex: 1 1 auto; min-width: 0; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; text-overflow: ellipsis; word-break: break-word; }'
        + ' .sehua-mobile-date { flex: 0 0 auto; margin-left: 8px; font-size: 12px; font-weight: 400; line-height: 22px; color: #999; white-space: nowrap; }'
        + ' .mescroll-totop { display: none !important; }'
        // 检索页样式
        + ' .sehua-forum-switch { display: flex; flex-wrap: wrap; gap: 6px 12px; padding: 4px 10px 10px; font-size: 12px; color: #666; }'
        + ' .sehua-forum-switch label { display: flex; align-items: center; gap: 4px; cursor: pointer; user-select: none; }'
        + ' .sehua-pager { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; margin: 10px 10px 4px; font-size: 12px; color: #666; }'
        + ' .sehua-pager button { padding: 4px 10px; border: 1px solid #ccc; background: #fff; border-radius: 4px; cursor: pointer; font-size: 12px; color: #333; }'
        + ' .sehua-pager button:disabled { opacity: .45; cursor: not-allowed; }'
        + ' .sehua-pager .sehua-pager-state { color: #888; line-height: 1.5; }'
        + ' .sehua-loading { padding: 16px 10px; color: #999; font-size: 13px; text-align: center; }'
        // 检索结果缩略图：与 PC 版同款比例框，每行最多 5 张；覆盖移动端 li a 的 padding
        + ' .n5_ssnrys li .sehua-thumb { --img-width: 50%; position: relative; display: flex; flex-wrap: wrap; justify-content: center; align-items: center; gap: 8px; box-sizing: border-box; margin: -6px 0 0; padding: 0 10px 10px; }'
        + ' .n5_ssnrys li .sehua-thumb > a { display: block; position: relative; overflow: hidden; flex: 0 0 auto; width: var(--img-width) !important; padding: 0 !important; border-radius: 4px; border: 1px solid #ddd; background: #f5f5f5; box-sizing: border-box; text-decoration: none; line-height: 0; }'
        + ' .n5_ssnrys li .sehua-thumb > a:before { content: ""; display: block; padding-top: 75%; }'
        + ' .n5_ssnrys li .sehua-thumb > a.sehua-port:before { padding-top: 133.3333%; }'
        + ' .n5_ssnrys li .sehua-thumb img { position: absolute; top: 0; left: 0; width: 100% !important; height: 100% !important; object-fit: cover; object-position: center; display: block; padding: 0 !important; }'
        + ' .n5_ssnrys li .sehua-thumb-loading { padding: 0 10px 10px; margin-top: -4px; color: #999; font-size: 12px; line-height: 1.4; }';
      document.head.appendChild(style);
    }
  }

  // ============================ 缩略图去懒加载 ============================

  // 列表页缩略图：<img data-original="..." class="lazy imagelist"/>（没有 src），
  // 页面底部用 jquery.lazyload 插件初始化：
  //   1) 初始化时给每个 img.lazy 塞一张 base64 占位图当 src；
  //   2) 把元素集收进插件闭包，滚动到视口才触发 appear → 隐藏 → 换真址 → fadeIn。
  // 脚本在 document-idle 才执行，插件已经初始化完了，所以只清 lazy 类/补 src 不够：
  //   - 必须无条件把 data-original 写回 src（不能判断 src 为空，此时 src 是占位图）；
  //   - 必须让插件闭包里的元素失效：插件 appear 回调开头判 `if (!this.loaded)`，
  //     把元素上的 loaded 置 true 并摘掉已绑定的 appear 处理器，滚动时就不会再隐藏/换址/fadeIn。
  function fixLazyImages() {
    const jq = getPageJQuery();
    document.querySelectorAll('img.lazy').forEach(img => {
      const real = img.getAttribute('data-original');
      img.loaded = true;
      img.classList.remove('lazy');
      if (real) img.setAttribute('src', real);
      if (jq && typeof jq === 'function') {
        try { jq(img).off('appear'); } catch (e) {}
      }
    });
  }

  // ============================ 检索页网络请求 ============================

  // 手机端不能走 GM 请求（会被原站 safeid 安全页拦，和 PC 端小米平板踩过的坑一样），
  // 统一用页面上下文 fetch：自动携带同源 Cookie / 浏览器 UA，安全页正常放行。
  // 注意：PC 模板要靠 URL 加 mobile=no 才拿到（页面 fetch 发不了桌面 UA），
  // 而 mobile=no 会让站点下发 cPNj_2132_mobile=no（1 小时）把整站锁成 PC；
  // 所以 PC 请求前后都要立刻把这个 cookie 清掉。
  function getMobileCookieName() {
    let pre = '';
    try { pre = window.cookiepre || ''; } catch (e) {}
    if (!pre) {
      const m = (document.documentElement.innerHTML || '').match(/cookiepre\s*=\s*['"]([^'"]+)['"]/);
      if (m) pre = m[1];
    }
    return (pre || 'cPNj_2132_') + 'mobile';
  }

  function clearMobileCookie() {
    try {
      document.cookie = getMobileCookieName() + '=; expires=Thu, 01 Jan 1970 00:00:00 GMT; max-age=0; path=/; secure';
    } catch (e) {}
  }

  function rawHeaders(h) {
    try { return [...h].map(([k, v]) => k + ': ' + v).join('\r\n'); } catch (e) { return ''; }
  }

  async function rawPageFetch(url, clearMobile) {
    let res = { status: 0, text: '', headers: '' };
    try {
      const r = await fetch(url, { credentials: 'same-origin', cache: 'no-store' });
      if (clearMobile) clearMobileCookie();   // 响应头 Set-Cookie 已落地，立刻清掉 mobile=no
      res = { status: r.status, text: await r.text(), headers: rawHeaders(r.headers) };
    } catch (e) {
      res = { status: 0, text: '', headers: '' };
    } finally {
      if (clearMobile) clearMobileCookie();
    }
    return res;
  }

  // 安全页兜底：万一段 fetch 仍拿到 safeid 挑战页（如 cookie 刚过期），
  // 模仿站点自己的逻辑写 _safe cookie 后再试，最多 3 次
  async function safeFetch(url, clearMobile) {
    let res = { status: 0, text: '', headers: '' };
    for (let i = 0; i < 3; i++) {
      res = await rawPageFetch(url, clearMobile);
      const sm = (res.text || '').match(/var\s+safeid\s*=\s*['"]([^'"]+)['"]/);
      if (!res.status || !sm) return res;
      try { document.cookie = '_safe=' + sm[1] + '; path=/; max-age=31536000'; } catch (e) {}
      await sleep(200);
    }
    return res;
  }

  // 把一次失败的检索响应归类：能不能重试、等多久、给人看什么话（与 PC 版同一套判断）
  function classifySearchFailure(res) {
    const text = res.text || '', headers = res.headers || '';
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
    // 含“刷新过于频繁，请1秒后再试”这类提示
    const sm = text.match(/(\d+)\s*秒(?:后|内|之后)/) || text.match(/(?:等待|请等|间隔)\s*(\d+)\s*秒/);
    if (sm) return { retry: true, waitMs: Math.max(1000, (+sm[1]) * 1000), msg: `原站要求等待 ${sm[1]} 秒` };
    if (/搜索繁忙/.test(text)) return { retry: true, waitMs: 4000, msg: '搜索繁忙' };
    if (/过于频繁|频率|稍后再|too many|rate.?limit/i.test(text))
      return { retry: true, waitMs: 10000, msg: '原站限制访问频率' };
    return { retry: false, msg: '搜索结果页没有结果条目' };
  }

  // 下一页地址：只认原站自己的 nxt 链接
  const searchNextUrl = doc => {
    let a = doc.querySelector('.pg a.nxt, .pages a.next, a.nxt');
    if (!a) a = [...doc.querySelectorAll('a')].find(x => (x.textContent || '').trim() === '下一页');
    if (!a) return null;
    try { return new URL(a.getAttribute('href'), location.href).href; } catch (e) { return null; }
  };

  // 原站总页数：取分页条里出现过的最大 page 值（PC 模板是 30 条/页的页数）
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

  // 把检索地址转成 PC 模板抓取地址：加 mobile=no 强制 PC 模板（fetch 侧必须立刻清 cookie）
  function pcSearchUrl(url, page) {
    try {
      const u = new URL(url, location.href);
      if (page) u.searchParams.set('page', String(page));
      u.searchParams.set('mobile', 'no');
      return u.href;
    } catch (e) { return url; }
  }

  // 抓一页 PC 模板检索结果，解析出 li.pbw 列表
  async function fetchPcSearch(url, page) {
    const res = await safeFetch(pcSearchUrl(url, page), true);
    const text = res.text || '';
    if (!res.status) return { ok: false, retry: true, waitMs: 3000, msg: '请求原站失败（超时或连接中断）', next: null };
    // 安全页挑战判定
    if (/var safeid=|static\/safe\/js/.test(text)) {
      return { ok: false, retry: true, waitMs: 3000, msg: '原站安全页拦截', next: null };
    }
    let doc = null, items = [];
    try {
      doc = new DOMParser().parseFromString(text, 'text/html');
      items = [...doc.querySelectorAll('#threadlist li.pbw')];
    } catch (e) { doc = null; }
    if (items.length) return { ok: true, doc, items, next: searchNextUrl(doc) };
    const info = classifySearchFailure(res);
    // 连 #threadlist 都没有、也没命中任何拦截特征：Discuz 搜索快照过期的静默空壳
    if (doc && !doc.getElementById('threadlist') && info.msg === '搜索结果页没有结果条目') {
      return { ok: false, retry: false, expired: true, msg: '搜索快照已失效（原站时效限制，隔太久不翻页就会过期）', next: null };
    }
    return Object.assign({ ok: false, doc: null, items: [], next: null }, info);
  }

  // ============================ 检索页 ============================

  const searchState = {
    items: [],        // [{ el, tid, forum, matches }]
    page: 1,          // 脚本自己的筛选结果页码
    perPage: SEARCH_PER_PAGE,
    nextUrl: null,
    totalPages: 0,
    readPages: 1,     // 已读原站第几页（写进 URL 的 page）
    filling: false,
    fetched: 0,       // 本轮已补抓几页
    error: '',
    expired: false,
    timer: null,
    root: null,
    listEl: null,
    switchWrap: null,
    ui: null
  };

  function createForumSwitchWrap() {
    const wrap = Object.assign(document.createElement('div'), { className: 'sehua-forum-switch' });
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem(FILTER_KEY) || '{}'); } catch (e) {}
    BLOCK_FORUMS.forEach(name => {
      const label = document.createElement('label');
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.dataset.forum = name;
      cb.checked = saved[name] ?? true;
      label.append(cb, Object.assign(document.createElement('span'), { textContent: '隐藏' + name }));
      wrap.appendChild(label);
    });
    return wrap;
  }

  function saveForumSwitchState(wrap) {
    const st = {};
    wrap.querySelectorAll('input').forEach(cb => { st[cb.dataset.forum] = cb.checked; });
    try { localStorage.setItem(FILTER_KEY, JSON.stringify(st)); } catch (e) {}
  }

  // PC 结果行 li.pbw → 移动端 li（标题 HTML 保留高亮，链接带 mobile=2）
  function mobileItemFromPc(li) {
    const tid = (li.id || '').trim();
    if (!/^\d+$/.test(tid)) return null;
    const a = li.querySelector('h3 a') || li.querySelector('a[href*="viewthread"]');
    if (!a) return null;
    const fl = li.querySelector('a[href*="forum-"]');
    const forum = fl ? fl.textContent.trim() : '';
    const el = document.createElement('li');
    el.dataset.tid = tid;
    const link = document.createElement('a');
    let href = a.getAttribute('href') || '';
    try {
      const u = new URL(href, location.href);
      u.searchParams.set('mobile', '2');
      href = u.pathname + u.search;
    } catch (e) {}
    link.setAttribute('href', href);
    link.innerHTML = a.innerHTML;
    el.appendChild(link);
    return { el, tid, forum, matches: true };
  }

  function appendPcItems(st, pcItems) {
    const seen = new Set(st.items.map(it => it.tid));
    const frag = document.createDocumentFragment();
    pcItems.forEach(li => {
      const item = mobileItemFromPc(li);
      if (!item || seen.has(item.tid)) return;
      seen.add(item.tid);
      st.items.push(item);
      frag.appendChild(item.el);
    });
    st.listEl.appendChild(frag);
  }

  // ============================ 检索页缩略图（详情页回捞） ============================

  // 判“这个地址不可能是图”（与 PC 版一致）：站内装饰图/头像/占位图/截断附件路径
  const isPlaceholder = url => {
    if (['static/image', 'uc_server', 'none.gif', 'thumb-ing'].some(m => url.includes(m))) return true;
    try { return /\/data\/attachment\/[^/.]{0,2}$/.test(new URL(url, location.href).pathname); } catch (e) { return true; }
  };
  const normalizeHttpUrl = val => {
    if (!val) return null;
    try { const u = new URL(val, location.href); return u.protocol.startsWith('http') ? u.href : null; } catch (e) { return null; }
  };
  const isAvatarUrl = url => /\/avatar\/|noavatar/i.test(url);
  function getRealSrc(img) {
    if (/user_avatar/.test(img.getAttribute('class') || '')) return null;
    for (const a of ['file', 'zoomfile', 'data-original']) {
      const u = normalizeHttpUrl(img.getAttribute(a));
      if (u && !isPlaceholder(u) && !isAvatarUrl(u)) return u;
    }
    const u = normalizeHttpUrl(img.getAttribute('src') || img.currentSrc);
    return u && !isPlaceholder(u) && !isAvatarUrl(u) ? u : null;
  }

  // 抓详情页取正文图：走页面上下文 fetch 的移动模板（带 mobile=2，不碰 mobile=no；同源 Cookie 正常通过安全页）
  async function fetchDetailImages(tid) {
    const url = `https://${location.hostname}/forum.php?mod=viewthread&tid=${tid}&mobile=2`;
    for (let i = 0; i < DETAIL_MAX_TRIES; i++) {
      const res = await safeFetch(url, false);
      const text = res.text || '';
      if (res.status && !/var safeid=|static\/safe\/js/.test(text)) {
        const urls = [];
        try {
          const doc = new DOMParser().parseFromString(text, 'text/html');
          doc.querySelectorAll('.t_f img, .pcb img, .message img, .plc img').forEach(img => {
            const u = getRealSrc(img);
            if (u && !urls.includes(u) && urls.length < MAX_DETAIL_IMGS) urls.push(u);
          });
        } catch (e) {}
        return urls;
      }
      if (i < DETAIL_MAX_TRIES - 1) await sleep(DETAIL_RETRY_DELAY);
    }
    return null;
  }

  const thumbWidthRule = n => {
    const cols = Math.min(Math.max(n, 1), 5);
    return n <= 1 ? '50%' : `calc((100% - ${(cols - 1) * THUMB_GAP}px) / ${cols})`;
  };

  function createSearchThumbWrap(tid, urls) {
    const wrap = document.createElement('div');
    wrap.className = 'sehua-thumb';
    wrap.style.setProperty('--img-width', thumbWidthRule(urls.length));
    urls.forEach(u => {
      const a = document.createElement('a');
      a.href = `forum.php?mod=viewthread&tid=${tid}&mobile=2`;
      const img = document.createElement('img');
      img.decoding = 'async';
      img.alt = '';
      img.addEventListener('load', () => {
        if (img.naturalWidth && img.naturalWidth < img.naturalHeight) a.classList.add('sehua-port');
      });
      a.appendChild(img);
      img.src = u;
      if (img.complete && img.naturalWidth && img.naturalWidth < img.naturalHeight) a.classList.add('sehua-port');
      wrap.appendChild(a);
    });
    return wrap;
  }

  // 逐条可见结果回捞缩略图（并发 ≤5；隐藏结果不抓；同一条只抓一次）
  let thumbLoading = false, thumbPending = false;
  async function loadSearchThumbs(st) {
    if (thumbLoading) { thumbPending = true; return; }
    thumbLoading = true;
    try {
      const tasks = st.items.filter(it => it.matches && it.el.style.display !== 'none'
        && !it.el.querySelector('.sehua-thumb') && !it.el.dataset.sehuaChecked && !it.el.dataset.sehuaLoading);
      let idx = 0;
      await Promise.all(Array.from({ length: Math.min(MAX_CONCURRENT, tasks.length) }, async () => {
        while (idx < tasks.length) {
          const item = tasks[idx++];
          const el = item.el;
          if (el.style.display === 'none' || el.dataset.sehuaLoading || el.dataset.sehuaChecked || el.querySelector('.sehua-thumb')) continue;
          el.dataset.sehuaLoading = '1';
          const tip = Object.assign(document.createElement('div'), { className: 'sehua-thumb-loading', textContent: '缩略图加载中…' });
          el.appendChild(tip);
          let urls = null;
          try { urls = await fetchDetailImages(item.tid); } catch (e) { urls = null; }
          tip.remove();
          delete el.dataset.sehuaLoading;
          if (urls === null) continue;   // 被拦/超时：不标已检查，下次再试
          el.dataset.sehuaChecked = '1';
          if (urls.length && !el.querySelector('.sehua-thumb')) {
            el.appendChild(createSearchThumbWrap(item.tid, urls));
          }
        }
      }));
    } finally {
      thumbLoading = false;
      if (thumbPending) { thumbPending = false; loadSearchThumbs(st); }
    }
  }

  // 当前页能不能往后翻
  function canGoNext(st, matchedCount) {
    const need = st.page * st.perPage;
    return matchedCount > need || (matchedCount === need && !!st.nextUrl);
  }

  function paintSearchPager(st) {
    const ui = st.ui;
    if (!ui) return;
    const matched = st.items.filter(it => it.matches);
    const start = (st.page - 1) * st.perPage;
    const shown = Math.max(0, Math.min(st.perPage, matched.length - start));
    const full = matched.length >= st.page * st.perPage;
    ui.prev.disabled = st.page <= 1 || st.filling;
    ui.next.disabled = st.filling || !canGoNext(st, matched.length);
    ui.more.disabled = st.filling;
    ui.more.textContent = st.expired ? '重新搜索' : '继续补齐';
    let tail;
    if (st.filling) tail = '正在读取原站下一页…';
    else if (st.expired) tail = st.error + '，点「重新搜索」用同一个关键词从头再搜';
    else if (st.error) tail = st.error + (st.nextUrl ? '（点「继续补齐」重试）' : '');
    else if (!st.nextUrl) tail = '已到底';
    else if (full) tail = '本页已满';
    else if (st.fetched >= SEARCH_FILL_MAX) tail = `本轮已补 ${SEARCH_FILL_MAX} 页，点「继续补齐」再抓`;
    else tail = '5 秒后继续补齐…';
    const totalTxt = st.totalPages ? ` / ${st.totalPages}` : '';
    ui.label.textContent = `第 ${st.page} 页 · 本页 ${shown} / ${st.perPage} 条 · 筛选后共 ${matched.length} 条 · 已读原站 ${st.readPages}${totalTxt} 页 · ${tail}`;
  }

  // 按过滤开关 + 当前页码切显示
  function searchApplyFilter(st) {
    const hidden = {};
    st.switchWrap.querySelectorAll('input:checked').forEach(cb => { hidden[cb.dataset.forum] = 1; });
    const matched = [];
    st.items.forEach(it => { it.matches = !hidden[it.forum]; if (it.matches) matched.push(it); });
    const start = (st.page - 1) * st.perPage;
    const on = new Set(matched.slice(start, start + st.perPage));
    st.items.forEach(it => { it.el.style.display = on.has(it) ? '' : 'none'; });
    paintSearchPager(st);
  }

  function syncSearchUrl(st) {
    try {
      const url = new URL(location.href);
      url.searchParams.set('page', String(st.readPages + 1));
      history.replaceState(null, '', url);
    } catch (e) {}
  }

  function searchSchedule(st) {
    clearTimeout(st.timer);
    if (st.filling || !st.nextUrl) return;
    if (st.fetched >= SEARCH_FILL_MAX) return;
    if (st.items.filter(it => it.matches).length >= st.page * st.perPage) return;
    st.timer = setTimeout(() => searchFillStep(st), SEARCH_FILL_GAP);
  }

  async function searchFillStep(st) {
    if (st.filling || !st.nextUrl) return;
    st.filling = true;
    paintSearchPager(st);
    let r;
    try { r = await fetchPcSearch(st.nextUrl); }
    catch (e) { r = { ok: false, retry: true, msg: '抓取下一页失败：' + ((e && e.message) || e) }; }
    st.filling = false;
    if (!r.ok) {
      st.error = r.msg || '抓取下一页失败';
      if (r.expired) st.expired = true;
      if (!r.retry) st.nextUrl = null;
      paintSearchPager(st);
      return;
    }
    appendPcItems(st, r.items);
    st.nextUrl = r.next;
    st.fetched += 1;
    st.readPages += 1;
    st.error = '';
    searchApplyFilter(st);
    syncSearchUrl(st);
    searchSchedule(st);
    loadSearchThumbs(st);
  }

  function reSearchFromCurrent() {
    const sp = new URLSearchParams(location.search);
    const kw = sp.get('kw') || sp.get('srchtxt');
    if (!kw) { location.reload(); return; }
    location.href = `search.php?mod=forum&srchtxt=${encodeURIComponent(kw)}&searchsubmit=yes&mobile=2`;
  }

  function searchGotoPage(st, delta) {
    if (st.filling) return;
    const target = st.page + delta;
    if (target < 1) return;
    const matched = st.items.filter(it => it.matches).length;
    if (delta > 0 && !canGoNext(st, matched)) return;
    st.page = target;
    searchApplyFilter(st);
    searchSchedule(st);
    loadSearchThumbs(st);
    if (st.listEl && st.listEl.scrollIntoView) st.listEl.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }

  function makeSearchPager(st) {
    const bar = Object.assign(document.createElement('div'), { className: 'sehua-pager' });
    const prev = Object.assign(document.createElement('button'), { type: 'button', textContent: '上一页' });
    const next = Object.assign(document.createElement('button'), { type: 'button', textContent: '下一页' });
    const more = Object.assign(document.createElement('button'), { type: 'button', textContent: '继续补齐' });
    const label = Object.assign(document.createElement('span'), { className: 'sehua-pager-state' });
    prev.addEventListener('click', () => searchGotoPage(st, -1));
    next.addEventListener('click', () => searchGotoPage(st, 1));
    more.addEventListener('click', () => {
      if (st.expired) { reSearchFromCurrent(); return; }
      st.error = '';
      st.fetched = 0;
      searchSchedule(st);
      paintSearchPager(st);
    });
    bar.append(prev, next, more, label);
    return { bar, prev, next, more, label };
  }

  async function searchPageMain() {
    const root = document.querySelector('.threadlist.n5_ssnrys');
    if (!root) return;
    const listEl = root.querySelector('ul');
    if (!listEl) return;
    const h2 = root.querySelector('h2.thread_tit');
    const st = searchState;
    st.root = root;
    st.listEl = listEl;

    // 原站分页条隐藏（内容由脚本跨页合并）
    root.querySelectorAll('.pg').forEach(pg => { pg.style.display = 'none'; });

    // 过滤开关放在结果标题下方
    const wrap = createForumSwitchWrap();
    if (h2 && h2.parentNode) h2.insertAdjacentElement('afterend', wrap);
    else root.insertBefore(wrap, listEl);
    st.switchWrap = wrap;
    wrap.querySelectorAll('input').forEach(cb => cb.addEventListener('change', () => {
      st.page = 1;
      saveForumSwitchState(wrap);
      searchApplyFilter(st);
      searchSchedule(st);
      loadSearchThumbs(st);
    }));

    // 自己的分页条
    const pager = makeSearchPager(st);
    st.ui = pager;
    pager.bar.style.display = 'none';
    const pg = root.querySelector('.pg');
    if (pg) pg.insertAdjacentElement('beforebegin', pager.bar);
    else listEl.insertAdjacentElement('afterend', pager.bar);

    // 先把原站那 20 条藏起来等 PC 页（30 条带版块名）回来
    const loading = Object.assign(document.createElement('div'), { className: 'sehua-loading', textContent: '正在读取搜索结果…' });
    listEl.style.display = 'none';
    listEl.insertAdjacentElement('beforebegin', loading);

    const urlPage = Math.max(1, +(new URLSearchParams(location.search).get('page') || 1));
    let r = null;
    for (let i = 0; i < 3; i++) {
      r = await fetchPcSearch(location.href, urlPage);
      if (r.ok) break;
      if (!r.retry) break;
      const wait = Math.max(1000, Math.min(r.waitMs || 2000, 10000));
      loading.textContent = (r.msg || '读取失败') + `，${Math.ceil(wait / 1000)} 秒后重试…`;
      await sleep(wait);
    }
    if (!r || !r.ok) {
      loading.textContent = (r && r.msg ? r.msg : '读取搜索结果失败') + '，点这里重新加载';
      loading.style.cursor = 'pointer';
      loading.addEventListener('click', () => location.reload(), { once: true });
      return;
    }

    Object.assign(st, {
      items: [], page: 1, nextUrl: r.next, totalPages: searchTotalPages(r.doc),
      readPages: urlPage, filling: false, fetched: 0, error: '', expired: false
    });
    clearTimeout(st.timer);
    listEl.textContent = '';
    appendPcItems(st, r.items);
    loading.remove();
    listEl.style.display = '';
    pager.bar.style.display = '';
    searchApplyFilter(st);
    searchSchedule(st);
    loadSearchThumbs(st);
  }

  // ============================ 路由 ============================

  function cleanup() {
    relocateDate();
    removeUnused();
    fixLazyImages();
    if (location.pathname.includes('/search.php')) searchPageMain();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', cleanup, { once: true });
  else cleanup();
})();
