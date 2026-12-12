# -*- coding: utf-8 -*-
"""五个油猴脚本的隔离测试服务器：罐装页面 + 假图床，实时提供仓库脚本源码。仅监听 127.0.0.1。

用法：python test/server.py   然后在浏览器里打开 http://127.0.0.1:8765/forum-95-1.html
"""
import http.server, socketserver, urllib.parse, os

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)      # 仓库根（脚本所在目录的上一级）
PORT = 8765
IMG_URL = 'http://127.0.0.1:%d/img.gif' % PORT
# 列表/详情缩略图用的假图：160x90 的彩色块，方便在浏览器里肉眼确认"图真的出来了"
PHOTO_SVG = b'<svg xmlns="http://www.w3.org/2000/svg" width="160" height="90"><rect width="160" height="90" fill="#3aa0a0"/><rect x="8" y="8" width="144" height="74" fill="#8fd6d6"/></svg>'
WIDE_SVG = b'<svg xmlns="http://www.w3.org/2000/svg" width="160" height="90"><rect width="160" height="90" fill="#c33"/></svg>'
TALL_SVG = b'<svg xmlns="http://www.w3.org/2000/svg" width="90" height="160"><rect width="90" height="160" fill="#36c"/></svg>'

LIST_PAGE = """<!DOCTYPE html><html><head><meta charset="utf-8"><title>list</title>
<style>#nv span { display: none; }</style></head><body>
<div id="hd"><div id="nv_ph"><div class="wp"><div id="nv"><ul><li id="mn_forum"><a href="#" hidefocus="true">论坛BBS</a></li><li id="mn_portal"><a href="portal.php" hidefocus="true" title="Portal">新帖瀑布流<span>Portal</span></a></li></ul></div></div></div></div>
<div class="wp"><div id="ct">
<div class="show-text cl">广告文本</div>
<table id="threadlisttableid">
<tbody id="cats"><tr><th>分类过滤行</th></tr></tbody>
<tbody id="normalthread_101"><tr><th><a href="#">帖子甲标题</a></th><td class="by"><em class="xg1">2026-10-15 12:00</em></td><td>author</td><td>3</td></tr></tbody>
<tbody id="normalthread_102"><tr><th><a href="#">帖子乙标题</a></th><td class="by"><em class="xg1">2026-10-14 12:00</em></td><td>author</td><td>5</td></tr></tbody>
<tbody id="stickthread_103"><tr><th><a href="#">置顶帖标题</a></th><td class="by"><em class="xg1">2026-10-13 12:00</em></td><td>author</td><td>9</td></tr></tbody>
<tbody id="normalthread_107"><tr><th><a href="#">技术交流帖（坏图卡片→回捞）</a></th><td class="by"><em class="xg1">2026-10-17 10:00</em></td><td>author</td><td>2</td></tr></tbody>
<tbody id="normalthread_108"><tr><th><a href="#">引号图址帖</a></th><td class="by"><em class="xg1">2026-10-17 11:00</em></td><td>author</td><td>1</td></tr></tbody>
<tbody id="normalthread_109"><tr><th><a href="forum.php?mod=forumdisplay&amp;fid=95&amp;filter=typeid&amp;typeid=662">版务</a> <a href="#">版务公告帖（类型标签）</a></th><td class="by"><em class="xg1">2026-10-18 09:00</em></td><td>author</td><td>1</td></tr></tbody>
<tbody id="separatorline"><tr class="ts"><td>&nbsp;</td><th>&nbsp;</th><td>&nbsp;</td></tr><tr class="thhead"><td></td><th>版块</th><td>作者</td><td>回复</td><td>最后发表</td></tr></tbody>
<tbody><tr><td colspan="3"><div class="show-text2"><a href="forum.php?mod=guide&amp;view=new">点击查看今日新帖</a></div></td></tr></tbody>
</table>
<div class="pg"><a href="forum-95-2.html" class="nxt">下一页 &raquo;</a></div>
<a class="bm_h" href="javascript:;" rel="forum.php?mod=forumdisplay&amp;fid=95&amp;page=2" curpage="1" id="autopbn" onclick="return false;" totalpage="2000">下一页 &raquo;</a>
</div></div></body></html>"""

HOME_PAGE = """<!DOCTYPE html><html><head><meta charset="utf-8"><title>home</title>
<style>#nv span { display: none; }</style></head><body>
<div id="hd"><div id="nv_ph"><div class="wp"><div id="nv"><ul><li id="mn_forum"><a href="#" hidefocus="true">论坛BBS</a></li><li id="mn_portal"><a href="portal.php" hidefocus="true" title="Portal">新帖瀑布流<span>Portal</span></a></li></ul></div></div></div></div>
<div class="wp"><div id="ct"><div id="diy_chart"><div class="slideshow"><ul><li><img src="https://tu.example.invalid/banner.jpg"></li></ul></div></div><div class="slidebar">推荐版块</div></div></div>
</body></html>"""

DETAIL_PAGE = """<!DOCTYPE html><html><head><meta charset="utf-8"><title>thread</title></head><body>
<div class="wp"><div id="ct"><div id="postlist">
<div class="pls"><div class="favatar"><img src="uc_server/avatar.php?uid=1"></div></div>
<div class="pcb">
<div class="t_f"><ignore_js_op><img class="zoom" file="__IMG__?d0" src="thumb-ing.gif"></ignore_js_op></div>
<div class="message"><img file="__IMG__?d1" src=""></div>
<div class="message"><img file="" src="none.gif"></div>
<div><img src="static/image/icon.png"></div>
<div style="width:100%;background:url(loading.gif) no-repeat center;">loading</div>
</div></div></div></div></body></html>""".replace('__IMG__', IMG_URL)

