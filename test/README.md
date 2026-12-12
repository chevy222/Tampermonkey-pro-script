# 测试

隔离测试：罐装页面 + 假图床，验证五个脚本的 DOM 注入、布局、计数、节流与异常分支。
**不碰真实站点**，全部在本地 8765 端口跑。

## 跑起来

```bash
python test/server.py
```

服务器实时读取仓库根目录的五个 `.js`（改脚本后刷新页面即可，不用重启；改 `server.py` 必须重启）。
页面里的脚本源码由 `/sehua.js`、`/t2048.js`、`/u9.js`、`/tanhua.js`、`/sis.js` 提供。

## 页面

| 路径 | 对应真实页面 |
|---|---|
| `/forum-95-1.html` | 色花堂列表页（SEO 静态 URL） |
| `/forum-95-1.html?typeid=3&orderby=lastpost` | 色花堂列表页（筛选参数透传） |
| `/forum-96-1.html` | 色花堂列表页（图址判据专用：query 带路径 / 无扩展名 CDN / 截断坏址） |
| `/forum-97-1.html` | 色花堂列表页（移动版有卡无图，走详情页回捞） |
| `/forum.php` | 色花堂首页 |
| `/forum.php?mod=guide&view=new` | 色花堂导读页（一行一帖，走检索/导读共用层） |
| `/thread-101-1-1.html` | 色花堂详情页（占位图） |
| `/thread-102-1-1.html` | 色花堂详情页（站点已直出真址） |
| `/thread-104-1-1.html` | 色花堂详情页（1 快 + 1 张 11.2 秒慢图） |
| `/thread-106-1-1.html` | 色花堂详情页（1 张 11.2 秒慢图 + 1 张永不回调的黑洞图） |
| `/search.php` | 色花堂检索结果页（5 条，4 个栏目被默认过滤） |
| `/search.php?full=1` | 色花堂检索结果页（刚好 30 条满一页，且原站还有下一页） |
| `/search.php?busy=1` | 搜索繁忙拦截页 |
| `/search.php?cooldown=1` | 搜索冷却拦截页 |
| `/misc.php?mod=ranklist` | 色花堂排行榜首页（`ul.xl2` 两栏列表，5 条） |
| `/misc.php?mod=ranklist&type=thread&view=replies&orderby=thisweek` | 色花堂排行榜「更多」页（`.tl` 表格，12 行） |
| `/misc.php?mod=ranklist&type=forum&view=threads` | 色花堂版块排行（`.tl` 表格，无帖子链接，应零请求） |
| `/thread.php?fid=15&search=img&page=1` | 2048 列表页 |
| `/read.php` | 2048 详情页（占位图） |
| `/read-slow.php` | 2048 详情页（1 快 + 1 张 11.2 秒慢图） |
| `/read-slow2.php` | 2048 详情页（1 快 + 1 张 13.2 秒慢图） |
| `/u9/list` | u9a9 列表页（6 行，含无图/请求失败/竖图） |
| `/view/ok/4`、`/view/many`、`/view/one`、`/view/none` | u9a9 详情页（4 张 / 7 张 / 1 张 / 没图） |
| `/view/fail` | u9a9 详情页（HTTP 500） |
| `/view/guard` | u9a9 详情页（JuicyAds 与正文图同容器） |
| `/th/list` | 探花列表页（4 条：高清 / 标清 / 无数据 / 请求失败） |
| `/movie.php?e=aaa|bbb|ccc|ddd` | 探花详情页空壳（`__data__` 内联 JSON；`ddd` 由 GM 桩返回 500） |
| `/forum-77-1.html` | sis001 列表页（置顶 / 普通 / 分类行 / 无图 / 500） |
| `/forum/thread-201-1-1.html` 等 | sis001 详情页首楼（4 张正文图 + 2 张装饰图） |

假图床路由：`/img.gif`、`/img.jpg`、`/i/8899`（无扩展名）、`/slow.gif`（0.4s）、
`/slow11.gif`（11.2s）、`/slow13.gif`（13.2s）、`/never.gif`（挂 60 秒，模拟连接后永不回调）、
`/wide.svg`、`/tall.svg`、`/capture/111/t4.jpg`（横）、`/capture/222/t4.jpg`（竖）。

探花详情页的图片地址固定拼 `https://{domain_image}/...`，本地测服是 http，
所以 `tanhua-*` 场景会改写 `HTMLImageElement.src` 的 setter，把 `https://127.0.0.1:8765/` 降级成 `http://`。

## 跑断言

用任意能执行页面 JS 的浏览器自动化工具打开页面，注入 harness 后调用场景：

```js
(async () => {
  await fetch('/harness.js').then(r => r.text()).then(t => (0, eval)(t));
  return await window.runTest('场景名');
})()
```

`harness.js` 会自动 fetch 并 eval 仓库里的真实脚本源码，所以断言跑的是当前代码，不是副本。
场景里的 `wait` 是断言前的观察窗口，慢图场景要等 13–38 秒，不是卡住了。

也可以在浏览器里直接打开（任意页面加 `?run=场景名`）：

```
http://127.0.0.1:8765/forum-95-1.html?run=sehua-list
```

页面底部会渲染逐条结果，标签页标题显示 `场景名 | PASS n / FAIL n`。这条路径不需要 CDP/Puppeteer，
内置浏览器、手机浏览器都能用。

## 场景

