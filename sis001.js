// ==UserScript==
// @name         sis001
// @namespace    https://sis001.com/
// @version      1.5
// @description  在 sis001.com 论坛列表页读取每个帖子首楼的图片，直接显示在帖子下方（最多 3 张，点开看大图）
// @author       Chevy Yang
// @match        https://www.sis001.com/forum/forum-*.html
// @match        https://www.sis001.com/forum/forumdisplay.php*
// @run-at       document-end
// @grant        none
// ==/UserScript==

(function () {
    'use strict';

    var VERSION = '1.5';

    // 防双注入：同版本已占位则退出
    if (document.documentElement.getAttribute('data-sis001') === VERSION) return;
    document.documentElement.setAttribute('data-sis001', VERSION);

    // 每帖最多显示几张缩略图
    var THUMB_MAX = 3;
    // 详情页抓取并发数；浏览器对同域 HTTP/1.1 约 6 个连接，8 可让队列保持饱和
    var CONCURRENCY = 8;
    // 单个详情页请求的超时；不设的话挂起的连接会一直占着并发名额
    var FETCH_TIMEOUT = 15000;

    // 站内装饰图的地址特征：静态图标、头像、表情、附件图标、版块图标等
    var UI_MARKS = ['/images/', 'pic.php', 'attachments/month_', 'avatar', 'smilies',
        'star_level', 'joinvip', 'folder', 'pin_', 'agree', 'attachicons', 'paypic', 'common/'];

    function isUiImg(src) {
        if (!src) return true;
        var onSite = src.indexOf('sis001.com') !== -1 || src.indexOf('sis.la') !== -1;
        if (onSite && UI_MARKS.some(function (m) { return src.indexOf(m) !== -1; })) return true;
        if (onSite && src.indexOf('csg-') !== -1 && src.indexOf('.gif') !== -1) return true;
        // gif 基本都是装饰图，只有这两个图床的 gif 是帖子内容
        return src.indexOf('.gif') !== -1 && src.indexOf('img.sis.la') === -1 && src.indexOf('qpic.ws') === -1;
    }

    // 详情页首楼的图片地址；解析不出正文容器就返回空数组
    function extractImgsFromHtml(html) {
        var doc = new DOMParser().parseFromString(html, 'text/html');
        var firstTable = doc.querySelector('table[id^="pid"]');
        if (!firstTable) return [];
        var body = doc.getElementById('postmessage_' + firstTable.id.replace('pid', ''));
        if (!body) return [];
        var result = [];
        body.querySelectorAll('img').forEach(function (img) {
            if (!isUiImg(img.src)) result.push(img.src);
        });
        return result;
    }

    // ---------------- 大图浮层 ----------------

    var overlay = null;

    function onOverlayKey(e) { if (e.key === 'Escape') removeOverlay(); }

    function removeOverlay() {
        if (overlay) { overlay.remove(); overlay = null; }
        document.removeEventListener('keydown', onOverlayKey);
    }

    function showOverlay(src) {
        removeOverlay();
        overlay = document.createElement('div');
        overlay.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,0.85);display:flex;align-items:center;justify-content:center;cursor:pointer;';
        var fullImg = document.createElement('img');
        fullImg.src = src;
        fullImg.style.cssText = 'max-width:95vw;max-height:95vh;object-fit:contain;';
        overlay.appendChild(fullImg);
        overlay.onclick = removeOverlay;
        document.body.appendChild(overlay);
        document.addEventListener('keydown', onOverlayKey);
    }

    // ---------------- 缩略图行 ----------------

    function createThumbRow(imgs, tid, colSpan) {
        var tr = document.createElement('tr');
        tr.className = 'thumb-row';
        tr.setAttribute('data-tid', tid);
        var td = document.createElement('td');
        td.colSpan = colSpan;
        td.style.cssText = 'padding:8px 10px 10px 80px;background:#e0e8d0;border-top:1px solid #c8d0a8;';
        var wrap = document.createElement('div');
        wrap.style.cssText = 'display:flex;gap:10px;flex-wrap:wrap;align-items:flex-start;';

        var count = Math.min(imgs.length, THUMB_MAX);
        for (var i = 0; i < count; i++) {
            (function (idx) {
                var item = document.createElement('div');
                item.style.cssText = 'position:relative;width:400px;height:300px;overflow:hidden;border:1px solid #bbb;border-radius:4px;background:#fff;cursor:pointer;';
                var img = document.createElement('img');
                img.style.cssText = 'width:100%;height:100%;object-fit:cover;display:block;';
                img.decoding = 'async';
                img.loading = 'eager';
                img.src = imgs[idx];
                item.onclick = function () { showOverlay(imgs[idx]); };
                item.appendChild(img);
                // 还有更多图时，在最后一张右上角标出未显示的张数
                if (idx === THUMB_MAX - 1 && imgs.length > THUMB_MAX) {
                    var badge = document.createElement('span');
                    badge.style.cssText = 'position:absolute;top:8px;right:8px;background:rgba(0,0,0,0.7);color:#fff;font-size:14px;font-weight:bold;padding:4px 10px;border-radius:4px;pointer-events:none;';
                    badge.textContent = '+' + (imgs.length - THUMB_MAX);
                    item.appendChild(badge);
                }
                wrap.appendChild(item);
            })(i);
        }

        td.appendChild(wrap);
        tr.appendChild(td);
        return tr;
    }

    // ---------------- 抓取队列 ----------------

    // 刻意用页面上下文的裸 fetch，不接 GM.xmlHttpRequest：
    // 加了 @grant 后脚本会从页面上下文切进篡改猴沙箱，沙箱里 DOMParser 解析出的文档
    // 拿不到页面 URL 作 base URL，站点相对图址（/attachments/…）的 img.src 绝对化会失效，
    // extractImgsFromHtml 解析出 0 张图 → 静默跳过，表现为"缩略图不加载且无报错"。
    // @grant none 保持页面上下文，本地夹具（new Function 注入）测不出这个差异，实站才暴露。
    var fetchQueue = [];
    var activeCount = 0;
    var processedTids = new Set();

    function processQueue() {
        while (activeCount < CONCURRENCY && fetchQueue.length) {
            activeCount++;
            fetchOne(fetchQueue.shift());
        }
    }

    function fetchOne(task) {
        var ctl = new AbortController();
        var timer = setTimeout(function () { ctl.abort(); }, FETCH_TIMEOUT);
        fetch('/forum/thread-' + task.tid + '-1-1.html', { credentials: 'same-origin', signal: ctl.signal })
            .then(function (r) { return r.ok ? r.text() : null; })
            .then(function (html) {
                if (!html) return;
                var imgs = extractImgsFromHtml(html);
                if (!imgs.length || !task.row.parentNode) return;
                task.row.parentNode.insertBefore(createThumbRow(imgs, task.tid, task.row.children.length), task.row.nextSibling);
            })
            .catch(function () {})
            .finally(function () {
                clearTimeout(timer);
                activeCount--;
                processQueue();
            });
    }

    function enqueue(tid, row) {
        if (processedTids.has(tid)) return;
        processedTids.add(tid);
        fetchQueue.push({ tid: tid, row: row });
    }

    function getRowTid(row) {
        var el = row.querySelector('[id^="thread_"]');
        return el ? el.id.replace('thread_', '') : null;
    }

    // 置顶/推荐/普通主题分散在多个 table 里，各自包在 tbody 中，必须全量收集
    function getThreadRows() {
        var rows = [];
        document.querySelectorAll('tbody[id^="stickthread_"], tbody[id^="normalthread_"]').forEach(function (tbody) {
            Array.prototype.forEach.call(tbody.children, function (el) {
                if (el.tagName === 'TR') rows.push(el);
            });
        });
        return rows;
    }

    // 「固定主題」区块的帖子内容不变，不需要缩略图。
    // 区块标题在 table > thead.separation 里（固定主題/重要主題/推荐主题/版块主题）
    function isFixedThread(row) {
        var table = row.closest('table');
        var head = table && table.querySelector('thead.separation');
        return !!head && head.textContent.indexOf('固定') !== -1;
    }

    function processList() {
        getThreadRows().forEach(function (row) {
            if (row.className.indexOf('category') !== -1) return;   // 分类/公告行
            if (row.classList.contains('thumb-row')) return;
            if (isFixedThread(row)) return;
            var tid = getRowTid(row);
            if (tid) enqueue(tid, row);
        });
        processQueue();
    }

    // 站点 AJAX 翻页/插入新帖时重新扫描；自己插入的缩略图行不算新内容
    var observer = new MutationObserver(function (mutations) {
        var hasRealChange = false;
        for (var m = 0; m < mutations.length; m++) {
            var added = mutations[m].addedNodes;
            for (var i = 0; i < added.length; i++) {
                var n = added[i];
                if (n.nodeType !== 1) continue;
                if (n.tagName === 'TR' && n.classList.contains('thumb-row')) continue;
                hasRealChange = true;
            }
        }
        if (hasRealChange) processList();
    });

    function startObserver(tries) {
        var tbody = document.querySelector('tbody[id^="normalthread_"], tbody[id^="stickthread_"]');
        if (tbody) {
            // 所有主题 table（置顶/推荐/普通）都在同一个 FORM 内
            observer.observe(tbody.closest('form') || document.body, { childList: true, subtree: true });
            return;
        }
        // 站点偶尔先回空壳再填内容：最多等 10 秒，避免空列表页无限轮询
        if ((tries || 0) < 50) setTimeout(function () { startObserver((tries || 0) + 1); }, 200);
    }

    processList();
    startObserver();

})();