LATE_SUCCESS_PAGE = """<!DOCTYPE html><html><head><meta charset="utf-8"><title>thread</title></head><body>
<div class="wp"><div id="ct"><div id="postlist">
<div class="pcb"><div class="t_f">
<ignore_js_op><img class="zoom" file="__IMG__?fast" src="thumb-ing.gif"></ignore_js_op>
<ignore_js_op><img class="zoom" file="__SLOW__" src="thumb-ing.gif"></ignore_js_op>
</div></div></div></div></body></html>""".replace('__IMG__', IMG_URL).replace('__SLOW__', IMG_URL.replace('/img.gif', '/slow11.gif'))

# P0-2 回归页：一张 11.2 秒迟到成功 + 一张永不回调的黑洞图。
# 迟到成功落地时若清掉了兜底计时器，黑洞图的 undecided 会永久泄漏、胶囊永不淡出。
BLACKHOLE_PAGE = """<!DOCTYPE html><html><head><meta charset="utf-8"><title>thread</title></head><body>
<div class="wp"><div id="ct"><div id="postlist">
<div class="pcb"><div class="t_f">
<ignore_js_op><img class="zoom" file="__SLOW__" src="thumb-ing.gif"></ignore_js_op>
<ignore_js_op><img class="zoom" file="__NEVER__" src="thumb-ing.gif"></ignore_js_op>
</div></div></div></div></body></html>""".replace('__SLOW__', IMG_URL.replace('/img.gif', '/slow11.gif')).replace('__NEVER__', IMG_URL.replace('/img.gif', '/never.gif'))

READ_SLOW2_PAGE = """<!DOCTYPE html><html><head><meta charset="utf-8"><title>read</title></head><body>
<div id="postlist">
<img src="thumb-ing.gif" data-original="__IMG__?fastb">
<img src="thumb-ing.gif" data-original="__SLOW13__">
</div>
</body></html>""".replace('__IMG__', IMG_URL).replace('__SLOW13__', IMG_URL.replace('/img.gif', '/slow13.gif'))

READ_SLOW_PAGE = """<!DOCTYPE html><html><head><meta charset="utf-8"><title>read</title></head><body>
<div id="postlist">
<img src="thumb-ing.gif" data-original="__IMG__?fast">
<img src="thumb-ing.gif" data-original="__SLOW__">
</div>
</body></html>""".replace('__IMG__', IMG_URL).replace('__SLOW__', IMG_URL.replace('/img.gif', '/slow11.gif'))

READ_BLACKHOLE_PAGE = """<!DOCTYPE html><html><head><meta charset="utf-8"><title>read</title></head><body>
<div id="postlist">
<img src="thumb-ing.gif" data-original="__SLOW11__">
<img src="thumb-ing.gif" data-original="__NEVER__">
</div>
</body></html>""".replace('__SLOW11__', IMG_URL.replace('/img.gif', '/slow11.gif')).replace('__NEVER__', IMG_URL.replace('/img.gif', '/never.gif'))

DETAIL_PRELOADED_PAGE = """<!DOCTYPE html><html><head><meta charset="utf-8"><title>thread</title></head><body><div class="wp"><div id="ct"><div id="postlist">
<div class="pcb"><div class="t_f">
<ignore_js_op><img class="zoom" file="__IMG__?d1" src="thumb-ing.gif"></ignore_js_op>
<ignore_js_op><img class="zoom" file="__IMG__?d2" src=""></ignore_js_op>
<ignore_js_op><img class="zoom" file="__IMG__?d3" src="__IMG__?d3"></ignore_js_op>
<ignore_js_op><img class="zoom" file="__IMG__?d4" src="__IMG__?d4"></ignore_js_op>
</div>
<div><img src="static/image/icon.png"></div>
</div></div></div></body></html>""".replace('__IMG__', IMG_URL)

# 判定"图址是否有效"的专用页：验证新版 isPlaceholder 只认坏特征、不按扩展名白名单误杀
MODERN_LIST_PAGE = LIST_PAGE.replace(
    '<tbody id="normalthread_107">',
    '<tbody id="normalthread_201"><tr><th><a href="#">query带路径帖</a></th><td class="by"><em class="xg1">2026-10-18 11:00</em></td><td>author</td><td>1</td></tr></tbody>'
    '<tbody id="normalthread_202"><tr><th><a href="#">无扩展名CDN帖</a></th><td class="by"><em class="xg1">2026-10-18 11:05</em></td><td>author</td><td>1</td></tr></tbody>'
    '<tbody id="normalthread_203"><tr><th><a href="#">截断坏址帖</a></th><td class="by"><em class="xg1">2026-10-18 11:10</em></td><td>author</td><td>1</td></tr></tbody>'
    '<tbody id="normalthread_107">')