**色花堂**：`sehua-list`、`sehua-layout`、`sehua-detail`、`sehua-detail-preloaded`、
`sehua-double`、`sehua-throttle`、`sehua-home`、`sehua-late-success`、`sehua-blackhole-peer`、
`sehua-late-then-error`、`sehua-modern-url`、`sehua-busy`、`sehua-cooldown`、`sehua-crossclear`、
`sehua-empty`、`sehua-filter`、`sehua-guide`、`sehua-hang`、`sehua-mobile-detail`、`sehua-no-nav`、
`sehua-pager-edge`、`sehua-queue-off`、`sehua-safeid`、`sehua-search`、
`sehua-rank-home`、`sehua-rank-more`、`sehua-rank-forum`

**2048**：`t2048-list`、`t2048-switch`、`t2048-read`、`t2048-late-src`、`t2048-ajax`、
`t2048-queue-off`、`t2048-late-success`、`t2048-batch-refresh`

**u9a9**：`u9-list`、`u9-throttle`、`u9-guard`、`u9-double`

**探花**：`tanhua-list`、`tanhua-detail`

**sis001**：`sis-list`

场景要跑在对应页面上（harness 不负责导航）：

| 场景 | 页面 |
|---|---|
| `sehua-list` / `-empty` / `-double` / `-home` / `-no-nav` / `-queue-off` / `-safeid` / `-throttle` / `-layout` / `-hang` / `-crossclear` | `/forum-95-1.html` |
| `sehua-modern-url` / `-mobile-detail` | `/forum-96-1.html` / `/forum-97-1.html` |
| `sehua-detail` / `-detail-preloaded` / `-late-success` / `-late-then-error` / `-blackhole-peer` | `/thread-101-1-1.html` / `-102…` / `-104…`（两个迟到场景）/ `-106…` |
| `sehua-search` / `-busy` / `-cooldown` / `-pager-edge` | `/search.php` / `?busy=1` / `?cooldown=1` / `?full=1` |
| `sehua-filter` | `/forum-95-1.html?typeid=3&orderby=lastpost` |
| `sehua-guide` | `/forum.php?mod=guide&view=new` |
| `sehua-rank-home` | `/misc.php?mod=ranklist` |
| `sehua-rank-more` | `/misc.php?mod=ranklist&type=thread&view=replies&orderby=thisweek` |
| `sehua-rank-forum` | `/misc.php?mod=ranklist&type=forum&view=threads` |
| `t2048-list` / `-switch` / `-queue-off` / `-ajax` | `/thread.php?fid=15&search=img&page=1` |
| `t2048-read` / `-late-src` / `-late-success` / `-batch-refresh` | `/read.php` / `/read-slow.php` / `/read-slow2.php` |
| `u9-*` | `/u9/list`（`u9-guard` 跑 `/view/guard`） |
| `tanhua-list` / `tanhua-detail` | `/th/list` / `/movie.php?e=aaa` |
| `sis-list` | `/forum-77-1.html` |

## 维护提示

- 改 `pill` 的字段结构后，记得 grep 所有断言里的使用点——数组下标和对象属性写法不通用
- 新增断言优先解析胶囊文案的四个数字（成功/等待/失败/共），而不是匹配整串文案
- 断言里不要把版本号写死：用 `verOf(SRC_*)` 从脚本元数据取
- `server.py` 的 `REPO` 由脚本位置推导，整个仓库可以随意挪位置
- **新场景必须先在修复前 FAIL 过，才算真的抓住了 bug**：`git stash push <脚本>` 回到旧代码跑一遍，确认断言会红
- **harness 取脚本源码带时间戳参数**（`/sehua.js?t=`）：浏览器有启发式缓存，不加会让"回滚验证"拿到缓存里的新代码，结论全假
- **断言时机要考虑胶囊的 2.5 秒淡出**：等太久节点会被移除，只能验证"不复活"而验证不了账目；要验证数字就得在淡出前动手
- 改 `server.py` 后必须重启 server，否则新路由 404，页面标题会变成 "Error response"、哨兵为 null、断言全 FAIL
- **罐装页要带站点 CSS 才会测出真问题**。排行榜三页内置了 `SITE_CSS`（从站点 `style_1_common.css` /
  `style_1_misc_ranklist.css` 摘出的版式规则）。不带的话"标题格吃满整行""竖线已去掉"这类断言恒真 ——
  脚本只要不覆盖站点 CSS 也能通过。尤其 `.tl .icn{width:25px}` 缺失时，`table-layout:fixed`
  会让名次列与标题格 50-50 平分，缩略图只占右半边（踩过这个坑）
- **`sehua-guide` 的 `clear: true` 不能删**。该场景断言"默认隐藏"，而 `sehua-search` 结尾会把
  `求片问答悬赏区` 取消勾选并写进 `localStorage.sehuaFilterState`；同源连跑时没有 clear 就会读到
  残留状态，开关渲染成未勾选、602 行显示出来，断言假红（已用 git stash 在未改动基线上复现确认）
- **断言宽度要跟"内容宽"比，不要跟 `getBoundingClientRect().width` 比**：`width:100%` 是相对 content box，
  而 rect 宽度含 `ul` 默认的 `padding-left:40px`，直接比会差出 40px
- **`+` 拼接的字符串调 `.replace()` 要加括号**：`.replace` 优先级高于 `+`，不加括号只会替换最后一段
- 断言抛错会被 harness 记成 `FAIL | 断言抛错: ...`，不会吞掉整场结果；看到这条先检查场景里有没有对 null 取属性
