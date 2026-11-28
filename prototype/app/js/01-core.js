/* 01-core.js
   底座：工具、全局状态、运行模式探测
   几个纯函数（uid / clamp / 字符串相似度…）、所有模块共享的那份全局状态
   （NODES / CLUSTERS / EDGES / LECTURES / INDEX…），以及「现在是本地服务模式还是直连模式」
   的那次探测（fetch /api/health，1.5 秒兜底）。除了末尾那次探测，本文件不含会自己跑起来的代码。
*/

/* ============ 工具 ============ */
var seq = 0;
function uid(){ return 'n' + (++seq); }
function clamp(v,a,b){ return Math.max(a, Math.min(b, v)); }
function hashStr(s){ var h=0; for (var i=0;i<s.length;i++){ h = (h*31 + s.charCodeAt(i)) | 0; } return Math.abs(h); }
function shortLabel(s, n){ n = n || 16; return s.length > n ? s.slice(0, n) + '…' : s; }
/* 全局的 HTML 转义：面板、航线卡片、最近列表都要用（原来只在搜索框那个 IIFE 里有一份，外面调不到） */
function escHtml(s){
  return String(s == null ? '' : s).replace(/[&<>"]/g, function(c){
    return c === '&' ? '&amp;' : c === '<' ? '&lt;' : c === '>' ? '&gt;' : '&quot;';
  });
}

/* 问题相似度：先剥掉疑问词和语气词，只留下"主题" */
var STOPW = ['什么','是','的','吗','呢','怎么','怎样','如何','为什么','为啥','请问','意思','一下','到底','究竟','有哪些','介绍','请','我','想','要','搞懂','明白','了解'];
function topicTokens(s){
  s = String(s).replace(/[\s？?。！!，,、；;：:]/g, '');
  for (var i=0;i<STOPW.length;i++) s = s.split(STOPW[i]).join('');
  return s;
}
function bigrams(x){
  var g = {};
  if (x.length < 2){ if (x) g[x] = 1; return g; }
  for (var i=0;i<x.length-1;i++){ var k = x.substr(i,2); g[k] = (g[k]||0) + 1; }
  return g;
}
function sim(a, b){
  var x = topicTokens(a), y = topicTokens(b);
  if (!x || !y) return 0;
  if (x === y) return 1;
  if (x.indexOf(y) >= 0 || y.indexOf(x) >= 0) return 0.72;
  var ga = bigrams(x), gb = bigrams(y), inter = 0, uni = 0, k;
  for (k in ga) if (gb[k]) inter++;
  for (k in ga) uni++;
  for (k in gb) if (!ga[k]) uni++;
  return uni ? inter/uni : 0;
}

/* ============ 状态 ============ */
var NODES = {};       /* id -> node  （kind: question | concept） */
var LECTURES = {};    /* nodeId -> 该节点专属的讲义（追问的回答就走这里） */
var LIVE = false;     /* 本地服务模式：Key 由服务端的 config.json 保管 */
var DIRECT = false;   /* 直连模式：双击打开时启用，Key 存在本机浏览器里 */
var MOLD = '';        /* 当前模具 id：空 = 服务端 config.json 里存的那副（直连模式恒为空，用内置的） */
var MOLD_NAME = '默认';
var MOLD_UI = {};     /* 这副模具把每一节叫什么：mode 文件里的 @scene / @mech / @bounds … */
var modeReady;
try {
  modeReady = fetch('/api/health').then(function(r){ return r.json(); })
    .then(function(j){ if (j && j.live) LIVE = true; else DIRECT = true; })
    .catch(function(){ DIRECT = true; });
} catch (e) { DIRECT = true; modeReady = Promise.resolve(); }
var BUILD = '2026-10-17d';
try { console.log('%c 星图 build ' + BUILD, 'color:#4d6bfe;font-weight:bold'); } catch (e) {}
function whenMode(fn){
  var done = false, once = function(){ if (!done){ done = true; fn(); } };
  (modeReady || Promise.resolve()).then(once).catch(once);
  setTimeout(once, 1500);
}
var EDGES = [];
var CLUSTERS = {};
var INDEX = {};       /* label -> [nodeId]，模拟 embedding 的概念身份 */
var HUES = [222, 282, 190, 320, 45];
function indexAdd(n){ if (!INDEX[n.label]) INDEX[n.label] = []; INDEX[n.label].push(n.id); }