# 移动版详情页回捞专用：301 的详情页正文有图、302 只有头像
MOBILE_DETAIL_LIST_PAGE = LIST_PAGE.replace(
    '<tbody id="normalthread_107">',
    '<tbody id="normalthread_301"><tr><th><a href="#">移动版回捞有图帖</a></th><td class="by"><em class="xg1">2026-10-18 12:00</em></td><td>author</td><td>1</td></tr></tbody>'
    '<tbody id="normalthread_302"><tr><th><a href="#">移动版回捞无图帖</a></th><td class="by"><em class="xg1">2026-10-18 12:05</em></td><td>author</td><td>1</td></tr></tbody>'
    '<tbody id="normalthread_107">')

SEARCH_RESULT_PAGE = """<!DOCTYPE html><html><head><meta charset="utf-8"><title>search</title></head><body><div class="wp"><div id="ct">
<div class="sttl mbn"><div class="sttl_switch">版块筛选</div></div>
<div class="slst mtw"><ul id="threadlist">
<li class="pbw" id="thread201"><a href="forum-201-1.html">求片问答悬赏区</a> 标题甲</li>
<li class="pbw" id="thread202"><a href="forum-202-1.html">普通讨论区</a> 标题乙</li>
<li class="pbw" id="thread203"><a href="forum-203-1.html">AI专区</a> 标题丙</li>
<li class="pbw" id="thread204"><a href="forum-204-1.html">VR视频区</a> 标题丁</li>
<li class="pbw" id="thread205"><a href="forum-205-1.html">激情都市</a> 标题戊</li>
</ul></div>
</div></div></body></html>"""

# 刚好 30 条（满一页）且原站还有下一页：验证"下一页"不被错误禁用，翻过去由自动补齐填满
SEARCH_FULL_PAGE = """<!DOCTYPE html><html><head><meta charset="utf-8"><title>search-full</title></head><body><div class="wp"><div id="ct">
<div class="sttl mbn"><div class="sttl_switch">版块筛选</div></div>
<div class="slst mtw"><ul id="threadlist">%s</ul></div>
<div class="pg"><a href="search.php?mod=forum&amp;searchid=9&amp;page=2">2</a><a href="search.php?mod=forum&amp;searchid=9&amp;page=2" class="nxt">下一页</a></div>
</div></div></body></html>""" % ''.join(
    '<li class="pbw" id="thread%d"><a href="forum-202-1.html">普通讨论区</a> 标题%d</li>' % (500 + i, i) for i in range(30))

SEARCH_BUSY_PAGE = """<!DOCTYPE html><html><head><meta charset="utf-8"><title>busy</title></head><body>
<div class="wp"><div id="ct"><div id="messagetext">搜索繁忙，请稍后再试</div></div></div></body></html>"""

# 导读页：一行一帖躺在表格里，没有 #threadlist；行里同时有 forum- 与 thread- 链接
GUIDE_PAGE = """<!DOCTYPE html><html><head><meta charset="utf-8"><title>guide</title></head><body>
<div class="wp"><div id="ct">
<a href="forum.php?mod=misc&amp;action=nav">发新帖</a>
<table id="threadlisttableid">
<tbody id="normalthread_601"><tr><th><a href="forum-202-1.html">普通讨论区</a> <a href="thread-601-1-1.html">导读帖甲</a></th><td>2026-10-20</td><td>1</td></tr></tbody>
<tbody id="normalthread_602"><tr><th><a href="forum-201-1.html">求片问答悬赏区</a> <a href="thread-602-1-1.html">导读帖乙</a></th><td>2026-10-20</td><td>2</td></tr></tbody>
<tbody id="normalthread_603"><tr><th><a href="forum-204-1.html">VR视频区</a> <a href="thread-603-1-1.html">导读帖丙</a></th><td>2026-10-20</td><td>3</td></tr></tbody>
<tbody id="normalthread_604"><tr><th><a href="forum-205-1.html">激情都市</a> <a href="thread-604-1-1.html">导读帖丁</a></th><td>2026-10-20</td><td>4</td></tr></tbody>
</table>
<div class="pg"><a href="forum.php?mod=guide&amp;view=new&amp;page=2" class="nxt">下一页</a></div>
</div></div></body></html>"""

SEARCH_COOLDOWN_PAGE = """<!DOCTYPE html><html><head><meta charset="utf-8"><title>cooldown</title></head><body>
<div class="wp"><div id="ct"><div class="alert_error">搜索过于频繁，21:00-01:30限制搜索间隔120秒。</div></div></div></body></html>"""

