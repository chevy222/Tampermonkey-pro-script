// ==UserScript==
// @name         2048移动
// @namespace    https://fby.hfz300.com/
// @version      1.5
// @description  2048 移动端：列表页/详情页去广告、去懒加载，去掉页底快捷入口行（每日新域/直播盒子/安卓APP 等）、回到顶部按钮与详情页作者卡；检索页铺满视口、缩略图按原图方向裁成 4:3/3:4、默认选中「國內原創」（fid=15）。
// @author       Chevy Yang
// @match        https://bbs.jiuose.com/*
// @run-at       document-idle
// @noframes
// @grant        none
// ==/UserScript==

(function () {
  'use strict';

  // 哨兵版本值，与元数据 @version 保持一致；用独立属性，避免和 PC 版 data-t2048 互相顶掉
  const VERSION = '1.5';

  // 观察者防抖间隔（毫秒）
  const OBSERVE_DEBOUNCE = 80;

  // 广告与无用块，命中即整块移除：
  //   recs-*        「本站赞助广告商」胶囊广告区
  //   nav-container 空广告占位网格（20 个空 nav-item）
  //   movie-banner  详情页「点此进入百万级影院」横幅
  //   reward-card   PC 版打赏推广卡
  //   reward-m      移动版打赏推广卡
  //   footer-modern .quick-links  列表/详情页底部快捷入口行（每日新域 / 直播盒子 / 安卓APP / 本站漫画 / 民宿监控 / 联系客服）
  //   #up-down / .btnTop / #back-to-top-button  回到顶部浮动按钮（列表页是 .btnTop，详情页是 a#back-to-top-button）
  //   .pw-usercard  详情页楼主作者卡（头像 / 用户名 / 等级 / 发短消息 / Ta的主题）
  const REMOVE_SELECTORS = ['.recs-wrapper', '.recs-head', '.recs-row', '.recs-pill', '.nav-container', '.movie-banner', '.reward-card', '.reward-m', '.footer-modern .quick-links', '#up-down', '.up-down', '.btnTop', '#back-to-top-button', '.pw-usercard'];

  // ============================ 哨兵 ============================

  // 防双注入：同版本已占位则退出；不同版本号不阻止新版接管
  if (document.documentElement.getAttribute('data-t2048-mobile') === VERSION) return;
  document.documentElement.setAttribute('data-t2048-mobile', VERSION);

  // ============================ 样式 ============================

  // 站点占位 gif 背景清除（移动端懒图占位是 images/thumb-ing.gif）
  document.head.insertAdjacentHTML('beforeend', '<style>[style*="thumb-ing"] { background-image: none !important; }</style>');

  // ============================ 去广告 ============================

  function removeMatching(root) {
    if (!root || !root.querySelectorAll) return;
    root.querySelectorAll(REMOVE_SELECTORS.join(',')).forEach(el => {
      if (el.classList.contains('pw-usercard')) {
        // 作者卡独占一个 td.r_two（对应一行 tr），移除后把空壳一起清掉，避免残留行高/边框
        const td = el.closest('td.r_two');
        const tr = td && td.parentElement;
        el.remove();
        if (td && !td.children.length) {
          if (tr && tr.tagName === 'TR' && tr.children.length === 1) tr.remove();
          else td.remove();
        }
        return;
      }
      el.remove();
    });
  }

  // ============================ 去懒加载 ============================

  // 站内占位图特征
  const PLACEHOLDER_NAME_RE = /thumb-ing|thumbing|none\.gif|spacer\.gif|loading\.gif|blank\.gif|grey\.gif/i;

  // 当前 src 是否占位：空 / data: 内联 / 相对路径 / 占位特征名
  function isPlaceholderSrc(src) {
    if (!src || src.indexOf('data:') === 0) return true;
    if (/^(https?:)?\/\//i.test(src)) return PLACEHOLDER_NAME_RE.test(src);
    return true;   // 相对路径一律当占位：真图床不会用相对地址
  }

  // 绝对化图片地址；https 页面里的 http 图升级成 https。
  // val 为 null 时 new URL 会把它串成 "null" 并返回合法假地址，必须先挡
  const absUrl = val => {
    if (!val) return null;
    try {
      const u = new URL(val, location.href);
      if (!u.protocol.startsWith('http')) return null;
      if (location.protocol === 'https:' && u.protocol === 'http:') u.protocol = 'https:';
      return u.href;
    } catch (e) { return null; }
  };

  // 处理单张图：
  //   - 列表页移动模板：<a class="lazy-imgs" data-src="真址"><img class="lazy" src=".../thumb-ing.gif" data-original="真址"></a>
  //     把 data-original 写回 src，并去掉 lazy 类，防止站点懒加载插件继续占位/淡入。
  //   - 详情页移动模板：<img ess-data="真址" src="真址">；若 src 被换成占位图，用 ess-data / 父级 a.lazy-imgs[data-src] 补回。
  //   - 原生 loading="lazy" 一律改成 eager。
  function deLazyImg(img) {
    if (img.closest('picture') || img.getAttribute('srcset')) return;   // 响应式图不碰
    const src = img.getAttribute('src');
    let real = absUrl(img.getAttribute('data-original'))
      || absUrl(img.getAttribute('data-src'))
      || absUrl(img.getAttribute('data-lazy-src'))
      || absUrl(img.getAttribute('ess-data'));
    if (!real) {
      const a = img.closest('a.lazy-imgs');
      if (a) real = absUrl(a.getAttribute('data-src'));
    }
    if (real && isPlaceholderSrc(src)) {
      img.loading = 'eager';
      img.decoding = 'async';
      img.src = real;
    } else if (img.getAttribute('loading') === 'lazy' || img.classList.contains('lazy')) {
      img.loading = 'eager';
      img.decoding = 'async';
    }
    if (img.classList.contains('lazy')) img.classList.remove('lazy');
  }

  // 批量处理容器内所有懒图
  function sweep(root) {
    if (!root || !root.querySelectorAll) return;
    root.querySelectorAll('img[data-original], img[data-src], img[data-lazy-src], img[ess-data], img[loading="lazy"], img.lazy').forEach(deLazyImg);
  }

  // ============================ 检索页宽屏铺满 ============================

  // 移动模板在宽视口（平板 / 大屏模拟）下把搜索框和结果列表限制在约 400px 居中，两边留白很大。
  // 只在 /search.php 给 body 挂类并放宽这些容器的宽度限制，列表页/详情页不受影响
  function applySearchWideLayout() {
    if (location.pathname.indexOf('/search.php') === -1) return;
    document.body.classList.add('sehua-2048-search');
    const style = document.createElement('style');
    style.id = 'sehua-2048-search-wide';
    style.textContent = [
      'body.sehua-2048-search .main-wrap { width: 100% !important; max-width: none !important; margin: 0 !important; padding: 0 !important; }',
      'body.sehua-2048-search .main-wrap > #main { width: 100% !important; max-width: none !important; margin: 0 !important; padding-left: 10px !important; padding-right: 10px !important; box-sizing: border-box !important; }',
      'body.sehua-2048-search .search-container, body.sehua-2048-search .search-main, body.sehua-2048-search .search-input { width: 100% !important; max-width: none !important; box-sizing: border-box !important; }',
      'body.sehua-2048-search .search-container { margin-left: 0 !important; margin-right: 0 !important; }',
      'body.sehua-2048-search #main > .t, body.sehua-2048-search #main > .t > table { width: 100% !important; max-width: none !important; margin-left: 0 !important; margin-right: 0 !important; box-sizing: border-box !important; }',
      // 缩略图：宽屏下原样式固定高度会把图拉扁，这里改为两列等宽 + 按比例自适应高度
      'body.sehua-2048-search .thumb-box { display: flex !important; flex-wrap: wrap !important; align-items: flex-start !important; gap: 6px !important; width: 100% !important; height: auto !important; max-height: none !important; overflow: visible !important; }',
      'body.sehua-2048-search .thumb-box img.thumb-img { flex: 0 0 calc(50% - 3px) !important; width: calc(50% - 3px) !important; max-width: calc(50% - 3px) !important; height: auto !important; max-height: none !important; aspect-ratio: 4 / 3 !important; object-fit: cover !important; object-position: center !important; display: block !important; margin: 0 !important; }',
      'body.sehua-2048-search .thumb-box img.thumb-img.sehua-thumb-portrait { aspect-ratio: 3 / 4 !important; }'
    ].join('\n');
    document.head.appendChild(style);
  }

  // 检索页缩略图比例：横图/方图 4:3，竖图 3:4（加载后按 naturalWidth/naturalHeight 判定方向）。
  // CSS 默认 4:3，竖图加载后挂 .sehua-thumb-portrait 切 3:4
  function watchThumbRatio(img) {
    if (!img || img.dataset.sehuaRatioWatch) return;
    img.dataset.sehuaRatioWatch = '1';
    const apply = () => {
      const w = img.naturalWidth || 0, h = img.naturalHeight || 0;
      if (!w || !h) return;
      img.classList.toggle('sehua-thumb-portrait', h > w);
    };
    img.addEventListener('load', apply);
    if (img.complete && img.naturalWidth) apply();
  }

  function sweepThumbRatios(root) {
    if (location.pathname.indexOf('/search.php') === -1) return;
    (root || document).querySelectorAll('.thumb-box img.thumb-img, .thumb-box img.lazyimg').forEach(watchThumbRatio);
  }

  // ============================ 检索页默认板块 ============================

  // 「所在版块」默认选中国内原创（fid=15）。
  // 只在该值为 all/空时改一次，用户手动改选后不干预
  function applyDefaultSearchBoard() {
    if (location.pathname.indexOf('/search.php') === -1) return;
    const panel = document.getElementById('advanced_search');
    const sel = (panel || document).querySelector('select[name="f_fid"]');
    if (!sel) return;
    if (sel.value && sel.value !== 'all') return;   // 已有选择（含 bfcache 恢复）就不动
    const options = [...sel.options];
    // 优先按 value 命中；站方改编号时按繁体/简体文本兜底
    const opt = options.find(o => o.value === '15')
      || options.find(o => /國內原創|国内原创/.test(o.textContent));
    if (opt) sel.value = opt.value;
  }

  // ============================ 启动 ============================

  function processRoot(root) {
    removeMatching(root);     // 先清广告再扫图：广告块里的图不处理
    sweep(root);
    sweepThumbRatios(root);   // 检索页缩略图按原图方向控制比例
  }

  let debounceTimer = null;
  function scheduleProcess() {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => processRoot(document), OBSERVE_DEBOUNCE);
  }

  // 站点 AJAX 插入新行/新图时扫描新节点；src 已在初始全扫时设好，不监听属性变化
  new MutationObserver(scheduleProcess).observe(document.documentElement, { childList: true, subtree: true });

  applySearchWideLayout();    // 仅检索页生效
  applyDefaultSearchBoard();  // 仅检索页生效；只做一次，不挂观察者
  processRoot(document);
})();
