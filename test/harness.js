// 隔离测试 harness：在罐装页面里注入脚本源码并执行断言。
// 用法（bsk evaluate）：(async()=>{await fetch('/harness.js').then(r=>r.text()).then(t=>eval(t));return await window.runTest('场景名');})()
window.runTest = async (name) => {
  const R = [];
  const ok = (n, c) => R.push((c ? 'PASS' : 'FAIL') + ' | ' + n);
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const GIF = 'data:image/gif;base64,R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw==';
  const IMG = 'http://127.0.0.1:8765/img.gif';
  // 加时间戳防浏览器缓存：否则"回滚代码跑旧断言"这类验证会拿到缓存里的新源码，结论全假
  const SRC_SEHUA = await (await fetch('/sehua.js?t=' + Date.now())).text();
  const SRC_T2048 = await (await fetch('/t2048.js?t=' + Date.now())).text();
  const SRC_U9 = await (await fetch('/u9.js?t=' + Date.now())).text();
  const SRC_TANHUA = await (await fetch('/tanhua.js?t=' + Date.now())).text();
  const SRC_SIS = await (await fetch('/sis.js?t=' + Date.now())).text();
  // 哨兵版本直接从脚本元数据里取，避免断言跟着版本号一起过期
  const verOf = src => (src.match(/@version\s+(\S+)/) || [])[1];
  // 量实际渲染比例（脚本用伪元素 padding 撑框，没有 aspect-ratio 属性可读）
  const ratioOf = el => { const r = el.getBoundingClientRect(); return r.width ? r.height / r.width : 0; };

  // ---- 罐装 XHR 响应（色花堂）----
  // isPlaceholder 判据专用：201 是 query 带扩展名、202 是纯数字路径（都无扩展名），203 是站内截断坏址
  // 移动版列表：两张"有卡无图"的卡片（真实场景里移动版卡片只给头像、不给帖子图）
  const MOBILE_CARD_LIST = '<html><body>' +
    '<div class="n5_htmk"><a href="https://bhagq.4yl7j.com/viewthread.php?tid=301">甲</a><img src="/uc_server/data/avatar/000/45/97/46_avatar_small.jpg"></div>' +
    '<div class="n5_htmk"><a href="https://bhagq.4yl7j.com/viewthread.php?tid=302">乙</a><img src="/uc_server/data/avatar/000/61/28/04_avatar_small.jpg"></div>' +
    '</body></html>';
  const MODERN_LIST = '<html><body>' +
    '<div class="n5_htmk"><a href="https://bhagq.4yl7j.com/viewthread.php?tid=201">甲</a><img file="http://127.0.0.1:8765/img.gif?url=/photo/pic_8899"></div>' +
    '<div class="n5_htmk"><a href="https://bhagq.4yl7j.com/viewthread.php?tid=202">乙</a><img file="http://127.0.0.1:8765/i/8899"></div>' +
    '<div class="n5_htmk"><a href="https://bhagq.4yl7j.com/viewthread.php?tid=203">丙</a><img file="data/attachment/h"></div>' +
    '</body></html>';
  const MOBILE_LIST = '<html><body>' +
    '<div class="n5_htmk"><div class="zttpsl cl"><span class="zttpsz">7</span></div><a href="https://bhagq.4yl7j.com/viewthread.php?tid=101">甲</a><img file="http://127.0.0.1:8765/slow.gif"></div>' +
    '<div class="n5_htmk"><a href="https://bhagq.4yl7j.com/viewthread.php?tid=102">乙</a></div>' +
    '<div class="n5_htmk"><a href="https://bhagq.4yl7j.com/viewthread.php?tid=103">丙</a></div>' +
    '<div class="n5_htmk"><a href="https://bhagq.4yl7j.com/viewthread.php?tid=108">辛</a><img file=\'http://127.0.0.1:8765/no"pe.jpg\'></div>' +
    '<div class="n5_htmk"><a href="https://bhagq.4yl7j.com/viewthread.php?tid=109">壬</a></div>' +
    '<div class="n5_htmk"><div class="zttpsl cl"><span class="zttpsz">22</span></div><a href="https://bhagq.4yl7j.com/viewthread.php?tid=105">戊</a><img file="http://127.0.0.1:8765/wide.svg"><img file="http://127.0.0.1:8765/tall.svg"><img file="http://127.0.0.1:8765/wide.svg?w2"><img file="http://127.0.0.1:8765/tall.svg?t2"><img file="http://127.0.0.1:8765/wide.svg?w3"><img file="http://127.0.0.1:8765/tall.svg?t3"></div>' +
    '<div class="n5_htmk"><a href="https://bhagq.4yl7j.com/viewthread.php?tid=106">己</a><img file="http://127.0.0.1:8765/img.gif?b=2"><img file="http://127.0.0.1:8765/img.gif?b=3"></div>' +
    '<div class="n5_htmk"><a href="https://bhagq.4yl7j.com/viewthread.php?tid=107">庚</a><img file="data/attachment/h"><img file="data/attachment/h"></div>' +
    '<div class="n5_htmk"><a href="https://bhagq.4yl7j.com/viewthread.php?tid=104">丁</a><img src="static/image/none.gif"></div>' +
    '</body></html>';
  // 纯布局场景专用：只含 105/106（不含需要回捞的帖子，避免回捞把分母从 8 追加到 12）
  const LAYOUT_LIST = '<html><body>' +
    '<div class="n5_htmk"><div class="zttpsl cl"><span class="zttpsz">22</span></div><a href="https://bhagq.4yl7j.com/viewthread.php?tid=105">戊</a><img file="http://127.0.0.1:8765/wide.svg"><img file="http://127.0.0.1:8765/tall.svg"><img file="http://127.0.0.1:8765/wide.svg?w2"><img file="http://127.0.0.1:8765/tall.svg?t2"><img file="http://127.0.0.1:8765/wide.svg?w3"><img file="http://127.0.0.1:8765/tall.svg?t3"></div>' +
    '<div class="n5_htmk"><a href="https://bhagq.4yl7j.com/viewthread.php?tid=106">己</a><img file="http://127.0.0.1:8765/img.gif?b=2"><img file="http://127.0.0.1:8765/img.gif?b=3"></div>' +
    '</body></html>';
  const MOBILE_SAFEID = '<html><body><div>safeid 挑战页</div></body></html>';  const MOBILE_EMPTY = '<html><body>' +
    '<div class="n5_htmk"><a href="https://bhagq.4yl7j.com/viewthread.php?tid=101">甲</a></div>' +
    '<div class="n5_htmk"><a href="https://bhagq.4yl7j.com/viewthread.php?tid=102">乙</a></div>' +
    '<div class="n5_htmk"><a href="https://bhagq.4yl7j.com/viewthread.php?tid=103">丙</a></div>' +
    '</body></html>';
  // 移动版详情页模板（站点按 UA 返回触屏模板）：没有 .t_f / .pcb，正文图在 .plc 下的 .orange 里。
  // 真机实测 3805180：正文图就是这个结构，旧选择器（.t_f/.pcb/.message img）命中 0 张。
  // 注意 .orange 故意放在 .message 之外——真机上 .message 里没有 img，放在里面就测不出这个 bug 了
  const MOBILE_DETAIL_HTML = '<html><body>'
    + '<div class="plc"><div class="authi"><img src="/uc_server/data/avatar/000/45/97/46_avatar_small.jpg"></div>'
    + '<div class="message">纯文本回复</div><div class="orange"><img src="' + IMG + '?m1"></div></div>'
    + '<div class="plc"><div class="authi"><img src="/static/image/common/settop.png"></div>'
    + '<div class="message">置顶回复</div><div class="orange"><img src="' + IMG + '?m2"></div></div>'
    + '</body></html>';
  // 只有头像、正文无图（真机上这类帖子应保持"无缩略图"，不能被头像冒充）
  const MOBILE_DETAIL_NOIMG = '<html><body>'
    + '<div class="plc"><div class="authi"><img src="/uc_server/data/avatar/000/61/28/04_avatar_small.jpg"></div>'
    + '<div class="message">纯文本回复</div></div>'
    + '</body></html>';
  const DETAIL_HTML = '<html><body><div class="pcb"><div class="t_f">' +
    '<img file="' + IMG + '"><img file="' + IMG + '?b=2">' +
    '</div></div></body></html>';

  // ---- u9a9 详情页（列表页在 server.py 的 /u9/list）----
  const u9Detail = n => '<html><body><div class="img-container">' +
    Array.from({ length: n }, (_, i) =>
      '<img src="//127.0.0.1:8765/' + (i === 1 ? 'tall.svg' : 'img.gif') + '?u' + i + '">').join('') +
    '</div></body></html>';
  const U9_OK = u9Detail(4);
  const U9_MANY = u9Detail(7);
  const U9_ONE = u9Detail(1);
  const U9_NONE = '<html><body><div class="img-container"></div></body></html>';

  // ---- 探花详情页空壳（列表页在 server.py 的 /th/list）----
  const thShell = (dir, res, mag) => '<div id="app"></div><script>var __data__ = {"domain_image":"127.0.0.1:8765",' +
    '"picture_dir":' + dir + ',"resolution":"' + res + '","magnet":"magnet:?xt=urn:btih:' + mag + '"};</script>';
  const TH_AAA = thShell(111, '1920x1080', 'aaa');
  const TH_BBB = thShell(222, '720x480', 'bbb');
  const TH_CCC = '<div id="app"></div><script>var __data__ = {};</script>';

  const SC = {
    // ================= 色花堂 =================
    'sehua-list': {
      src: SRC_SEHUA, wait: 9000, pillId: 'sehua-progress', watchPill: true,
      gm: [
        { re: /forum-\d+-\d+\.html/, html: MOBILE_LIST },
        { re: /mod=viewthread&tid=(\d+)/, html: DETAIL_HTML }
      ],
      assert: ({ ok, d, calls, pillLog }) => {
        const th101 = d.querySelector('#normalthread_101 th');
        const th102 = d.querySelector('#normalthread_102 th');
        const th103 = d.querySelector('#stickthread_103 th');
        const th108 = d.querySelector('#normalthread_108 th');
        ok('101 注入缩略图 1 张', th101.querySelectorAll('.sehua-thumb img').length === 1);
        ok('101 图址为 http 可加载', (th101.querySelector('.sehua-thumb img').getAttribute('src') || '').indexOf('127.0.0.1') !== -1);
        ok('102 走回捞注入 2 张', th102.querySelectorAll('.sehua-thumb img').length === 2);
        ok('置顶帖 103 不取图（版务公告不进缩略图）', !th103.querySelector('.sehua-thumb'));
        ok('108 含引号图址不破结构', !!th108 && th108.querySelectorAll('.sehua-thumb img').length === 1 && th108.querySelector('.sehua-thumb').children.length === 1);
        ok('108 引号图址被编码透传', (th108.querySelector('.sehua-thumb img').getAttribute('src') || '').indexOf('%22') !== -1);
        ok('版务公告（类型标签，不在置顶表）不取图', !d.querySelector('#normalthread_109 .sehua-thumb'));
        const th107 = d.querySelector('#normalthread_107 th');
        ok('107 坏图卡片（无扩展名 data/attachment/h）走详情页回捞并注入真图', !!th107 && th107.querySelectorAll('.sehua-thumb img').length === 2 && /img\.gif/.test(th107.querySelector('.sehua-thumb img').getAttribute('src') || ''));
                ok('帖子行 td 全部删除（单列化）', d.querySelectorAll('#threadlisttableid tbody[id^=normalthread_] td, #threadlisttableid tbody[id^=stickthread_] td').length === 0);
        const em = d.querySelector('#normalthread_101 .sehua-date em');
        ok('日期并入标题行', !!em);
        ok('em 原类名保留', !!em && em.className === 'xg1');
        ok('外层 span 担纲样式', !!em && em.parentElement.className === 'sehua-date');
        ok('#autopbn 浮动翻页按钮随广告清除', !d.getElementById('autopbn'));
        ok('标准分页链接不受影响', !!d.querySelector('.pg a.nxt'));
        ok('广告文本已删', !d.querySelector('.show-text.cl'));
        ok('分类行已删', !d.getElementById('cats'));
        ok('保留 #separatorline（站点 forumchecknew 依赖，删了会报 parentNode 错误）', !!d.getElementById('separatorline'));
        ok('.show-text2 广告已删（它是赌博广告链，非"查看新帖"入口——那靠站点 AJAX 插入 #forumnewshow）', !d.querySelector('#threadlisttableid .show-text2'));
        ok('非帖子行的多列行已删（否则 table-layout:fixed 把标题压进 30px 图标列）', !d.querySelector('#threadlisttableid .thhead') && d.querySelectorAll('#separatorline tr').length === 0);
        ok('宽屏+缩略图样式在页', [...d.querySelectorAll('style')].some(s => s.textContent.indexOf('.sehua-thumb') !== -1 && s.textContent.indexOf('table-layout: fixed') !== -1));
        ok('GM 共 4 次（映射 2 页 + 回捞 2：102/107；实际 ' + calls.length + '）', calls.length === 4);
        ok('映射 URL 带 mobile=2', /forum-95-1\.html\?mobile=2/.test(calls[0] || ''));
        ok('回捞只针对有卡无图的帖子（不含置顶帖 103、版务帖 109）', calls.some(u => /tid=102/.test(u)) && !calls.some(u => /tid=103/.test(u)) && !calls.some(u => /tid=109/.test(u)));
        ok('101 显示图片总数角标 7', (() => { const n = d.querySelector('#normalthread_101 .sehua-num'); return !!n && n.textContent === '7'; })());
        ok('102（无总数）不显示角标', !d.querySelector('#normalthread_102 .sehua-num'));
        ok('缩略图按方向选框（横图归 4:3 横框 cover）', (() => { const i = d.querySelector('#normalthread_101 .sehua-thumb img'); const a = i && i.closest('a'); return !!a && Math.abs(ratioOf(a) - 0.75) < 0.05 && getComputedStyle(i).objectFit === 'cover'; })());
        ok('101 img 保留 data-original 且与 src 同址', (() => { const i = d.querySelector('#normalthread_101 .sehua-thumb img'); return !!i && i.getAttribute('data-original') === i.getAttribute('src'); })());
        ok('101 img 带 lazy imagelist 类', (() => { const i = d.querySelector('#normalthread_101 .sehua-thumb img'); return !!i && /lazy/.test(i.className) && /imagelist/.test(i.className); })());
        ok('胶囊出现并计数', pillLog.some(p => /^缩略图：成功 \d+( · 等待 \d+)?( · 失败 \d+)? · 共 \d+$/.test(p.text)));
        // 四段守恒：成功+失败+等待 ≤ 共，且成功数只增不减（语义全程一致，无需区分中间态/终态）
        const parse = t => {
          if (!/^缩略图：成功 \d+/.test(t)) return null;
          const v = { ok: +( /成功 (\d+)/.exec(t)[1]), wait: 0, fail: 0, total: +( /· 共 (\d+)/.exec(t)[1]) };
          const w = /· 等待 (\d+)/.exec(t); if (w) v.wait = +w[1];
          const f = /· 失败 (\d+)/.exec(t); if (f) v.fail = +f[1];
          return v;
        };
        const arr = pillLog.map(p => parse(p.text)).filter(Boolean);
        const parsed = arr.map(a => [a.ok, a.wait, a.fail, a.total]);
        ok('成功+失败+等待 ≤ 共', parsed.every(a => a[0] + a[1] + a[2] <= a[3]));
        ok('成功数只增不减', arr.every((a, i) => i === 0 || a.ok >= arr[i - 1].ok));
        ok('共（分母）恒定', new Set(parsed.map(a => a[3])).size === 1);
        const done = pillLog.find(p => { const a = parse(p.text); return a && a.fail === 1 && a.total === 6; });
        ok('胶囊完成态 成功 5 · 失败 1 · 共 6（等待为 0 不显示）', !!done);
        ok('失败完成态为 partial 橙', pillLog.some(p => { const a = parse(p.text); return a && a.fail === 1 && a.total === 6 && /partial/.test(p.cls); }));
        ok('胶囊完成后淡出/移除', pillLog.some(p => p.op === '0') || !d.getElementById('sehua-progress'));
        // 终态（绿/橙）出现后不允许回退——分批派发时批间隙曾误判 settled>=total 导致一闪一闪
        const isFinal = p => /sehua-(done|partial)/.test(p.cls);
        const firstFinal = pillLog.findIndex(isFinal);
        ok('胶囊终态出现后不再回退（不闪绿/橙）', firstFinal === -1 || pillLog.slice(firstFinal).every(isFinal));
      }
    },
    'sehua-safeid': {
      src: SRC_SEHUA, wait: 4500,
      gm: [{ re: /forum-\d+-\d+\.html/, html: MOBILE_SAFEID }],
      assert: ({ ok, d, calls }) => {
        ok('两页各重试 1 次，共 4 次请求（实际 ' + calls.length + ' 次）', calls.length === 4);
        ok('全部是映射请求（第 1、2 页，不误发详情页请求）', calls.every(u => /forum-95-[12]\.html/.test(u)));
        ok('被拦不注入任何缩略图', d.querySelectorAll('.sehua-thumb').length === 0);
        ok('被拦不出现胶囊', !d.getElementById('sehua-progress'));
      }
    },
    'sehua-empty': {
      src: SRC_SEHUA, wait: 9000,
      gm: [
        { re: /forum-\d+-\d+\.html/, html: MOBILE_EMPTY },
        { re: /mod=viewthread&tid=(\d+)/, html: DETAIL_HTML }
      ],
      assert: ({ ok, d, calls }) => {
        ok('空页只请求 1 次映射（不当被拦重试）', calls.filter(u => /forum-95-1/.test(u)).length === 1);
        ok('GM 共 4 次（2 页映射 + 2 回捞：101/102；实际 ' + calls.length + '）', calls.length === 4);
        ok('101/102 都回捞到 2 张', [101, 102].every(t => d.querySelector('#normalthread_' + t + ' th').querySelectorAll('.sehua-thumb img').length === 2));
        ok('置顶帖 103 不回捞', !d.querySelector('#stickthread_103 .sehua-thumb'));
      }
    },
    'sehua-late-success': {
      src: SRC_SEHUA, wait: 14500, pillId: 'sehua-progress', watchPill: true,
      assert: ({ ok, pillLog }) => {
        const last = pillLog[pillLog.length - 1];
        // 超时是"等待"不是"失败"：超时段不该出现"张失败"
        ok('超时段不计失败（只有明确 error 才算失败）', !pillLog.some(p => /失败 [1-9]/.test(p.text)));
        // 超时到迟到之间（图仍在加载）胶囊不能进入终态、更不能淡出
        const firstWaitingAt = pillLog.findIndex(p => /等待 [1-9]/.test(p.text));
        const firstFinalAt = pillLog.findIndex(p => /sehua-(done|partial)/.test(p.cls));
        ok('超时后胶囊显示"等待"（不淡出）', firstWaitingAt >= 0);
        ok('终态只在迟到结果落地后出现', firstFinalAt === -1 || (firstWaitingAt >= 0 && firstFinalAt > firstWaitingAt));
        ok('迟到成功补结算（最终全成功）', !!last && /^缩略图：成功 2 · 共 2$/.test(last.text));
      }
    },
    // P0-2 回归：同伴图迟到落地时不能清掉黑洞图的兜底计时器，否则 undecided 永久泄漏、胶囊永不淡出。
    // 用"一张 11.2s 迟到成功 + 一张永不回调的黑洞图"构造同伴场景
    'sehua-blackhole-peer': {
      src: SRC_SEHUA, wait: 36000, pillId: 'sehua-progress', watchPill: true,
      assert: ({ ok, d, pillLog }) => {
        const parse = t => {
          if (!/^缩略图：成功 \d+/.test(t)) return null;
          const v = { ok: +(/成功 (\d+)/.exec(t)[1]), wait: 0, fail: 0, total: +(/· 共 (\d+)/.exec(t)[1]) };
          const w = /· 等待 (\d+)/.exec(t); if (w) v.wait = +w[1];
          const f = /· 失败 (\d+)/.exec(t); if (f) v.fail = +f[1];
          return v;
        };
        const arr = pillLog.map(p => parse(p.text)).filter(Boolean);
        // 10s 两张都超时 → 等待 2；11.2s 迟到成功落地 → 等待 1、成功 1
        ok('两张图超时后胶囊显示等待 2', arr.some(a => a.wait === 2 && a.total === 2));
        ok('同伴迟到落地后仍有 1 张等待', arr.some(a => a.wait === 1 && a.ok === 1 && a.total === 2));
        // 关键：没有"超时两次判失败"的兜底——黑洞图跨过 30s 仍显示等待 1，失败数始终为 0
        const last = arr[arr.length - 1];
        ok('黑洞图不被兜底判死（30s 后仍等待 1、失败 0）', !!last && last.wait === 1 && last.fail === 0);
        ok('胶囊不淡出（挂着等用户刷新介入）', !!d.getElementById('sehua-progress'));
        // 账目自洽：迟到成功只 settled++，没有 sweep 制造的越界
        ok('账目自洽（成功+失败+等待 = 共）', !!last && last.ok + last.fail + last.wait === last.total);
      }
    },
    // P1-1 回归：迟到成功之后 src 又被改成坏址（站点 lazyload/其他脚本重复赋值），error 不应导致二次结算。
    // 时机选在胶囊淡出前（迟到成功后 2.5 秒内）——修复前会 render 出"成功 2 · 失败 1 · 共 2"这种加法不成立的文案
    'sehua-late-then-error': {
      src: SRC_SEHUA, wait: 12500, pillId: 'sehua-progress', watchPill: true,
      assert: async ({ ok, d, sleep }) => {
        const parse = t => {
          if (!/^缩略图：成功 \d+/.test(t)) return null;
          const v = { ok: +(/成功 (\d+)/.exec(t)[1]), wait: 0, fail: 0, total: +(/· 共 (\d+)/.exec(t)[1]) };
          const w = /· 等待 (\d+)/.exec(t); if (w) v.wait = +w[1];
          const f = /· 失败 (\d+)/.exec(t); if (f) v.fail = +f[1];
          return v;
        };
        const pill = () => document.getElementById('sehua-progress');
        // 12.5s：慢图（11.2s）已迟到成功，胶囊还在（淡出要在 13.7s）
        const before = pill() && pill().textContent;
        ok('迟到成功后胶囊为全成功', !!before && /^缩略图：成功 2 · 共 2$/.test(before));
        // 把慢图的 src 改成坏址：load 已完成，这次会触发 error
        const imgs = [...d.querySelectorAll('#postlist img')];
        const slow = imgs[imgs.length - 1];
        slow.src = 'http://127.0.0.1:8765/nonexistent-404.gif';
        await sleep(1200);
        const after = pill() && pill().textContent;
        // 守卫生效：文案不变。守卫失效时 settled 越界，会显示"成功 2 · 失败 1 · 共 2"（加法不成立）
        ok('迟到成功后再来 error 不重复结算', !!after && after === before);
        const v = parse(after || '');
        ok('账目自洽（成功+失败+等待 = 共）', !!v && v.ok + v.fail + v.wait === v.total);
      }
    },
    // isPlaceholder 判据：只认坏特征，不按扩展名白名单误杀。
    // 三个帖子分别覆盖：query 里带扩展名、无扩展名的 CDN 路径、站内截断坏址
    'sehua-modern-url': {
      src: SRC_SEHUA, wait: 9000, pillId: 'sehua-progress',
      gm: [
        { re: /forum-\d+-\d+\.html/, html: MODERN_LIST },
        { re: /mod=viewthread&tid=(\d+)/, html: DETAIL_HTML }
      ],
      assert: ({ ok, d, calls }) => {
        const i201 = d.querySelector('#normalthread_201 .sehua-thumb img');
        const i202 = d.querySelector('#normalthread_202 .sehua-thumb img');
        ok('query 里带路径的地址直接注入（不再因"无扩展名"被误判）', !!i201 && /img\.gif\?url=/.test(i201.getAttribute('src') || ''));
        ok('无扩展名的 CDN 路径直接注入（不再误判）', !!i202 && /\/i\/8899/.test(i202.getAttribute('src') || ''));
        ok('站内截断坏址 data/attachment/h 仍判无效 → 走详情页回捞', calls.some(u => /tid=203/.test(u)));
        ok('截断坏址帖经回捞后也有缩略图', !!d.querySelector('#normalthread_203 .sehua-thumb img'));
      }
    },
    // 移动版详情页回捞：站点按 UA 返回触屏模板（无 .t_f/.pcb），正文图在 .plc 下的 .orange 里。
  // 这条路径是 11 次提交里唯一"罐装页测不出、真机才暴露"的 bug：旧选择器在移动版模板上命中 0 张，
  // 于是回捞返回 [] → 标记已查过 → 该帖永远没有缩略图（真机 fid=95 的 3805180 就是这样）
    'sehua-mobile-detail': {
      src: SRC_SEHUA, wait: 9000, pillId: 'sehua-progress',
      gm: [
        { re: /forum-\d+-\d+\.html/, html: MOBILE_CARD_LIST },
        { re: /tid=301/, html: MOBILE_DETAIL_HTML },
        { re: /tid=302/, html: MOBILE_DETAIL_NOIMG }
      ],
      assert: ({ ok, d, calls }) => {
        const i301 = d.querySelector('#normalthread_301 .sehua-thumb img');
        const i302 = d.querySelector('#normalthread_302 .sehua-thumb img');
        ok('两者都走了详情页回捞', calls.some(u => /tid=301/.test(u)) && calls.some(u => /tid=302/.test(u)));
        ok('移动版详情页（.plc/.orange）能抽到正文图', !!i301 && /m1|m2/.test(i301.getAttribute('src') || ''));
        ok('抽到的是正文图不是头像/图标', !!i301 && !/uc_server|static\/image/.test(i301.getAttribute('src') || ''));
        ok('正文确实无图的帖子不注入缩略图（头像不当图）', !i302);
      }
    },
    'sehua-detail': {
      src: SRC_SEHUA, wait: 4000, pillId: 'sehua-progress', watchPill: true,
      assert: ({ ok, d, pillLog }) => {
        const zoom = d.querySelector('#postlist img.zoom');
        const msg = d.querySelectorAll('#postlist .message img')[0];
        const icon = [...d.querySelectorAll('#postlist img')].find(i => (i.getAttribute('src') || '').indexOf('static/image') !== -1);
        const avatar = [...d.querySelectorAll('#postlist img')].find(i => (i.getAttribute('src') || '').indexOf('uc_server') !== -1);
        const empty = d.querySelectorAll('#postlist .message img')[1];
        ok('占位图换真址', (zoom.getAttribute('src') || '').indexOf('127.0.0.1') !== -1);
        ok('空 src 换真址', (msg.getAttribute('src') || '').indexOf('127.0.0.1') !== -1);
        ok('lazyloaded 标记', zoom.getAttribute('lazyloaded') === 'true' && msg.getAttribute('lazyloaded') === 'true');
        ok('站内图标不动', !!icon && icon.getAttribute('src').indexOf('static/image') !== -1);
        ok('头像不动', !!avatar && avatar.getAttribute('src').indexOf('uc_server') !== -1);
        ok('file 为空的 img 不动', empty.getAttribute('src') === 'none.gif');
        ok('无 .../null 假址', ![...d.querySelectorAll('#postlist img')].some(i => (i.getAttribute('src') || '').indexOf('/null') !== -1));
        ok('详情样式在页', [...d.querySelectorAll('style')].some(s => s.textContent.indexOf('#postlist') !== -1 && s.textContent.indexOf('loading.gif') !== -1));
        ok('胶囊完成 成功 2 · 共 2（无失败无等待时不显示）', pillLog.some(p => /^缩略图：成功 2 · 共 2$/.test(p.text)));
        ok('胶囊全成功为 done 绿', pillLog.some(p => /sehua-done/.test(p.cls)));
      }
    },
    'sehua-detail-preloaded': {
      src: SRC_SEHUA, wait: 4000, pillId: 'sehua-progress', watchPill: true,
      assert: ({ ok, d, pillLog }) => {
        const imgs = [...d.querySelectorAll('#postlist img.zoom')];
        ok('4 张内容图全部计入（2 占位 + 2 直出）', imgs.length === 4 && imgs.every(i => i.dataset.watched === '1'));
        ok('胶囊共 4（站点已直出的图也计数）', pillLog.some(p => /· 共 4/.test(p.text)));
        ok('直出图 src 未被脚本重设', imgs.slice(2).every(i => /\/img\.gif\?d[34]/.test(i.getAttribute('src') || '')));
      }
    },
    'sehua-search': {
      src: SRC_SEHUA, wait: 4000, pillId: 'sehua-progress', watchPill: true, clear: true,
      gm: [{ re: /mod=viewthread&tid=(\d+)/, html: DETAIL_HTML }],
      assert: async ({ ok, d, calls, pillLog, sleep }) => {
        ok('7 个过滤开关渲染（5 原有 + VR视频区/激情都市）', d.querySelectorAll('.sehua-forum-switch input').length === 7);
        ok('新板块开关存在', ['VR视频区', '激情都市'].every(n => [...d.querySelectorAll('.sehua-forum-switch input')].some(i => i.dataset.forum === n)));
        ok('默认隐藏 201/203/204/205', ['thread201', 'thread203', 'thread204', 'thread205'].every(id => d.getElementById(id).style.display === 'none'));
        ok('202 可见', d.getElementById('thread202').style.display !== 'none');
        ok('只给可见结果取图（1 次）', calls.length === 1 && /tid=202/.test(calls[0]));
        ok('202 注入 2 张缩略图', d.getElementById('thread202').querySelectorAll('.sehua-thumb img').length === 2);
        ok('胶囊完成 成功 2 · 共 2（无失败无等待时不显示）', pillLog.some(p => /^缩略图：成功 2 · 共 2$/.test(p.text)));
        ok('初访不写存储（仅切换时写）', localStorage.getItem('sehuaFilterState') === null);
        ok('检索页宽屏单列样式在页', [...d.querySelectorAll('style')].some(s => s.textContent.indexOf('#threadlist li.pbw') !== -1));
        // 动态切换：取消勾选 201 -> 可见并补跑取图
        const cb201 = [...d.querySelectorAll('.sehua-forum-switch input')].find(i => i.dataset.forum === '求片问答悬赏区');
        cb201.checked = false;
        cb201.dispatchEvent(new Event('change', { bubbles: true }));
        await sleep(1200);
        ok('取消勾选后 201 可见', d.getElementById('thread201').style.display !== 'none');
        ok('补跑一轮给 201 取图', calls.length === 2 && /tid=201/.test(calls[1]));
        ok('201 注入 2 张缩略图', d.getElementById('thread201').querySelectorAll('.sehua-thumb img').length === 2);
        let saved2 = null; try { saved2 = JSON.parse(localStorage.getItem('sehuaFilterState')); } catch (e) {}
        ok('切换后状态更新', !!saved2 && saved2['求片问答悬赏区'] === false);
      }
    },
    // 边界：筛选后正好 30 条（满一页）且原站还有下一页，不能被判成"已到底"卡死
    'sehua-pager-edge': {
      src: SRC_SEHUA, wait: 1500,
      gm: [{ re: /mod=viewthread&tid=(\d+)/, html: DETAIL_HTML }],
      assert: async ({ ok, d, sleep }) => {
        const state = () => d.querySelector('.sehua-pager-state').textContent;
        const next = [...d.querySelectorAll('.sehua-pager button')].find(b => b.textContent === '下一页');
        ok('刚好满 30 条且原站有下一页：下一页可点', !!next && !next.disabled);
        ok('本页 30 / 30 条', /本页 30 \/ 30 条/.test(state()));
        next.click();
        await sleep(300);
        ok('翻到第 2 页（先空着，等自动补齐）', /第 2 页/.test(state()) && /本页 0 \/ 30 条/.test(state()));
      }
    },
    'sehua-filter': {
      src: SRC_SEHUA, wait: 2500,
      gm: [
        { re: /forum-\d+-\d+\.html/, html: MOBILE_EMPTY },
        { re: /mod=viewthread&tid=(\d+)/, html: DETAIL_HTML }
      ],
      assert: ({ ok, calls }) => {
        ok('筛选参数透传 typeid', /typeid=3/.test(calls[0] || ''));
        ok('筛选参数透传 orderby', /orderby=lastpost/.test(calls[0] || ''));
      }
    },
    'sehua-busy': {
      src: SRC_SEHUA, wait: 900,
      preset: () => sessionStorage.setItem('sehuaBusyRetry', '2'),
      assert: ({ ok, d }) => {
        const tip = [...d.querySelectorAll('div')].find(x => x.textContent.indexOf('秒后重试') !== -1);
        ok('倒计时提示出现', !!tip);
        ok('计数接续为第 3/5 次', !!tip && /第 3\/5 次/.test(tip.textContent));
        ok('sessionStorage 计数 +1', sessionStorage.getItem('sehuaBusyRetry') === '3');
        ok('不进入检索页处理', d.querySelectorAll('.sehua-forum-switch').length === 0);
      }
    },
    'sehua-cooldown': {
      src: SRC_SEHUA, wait: 900,
      preset: () => sessionStorage.setItem('sehuaBusyRetry', '3'),
      assert: ({ ok, d }) => {
        const tip = [...d.querySelectorAll('div')].find(x => x.textContent.indexOf('秒后重试') !== -1);
        ok('冷却页按原站给的秒数倒计时（120 秒）', !!tip && /120 秒后重试/.test(tip.textContent));
        ok('计数接续为第 4/5 次', !!tip && /第 4\/5 次/.test(tip.textContent));
        ok('冷却期间停留原页，不立刻重刷', sessionStorage.getItem('sehuaBusyRetry') === '4');
      }
    },
    'sehua-crossclear': {
      src: SRC_SEHUA, wait: 1500,
      gm: [
        { re: /forum-\d+-\d+\.html/, html: MOBILE_EMPTY },
        { re: /mod=viewthread&tid=(\d+)/, html: DETAIL_HTML }
      ],
      preset: () => sessionStorage.setItem('sehuaBusyRetry', '3'),
      assert: ({ ok }) => {
        ok('非搜索页也清零繁忙计数', sessionStorage.getItem('sehuaBusyRetry') === null);
      }
    },
    // 导读页：一行一帖，没有 #threadlist，走的是"检索/导读共用层"
    // clear:true 必须有 —— 本场景断言"默认隐藏"，而 sehuas-search 场景结尾会把
    // 求片问答悬赏区 取消勾选并写进 localStorage（sehuaFilterState）。
    // 同源连跑时没有 clear 就会读到那份残留状态，开关渲染成未勾选、602 行显示出来，断言假红
    'sehua-guide': {
      src: SRC_SEHUA, wait: 2500, clear: true,
      gm: [
        { re: /tid=601/, html: DETAIL_HTML },
        { re: /tid=602/, html: '<html><body><div class="pcb"><div class="t_f"></div></div></body></html>' }
      ],
      assert: ({ ok, d }) => {
        const rowOf = tid => d.querySelector('a[href*="thread-' + tid + '"]').closest('tr');
        const extraOf = tid => rowOf(tid).nextElementSibling;
        ok('每行都配了缩略图行（4 行）', d.querySelectorAll('tr.sehua-guide-thumb').length === 4);
        ok('有图的帖子展开缩略图行（2 张）', extraOf(601).style.display !== 'none' && extraOf(601).querySelectorAll('.sehua-thumb img').length === 2);
        ok('无图的帖子保持收起', extraOf(602).style.display === 'none');
        ok('栏目过滤默认隐藏「求片问答悬赏区」', rowOf(602).style.display === 'none' && rowOf(601).style.display !== 'none');
        ok('新增板块默认隐藏「VR视频区」/「激情都市」', rowOf(603).style.display === 'none' && rowOf(604).style.display === 'none');
        ok('7 个过滤开关（5 原有 + 2 新增）', d.querySelectorAll('.sehua-forum-switch input').length === 7);
        ok('新板块默认勾选（老用户无存档时落到 true）', ['VR视频区', '激情都市'].every(n => {
          const cb = [...d.querySelectorAll('.sehua-forum-switch input')].find(i => i.dataset.forum === n);
          return !!cb && cb.checked;
        }));
        ok('只给可见帖子取图（601 一条）', d.querySelectorAll('.sehua-guide-thumb .sehua-thumb').length === 1);
        ok('过滤开关挂在「发新帖」右边', (() => {
          const bar = d.querySelector('.sehua-guide-toolbar');
          return !!bar && bar.firstElementChild.textContent.trim() === '发新帖' && !!bar.querySelector('.sehua-forum-switch');
        })());
        ok('原站分页条藏起来，换成本脚本的分页条', d.querySelector('.pg').style.display === 'none' && !!d.querySelector('.sehua-pager'));
        ok('分页条显示第 1 页', /第 1 页/.test(d.querySelector('.sehua-pager-state').textContent));
      }
    },
    // ================= 排行榜（misc.php?mod=ranklist）=================
    // 三种版式：首页两栏 ul.xl2 / 更多页 .tl 表格 / 版块排行（无 thread- 链接，必须零请求）
    'sehua-rank-home': {
      src: SRC_SEHUA, wait: 2500, clear: true, pillId: 'sehua-progress', watchPill: true,
      gm: [{ re: /mod=viewthread&tid=(\d+)/, html: DETAIL_HTML }],
      assert: ({ ok, d, calls }) => {
        const thumbs = [...d.querySelectorAll('.sehua-thumb')];
        ok('5 条都注入缩略图容器', thumbs.length === 5);
        ok('图挂在 li 里（不是另起一行）', thumbs.every(t => t.parentElement.tagName === 'LI'));
        ok('每条取到 2 张图', thumbs.every(t => t.querySelectorAll('img').length === 2));
        ok('GM 请求数 = 5（每条一帖）', calls.length === 5 && calls.every(u => /mod=viewthread&tid=\d+/.test(u)));
        // 宽屏：.ct2_a 改 flex，.mn 吃满剩余宽度（罐装页没有站点 CSS，只能比相对关系）
        const ct = d.querySelector('.ct2_a'), mn = d.querySelector('.ct2_a .mn'), ap = d.querySelector('.ct2_a .appl');
        ok('宽屏 CSS 生效（.ct2_a 是 flex）', getComputedStyle(ct).display === 'flex');
        ok('.mn 吃掉侧栏外的全部宽度', mn.getBoundingClientRect().width > ct.getBoundingClientRect().width * 0.7);
        ok('侧栏仍在左侧（与原站视觉一致）', ap.getBoundingClientRect().left < mn.getBoundingClientRect().left);
        // 两栏列表单列化：解除 .xl2 li 的 float:left/width:50%/height:1.5em/overflow:hidden
        // 宽度要跟 ul 的"内容宽"比：width:100% 是相对 content box，
        // 而 getBoundingClientRect().width 含 ul 默认的 padding-left:40px，直接比会差出 40px
        const li = d.querySelector('.xl2 li'), ul = d.querySelector('.xl2');
        const contentW = el => { const s = getComputedStyle(el); return el.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight); };
        ok('li 改单列（float:none 且宽度等于 ul 内容宽）', getComputedStyle(li).float === 'none'
          && Math.abs(li.getBoundingClientRect().width - contentW(ul)) < 2);
        ok('li 解除 1.5em 定高（否则缩略图被裁掉）', li.getBoundingClientRect().height > 60 && getComputedStyle(li).overflow === 'visible');
        ok('缩略图实际有渲染高度（未被裁掉）', (() => {
          const a = d.querySelector('.sehua-thumb a');
          return !!a && a.getBoundingClientRect().height > 30;
        })());
        ok('中间竖线背景已去掉', getComputedStyle(d.querySelector('.xl2')).backgroundImage === 'none');
      }
    },
    'sehua-rank-more': {
      src: SRC_SEHUA, wait: 9000, clear: true, pillId: 'sehua-progress', watchPill: true,
      gm: [{ re: /mod=viewthread&tid=(\d+)/, html: DETAIL_HTML }],
      assert: ({ ok, d, calls }) => {
        const rows = [...d.querySelectorAll('.mn .tl tr')];
        const body = rows.filter(t => !t.classList.contains('th'));
        const thumbs = [...d.querySelectorAll('.sehua-thumb')];
        ok('12 行都注入缩略图', thumbs.length === 12);
        ok('图挂在标题格 th 里', thumbs.every(t => t.parentElement.tagName === 'TH'));
        ok('GM 请求数 = 12', calls.length === 12);
        // 合并三列：版块/作者/回复并进标题格后删除
        ok('版块列 td.frm 已删除', d.querySelectorAll('.mn .tl td.frm').length === 0);
        ok('作者列 td.by 已删除', d.querySelectorAll('.mn .tl td.by').length === 0);
        ok('每行只剩 名次列 + 标题格（2 个单元格）', body.every(t => t.children.length === 2));
        ok('表头同步删到只剩 2 个单元格（否则 fixed 布局会错位）', d.querySelector('.mn .tl tr.th').children.length === 2);
        ok('名次列 td.icn 保留（正文 12 + 表头 1）', body.every(t => t.querySelector('td.icn'))
          && d.querySelectorAll('.mn .tl td.icn').length === 13);
        ok('版块/作者/日期/回复 已并进标题格', (() => {
          const m = d.querySelector('.mn .tl th .sehua-date');
          return !!m && m.querySelectorAll('a').length >= 3 && /回复\s*\d+/.test(m.textContent);
        })());
        ok('版块链接仍可点（href 保留）', (() => {
          const a = d.querySelector('.mn .tl th .sehua-date a[href*="forum-"]');
          return !!a && a.getAttribute('href').startsWith('forum-');
        })());
        ok('标题格宽度吃满整行（缩略图最大化）', (() => {
          const tr = body[0], th = tr.querySelector('th');
          const tw = tr.querySelector('.sehua-thumb');
          return th.getBoundingClientRect().width > tr.getBoundingClientRect().width * 0.9
            && !!tw && Math.abs(tw.getBoundingClientRect().width - th.getBoundingClientRect().width) < 20;
        })());
      }
    },
    'sehua-rank-forum': {
      src: SRC_SEHUA, wait: 1500, clear: true,
      assert: ({ ok, d, calls }) => {
        // 版块排行的 th 里只有 forum- 链接、取不到 tid：必须一个请求都不发
        ok('0 个缩略图（无 thread- 链接，自动跳过）', d.querySelectorAll('.sehua-thumb').length === 0);
        ok('0 次 GM 请求', calls.length === 0);
        ok('宽屏 CSS 仍然生效', getComputedStyle(d.querySelector('.ct2_a')).display === 'flex');
        ok('版块列未被误删（表头裸 tr 无 class="th"，不受删列逻辑影响）',
          d.querySelectorAll('.mn .tl td').length === 8 && d.querySelectorAll('.mn .tl th a[href*="forum-"]').length === 3);
      }
    },
    'sehua-double': {
      src: SRC_SEHUA, wait: 9000, injectTwice: true,
      gm: [
        { re: /forum-\d+-\d+\.html/, html: MOBILE_LIST },
        { re: /mod=viewthread&tid=(\d+)/, html: DETAIL_HTML }
      ],
      assert: ({ ok, d, calls }) => {
        const total = d.querySelectorAll('.sehua-thumb img').length;
        ok('哨兵占位', d.documentElement.getAttribute('data-sehua') === verOf(SRC_SEHUA));
        ok('双跑第二次被哨兵拦截', calls.length === 4);
        ok('GM 共 4 次（2 页映射 + 2 回捞，无重复请求；实际 ' + calls.length + '）', calls.length === 4 && calls.some(u => /tid=102/.test(u)) && calls.some(u => /tid=107/.test(u)));
        ok('双跑不重复注入（仍 6 张）', total === 6);
        ok('双跑 td 仍为 0', d.querySelectorAll('#threadlisttableid tbody[id^=normalthread_] td, #threadlisttableid tbody[id^=stickthread_] td').length === 0);
        ok('双跑日期不重复', d.querySelectorAll('.sehua-date').length === 6);
      }
    },
    't2048-late-src': {
      src: SRC_T2048, wait: 2500, pillId: 'thumb-progress', watchPill: true,
      assert: async ({ ok, d, sleep, pillLog }) => {
        const imgs = [...d.querySelectorAll('#postlist img')].slice(0, 5);
        ok('初始 5 张占位图换址', imgs.every(i => (i.getAttribute('src') || '').indexOf('127.0.0.1') !== -1));
        ok('胶囊完成 成功 5 · 共 5（无失败无等待时不显示）', pillLog.some(p => /^缩略图：成功 5 · 共 5$/.test(p.text)));
        // 模拟站点 jQuery lazyload 的滚动换入动作：设同值 src + removeAttr data-original
        imgs.forEach(i => { const s = i.getAttribute('src'); i.setAttribute('src', s); i.removeAttribute('data-original'); });
        await sleep(500);
        ok('同值 src 不触发重复 watch（watched 仍 5）', d.querySelectorAll('[data-watched]').length === 5);
        ok('src 保持真址不变', imgs.every(i => (i.getAttribute('src') || '').indexOf('127.0.0.1') !== -1));
        ok('站点移除 data-original 后无影响', imgs.every(i => !i.getAttribute('data-original')));
        ok('同值写入不产生失败/等待', pillLog.every(p => !/失败|等待/.test(p.text)));
      }
    },
    't2048-ajax': {
      src: SRC_T2048, wait: 2500,
      assert: async ({ ok, d, sleep }) => {
        // 初始：lazy 图 eager 化 + 占位图换址（thread.php 罐装页）
        const first = d.querySelectorAll('#threadlist img');
        const baseWatched = d.querySelectorAll('[data-watched]').length;
        ok('初始 lazy 改 eager', first[0].getAttribute('loading') === 'eager');
        ok('初始占位图换址', (first[1].getAttribute('src') || '').indexOf('127.0.0.1') !== -1);
        // 模拟站点 AJAX 插入新帖子行（含 data-original 占位图）
        const li = d.createElement('li');
        li.innerHTML = '<a href="/read.php?tid=9"><img src="thumb-ing.gif" data-original="http://127.0.0.1:8765/img.gif"></a>';
        d.getElementById('threadlist').appendChild(li);
        await sleep(500);
        const fresh = li.querySelector('img');
        ok('AJAX 新图被 childList 监听捕获并换址', (fresh.getAttribute('src') || '').indexOf('127.0.0.1') !== -1);
        ok('AJAX 新图改 eager', fresh.getAttribute('loading') === 'eager');
        ok('AJAX 新图计入胶囊', d.querySelectorAll('[data-watched]').length === baseWatched + 1);
      }
    },
    'sehua-home': {
      src: SRC_SEHUA, wait: 600, clear: true,
      assert: async ({ ok, d, sleep }) => {
        const sw = d.getElementById('sehua-queue-switch');
        ok('开关渲染在"新帖瀑布流"导航项右边', !!sw && sw.previousElementSibling && sw.previousElementSibling.id === 'mn_portal');
        const cb = sw && sw.querySelector('input');
        ok('默认勾选', !!cb && cb.checked);
        const label = sw.querySelector('label');
        ok('开关带"队列模式"文字', !!label && /队列模式/.test(label.textContent));
        ok('不使用会被站点 #nv span 规则隐藏的 span', !sw.querySelector('span'));
        ok('开关文字实际可见（渲染宽度>30px）', label.getBoundingClientRect().width > 30);
        ok('开关字体与导航项一致（白色/加粗/14px）', (() => { const s = getComputedStyle(label); return s.color === 'rgb(255, 255, 255)' && s.fontWeight === '700' && s.fontSize === '14px'; })());
        cb.click();
        await sleep(100);
        ok('取消勾选写 localStorage(0)', localStorage.getItem('sehuaQueueMode') === '0' && !cb.checked);
        cb.click();
        await sleep(100);
        ok('重新勾选写 localStorage(1)', localStorage.getItem('sehuaQueueMode') === '1' && cb.checked);
      }
    },
    'sehua-queue-off': {
      src: SRC_SEHUA, wait: 900, clear: true, preInsert: true,
      preset: () => localStorage.setItem('sehuaQueueMode', '0'),
      gm: [
        { re: /forum-\d+-\d+\.html/, html: MOBILE_LIST },
        { re: /mod=viewthread&tid=(\d+)/, html: DETAIL_HTML }
      ],
      assert: ({ ok, d }) => {
        const imgs = [...d.querySelectorAll('.sehua-thumb img')];
        ok('关闭队列：开关不勾', !d.getElementById('sehua-queue-switch').querySelector('input').checked);
        ok('关闭队列：所有图立即设 src（旧的一次性加载）', imgs.length >= 10 && imgs.every(i => i.getAttribute('src')));
      }
    },
    'sehua-no-nav': {
      src: SRC_SEHUA, wait: 1000, clear: true, preInsert: true, preRemoveNav: true,
      preset: () => localStorage.setItem('sehuaQueueMode', '0'),
      gm: [
        { re: /forum-\d+-\d+\.html/, html: MOBILE_LIST },
        { re: /mod=viewthread&tid=(\d+)/, html: DETAIL_HTML }
      ],
      assert: ({ ok, d }) => {
        ok('无导航项：开关不渲染', !d.getElementById('sehua-queue-switch'));
        ok('无导航项也同步 localStorage：关闭队列生效（所有图立即有 src）', (() => { const imgs = [...d.querySelectorAll('.sehua-thumb img')]; return imgs.length >= 10 && imgs.every(i => i.getAttribute('src')); })());
      }
    },
    'sehua-hang': {
      src: SRC_SEHUA, wait: 22000,
      gm: [{ re: /forum-\d+-\d+\.html/, hang: true }],
      assert: ({ ok, d, calls }) => {
        ok('请求挂起时不重复发请求（超时由脚本管理器的 timeout 兜底）', calls.filter(u => /forum-95-1/.test(u)).length === 1);
        ok('挂起期间不注入半成品、不出现胶囊', d.querySelectorAll('.sehua-thumb').length === 0 && !d.getElementById('sehua-progress'));
      }
    },
    'sehua-layout': {
      src: SRC_SEHUA, wait: 9000, preInsert: true, pillId: 'sehua-progress', watchPill: true,
      gm: [
        { re: /forum-\d+-\d+\.html/, html: LAYOUT_LIST },
        { re: /mod=viewthread&tid=(\d+)/, html: DETAIL_HTML }
      ],
      assert: ({ ok, d, pillLog }) => {
        const w105 = d.querySelector('#normalthread_105 .sehua-thumb');
        const w106 = d.querySelector('#normalthread_106 .sehua-thumb');
        const imgs105 = [...w105.querySelectorAll('img')];
        const imgs106 = [...w106.querySelectorAll('img')];
        const wrapW = w105.getBoundingClientRect().width;
        const a105 = imgs105[0].closest('a');
        const aS = getComputedStyle(a105);
        ok('105 六张图每张约 1/5 宽（每行最多 5 张）', Math.abs(a105.getBoundingClientRect().width / wrapW - 1 / 5) < 0.04);
        ok('105 第六张换到第二行', imgs105.length === 6 && imgs105[5].getBoundingClientRect().top > imgs105[0].getBoundingClientRect().top + 5);
        ok('106 两张图各半行', Math.abs(imgs106[0].closest('a').getBoundingClientRect().width / w106.getBoundingClientRect().width - 0.5) < 0.06);
        // 按方向选框：横图/方图 4:3（cover 横向居中裁切），竖图 3:4（裁上下）
        const aLand = imgs105[0].closest('a');   // wide.svg 160x90
        const aPort = imgs105[1].closest('a');   // tall.svg 90x160
        ok('横图框 4:3（默认框，加载前后不跳）', Math.abs(ratioOf(aLand) - 0.75) < 0.05 && !aLand.classList.contains('sehua-port'));
        ok('横图 img 用 cover 填满框（裁左右）', getComputedStyle(imgs105[0]).objectFit === 'cover' && getComputedStyle(imgs105[0]).objectPosition.indexOf('50%') === 0);
        ok('竖图加载后切 3:4 竖框（裁上下）', Math.abs(ratioOf(aPort) - 4 / 3) < 0.08 && aPort.classList.contains('sehua-port'));
        ok('竖图同样 cover 居中裁切（不拉伸）', getComputedStyle(imgs105[1]).objectFit === 'cover');
        ok('img 保留 data-original', imgs105.every(i => /\.svg/.test(i.getAttribute('data-original') || '')));
        ok('img 带 lazyloaded 标记（防站点 lazyload 绕过池）', imgs105.every(i => i.getAttribute('lazyloaded') === 'true'));
        ok('img 保留 class="lazy imagelist"', imgs105.every(i => /lazy/.test(i.className) && /imagelist/.test(i.className)));
        ok('角标显示该帖总数 22', (() => { const n = w105.querySelector('.sehua-num'); return !!n && n.textContent === '22'; })());
        ok('106 无总数不显示角标', !w106.querySelector('.sehua-num'));
        // 分母恒定（结构建好时一次定型，不随池调度逐张涨）；终态出现后不回退
        const totals = [...new Set(pillLog.map(p => { const m = /· 共 (\d+)/.exec(p.text); return m ? m[1] : null; }).filter(Boolean))];
        ok('胶囊分母恒定（不追击）', totals.length === 1 && totals[0] === '8');
        const isFinal = p => /sehua-(done|partial)/.test(p.cls);
        const firstFinal = pillLog.findIndex(isFinal);
        ok('胶囊终态出现后不再回退（不闪绿）', firstFinal === -1 || pillLog.slice(firstFinal).every(isFinal));
      }
    },
    'sehua-throttle': {
      src: SRC_SEHUA, wait: 700, clear: true, preInsert: true,
      gm: [
        { re: /forum-\d+-\d+\.html/, html: MOBILE_LIST },
        { re: /mod=viewthread&tid=(\d+)/, html: DETAIL_HTML }
      ],
      assert: ({ ok, d }) => {
        const imgs = [...d.querySelectorAll('.sehua-thumb img')];
        const started = imgs.filter(i => i.getAttribute('src'));
        const notStarted = imgs.filter(i => !i.getAttribute('src'));
        ok('限速生效：700ms 时仍有图未设 src（令牌桶节奏）', imgs.length >= 10 && imgs.length - started.length > 0);
        ok('加载前默认框为 4:3 横框（横图不跳）', notStarted.length > 0 && notStarted.every(i => { const a = i.closest('a'); return a && Math.abs(ratioOf(a) - 0.75) < 0.05; }));
        ok('首屏突发额度生效（至少 6 张已开始加载）', started.length >= 6);
      }
    },
    't2048-switch': {
      src: SRC_T2048, wait: 600, clear: true,
      assert: async ({ ok, d, sleep }) => {
        const sw = d.getElementById('t2048-queue-switch');
        ok('开关渲染在"搜索"导航项右边', !!sw && sw.previousElementSibling && /搜索/.test(sw.previousElementSibling.textContent));
        const cb = sw && sw.querySelector('input');
        ok('默认勾选', !!cb && cb.checked);
        ok('开关带"队列模式"文字且可见', !!sw && /队列模式/.test(sw.textContent) && sw.querySelector('label').getBoundingClientRect().width > 30);
        ok('开关字体与导航一致（白色/加粗/14px）', (() => { const s = getComputedStyle(sw.querySelector('label')); return s.color === 'rgb(255, 255, 255)' && s.fontWeight === '700' && s.fontSize === '14px'; })());
        cb.click();
        await sleep(100);
        ok('取消勾选写 localStorage(0)', localStorage.getItem('t2048QueueMode') === '0' && !cb.checked);
        cb.click();
        await sleep(100);
        ok('重新勾选写 localStorage(1)', localStorage.getItem('t2048QueueMode') === '1');
      }
    },
    't2048-queue-off': {
      src: SRC_T2048, wait: 900, clear: true,
      preset: () => localStorage.setItem('t2048QueueMode', '0'),
      assert: ({ ok, d }) => {
        const imgs = [...d.querySelectorAll('#threadlist img')].filter(i => !i.closest('picture'));
        const started = imgs.filter(i => /IMG|127\.0\.0\.1/.test(i.getAttribute('src') || ''));
        ok('关闭队列：开关不勾', !d.getElementById('t2048-queue-switch').querySelector('input').checked);
        ok('关闭队列：图片立即设 src（旧行为）', started.length >= 2);
      }
    },
    // ================= 2048 end =================
    't2048-batch-refresh': {
      src: SRC_T2048, wait: 14000, pillId: 'thumb-progress', watchPill: true,
      assert: async ({ ok, d, sleep }) => {
        // 14s 时：慢图 10s 超时记未决 → 13.2s 迟到落地 → 已进入终态并开始淡出计时
        const pill = d.getElementById('thumb-progress');
        ok('迟到落地后无陈旧失败', !pill || !/失败 [1-9]/.test(pill.textContent));
        // 再来一张新图：observer 捕获 → add() → 此时不得显示上一批的陈旧失败
        const li = d.createElement('div');
        li.innerHTML = '<img src="thumb-ing.gif" data-original="http://127.0.0.1:8765/img.gif?nb">';
        d.getElementById('postlist').appendChild(li);
        await sleep(1500);
        const pill2 = d.getElementById('thumb-progress');
        ok('新图触发重建的胶囊', !!pill2);
        ok('重建胶囊不显示陈旧失败（超时从未计为失败）', !!pill2 && !/失败 [1-9]/.test(pill2.textContent));
      }
    },
    't2048-late-success': {
      src: SRC_T2048, wait: 14500, pillId: 'thumb-progress', watchPill: true,
      assert: ({ ok, pillLog }) => {
        const last = pillLog[pillLog.length - 1];
        ok('迟到成功补结算（最终全成功）', !!last && /^缩略图：成功 2 · 共 2$/.test(last.text));
        ok('超时态确实出现过（证明场景有效）', pillLog.some(p => /等待 [1-9]/.test(p.text)));
      }
    },
    't2048-list': {
      src: SRC_T2048, wait: 3000, pillId: 'thumb-progress', watchPill: true, setterTest: true,
      assert: ({ ok, d, pillLog, srcLog }) => {
        ok('广告 4 类全清', !d.querySelector('.nav-container') && !d.querySelector('.recs-wrapper') && !d.querySelector('.movie-banner') && !d.querySelector('.reward-card'));
        ok('.r_two 隐藏样式在页', [...d.querySelectorAll('style')].some(s => s.textContent.indexOf('.r_two') !== -1));
        const imgs = d.querySelectorAll('#threadlist img');
        const lazy = imgs[0], ph = imgs[1], pic = imgs[2], dataImg = imgs[3];
        ok('原生 lazy 改 eager 且不动 src', lazy.getAttribute('loading') === 'eager' && (lazy.getAttribute('src') || '').indexOf('127.0.0.1') !== -1);
        ok('占位图换 data-original 真址', (ph.getAttribute('src') || '').indexOf('127.0.0.1') !== -1 && ph.getAttribute('loading') === 'eager');
        ok('picture 内图不碰', (pic.getAttribute('src') || '').indexOf('thumb-ing') !== -1);
        ok('data: 真址跳过不换址', (dataImg.getAttribute('src') || '').indexOf('thumb-ing') !== -1);
        ok('列表页锚点补 target=_blank', d.querySelector('#threadlist a').target === '_blank');
        ok('eager 先于 src 赋值', srcLog.every(e => e[0] === 'eager'));
        ok('胶囊完成 成功 2 · 共 2（无失败无等待时不显示）', pillLog.some(p => /^缩略图：成功 2 · 共 2$/.test(p.text)));
        ok('哨兵已占位', d.documentElement.getAttribute('data-t2048') === verOf(SRC_T2048));
        const styleCount = [...d.querySelectorAll('style')].filter(s => s.textContent.indexOf('thumb-progress') !== -1).length;
        ok('双跑只注入一份样式', styleCount === 1);
      }
    },
    't2048-read': {
      src: SRC_T2048, wait: 3000, pillId: 'thumb-progress', watchPill: true, observerTest: true,
      assert: async ({ ok, d, pillLog, sleep }) => {
        // 先等胶囊淡出节点移除（它自身也是 DOM 变动，会连带触发一次 sweep），避开时序撞车
        await sleep(1600);
        const imgs = d.querySelectorAll('#postlist img');
        const placeholders = [...imgs].slice(0, 5);
        ok('5 张占位图全部换址', placeholders.every(i => (i.getAttribute('src') || '').indexOf('127.0.0.1') !== -1));
        ok('换址后均为 eager', placeholders.every(i => i.getAttribute('loading') === 'eager'));
        ok('站内图标不动', (imgs[5].getAttribute('src') || '').indexOf('icon.example.invalid') !== -1);
        ok('data: 图不动', (imgs[6].getAttribute('src') || '').indexOf('data:') === 0 && imgs[6].getAttribute('loading') !== 'eager');
        ok('胶囊完成 成功 5 · 共 5（无失败无等待时不显示）', pillLog.some(p => /^缩略图：成功 5 · 共 5$/.test(p.text)));
        // 观察者：新插入的图
        const li = d.createElement('li');
        li.innerHTML = '<img src="thumb-ing.gif" data-original="' + IMG + '">';
        d.getElementById('postlist').appendChild(li);
        await sleep(400);
        ok('观察者处理新插入图', (li.querySelector('img').getAttribute('src') || '').indexOf('127.0.0.1') !== -1);
        // 注：不测"站点把 src 改回占位"——真实站点不做（jQuery lazyload 只设同值 src），
        // 且其换入时会 removeAttr data-original，sweep 选择器此后匹配不到该图，
        // "src 自愈"在真实链路里本就不成立，详见审核结论
        // 新插入广告块（内含图）
        const ad = d.createElement('div');
        ad.className = 'recs-wrapper';
        ad.innerHTML = '<img src="thumb-ing.gif" data-original="' + IMG + '">';
        d.body.appendChild(ad);
        await sleep(400);
        ok('先清广告再扫图', !d.querySelector('.recs-wrapper') && !ad.isConnected);
      }
    },

    // ================= u9a9 =================
    'u9-list': {
      src: SRC_U9, wait: 3500,
      gm: [
        { re: /\/view\/ok\/4/, html: U9_OK },
        { re: /\/view\/many/, html: U9_MANY },
        { re: /\/view\/one/, html: U9_ONE },
        { re: /\/view\/none/, html: U9_NONE },
        { re: /\/view\/fail/, status: 500 }
      ],
      assert: ({ ok, d }) => {
        const byTitle = {};
        d.querySelectorAll('.u9-thumb-row').forEach(r => {
          const a = r.previousElementSibling && r.previousElementSibling.querySelector('a[href^="/view/"]');
          if (a) byTitle[a.textContent] = r;
        });
        const ok4 = byTitle['四张图（含竖图）'];
        const many = byTitle['七张图'];
        const one = byTitle['一张图'];
        ok('4 张图全部注入', !!ok4 && ok4.querySelectorAll('.u9-thumb img').length === 4);
        ok('4 张图角标显示总数 4', !!ok4 && ok4.querySelector('.u9-badge').textContent === '4');
        ok('7 张图只搬 5 张，角标 +2', !!many && many.querySelectorAll('.u9-thumb img').length === 5 && many.querySelector('.u9-badge').textContent === '+2');
        ok('1 张图占半行（--u9-w=50%）', !!one && one.querySelector('.u9-thumbs').style.getPropertyValue('--u9-w') === '50%');
        ok('1 张图角标显示总数 1', !!one && one.querySelector('.u9-badge').textContent === '1');
        ok('竖图加载后切 3:4 竖框', !!ok4 && !!ok4.querySelector('.u9-port'));
        ok('详情页没图时不留下空行', !byTitle['没图']);
        ok('请求失败时留下失败提示', !!byTitle['请求失败'] && /预览图加载失败/.test(byTitle['请求失败'].textContent));
        ok('列表页铺满视口', d.body.classList.contains('u9-wide'));
        // 去广告
        ok('地址告示保留（无 adclick）', d.querySelectorAll('.alert').length === 1 && /永久域名/.test(d.querySelector('.alert').textContent));
        ok('「推薦AI短劇」告示删除', ![...d.querySelectorAll('.alert')].some(e => /推薦AI短劇/.test(e.textContent)));
        ok('导航推广位删除，删空的 ul 一并清掉', !d.querySelector('li.adclick') && d.querySelectorAll('ul.navbar-nav').length === 1);
        ok('页首/页尾横幅删除', !d.querySelector('.row.ad'));
        ok('侧栏文字广告连 .panel 一起删', !d.querySelector('.panel-body.ad-m-text') && !d.querySelector('.panel'));
        ok('JuicyAds 广告位删除', !d.querySelector('ins[data-width]'));
        ok('jads.js 脚本删除', !d.querySelector('script[src*="jads.co"]'));
      }
    },
    'u9-throttle': {
      src: SRC_U9, wait: 250,
      gm: [
        { re: /\/view\/ok\/4/, html: U9_OK },
        { re: /\/view\/many/, html: U9_MANY },
        { re: /\/view\/one/, html: U9_ONE }
      ],
      assert: ({ ok, d }) => {
        const imgs = [...d.querySelectorAll('.u9-thumb img')];
        const started = imgs.filter(i => i.getAttribute('src'));
        ok('限速生效：700ms 时仍有图未设 src', imgs.length > 10 && started.length < imgs.length);
        ok('首屏突发 10 张', started.length >= 10);
      }
    },
    'u9-guard': {
      src: SRC_U9, wait: 600,
      assert: ({ ok, d }) => {
        ok('与正文图同处一个 .row 的 JuicyAds 只删 ins', !d.querySelector('ins') && !!d.querySelector('.img-container'));
        ok('纯广告 .row 整块删除', d.querySelectorAll('.row').length === 1);
      }
    },
    'u9-double': {
      src: SRC_U9, wait: 2500, injectTwice: true,
      gm: [
        { re: /\/view\/ok\/4/, html: U9_OK },
        { re: /\/view\/many/, html: U9_MANY },
        { re: /\/view\/one/, html: U9_ONE },
        { re: /\/view\/none/, html: U9_NONE },
        { re: /\/view\/fail/, status: 500 }
      ],
      assert: ({ ok, d }) => {
        ok('哨兵占位', d.documentElement.getAttribute('data-u9a9') === verOf(SRC_U9));
        ok('双跑不重复插行（6 条里空图那行已回收，剩 5 行）', d.querySelectorAll('.u9-thumb-row').length === 5);
      }
    },

    // ================= 探花 =================
    'tanhua-list': {
      src: SRC_TANHUA, wait: 2500,
      // 详情页图片地址写死 https://{domain_image}，本地测服是 http，注入前把本机地址降级
      imgSrcRewrite: s => s.replace('https://127.0.0.1:8765/', 'http://127.0.0.1:8765/'),
      gm: [
        { re: /e=aaa/, html: TH_AAA },
        { re: /e=bbb/, html: TH_BBB },
        { re: /e=ccc/, html: TH_CCC },
        { re: /e=ddd/, status: 500 }
      ],
      assert: async ({ ok, d, sleep }) => {
        const lis = [...d.querySelectorAll('ul.list > li')];
        ok('列表 4 条都在', lis.length === 4);
        const badge1 = lis[0].querySelector('.tht-badge');
        const badge2 = lis[1].querySelector('.tht-badge');
        ok('1080p 徽章为绿色', !!badge1 && badge1.textContent === '1920x1080' && getComputedStyle(badge1).backgroundColor === 'rgb(76, 175, 80)');
        ok('非高清徽章为灰色', !!badge2 && badge2.textContent === '720x480' && getComputedStyle(badge2).backgroundColor === 'rgb(158, 158, 158)');
        ok('每条都有「复制磁力」按钮', lis[0].querySelectorAll('.tht-copy').length === 1 && lis[1].querySelectorAll('.tht-copy').length === 1);
        const p1 = lis[0].querySelector('.tht-preview img');
        const p2 = lis[1].querySelector('.tht-preview img');
        ok('预览图地址取桌面分支 t4.jpg', !!p1 && /\/capture\/111\/t4\.jpg$/.test(p1.getAttribute('src')));
        ok('预览图无 referrer', !!p1 && p1.referrerPolicy === 'no-referrer');
        ok('横图不限高', !!p1 && !p1.classList.contains('tht-portrait'));
        await sleep(300);
        ok('竖图加载后加限高类', !!p2 && p2.classList.contains('tht-portrait'));
        ok('第三条没图时提示「无预览图」', /无预览图/.test(lis[2].textContent) && !lis[2].querySelector('.tht-preview'));
        ok('请求失败时提示「加载失败」', /加载失败/.test(lis[3].textContent));
        ok('失败提示是红色（内联色要盖过 .tht-empty 的 !important）', (() => {
          const s = lis[3].querySelector('.tht-empty');
          return !!s && getComputedStyle(s).color === 'rgb(255, 107, 107)';
        })());
        ok('广告位与页脚链接农场清除', !d.querySelector('#hf-container') && !d.querySelector('#dp-container') && !d.querySelector('#colophon'));
        ok('列表容器 #content 保留', !!d.querySelector('#content') && d.querySelectorAll('#content ul.list li').length === 4);
        // 剪贴板 API 被拒时应退回 textarea + execCommand，而不是直接报失败
        const btn = lis[0].querySelector('.tht-copy');
        const realClipboard = navigator.clipboard;
        const realExec = document.execCommand;
        Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => Promise.reject(new Error('denied')) } });
        document.execCommand = () => true;
        btn.click();
        await sleep(120);
        ok('剪贴板被拒时退回 execCommand 并复制成功', btn.textContent === '已复制');
        document.execCommand = realExec;
        Object.defineProperty(navigator, 'clipboard', { configurable: true, value: realClipboard });
        await sleep(1300);   // 等按钮文案复位
        btn.click();
        await sleep(150);
        ok('普通点击有反馈（已复制/复制失败）', /已复制|复制失败/.test(btn.textContent));
      }
    },
    'tanhua-detail': {
      src: SRC_TANHUA, wait: 800,
      assert: ({ ok, d }) => {
        ok('详情页广告图墙清除', !d.querySelector('#icon-wrapper'));
        ok('正文容器保留', !!d.querySelector('#content'));
        ok('详情页不注入列表样式', ![...d.querySelectorAll('style')].some(s => s.textContent.indexOf('.tht-preview') !== -1));
      }
    },

    // ================= sis001 =================
    'sis-list': {
      src: SRC_SIS, wait: 2500, injectTwice: true,
      assert: ({ ok, d }) => {
        const row201 = d.querySelector('#normalthread_201 tr');
        const thumb = row201 && row201.nextElementSibling;
        ok('普通帖注入缩略图行（紧跟原行）', !!thumb && thumb.classList.contains('thumb-row') && thumb.getAttribute('data-tid') === '201');
        ok('每帖最多 3 张，第 3 张带 +1 角标', !!thumb && thumb.querySelectorAll('td > div > div').length === 3 && /\+1/.test(thumb.textContent));
        ok('缩略图 colspan 跟随原行列数', !!thumb && thumb.querySelector('td').colSpan === row201.children.length);
        ok('无图帖不插行', !d.querySelector('#normalthread_202 + .thumb-row') && !d.querySelector('tr[data-tid="202"]'));
        ok('分类行不取图', !d.querySelector('tr[data-tid="203"]'));
        ok('固定主題不取图', !d.querySelector('tr[data-tid="301"]'));
        ok('详情页 500 时静默跳过', !d.querySelector('tr[data-tid="205"]'));
        ok('双跑不重复插行（哨兵生效）', d.querySelectorAll('tr.thumb-row').length === 1 && d.documentElement.getAttribute('data-sis001') === verOf(SRC_SIS));
      }
    }
  };

  const sc = SC[name];
  if (!sc) return ['FAIL | 未知场景 ' + name];
  if (sc.clear) { localStorage.clear(); sessionStorage.clear(); }
  if (sc.preset) sc.preset();
  // 注入前往表格追加两行帖子，让缩略图任务数超过一批（DISPATCH_BATCH=3），分批才可观测
  if (sc.preInsert) {
    const table = document.getElementById('threadlisttableid');
    [105, 106].forEach(t => {
      const tb = document.createElement('tbody');
      tb.id = 'normalthread_' + t;
      tb.innerHTML = '<tr><th><a href="#">帖子' + t + '</a></th><td class="by"><em class="xg1">2026-10-16</em></td><td>a</td><td>1</td></tr></tr>';
      table.appendChild(tb);
    });
  }
  // 注入前移除"新帖瀑布流"导航项：验证没有导航项的页面也同步 localStorage 开关状态
  if (sc.preRemoveNav) {
    const li = document.getElementById('mn_portal');
    if (li) li.remove();
  }
  const calls = [];
  if (sc.gm) {
    // 只给 GM.xmlHttpRequest，不给旧的 GM_xmlhttpRequest：
    // 脚本若还残留旧写法会直接掉进 fetch 兜底而失败，迁移不彻底能当场暴露
    const stub = o => {
      calls.push(o.url);
      let hit = null, m = null;
      for (const h of sc.gm) {
        m = o.url.match(h.re);
        if (m) { hit = h; break; }
      }
      if (hit && hit.hang) return;   // 永不回调：模拟 TM 请求"连接后挂起"
      setTimeout(() => {
        if (!hit) { o.onerror(); return; }
        if (hit.status) { o.onload({ status: hit.status, responseText: '' }); return; }
        o.onload({ status: 200, responseText: typeof hit.html === 'function' ? hit.html(m) : hit.html });
      }, 0);
    };
    window.GM = { xmlHttpRequest: stub };
    delete window.GM_xmlhttpRequest;
  }
  let srcLog = [];
  let restoreSrc = null;
  if (sc.setterTest || sc.imgSrcRewrite) {
    const proto = HTMLImageElement.prototype;
    const desc = Object.getOwnPropertyDescriptor(proto, 'src');
    srcLog = [];
    Object.defineProperty(proto, 'src', {
      configurable: true,
      get() { return desc.get.call(this); },
      set(v) {
        if (sc.setterTest) srcLog.push([this.getAttribute('loading'), v]);
        desc.set.call(this, sc.imgSrcRewrite ? sc.imgSrcRewrite(String(v)) : v);
      }
    });
    restoreSrc = () => Object.defineProperty(proto, 'src', desc);
  }
  let injectError = null;
  const inject = () => { try { new Function(sc.src)(); } catch (e) { injectError = e; } };
  inject();
  if (sc.injectTwice) inject();
  ok('注入无异常', !injectError);
  if (injectError) R.push('FAIL | 注入异常: ' + injectError.message);
  const pillLog = [];
  const t0 = Date.now();
  while (Date.now() - t0 < sc.wait) {
    if (sc.watchPill && sc.pillId) {
      const el = document.getElementById(sc.pillId);
      if (el) pillLog.push({ t: Date.now() - t0, text: el.textContent, cls: el.className, op: el.style.opacity });
    }
    await sleep(60);
  }
  if (restoreSrc) restoreSrc();
  try {
    await sc.assert({ ok, d: document, calls, pillLog, srcLog, sleep });
  } catch (e) {
    // 单条断言抛错不该让整场结果丢掉，记下来继续
    R.push('FAIL | 断言抛错: ' + ((e && e.message) || e));
  }
  return R;
};