# ==================== 色花堂排行榜罐装页 ====================
# 结构照真实站点抓取结果还原（misc.php?mod=ranklist），三处细节必须保真，否则测不出真问题：
#   1. 首页的 .ct2_a 挂在 #ct 上，"更多"页的 .ct2_a 是独立 div（没有 id="ct"）——
#      只靠 WIDE_CSS 的 #ct 规则会让"更多"页宽屏完全失效
#   2. 首页列表是 ul.xl.xl2 > li（两栏 + 1.5em 定高），注入缩略图前必须解除定高
#   3. 更多页表格是 table-layout:fixed，表头 tr.th 的列数决定正文列数，
#      只删正文不删表头会导致整表错位
#
# SITE_CSS 是从站点 style_1_common.css / style_1_misc_ranklist.css 摘出的、会影响这三页版式的规则。
# 必须带上：不带的话"标题格吃满整行""竖线已去掉"这些断言全部恒真，
# 脚本只要不覆盖站点 CSS 也能通过 —— 尤其 .tl .icn{width:25px} 缺失时，
# table-layout:fixed 会让 名次列/标题格 50-50 平分，缩略图只占右半边（实测踩过这个坑）
SITE_CSS = """
<style>
.wp { margin:0 auto; width:960px; }
.mn { overflow:hidden; }
.ct2_a { border:1px solid #CCC; background-image:linear-gradient(0deg,#E8F0F7,#E8F0F7); }
.ct2_a .mn { float:right; display:inline; margin-right:10px; padding-top:10px; width:800px; }
.appl { float:left; overflow:hidden; margin-bottom:10px; padding:6px 10px; width:117px; }
.bm { margin-right:10px; border:1px solid #CDCDCD; background:#FFF; }
.bm_c { padding:10px; }
.bm_h { padding:0 10px; height:31px; border-bottom:1px solid #C2D5E3; background:#F2F2F2; line-height:31px; }
.xl { line-height:21px; }
.xl li { list-style:none; margin:2px 0; }
.xl em { float:right; padding-left:5px; }
.xl em, .xl em a { color:#999; }
.xl2 { background:url(/static/image/common/vline.png) repeat-y 50% 0; }
.xl2 li { float:left; margin:2px 0; padding:0; width:50%; height:1.5em; overflow:hidden; }
.tl table { width:100%; table-layout:fixed; border-collapse:separate; }
.tl th, .tl td { padding:5px 0; border-bottom:1px solid #C2D5E3; }
.tl th, .tl td.fn { padding-right:1.5em; }
.tl .icn { padding-left:5px; width:25px; text-align:left; }
.tl .frm { width:150px; }
.tl .by { width:105px; line-height:14px; }
.tl cite { display:block; }
.tl td em { font-size:11px; color:#999; }
.tl tr:hover th, .tl tr:hover td { background-color:#F2F2F2; }
.ranks { display:block; width:16px; height:16px; line-height:16px; text-align:center; color:#FFF; background:#A0C8EA; border-radius:8px; }
</style>
"""

RANK_HOME_PAGE = """<!DOCTYPE html><html><head><meta charset="utf-8"><title>ranklist</title>__SITE_CSS__</head><body>
<div id="wp" class="wp">
<div id="ct" class="ct2_a wp cl">
<div class="mn">
<div class="bm">
<div class="bm_h cl"><span class="y xi2"><a href="misc.php?mod=ranklist&amp;type=thread&amp;view=replies&amp;orderby=thisweek">更多&rsaquo;</a></span><h2>帖子排行</h2></div>
<div class="bm_c">
<ul class="xl xl2 cl"><li>
<em><a href="space-uid-560265.html" target="_blank">vepper329</a></em>
&middot; <a href="thread-701-1-1.html" target="_blank">排行帖甲</a>
</li>
<li class="xl2_r">
<em><a href="space-uid-505565.html" target="_blank">超级大炮001</a></em>
&middot; <a href="thread-702-1-1.html" target="_blank">排行帖乙</a>
</li>
<li>
<em><a href="space-uid-586656.html" target="_blank">sUper</a></em>
&middot; <a href="thread-703-1-1.html" target="_blank">排行帖丙</a>
</li>
<li class="xl2_r">
<em><a href="space-uid-627731.html" target="_blank">堂妹</a></em>
&middot; <a href="thread-704-1-1.html" target="_blank">排行帖丁</a>
</li>
<li>
<em><a href="space-uid-424272.html" target="_blank">panda52531</a></em>
&middot; <a href="thread-705-1-1.html" target="_blank">排行帖戊</a>
</li>
</ul>
</div>
</div>
</div>
<div class="appl"><div class="tbn">
<h2 class="mt bbda">排行榜</h2>
<ul>
<li class="cl a"><a href="misc.php?mod=ranklist">全部</a></li>
<li class="cl"><a href="misc.php?mod=ranklist&amp;type=thread&amp;view=replies&amp;orderby=thisweek">帖子</a></li>
<li class="cl"><a href="misc.php?mod=ranklist&amp;type=forum&amp;view=threads">版块</a></li>
</ul>
</div></div>
</div>
</div>
</body></html>""".replace("__SITE_CSS__", SITE_CSS)

_RANK_THREAD_ROWS = ''.join(
    '<tr><td class="icn"><span class="ranks ranks_%d">%d</span></td>'
    '<th><a href="thread-%d-1-1.html" target="_blank">排行帖%d（回复排行）</a></th>'
    '<td class="frm"><a href="forum-%d-1.html" class="xg1" target="_blank">%s</a></td>'
    '<td class="by"><cite><a href="space-uid-%d.html" target="_blank">作者%d</a></cite>'
    '<em>2026-12-%02d 01:36</em></td>'
    '<td><a href="thread-%d-1-1.html" class="xi2" target="_blank">%d</a></td></tr>'
    % (i if i <= 3 else 0, i, 800 + i, i, 155 if i % 2 else 141,
       '原创自拍区' if i % 2 else '网友原创区', 500000 + i, i, (i % 28) + 1, 800 + i, 4000 - i * 7)
    for i in range(1, 13))

RANK_THREAD_PAGE = ("""<!DOCTYPE html><html><head><meta charset="utf-8"><title>ranklist-thread</title>__SITE_CSS__</head><body>
<div id="wp" class="wp">
<div id="pt" class="bm cl"><div class="z"><a href="./" class="nvhm">98堂</a> <em>&rsaquo;</em><a href="misc.php?mod=ranklist">排行</a> <em>&rsaquo;</em>帖子排行</div></div>
<div class="ct2_a wp cl">
<div class="mn">
<div class="bm bw0">
<h1 class="mt">帖子排行</h1>
<ul class="tb cl">
<li class="a"><a href="misc.php?mod=ranklist&amp;type=thread&amp;view=replies&amp;orderby=thisweek">回复排行</a></li>
<li><a href="misc.php?mod=ranklist&amp;type=thread&amp;view=views&amp;orderby=thisweek">查看排行</a></li>
</ul>
<p id="before" class="tbmu bw0">
<a href="misc.php?mod=ranklist&amp;type=thread&amp;view=replies&amp;orderby=thisweek" id="604800" class="a">本周</a><span class="pipe">|</span>
<a href="misc.php?mod=ranklist&amp;type=thread&amp;view=replies&amp;orderby=thismonth" id="2592000">本月</a>
</p>
<div class="tl">
<table cellspacing="0" cellpadding="0">
<tbody>
<tr class="th">
<td class="icn">&nbsp;</td>
<th>主题</th>
<td class="frm">版块</td>
<td class="by">作者</td>
<td width="60">回复</td>
</tr>
</tbody>""" + _RANK_THREAD_ROWS + """
</table>
</div>
<div class="notice">排行榜数据已被缓存</div>
</div>
</div>
<div class="appl"><div class="tbn">
<h2 class="mt bbda">排行榜</h2>
<ul>
<li class="cl"><a href="misc.php?mod=ranklist">全部</a></li>
<li class="cl a"><a href="misc.php?mod=ranklist&amp;type=thread&amp;view=replies&amp;orderby=thisweek">帖子</a></li>
<li class="cl"><a href="misc.php?mod=ranklist&amp;type=forum&amp;view=threads">版块</a></li>
</ul>
</div></div>
</div>
</div>
</body></html>""").replace("__SITE_CSS__", SITE_CSS)   # 括号必须包住整个拼接：.replace 优先级高于 +

# 版块排行：表格同 .tl，但 th 里只有 forum- 链接（取不到 tid）→ 脚本必须一个请求都不发。
# 注意表头是裸 <tr>，没有 class="th" —— 与"更多"页不同，验证 tr.th 选择器不会误伤这里
RANK_FORUM_PAGE = """<!DOCTYPE html><html><head><meta charset="utf-8"><title>ranklist-forum</title>__SITE_CSS__</head><body>
<div id="wp" class="wp">
<div class="ct2_a wp cl">
<div class="mn">
<div class="bm bw0">
<h1 class="mt">版块排行</h1>
<ul class="tb cl">
<li class="a"><a href="misc.php?mod=ranklist&amp;type=forum&amp;view=threads">发帖排行</a></li>
<li><a href="misc.php?mod=ranklist&amp;type=forum&amp;view=posts">回复排行</a></li>
</ul>
<div class="tl">
<table cellspacing="0" cellpadding="0">
<tr>
<td class="icn" height="36">&nbsp;</td>
<th>版块</th>
<td width="100">发帖</td>
</tr><tr>
<td class="icn" height="36"><span class="ranks ranks_1">1</span></td>
<th><a href="forum-143-1.html" target="_blank">求片问答悬赏区</a></th>
<td>1127861</td>
</tr>
<tr>
<td class="icn" height="36"><span class="ranks ranks_2">2</span></td>
<th><a href="forum-160-1.html" target="_blank">VR视频区</a></th>
<td>291074</td>
</tr>
<tr>
<td class="icn" height="36"><span class="ranks ranks_3">3</span></td>
<th><a href="forum-136-1.html" target="_blank">激情都市</a></th>
<td>250736</td>
</tr>
</table>
</div>
</div>
</div>
<div class="appl"><div class="tbn">
<h2 class="mt bbda">排行榜</h2>
<ul>
<li class="cl"><a href="misc.php?mod=ranklist">全部</a></li>
<li class="cl"><a href="misc.php?mod=ranklist&amp;type=thread&amp;view=replies&amp;orderby=thisweek">帖子</a></li>
<li class="cl a"><a href="misc.php?mod=ranklist&amp;type=forum&amp;view=threads">版块</a></li>
</ul>
</div></div>
</div>
</div>
</body></html>""".replace("__SITE_CSS__", SITE_CSS)

T2048_LIST_PAGE = """<!DOCTYPE html><html><head><meta charset="utf-8"><title>threadlist</title></head><body>
<div class="nav-container">nav ad</div>
<ul id="nav"><li><a href="/">首页</a></li><li><a href="/search.php">搜索</a></li></ul>
<div class="recs-wrapper"><div class="recs-head">rec</div><a href="#"><img src="https://ad.example.invalid/ad.jpg"></a></div>
<div class="movie-banner">banner</div>
<div class="reward-card">reward</div>
<div class="r_two">sidebar</div>
<ul id="threadlist">
<li><a href="/read.php?tid=1"><img loading="lazy" src="IMGURL"></a></li>
<li><a href="/read.php?tid=2"><img src="thumb-ing.gif" data-original="IMGURL"></a></li>
<li><picture><source srcset="x"><img src="thumb-ing.gif" data-original="IMGURL"></picture></li>
<li><img src="thumb-ing.gif" data-original="data:image/gif;base64,R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw=="></li>
</ul></body></html>""".replace('IMGURL', IMG_URL)

T2048_READ_PAGE = """<!DOCTYPE html><html><head><meta charset="utf-8"><title>read</title></head><body>
<div class="r_two">sidebar</div>
<div id="postlist">
<div class="pct"><div class="pcb">
<img src="thumb-ing.gif" data-original="IMGURL">
<img src="thumb-ing.gif" data-original="IMGURL">
<img src="thumb-ing.gif" data-original="IMGURL">
<img src="thumb-ing.gif" data-original="IMGURL">
<img src="thumb-ing.gif" data-original="IMGURL">
<img src="https://icon.example.invalid/logo.png">
<img src="data:image/gif;base64,R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw==">
</div></div></div></body></html>""".replace('IMGURL', IMG_URL)


# ==================== u9a9 罐装页 ====================
# 列表页：两条 alert（告示保留 / 推广删除）、导航推广、横幅、JuicyAds、侧栏文字广告
U9_LIST = """<!DOCTYPE html><html><head><meta charset="utf-8"><title>u9 list</title></head><body>
<div class="alert"><a href="https://u9dz.cc/">地址发發页 / 永久域名</a></div>
<div class="alert"><a class="adclick" href="https://ad.example/">推薦AI短劇</a></div>
<ul class="navbar-nav"><li><a href="/">首页</a></li></ul>
<ul class="navbar-nav"><li class="adclick"><a href="https://ad.example/">推广</a></li></ul>
<div class="row ad"><a href="#"><img src="/img.gif?ad"></a></div>
<div class="center hidden-xs"><ins data-width="300" data-height="250"></ins></div>
<table class="torrent-list"><tbody>
<tr><td>i</td><td><a href="/view/ok/4">四张图（含竖图）</a></td><td>dl</td><td>1 MB</td><td>2026-01-01</td><td>AD</td></tr>
<tr><td>i</td><td><a href="/view/many">七张图</a></td><td>dl</td><td>1 MB</td><td>2026-01-01</td><td>AD</td></tr>
<tr><td>i</td><td><a href="/view/one">一张图</a></td><td>dl</td><td>1 MB</td><td>2026-01-01</td><td>AD</td></tr>
<tr><td>i</td><td><a href="/view/none">没图</a></td><td>dl</td><td>1 MB</td><td>2026-01-01</td><td>AD</td></tr>
<tr><td>i</td><td><a href="/view/fail">请求失败</a></td><td>dl</td><td>1 MB</td><td>2026-01-01</td><td>AD</td></tr>
<tr><td>i</td><td><a href="/view/ok/4">重复图（凑够 10 张以上看节流）</a></td><td>dl</td><td>1 MB</td><td>2026-01-01</td><td>AD</td></tr>
</tbody></table>
<div class="panel"><div class="panel-body ad-m-text">侧栏文字广告</div></div>
<script src="https://js.jads.co/jads.js"></script>
</body></html>"""


def _u9_detail(n, portrait_at=0):
    imgs = []
    for i in range(n):
        name = 'tall.svg' if i == portrait_at else 'img.gif'
        imgs.append('<img src="//127.0.0.1:%d/%s?u%d">' % (PORT, name, i))
    return '<!DOCTYPE html><html><body><div class="img-container">%s</div></body></html>' % ''.join(imgs)


U9_DETAILS = {
    '/view/ok/4': _u9_detail(4, portrait_at=1),
    '/view/many': _u9_detail(7),
    '/view/one': _u9_detail(1),
    '/view/none': '<!DOCTYPE html><html><body><div class="img-container"></div></body></html>',
    # JuicyAds 与正文图同处一个 .row：只能删 ins，不能连正文一起删
    '/view/guard': '<!DOCTYPE html><html><body>'
                   '<div class="row"><ins data-width="300" data-height="250"></ins>'
                   '<div class="img-container"><img src="//127.0.0.1:%d/img.gif?g"></div></div>'
                   '<div class="row"><ins data-width="300" data-height="250"></ins></div>'
                   '</body></html>' % PORT,
}

# ==================== 探花 罐装页 ====================
TANHUA_LIST = """<!DOCTYPE html><html><head><meta charset="utf-8"><title>tanhua list</title></head><body>
<div id="content" class="site-content row">
<div id="hf-container">顶部广告</div>
<div class="videos-list"><ul class="list">
<li><span class="list_item"><a href="/movie.php?classid=1&amp;e=aaa">影片甲</a></span></li>
<li><span class="list_item"><a href="movie.php?classid=1&amp;e=bbb">影片乙</a></span></li>
<li><span class="list_item"><a href="/movie.php?classid=2&amp;e=ccc">影片丙</a></span></li>
<li><span class="list_item"><a href="/movie.php?classid=2&amp;e=ddd">影片丁</a></span></li>
</ul></div>
<div id="dp-container">底部广告</div>
</div>
<div id="colophon">页脚链接农场</div>
</body></html>"""

TANHUA_SHELL = """<!DOCTYPE html><html><head><meta charset="utf-8"><title>movie</title></head><body>
<div id="app"></div>
<div id="icon-wrapper"><div class="partner-zone">广告图墙</div></div>
<div id="content" class="site-content row"><p>正文</p></div>
<script>var __data__ = __DATA__;</script>
</body></html>"""

TANHUA_DATA = {
    'aaa': '{"domain_image":"127.0.0.1:%d","picture_dir":111,"resolution":"1920x1080","magnet":"magnet:?xt=urn:btih:aaa"}' % PORT,
    'bbb': '{"domain_image":"127.0.0.1:%d","picture_dir":222,"resolution":"720x480","magnet":"magnet:?xt=urn:btih:bbb"}' % PORT,
    'ccc': '{}',
}

# ==================== sis001 罐装页 ====================
SIS_LIST = """<!DOCTYPE html><html><head><meta charset="utf-8"><title>sis list</title></head><body>
<form id="forumform">
<table id="forum_77"><thead class="separation"><tr><th>固定主題</th></tr></thead>
<tbody id="stickthread_301"><tr><td><span id="thread_301"><a href="thread-301-1-1.html">固定公告</a></span></td><td>a</td><td>1</td><td>x</td><td>y</td><td>z</td><td>w</td></tr></tbody>
</table>
<table id="forum_78">
<tbody id="normalthread_201"><tr><td><span id="thread_201"><a href="thread-201-1-1.html">普通帖甲（4 张图）</a></span></td><td>a</td><td>1</td><td>x</td><td>y</td><td>z</td><td>w</td></tr></tbody>
<tbody id="normalthread_202"><tr><td><span id="thread_202"><a href="thread-202-1-1.html">普通帖乙（只有图标）</a></span></td><td>a</td><td>1</td><td>x</td><td>y</td><td>z</td><td>w</td></tr></tbody>
<tbody id="normalthread_203"><tr class="category"><td><span id="thread_203"><a href="thread-203-1-1.html">分类行</a></span></td><td>a</td><td>1</td><td>x</td><td>y</td><td>z</td><td>w</td></tr></tbody>
<tbody id="normalthread_205"><tr><td><span id="thread_205"><a href="thread-205-1-1.html">普通帖丙（请求 500）</a></span></td><td>a</td><td>1</td><td>x</td><td>y</td><td>z</td><td>w</td></tr></tbody>
</table>
</form>
</body></html>"""

SIS_DETAIL_201 = """<html><body><table id="pid9001"><tbody><tr><td><div id="postmessage_9001">
<img src="/img.jpg?p1"><img src="/img.jpg?p2"><img src="/img.jpg?p3"><img src="/img.jpg?p4">
<img src="/images/icon.gif"><img src="static/image/common/online.gif">
</div></td></tr></tbody></table></body></html>"""

SIS_DETAIL_202 = """<html><body><table id="pid9002"><tbody><tr><td><div id="postmessage_9002">
<img src="/images/icon.gif"><img src="static/image/common/online.gif">
</div></td></tr></tbody></table></body></html>"""

# 页面内自跑 harness：任意页面加 ?run=<场景名> 即可在浏览器里直接看断言结果，
# 不依赖 CDP/Puppeteer 之类的 evaluate 能力（内置浏览器只有点击/截图，没有执行 JS 的入口）。
RUN_BLOCK = """
<script src="/harness.js"></script>
<script>
window.addEventListener('load', function () {
  var name = new URLSearchParams(location.search).get('run');
  if (!name) return;
  window.runTest(name).then(function (r) {
    var pass = r.filter(function (x) { return x.indexOf('PASS') === 0; }).length;
    var fail = r.filter(function (x) { return x.indexOf('FAIL') === 0; }).length;
    var pre = document.createElement('pre');
    pre.id = 'test-result';
    pre.style.cssText = 'margin:16px 8px;padding:8px;background:#fff;color:#111;font:12px/1.5 monospace;border:2px solid #333;white-space:pre-wrap;word-break:break-all;';
    pre.textContent = r.join('\\n');
    document.body.appendChild(pre);
    document.title = name + ' | PASS ' + pass + ' / FAIL ' + fail;
  }, function (e) {
    document.title = name + ' | ERROR ' + (e && e.message);
  });
});
</script>
"""


class Handler(http.server.SimpleHTTPRequestHandler):
    def do_GET(self):
        u = urllib.parse.urlparse(self.path)
        path = urllib.parse.unquote(u.path)
        q = urllib.parse.parse_qs(u.query)
        if path == '/search.php':
            html = (SEARCH_BUSY_PAGE if q.get('busy')
                    else SEARCH_COOLDOWN_PAGE if q.get('cooldown')
                    else SEARCH_FULL_PAGE if q.get('full')
                    else SEARCH_RESULT_PAGE)
        elif path == '/forum-95-1.html':
            html = LIST_PAGE
        elif path == '/forum-96-1.html':
            html = MODERN_LIST_PAGE
        elif path == '/forum-97-1.html':
            html = MOBILE_DETAIL_LIST_PAGE
        elif path == '/forum.php':
            html = GUIDE_PAGE if (q.get('mod') or [''])[0] == 'guide' else HOME_PAGE
        elif path == '/misc.php':
            # 排行榜三种版式：全部（首页两栏）/ type=thread（更多页表格）/ type=forum（版块排行）
            t = (q.get('type') or [''])[0]
            html = (RANK_FORUM_PAGE if t == 'forum'
                    else RANK_THREAD_PAGE if t == 'thread'
                    else RANK_HOME_PAGE)
        elif path == '/thread-101-1-1.html':
            html = DETAIL_PAGE
        elif path == '/thread-102-1-1.html':
            html = DETAIL_PRELOADED_PAGE
        elif path == '/thread-104-1-1.html':
            html = LATE_SUCCESS_PAGE
        elif path == '/thread-106-1-1.html':
            html = BLACKHOLE_PAGE
        elif path == '/read-slow.php':
            html = READ_SLOW_PAGE
        elif path == '/read-blackhole.php':
            html = READ_BLACKHOLE_PAGE
        elif path == '/read-slow2.php':
            html = READ_SLOW2_PAGE
        elif path == '/thread.php':
            html = T2048_LIST_PAGE
        elif path == '/read.php':
            html = T2048_READ_PAGE
        elif path == '/u9/list':
            html = U9_LIST
        elif path in U9_DETAILS:
            html = U9_DETAILS[path]
        elif path == '/view/fail':
            return self._send(b'server error', 'text/plain', 500)
        elif path == '/th/list':
            html = TANHUA_LIST
        elif path == '/movie.php':
            html = TANHUA_SHELL.replace('__DATA__', TANHUA_DATA.get((q.get('e') or [''])[0], '{}'))
        elif path == '/forum-77-1.html':
            html = SIS_LIST
        elif path == '/forum/thread-201-1-1.html':
            html = SIS_DETAIL_201
        elif path == '/forum/thread-202-1-1.html':
            html = SIS_DETAIL_202
        elif path == '/forum/thread-205-1-1.html':
            return self._send(b'server error', 'text/plain', 500)
        elif path == '/sehua.js':
            body = open(os.path.join(REPO, '色花堂.js'), encoding='utf-8').read().encode('utf-8')
            return self._send(body, 'text/javascript; charset=utf-8')
        elif path == '/t2048.js':
            body = open(os.path.join(REPO, '2048.js'), encoding='utf-8').read().encode('utf-8')
            return self._send(body, 'text/javascript; charset=utf-8')
        elif path == '/u9.js':
            body = open(os.path.join(REPO, 'u9a9.js'), encoding='utf-8').read().encode('utf-8')
            return self._send(body, 'text/javascript; charset=utf-8')
        elif path == '/tanhua.js':
            body = open(os.path.join(REPO, '探花.js'), encoding='utf-8').read().encode('utf-8')
            return self._send(body, 'text/javascript; charset=utf-8')
        elif path == '/sis.js':
            body = open(os.path.join(REPO, 'sis001.js'), encoding='utf-8').read().encode('utf-8')
            return self._send(body, 'text/javascript; charset=utf-8')
        elif path in ('/img.gif', '/img.jpg', '/i/8899'):
            return self._send(PHOTO_SVG, 'image/svg+xml')
        elif path.startswith('/capture/'):
            # 探花预览图：地址固定拼 https://{domain_image}/capture/{dir}/t4.jpg，
            # harness 会把 https://127.0.0.1 改写成 http，这里按目录返回横/竖两种图
            return self._send(TALL_SVG if '/222/' in path else WIDE_SVG, 'image/svg+xml')
        elif path == '/wide.svg':
            return self._send(b'<svg xmlns="http://www.w3.org/2000/svg" width="160" height="90"><rect width="160" height="90" fill="#c33"/></svg>', 'image/svg+xml')
        elif path == '/tall.svg':
            return self._send(b'<svg xmlns="http://www.w3.org/2000/svg" width="90" height="160"><rect width="90" height="160" fill="#36c"/></svg>', 'image/svg+xml')
        elif path == '/slow.gif':
            import time
            time.sleep(0.4)
            return self._send(PHOTO_SVG, 'image/svg+xml')
        elif path == '/slow11.gif':
            # 迟到的成功：超过 IMG_HOLD_TIMEOUT(10s) 才加载完，用于验证 correctFailed
            import time
            time.sleep(11.2)
            return self._send(PHOTO_SVG, 'image/svg+xml')
        elif path == '/slow13.gif':
            # 更迟的成功：跨过"10s 超时 + 2.5s 淡出"之后才回来，验证计数与可见性解耦
            import time
            time.sleep(13.2)
            return self._send(PHOTO_SVG, 'image/svg+xml')
        elif path == '/never.gif':
            # 黑洞图：连接建立后永不返回数据（不 load 也不 error）。用于验证"没有兜底判死"——
            # 它应一直显示在"等待中"，由用户刷新介入。挂 60 秒，覆盖整个测试窗口。
            import time
            time.sleep(60)
            return self._send(PHOTO_SVG, 'image/svg+xml')
        elif path == '/harness.js':
            body = open(os.path.join(HERE, 'harness.js'), encoding='utf-8').read().encode('utf-8')
            return self._send(body, 'text/javascript; charset=utf-8')
        else:
            self.send_error(404)
            return
        if q.get('run'):
            html = html.replace('</body>', RUN_BLOCK + '</body>')
        self._send(html.encode('utf-8'), 'text/html; charset=utf-8')

    def _send(self, body, ctype, code=200):
        self.send_response(code)
        self.send_header('Content-Type', ctype)
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *args):
        pass


class Server(socketserver.ThreadingTCPServer):
    allow_reuse_address = True
    daemon_threads = True


if __name__ == '__main__':
    print('serving on 127.0.0.1:%d' % PORT, flush=True)
    Server(('127.0.0.1', PORT), Handler).serve_forever()
