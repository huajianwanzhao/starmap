/* 星图 · 在线体验版 · 脚本
 * 自动生成自 prototype/星图.html 的两段内联 <script>（上一段：诊断浮层；下一段：主程序）
 * 不要手改这个文件；改 星图.html 后跑 node prototype/build-live.js
 */

(function(){
  var d = document.getElementById('diag');
  var buf = [];
  function paint(){ d.textContent = buf.join('\n'); }
  window.__diag = function(s){ buf.push(String(s)); paint(); };
  window.addEventListener('error', function(e){ window.__diag('❌ ' + e.message + ' @' + e.lineno + ':' + e.colno); });
  window.addEventListener('unhandledrejection', function(e){
    var r = e.reason; window.__diag('❌ ' + ((r && r.message) || r));
  });
  window.__diag('协议 ' + location.protocol + (location.protocol === 'file:' ? '（双击打开）' : ''));
  try { localStorage.setItem('__t', '1'); localStorage.removeItem('__t'); window.__diag('localStorage 可用 ✓'); }
  catch (e) { window.__diag('❌ localStorage 不可用：' + e.message); }
  setTimeout(function(){
    var lo = document.getElementById('landing'), un = document.getElementById('universe');
    window.__diag('landing.gone=' + (!!lo && lo.classList.contains('gone')) +
                  ' · universe.on=' + (!!un && un.classList.contains('on')) +
                  ' · star=' + document.querySelectorAll('.star').length);
    if (lo && lo.classList.contains('gone') && !(un && un.classList.contains('on'))){
      lo.classList.remove('gone');
      window.__diag('⚠ 状态异常，已强制退回首页');
    }
  }, 2600);
  /* KaTeX 动态加载：3 秒内没回来就放弃，公式用纯文本 */
  var ks = document.createElement('script');
  ks.src = 'https://cdn.jsdelivr.net/npm/katex@0.16.9/dist/katex.min.js';
  ks.async = true;
  ks.onload = function(){ window.__diag('KaTeX 就绪（公式可排版）'); };
  ks.onerror = function(){ window.__diag('⚠ KaTeX 加载失败（没网/CDN 不通）→ 公式用纯文本'); };
  document.head.appendChild(ks);
  d.addEventListener('click', function(){ d.style.display = 'none'; });
})();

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

/* ============ 内容 ============ */
var CONTENT = {
 '梯度下降': {s:'一种沿着梯度反方向小步前进，逐步降低损失的优化方法。',
  common:'大多数人以为：梯度下降是在"寻找最低点"。',
  insight:'其实它只做一件事 —— 每一步都只相信脚下的坡度。所以它永远不知道整座山长什么样，停在哪里完全取决于从哪儿出发。',
  scene:'雾天从山上往下走，只能看见脚下三五步，不知道谷底在哪一侧。于是你每一步都朝脚底感觉更陡的那边挪一小步，再感觉一次 —— 因为除了这一步的坡度，你没有任何全局信息。',
  mechanism:['这个"感觉脚下哪边最陡"的量，就是<t>梯度</t>；"朝它的反方向迈一步"，就是全部的动作。',
             '把这一步原样写下来，就是下面这个式子 —— 后面所有优化方法，都是它的注脚：'],
  formula:{ tex:'θ_{t+1} = θ_t − η ∇L(θ_t)',
    read:'新的参数 = 旧的参数 − 学习率 × 当前的梯度',
    symbols:[['θ','参数，也就是模型内部那些可调的数字'],['η','学习率：每一步迈多大'],['∇L','损失函数在这一点的梯度，指向最陡的上坡方向']] },
  bounds:'它的快慢完全取决于山的形状。如果山谷又窄又长，它会在两壁之间来回震荡，走很久都到不了底 —— 这时要靠<t>动量</t>或<t>学习率衰减</t>来救场。',
  misconceptions:['以为它在"寻找最低点"。其实它只是"一直往低处走"，停在哪里取决于从哪里出发。','以为它保证找到全局最低点。它大概率只给你一个足够好的坑。'],
  p:[]},
 '机器学习': {s:'让计算机从数据里自己找出规律，而不是由人把规则写死。',
  p:['传统程序是人写规则、机器执行；机器学习反过来 —— 人给数据和答案，机器自己总结规则。',
     '它整件事的核心动作，就是不断调整参数去降低<t>损失函数</t>，而调整的方式通常依赖<t>学习率</t>。',
     '最危险的失败不是学不会，而是<t>过拟合</t>：把训练数据背得滚瓜烂熟，却认不出新样本。']},
 '损失函数': {s:'衡量模型预测和真实答案差多少的那把尺子。',
  p:['训练模型的本质，就是把损失降到最低。它像一个裁判，你每走一步，它都告诉你现在有多差。',
     '不同的任务会用不同的尺子：预测数值时常用<t>均方误差</t>，做分类时常用<t>交叉熵</t>。']},
 '学习率': {s:'决定每一步迈多大的超参数。',
  common:'大多数人以为：学习率越小越稳妥，慢慢来总没错。',
  insight:'其实它能开多大，是被损失函数的曲率锁死的 —— 有一条精确的不等式在管着它；而太小会让你根本走不到谷底。',
  scene:'同样一段山路，步子迈得太小的人走到天黑还在半山腰，因为一步只挪几厘米；迈得太大的人一步跨过谷底，反而摔到对面的坡上。',
  mechanism:['学习率 η 乘在<t>梯度</t>前面，直接决定参数每次移动的距离。','而它能开多大有一个硬上限 —— 取决于山最陡的地方有多陡：'],
  formula:{ tex:'η < 2 / λ_{max}',
    read:'学习率必须小于 2 除以最大曲率',
    symbols:[['λmax','损失函数最大的曲率，也就是 Hessian 矩阵的最大特征值'],['2','来自二次型的推导，不是经验常数']] },
  bounds:'这条不等式在曲率恒定的情形下是精确的；而真实网络的曲率每一步都在变，所以实践中还要靠<t>学习率衰减</t>与<t>动量</t>动态应对。',
  misconceptions:['"越小越稳"听上去安全，其实是用训练时间换稳定 —— 很多时候你根本等不到它收敛。','以为学习率是一个全局的数。实际上不同层、不同方向需要的步长可以差几个数量级。'],
  p:[]},
 '反向传播': {s:'从输出往回走，一层层算出每个参数该负多少责任。',
  p:['反向传播是<t>梯度下降</t>能够工作的前提 —— 它负责把梯度真正算出来。',
     '它的数学基础是<t>链式法则</t>，工程上则靠<t>计算图</t>实现自动求导。']},
 '局部最优': {s:'山谷里的小坑，让你以为已经到底了。',
  p:['损失函数的形状往往不是光滑的碗，梯度下降可能停在一个局部最优上。',
     '更麻烦的是<t>鞍点</t>：那里梯度同样为零，却根本不是最低点。如果问题恰好属于<t>凸优化</t>，这份烦恼就不存在。']},
 '随机梯度下降': {s:'每次只拿一小批数据来算梯度。',
  p:['全量计算太慢，于是每次只随机抽一小批样本 —— 这就是<t>批量大小</t>的取舍。',
     '它带来的噪声反而有帮助，能把你从<t>局部最优</t>里晃出来。']},
 '过拟合': {s:'把训练数据背下来了，却学不会新东西。',
  p:['它在训练集上表现完美，一遇到新数据就原形毕露。',
     '常见的对策是<t>正则化</t>与<t>交叉验证</t>。']},
 '训练集': {s:'模型用来学习的那部分数据。',
  p:['它和<t>验证集</t>、<t>测试集</t>一起，构成评估模型的基本分工。',
     '如果模型见过测试集，那分数就毫无意义 —— 这是最常见的一种自欺。']},
 '均方误差': {s:'把误差平方后求平均的经典损失函数。', p:['均方误差对<t>异常值</t>格外敏感，因为误差被平方放大了。']},
 '交叉熵': {s:'分类任务里最常用的损失函数。', p:['它衡量两个概率分布之间的差异，通常配合 <b>Softmax</b> 使用。']},
 '学习率衰减': {s:'训练过程中逐渐把学习率调小。', p:['越接近谷底，步子就越该小 —— 学习率衰减就是把这件事自动化。']},
 '动量': {s:'给梯度下降加一点惯性。', p:['动量让参数更新记住之前的方向，从而冲过<t>局部最优</t>与平坦区域。']},
 '链式法则': {s:'复合函数求导的基本规则。', p:['链式法则说：把一层层的局部导数乘起来，就得到整体的导数。它是<t>反向传播</t>的全部数学内容。']},
 '计算图': {s:'把运算画成图，然后自动求导。', p:['每个节点是一次运算，边是数据的流动；从后往前遍历这张图，就得到了<t>反向传播</t>。']},
 '鞍点': {s:'梯度为零，但并不是极值点的位置。', p:['在高维空间里，鞍点比<t>局部最优</t>更常见，也是优化真正难缠的对手。']},
 '凸优化': {s:'如果问题是凸的，局部最优就是全局最优。', p:['凸性是一种奢侈：它让你不必再担心<t>局部最优</t>。']},
 '批量大小': {s:'每次参数更新用多少样本。', p:['批量越大越稳但越慢，越小越快但越抖 —— 这正是<t>随机梯度下降</t>的核心权衡。']},
 '看涨期权': {s:'赌标的会涨的那一类期权。', p:['它给你一个权利：到期时按<t>行权价</t>买入。涨得越多，它越值钱。']},
 '看跌期权': {s:'赌标的会跌的那一类期权。', p:['它给你一个权利：到期时按<t>行权价</t>卖出。跌得越多，它越值钱。']},
 '行权价': {s:'合约里约定的那个买卖价格。', p:['行权价与现价的差距，决定了期权是「实值」还是「虚值」。而市场对未来的不安，写在<t>隐含波动率</t>里。']},
 '隐含波动率': {s:'市场对未来波动的预期，藏在价格里。', p:['它是唯一不能直接观测、只能从<t>行权价</t>与权利金里反推出来的变量。']},
 '傅里叶变换': {s:'把一个信号拆成不同频率的波，看它由哪些成分组成。',
  common:'大多数人以为：傅里叶变换是一种「变换」，把一个东西变成另一个东西。',
  insight:'其实它并不是换掉了什么，反而只是换了个看的角度 —— 同一个声音，从「随时间起伏」改成「由哪几个音高组成」。',
  scene:'你在钢琴上同时按下三个键，耳朵里听到的是一个混合的声音。它告诉你：这三个声音可以各自被单独指出来，一个都不差。',
  p:[]},
 '正则化': {s:'方程的解不唯一时，用一条额外的偏好把答案钉住。',
  common:'大多数人以为：正则化就是机器学习里「加个惩罚项、防止过拟合」。',
  insight:'其实它并不是模型的专利，反而来自更早的数学：数据不够多的时候答案本来就不唯一，你必须先声明你偏好哪一种。',
  scene:'给你一个方程、两个未知数，满足它的答案有整整一条直线那么多。你得补上「我要离原点最近的那个」，答案才缩成一个点。',
  p:[]},
 '新教伦理': {s:'韦伯的说法：加尔文宗的救赎焦虑，意外养成了资本主义的工作伦理。',
  common:'大多数人以为：新教伦理就是「基督徒勤俭节约、反对享乐」的一套道德说教。',
  insight:'其实它并不是在提倡赚钱，恰恰相反 —— 它要求人拼命工作，又禁止享受成果，于是利润只能被不断投回生产。',
  scene:'十六世纪的一个商人赚了一笔钱，却不能花在自己身上：不能赴宴、不能穿好衣服。于是这笔钱只剩一个去处 —— 再做一笔。',
  p:[]},
 '印象派': {s:'一群被官方沙龙拒绝的画家，把当时眼睛看到的光直接画了出来。',
  common:'大多数人以为：印象派就是画得模糊、看不清细节的风景画。',
  insight:'其实它并不是画得潦草，反而是一次刻意的取舍 —— 放弃画「那个东西是什么」，改画「光此刻是怎么落上去的」。',
  scene:'1874 年，一个人站在展厅里凑近看那幅日出：没有轮廓，只有一堆笔触。他退后三步，港口忽然出现了。',
  p:[]}
};

var CHILDREN = {
 '梯度下降': [['损失函数','前置','不知道损失，就不知道往哪走','我怎么知道自己现在有多差？'],['学习率','参数','它决定每一步迈多大','一步到底该迈多大？'],['反向传播','上游','梯度到底是怎么算出来的','这个"坡度"是谁算出来的？'],['局部最优','陷阱','为什么会卡住出不来','卡在坑里出不来怎么办？']],
 '机器学习': [['损失函数','目标','一切训练都在降低它'],['学习率','参数','调整的步子有多大'],['过拟合','陷阱','背下来 ≠ 学会了'],['训练集','要素','模型吃进去的数据']],
 '损失函数': [['均方误差','变体','回归任务常用的尺子'],['交叉熵','变体','分类任务常用的尺子']],
 '学习率': [['学习率衰减','技巧','越接近谷底，步子越要小','能不能让它自己越走越小？'],['动量','技巧','给下降加一点惯性','为什么要在下坡路上加惯性？']],
 '反向传播': [['链式法则','数学基础','复合函数求导的规则'],['计算图','工程实现','把运算画成图来自动求导']],
 '局部最优': [['鞍点','概念','梯度为零，却不是最低点'],['凸优化','出路','如果问题是凸的就不必担心']],
 '随机梯度下降': [['批量大小','参数','每次用多少样本更新']],
 '过拟合': [['正则化','对策','给模型戴上镣铐'],['交叉验证','对策','换一份数据继续考它']],
 '训练集': [['验证集','分工','用来挑超参数的那份'],['测试集','分工','最后才准碰的那份']],
 '期权是什么': [['看涨期权','类型','赌它会涨'],['看跌期权','类型','赌它会跌'],['行权价','要素','约定的买卖价格'],['隐含波动率','要素','市场对未来的不安程度']],
 '傅里叶变换': [['频率','概念','它把信号拆成的那个维度'],['时域与频域','对比','同一件事的两种看法'],['卷积定理','延伸','为什么滤波在频域里变成乘法']],
 '正则化': [['不适定问题','前置','数学里它真正要救的那个场'],['L1 与 L2','变体','不同的偏好给出不同的答案'],['λ 怎么选','参数','这条偏好应该有多强']],
 '新教伦理': [['预定论','前置','救赎焦虑是从哪来的'],['天职观','概念','工作为什么变成了义务'],['世俗禁欲','机制','赚了钱却不能花']],
 '印象派': [['外光画法','技巧','为什么要跑到户外去画'],['笔触','技巧','为什么画得「不完整」'],['沙龙落选展','背景','被拒之后他们自己办了展']]
};

var KNOWN = {
 '梯度':['梯度','概念','它到底是哪个方向'],'异常值':['异常值','陷阱','一个点就能带偏整条线'],
 'Softmax':['Softmax','工具','把分数变成概率'],'均方误差':['均方误差','变体','回归任务常用的尺子'],
 '交叉熵':['交叉熵','变体','分类任务常用的尺子'],'损失函数':['损失函数','前置','不知道损失就不知道往哪走'],
 '学习率':['学习率','参数','它决定每一步迈多大'],'随机梯度下降':['随机梯度下降','变体','数据太多时的做法'],
 '批量大小':['批量大小','参数','每次用多少样本更新'],'行权价':['行权价','要素','约定的买卖价格'],
 '隐含波动率':['隐含波动率','要素','市场对未来的预期'],'反向传播':['反向传播','上游','梯度是怎么算出来的'],
 '正则化':['正则化','对策','给模型戴上镣铐'],'交叉验证':['交叉验证','对策','换一份数据继续考它'],
 '验证集':['验证集','分工','用来挑超参数的那份'],'测试集':['测试集','分工','最后才准碰的那份'],
 '局部最优':['局部最优','陷阱','为什么会卡住出不来'],'梯度下降':['梯度下降','概念','整个星团的原点'],
 '频率':['频率','概念','它把信号拆成的那个维度'],'预定论':['预定论','前置','救赎焦虑是从哪来的'],
 '天职观':['天职观','概念','工作为什么变成义务'],'外光画法':['外光画法','技巧','为什么跑到户外画'],
 '不适定问题':['不适定问题','前置','答案不唯一的那些方程']
};

var GENERIC_POOL = [
 ['它解决什么问题','动机','先知道它为什么存在'],
 ['核心思想','主干','一句话讲清它的骨架'],
 ['前置知识','前置','不懂这个就学不下去'],
 ['常见误解','陷阱','大多数人在这里想错'],
 ['实际应用','应用','它到底被用在哪'],
 ['进阶方向','进阶','想深入该往哪走'],
 ['关键术语','主干','绕不开的几个词'],
 ['基本假设','前提','它默认了什么成立'],
 ['历史脉络','背景','它是被什么问题逼出来的'],
 ['边界与限制','限制','它在哪儿会失效'],
 ['和它的近亲','比较','最容易混淆的那几个'],
 ['怎么练','方法','上手该从哪一步开始']
];
function genericSpecs(topic){
  var h = hashStr(topic), idx = [], i;
  for (i=0;i<GENERIC_POOL.length;i++) idx.push(i);
  for (i=idx.length-1;i>0;i--){ h = (h*1103515245 + 12345) & 0x7fffffff; var j = h % (i+1); var t = idx[i]; idx[i] = idx[j]; idx[j] = t; }
  var out = [];
  for (i=0;i<4;i++) out.push(GENERIC_POOL[idx[i]]);
  return out;
}
function contentOf(name, topic){
  if (CONTENT[name]) return CONTENT[name];
  return { s:'「' + name + '」是理解「' + topic + '」绕不开的一环。',
    p:['这一节要讲清楚的是：它为什么存在、它长什么样、以及它和「' + topic + '」的关系。',
       '你可以把它理解成地图上的一个地标 —— 单看它没有意义，只有配上通往它的那些路，它才有了位置。'] };
}
function childrenOf(name){ return CHILDREN[name] || []; }

/* ============ 建图 ============ */
function makeNode(cl, parent, label, rel, why, x, y){
  var id = uid();
  var n = { id:id, kind: parent ? 'concept' : 'question', label:label, cluster:cl.id,
    parentId: parent ? parent.id : null, x:x, y:y, rel:rel, why:why,
    visited:false, children:[], crossIds:[], manualIds:[] };
  NODES[id] = n;
  if (parent) parent.children.push(id);
  cl.nodeIds.push(id);
  indexAdd(n);
  return n;
}
/* 同一个概念被两个问题分别拽出来 → 各自一个投影，之间留一条"航线"（默认不画） */
function linkCross(n){
  var list = INDEX[n.label] || [];
  for (var i=0;i<list.length;i++){
    var o = NODES[list[i]];
    if (o.id === n.id || o.cluster === n.cluster) continue;
    n.crossIds.push(o.id);
    o.crossIds.push(n.id);
    EDGES.push({a:n.id, b:o.id, cluster:n.cluster, cross:true});
    markShared(n); markShared(o);
  }
}
function markShared(n){
  n.el && n.el.classList.add('shared');
  if (n.el && !n.el.querySelector('.mk')){
    var s = document.createElement('span');
    s.className = 'mk'; s.textContent = '◈';
    n.el.appendChild(s);
  }
}
function layoutChildren(cl, parent, specs){
  if (!specs || !specs.length) return;
  var isRoot = !parent.parentId;
  var base = isRoot ? -Math.PI/2 : Math.atan2(parent.y - cl.cy, parent.x - cl.cx);
  for (var i=0;i<specs.length;i++){
    var spec = specs[i];
    var a = isRoot ? base + i*(2*Math.PI/specs.length) : base + (i-(specs.length-1)/2)*0.85;
    var r = isRoot ? 205 + (i%2)*28 : 148 + (i%2)*24;
    var n = makeNode(cl, parent, spec[0], spec[1], spec[2], parent.x + Math.cos(a)*r, parent.y + Math.sin(a)*r);
    n.question = spec[3] || null;
    EDGES.push({a:parent.id, b:n.id, cluster:cl.id});
    linkCross(n);
  }
}
function createCluster(name, cx, cy, specs){
  var key = Object.keys(CLUSTERS).length;
  var id = 'c' + (key + 1);
  var cl = { id:id, name:name, cx:cx, cy:cy, hue:HUES[key % HUES.length], nodeIds:[], aliases:[] };
  CLUSTERS[id] = cl;
  var root = makeNode(cl, null, name, null, null, cx, cy);
  cl.rootId = root.id;
  layoutChildren(cl, root, specs);
  return cl;
}
function freeSpot(){
  var existing = [];
  for (var cid in CLUSTERS) existing.push(CLUSTERS[cid]);
  var radii = [1500, 1850, 2250, 2700, 3200], best = null, bestD = -1;
  for (var ri=0; ri<radii.length; ri++){
    for (var a=0; a<16; a++){
      var ang = a*(2*Math.PI/16) + ri*0.29;
      var x = Math.cos(ang)*radii[ri], y = Math.sin(ang)*radii[ri]*0.62;
      var d = 1e9;
      for (var i=0;i<existing.length;i++){
        var dx = x-existing[i].cx, dy = y-existing[i].cy;
        var dd = Math.sqrt(dx*dx + dy*dy);
        if (dd < d) d = dd;
      }
      if (d > 900) return {x:x, y:y};
      if (d > bestD){ bestD = d; best = {x:x, y:y}; }
    }
  }
  return best || {x:0, y:0};
}

/* ============ 渲染 ============ */
var world, linksSvg, viewport;
/* 三档层级：0 = 星团根（恒星）、1 = 根直接拽出的概念（行星）、≥2 = 更远（卫星） */
function depthOf(n){
  var d = 0, p = n.parentId;
  while (p && NODES[p] && d < 12){ d++; p = NODES[p].parentId; }
  return d;
}
function applyTier(n, el){
  var d = depthOf(n);
  el.classList.toggle('root', d === 0);
  el.classList.toggle('t1', d === 1);
  el.classList.toggle('visited', !!n.visited);
  el.classList.toggle('fact', n.kind === 'fact');   /* 从库里恢复的「读过」状态也要补回样式 */
  el.setAttribute('data-d', String(Math.min(d, 2)));
}
function mount(){
  for (var i=0;i<EDGES.length;i++){
    var e = EDGES[i];
    if (e.el) continue;
    var ln = document.createElementNS('http://www.w3.org/2000/svg','line');
    ln.setAttribute('x1', NODES[e.a].x); ln.setAttribute('y1', NODES[e.a].y);
    ln.setAttribute('x2', NODES[e.b].x); ln.setAttribute('y2', NODES[e.b].y);
    ln.dataset.id = e.a + '_' + e.b;
    var isBridgeEdge = (NODES[e.a] && NODES[e.a].kind === 'bridge') || (NODES[e.b] && NODES[e.b].kind === 'bridge');
    if (isBridgeEdge) ln.setAttribute('class', e.cross ? 'cross bridge' : 'bridge');
    else if (e.cross) ln.setAttribute('class', 'cross');
    linksSvg.appendChild(ln);
    e.el = ln;
  }
  for (var id in NODES){
    var n = NODES[id];
    if (n.el){ applyTier(n, n.el); continue; }
    var d = document.createElement('div');
    d.className = 'node';
    if (n.kind === 'question') d.classList.add('q');
    if (n.kind === 'bridge') d.classList.add('bridge');
    if (n.kind === 'fact') d.classList.add('fact');
    applyTier(n, d);                       /* 0 恒星 / 1 行星 / ≥2 卫星：配色全部交给 CSS 的 --f-* */
    if (n.crossIds && n.crossIds.length) d.classList.add('shared');
    d.style.left = n.x + 'px';
    d.style.top  = n.y + 'px';
    var _cl = CLUSTERS[n.cluster];
    if (!_cl) continue;                       /* 宁可少画一个节点，也不能让整页崩掉 */
    d.style.setProperty('--h', String(_cl.hue));
    var inner = '';
    if (n.kind === 'question') inner += '<span class="qmk">✦</span>';
    if (n.kind === 'bridge') inner += '<span class="bmk">⇄</span>';
    if (n.kind === 'fact') inner += '<span class="fmk">◆</span>';
    inner += shortLabel(n.label);
    if (n.crossIds && n.crossIds.length) inner += '<span class="mk">◈</span>';
    if (n.rel) inner += '<span class="rel">' + n.rel + '</span>';
    d.innerHTML = inner;
    d.dataset.id = id;
    d.addEventListener('mousedown', function(ev){
      ev.stopPropagation();
      startClusterDrag(NODES[this.dataset.id].cluster, ev);
    });
    d.addEventListener('click', function(ev){
      ev.stopPropagation();
      if (suppressClick){ suppressClick = false; return; }
      var nid = this.dataset.id;
      if (laneForced){ laneClick(nid); return; }
      openNode(nid);
      focusNode(nid, Math.max(V.k, 1.0));
    });
    d.addEventListener('contextmenu', function(ev){
      ev.preventDefault(); ev.stopPropagation();
      if (askDeleteHook) askDeleteHook(this.dataset.id);
    });
    world.appendChild(d);
    n.el = d;
  }
  mmDirty = true;
  updateMinimap();
  scheduleSave();
}
function redrawEdges(only){
  for (var i=0;i<EDGES.length;i++){
    var e = EDGES[i];
    if (!e.el) continue;
    if (only && !only[e.a] && !only[e.b]) continue;
    var a = NODES[e.a], b = NODES[e.b];
    e.el.setAttribute('x1', a.x); e.el.setAttribute('y1', a.y);
    e.el.setAttribute('x2', b.x); e.el.setAttribute('y2', b.y);
  }
}
function revealNode(id, delay){
  var n = NODES[id];
  setTimeout(function(){ if (n.el) n.el.classList.add('show'); }, delay);
}
function revealCluster(cl, base){
  revealNode(cl.rootId, base);
  var i = 0;
  for (var k in NODES){
    if (NODES[k].cluster === cl.id && NODES[k].parentId) revealNode(k, base + 260 + (i++)*140);
  }
}

/* ============ 视图 ============ */
var V = {px:0, py:0, k:1};
var animId = null, _vQueued = false, _dragQueued = false, _dragQ = null, _isFar = false;

/* 拖拽 / 滚轮时不要每次事件都重画：高回报率鼠标一秒能报上千次 mousemove，
   合并到下一帧只画一次，位置仍然是最后那一个，手感反而更顺。
   另外 far（缩得很远时整体变暗）加迟滞：0.58 才进入、0.70 才退出，
   免得停在 0.62 附近来回抖，每抖一次都是五十个节点重算样式。 */
function applySoon(){
  if (_vQueued) return;
  _vQueued = true;
  requestAnimationFrame(function(){ _vQueued = false; apply(); });
}
function moveClusterSoon(cid, nx, ny){
  _dragQ = { cid: cid, nx: nx, ny: ny };
  if (_dragQueued) return;
  _dragQueued = true;
  requestAnimationFrame(function(){
    _dragQueued = false;
    var q = _dragQ; _dragQ = null;
    if (q) moveCluster(q.cid, q.nx, q.ny);
  });
}
function apply(){
  world.style.transform = 'translate(' + V.px + 'px,' + V.py + 'px) scale(' + V.k + ')';
  var wantFar = _isFar ? (V.k < 0.70) : (V.k < 0.58);
  if (wantFar !== _isFar){ _isFar = wantFar; document.body.classList.toggle('far', _isFar); }
  updateMinimap();
}
function setView(x, y, k, animate){
  var vw = viewport.clientWidth, vh = viewport.clientHeight;
  var tx = vw/2 - x*k, ty = vh/2 - y*k;
  if (!animate){ V.px = tx; V.py = ty; V.k = k; apply(); return; }
  var s = {x:V.px, y:V.py, k:V.k}, t0 = performance.now(), dur = 700;
  if (animId) cancelAnimationFrame(animId);
  function step(t){
    var p = Math.min(1, (t - t0)/dur), e = 1 - Math.pow(1-p, 3);
    V.px = s.x + (tx - s.x)*e; V.py = s.y + (ty - s.y)*e; V.k = s.k + (k - s.k)*e;
    apply();
    animId = (p < 1) ? requestAnimationFrame(step) : null;
  }
  animId = requestAnimationFrame(step);
}
function focusNode(id, k){
  var n = NODES[id];
  setView(n.x, n.y, clamp(k, 0.32, 2.4), true);
}
function bounds(){
  var minX=1e9,maxX=-1e9,minY=1e9,maxY=-1e9;
  for (var id in NODES){
    if (hiddenIds[id]) continue;
    var n = NODES[id], w = n.label.length*15 + 46;
    minX = Math.min(minX, n.x - w/2); maxX = Math.max(maxX, n.x + w/2);
    minY = Math.min(minY, n.y - 24);  maxY = Math.max(maxY, n.y + 24);
  }
  for (var cid in CLUSTERS){ var cl = CLUSTERS[cid]; minY = Math.min(minY, cl.cy - 320); }
  if (minX > maxX) return {minX:-400,maxX:400,minY:-300,maxY:300};
  return {minX:minX,maxX:maxX,minY:minY,maxY:maxY};
}
function fitAll(){
  var b = bounds(), pad = 190;
  var vw = viewport.clientWidth, vh = viewport.clientHeight;
  var k = clamp(Math.min(vw/(b.maxX-b.minX+pad*2), vh/(b.maxY-b.minY+pad*2)), 0.2, 1.1);
  setView((b.minX+b.maxX)/2, (b.minY+b.maxY)/2, k, true);
}

/* ============ 小地图 ============ */
var mmInner, mmView, minimap, mmDots = {}, mmDirty = true;
function mmGeo(){
  var b = bounds(), pad = 10, mw = 184, mh = 124;
  var s = Math.min((mw-pad*2)/Math.max(1,(b.maxX-b.minX)), (mh-pad*2)/Math.max(1,(b.maxY-b.minY)));
  var offx = pad + ((mw-pad*2) - (b.maxX-b.minX)*s)/2;
  var offy = pad + ((mh-pad*2) - (b.maxY-b.minY)*s)/2;
  return {b:b, s:s, offx:offx, offy:offy};
}
/* 小地图：圆点元素复用，只改样式 —— 之前每帧重建 innerHTML 是卡顿的主因 */
function updateMinimap(){
  if (!mmInner) return;
  var g = mmGeo(), b = g.b, s = g.s, offx = g.offx, offy = g.offy;
  if (mmDirty){
  var seen = {};
  for (var id in NODES){
    if (hiddenIds[id]) continue;
    var n = NODES[id];
    var el = mmDots[id];
    if (!el){
      el = document.createElement('div');
      el.className = 'mm-dot';
      var _mc = CLUSTERS[n.cluster];
      if (!_mc) continue;
      el.style.background = 'hsl(' + _mc.hue + ',70%,72%)';
      mmInner.appendChild(el);
      mmDots[id] = el;
    }
    var r = n.parentId ? 1.7 : 4;                   /* 缩略图里根节点也放大一号 */
    el.style.width = (r*2) + 'px';
    el.style.height = (r*2) + 'px';
    el.style.left = (offx + (n.x - b.minX)*s) + 'px';
    el.style.top  = (offy + (n.y - b.minY)*s) + 'px';
    el.style.opacity = n.parentId ? (n.visited ? 0.95 : 0.5) : 1;
    seen[id] = 1;
  }
  for (var k in mmDots){
    if (!seen[k]){ if (mmDots[k].parentNode) mmDots[k].parentNode.removeChild(mmDots[k]); delete mmDots[k]; }
  }
  mmDirty = false;
  }
  mmView.style.left = (offx + ((-V.px)/V.k - b.minX)*s) + 'px';
  mmView.style.top  = (offy + ((-V.py)/V.k - b.minY)*s) + 'px';
  mmView.style.width = (viewport.clientWidth / V.k * s) + 'px';
  mmView.style.height = (viewport.clientHeight / V.k * s) + 'px';
}
/* 补间过程中只挪"正在动的那几个"圆点：全图几百个点每帧重写一遍是白费的 */
function mmMoveOnly(moves){
  if (!mmInner || !moves.length) return;
  var g = mmGeo(), b = g.b, s = g.s, offx = g.offx, offy = g.offy;
  for (var i=0;i<moves.length;i++){
    var el = mmDots[moves[i].node.id];
    if (!el) continue;
    el.style.left = (offx + (moves[i].node.x - b.minX)*s) + 'px';
    el.style.top  = (offy + (moves[i].node.y - b.minY)*s) + 'px';
  }
}

/* ============ 闪卡：从讲义派生，零 API 成本 ============ */
var panelTab = 'lecture', fcList = [], fcIdx = 0;
function cardsFor(n){
  var L = LECTURES[n.id];
  if (!L){ var cl = CLUSTERS[n.cluster]; L = contentOf(n.label, cl ? cl.name : ''); }
  if (!L) return [];
  var out = [], name = n.label;
  var one = L.insight || L.s;
  if (one) out.push({ tag: '一句话', q: '一句话讲清「' + name + '」', a: one });
  var wrong = [];
  if (L.common) wrong.push(L.common);
  if (L.misconceptions && L.misconceptions.length) wrong = wrong.concat(L.misconceptions);
  if (wrong.length) out.push({ tag: '易错', q: '大多数人在这里是怎么想错的？', a: wrong.join('　') });
  if (L.bounds) out.push({ tag: '边界', q: '「' + name + '」在什么时候不成立？', a: L.bounds });
  if (L.formula && L.formula.tex) out.push({ tag: '公式', q: '写出「' + name + '」的公式，并说清每个符号', a: null, formula: L.formula });
  if (L.scene) out.push({ tag: '画面', q: '给一个不出现任何专业名词的具体画面', a: L.scene });
  return out;
}
function updateTabCount(k){
  var b = document.querySelector('#ptabs button[data-tab="cards"]');
  if (b) b.textContent = k ? ('闪卡 ' + k) : '闪卡';
}
function paintCard(){
  var c = fcList[fcIdx];
  if (!c) return;
  var card = document.getElementById('fcCard');
  if (!card) return;
  card.classList.remove('flipped');
  document.getElementById('fcTag').textContent = c.tag;
  document.getElementById('fcQ').textContent = c.q;
  var A = document.getElementById('fcA');
  A.innerHTML = '';
  if (c.formula){
    var tex = document.createElement('div');
    tex.className = 'tex';
    tex.setAttribute('data-tex', c.formula.tex);
    tex.textContent = c.formula.tex;
    A.appendChild(tex);
    if (c.formula.read){ var r = document.createElement('div'); r.className = 'fc-read'; r.textContent = '读作：' + c.formula.read; A.appendChild(r); }
    if (c.formula.symbols){
      for (var i=0;i<c.formula.symbols.length;i++){
        var s = document.createElement('div'); s.className = 'fc-sym';
        var b = document.createElement('b'); b.textContent = c.formula.symbols[i][0];
        s.appendChild(b); s.appendChild(document.createTextNode(' ' + c.formula.symbols[i][1]));
        A.appendChild(s);
      }
    }
    renderMath(A);
  } else {
    A.textContent = c.a || '';
  }
  document.getElementById('fcPos').textContent = (fcIdx + 1) + ' / ' + fcList.length;
}
function showCards(){
  var n = NODES[currentId];
  if (!n) return;
  fcList = cardsFor(n);
  fcIdx = 0;
  updateTabCount(fcList.length);
  if (!fcList.length){
    pbody.innerHTML = '<p class="lanenote">这张卡还没有内容 —— 等讲义生成完，再点「闪卡」。</p>';
    return;
  }
  pbody.innerHTML =
    '<div class="fc"><div class="fc-card" id="fcCard"><div class="fc-inner">' +
      '<div class="fc-face fc-front"><div class="fc-tag" id="fcTag"></div><div class="fc-text" id="fcQ"></div><div class="fc-hint">点击卡片翻面 · 空格键</div></div>' +
      '<div class="fc-face fc-back"><div class="fc-tag">答案</div><div class="fc-text" id="fcA"></div></div>' +
    '</div></div>' +
    '<div class="fc-bar"><button id="fcPrev">←</button><span id="fcPos"></span><button id="fcNext">→</button></div></div>';
  pbody.scrollTop = 0;
  paintCard();
  document.getElementById('fcCard').addEventListener('click', flipCard);
  document.getElementById('fcPrev').addEventListener('click', function(e){ e.stopPropagation(); moveCard(-1); });
  document.getElementById('fcNext').addEventListener('click', function(e){ e.stopPropagation(); moveCard(1); });
}
function flipCard(){
  var c = document.getElementById('fcCard');
  if (c) c.classList.toggle('flipped');
}
function moveCard(d){
  if (!fcList.length) return;
  fcIdx = (fcIdx + d + fcList.length) % fcList.length;
  paintCard();
}
function setTab(t){
  panelTab = t;
  var bs = document.querySelectorAll('#ptabs button');
  for (var i=0;i<bs.length;i++) bs[i].classList.toggle('on', bs[i].dataset.tab === t);
  if (t === 'cards') showCards();
  else if (currentId) openNode(currentId, false);
}
document.addEventListener('keydown', function(e){
  if (panelTab !== 'cards' || !panel || !panel.classList.contains('open')) return;
  var ae = document.activeElement;
  if (ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA')) return;
  if (e.key === 'ArrowLeft') moveCard(-1);
  else if (e.key === 'ArrowRight') moveCard(1);
  else if (e.key === ' ' || e.key === 'Spacebar'){ e.preventDefault(); flipCard(); }
});

/* ============ 手动航线：在航线模式下点两个节点把它们连起来 ============ */
var lanePick = null;
function laneEdge(a, b){
  for (var i=0;i<EDGES.length;i++){
    var e = EDGES[i];
    if (!e.cross) continue;
    if ((e.a === a && e.b === b) || (e.a === b && e.b === a)) return e;
  }
  return null;
}
function clearPick(){
  if (lanePick && NODES[lanePick] && NODES[lanePick].el) NODES[lanePick].el.classList.remove('picked');
  lanePick = null;
}
function addManualLane(a, b){
  var na = NODES[a], nb = NODES[b];
  if (!na || !nb) return;
  if (!na.manualIds) na.manualIds = [];
  if (!nb.manualIds) nb.manualIds = [];
  if (na.manualIds.indexOf(b) < 0) na.manualIds.push(b);
  if (nb.manualIds.indexOf(a) < 0) nb.manualIds.push(a);
  var e = { a:a, b:b, cluster:na.cluster, cross:true, manual:true };
  EDGES.push(e);
  var ln = document.createElementNS('http://www.w3.org/2000/svg','line');
  ln.setAttribute('x1', na.x); ln.setAttribute('y1', na.y);
  ln.setAttribute('x2', nb.x); ln.setAttribute('y2', nb.y);
  ln.dataset.id = a + '_' + b;
  ln.setAttribute('class', 'cross manual hot');
  linksSvg.appendChild(ln);
  e.el = ln;
  setTimeout(function(){ if (ln.parentNode) ln.classList.remove('hot'); }, 1800);
}
function removeManualLane(a, b){
  for (var i=EDGES.length-1;i>=0;i--){
    var e = EDGES[i];
    if (!e.manual) continue;
    if ((e.a === a && e.b === b) || (e.a === b && e.b === a)){
      if (e.el && e.el.parentNode) e.el.parentNode.removeChild(e.el);
      EDGES.splice(i,1);
    }
  }
  var na = NODES[a], nb = NODES[b];
  if (na && na.manualIds){ var k = na.manualIds.indexOf(b); if (k >= 0) na.manualIds.splice(k,1); }
  if (nb && nb.manualIds){ var k2 = nb.manualIds.indexOf(a); if (k2 >= 0) nb.manualIds.splice(k2,1); }
}
function laneClick(id){
  if (!lanePick){
    lanePick = id;
    if (NODES[id].el) NODES[id].el.classList.add('picked');
    showToast('再点一个节点，把它和「' + shortLabel(NODES[id].label, 10) + '」连起来');
    return;
  }
  if (lanePick === id){ clearPick(); showToast('已取消'); return; }
  var a = lanePick;
  clearPick();
  var ex = laneEdge(a, id);
  if (ex && ex.manual){ removeManualLane(a, id); showToast('这条航线已删除'); return; }
  if (ex){ showToast('这两个之间已经有航线了'); return; }
  addManualLane(a, id);
  showToast('航线已添加 —— 紫色是 AI 找到的，蓝色是你连的');
}
document.addEventListener('keydown', function(e){
  if (e.key === 'Escape' && lanePick){ clearPick(); showToast('已取消连线'); }
});

/* ---------- 双链：让 AI 说清两个节点之间是什么关系 ----------
   只回两行 ##TITLE / ##REL。和 server.js 的 LINK_RULES 逐字一致，
   否则经服务端和双击打开会给两种结果。 */
var LINK_RULES_CLIENT = [
  '你在帮用户把一个知识星图上的两个节点连起来。用户认为它们有关系，你要用一句话说清是什么关系，并给它一个短名字。',
  '',
  '【输出格式：只有两行，不要任何其他文字，不要 markdown，不要代码块】',
  '##TITLE <不超过 12 个字，能当这条连线标签用的短名，例如「同一个硬币的两面」>',
  '##REL <一句话，不超过 40 字，说清 A 和 B 是什么关系>',
  '',
  '【硬性规则】',
  '1. 关系必须是具体的：谁是谁的前提、谁是谁的特例、同一件事的两个层面、一个用来解释另一个……',
  '2. 不许写「它们有关联」「互相影响」这类放在任何两个东西上都成立的空话。',
  '3. 如果这两者其实没有真正的关系，就在 ##REL 里直说「严格说这两者没有直接关系」，不要硬编。',
  '4. 不要分别复述 A 是什么、B 是什么 —— 只讲它们之间。'
].join('\n');

function parseLinkText(t){
  var o = { title: '', rel: '' };
  var ls = String(t || '').split('\n');
  for (var i = 0; i < ls.length; i++){
    var s = ls[i].trim();
    if (s.indexOf('##TITLE') === 0) o.title = s.slice(7).trim();
    else if (s.indexOf('##REL') === 0) o.rel = s.slice(5).trim();
  }
  return o;
}

function askLaneRel(key){
  var q = String(key).split('|'), a = q[0], b = q[1];
  var na = NODES[a], nb = NODES[b];
  if (!na || !nb) return;
  var box = pbody.querySelector('[data-lrel="' + key + '"]');
  if (!box) return;
  if (!laneEdge(a, b)) addManualLane(a, b);
  var line = laneEdge(a, b);
  var acc = '';

  function paint(txt, busy){
    var o = parseLinkText(txt);
    var el = box.querySelector('.lrp');
    if (!el){ el = document.createElement('p'); el.className = 'lrp'; box.appendChild(el); }
    if (o.rel){
      el.classList.remove('lrbusy');
      el.innerHTML = (o.title ? '<span class="lrtitle">' + escHtml(o.title) + '</span>' : '') + escHtml(o.rel);
    } else if (busy){
      el.classList.add('lrbusy');
      el.textContent = o.title ? ('「' + o.title + '」…') : '正在想这两个之间是什么关系…';
    }
  }
  function feed(chunk){ acc += chunk; paint(acc, true); }

  function done(txt){
    var o = parseLinkText(txt);
    if (!o.rel){
      paint(acc, false);
      var el = box.querySelector('.lrp');
      if (el){ el.classList.add('lrbusy'); el.textContent = '这一句没接上，再点一次试试。'; }
      return;
    }
    line.rel = o.rel;
    line.rt = o.title || '';
    if (line.el) line.el.classList.add('labeled');
    paint(txt, false);
    var lrs = box.querySelector('.lrs');
    if (lrs){ lrs.innerHTML = '<button data-lrel-go="' + key + '">让它再说一句</button> · <button class="lrnew" data-lrel-cut="' + key + '">断掉这条线</button>'; }
    bindLrelBox(box, key);
    scheduleSave();
    showToast('这条线有名字了：' + shortLabel(o.title || o.rel, 18));
  }
  function fail(msg){
    var el = box.querySelector('.lrp');
    if (el){ el.classList.add('lrbusy'); el.textContent = '生成失败：' + msg; }
  }

  paint('', true);

  if (DIRECT){
    var cfg = cfgStore(), key0 = cfg.apiKey || '';
    if (!key0){ fail('还没有配置 API Key'); if (typeof cfgOpen === 'function') cfgOpen(); return; }
    fetch(stripSlash(cfg.baseUrl || 'https://api.deepseek.com/v1') + '/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + key0 },
      body: JSON.stringify({
        model: cfg.model || 'deepseek-chat',
        messages: [{ role: 'system', content: LINK_RULES_CLIENT },
                   { role: 'user', content: '节点 A：' + na.label + '\n节点 B：' + nb.label + '\n\n这两者之间是什么关系？' }],
        stream: true, temperature: 0.5
      })
    }).then(function(res){
      if (!res.ok) return res.text().then(function(t){ throw new Error('HTTP ' + res.status + ' · ' + t.slice(0, 120)); });
      var rd = res.body.getReader(), dec = new TextDecoder(), sse = '';
      function pump(){
        return rd.read().then(function(r){
          if (r.done){ done(acc); return; }
          sse += dec.decode(r.value, { stream: true });
          var i, out = '';
          while ((i = sse.indexOf('\n')) >= 0){
            var ln = sse.slice(0, i).trim(); sse = sse.slice(i + 1);
            if (ln.slice(0, 5) !== 'data:') continue;
            var dd = ln.slice(5).trim();
            if (dd === '[DONE]') continue;
            try { var j = JSON.parse(dd); var c = j.choices && j.choices[0] && j.choices[0].delta && j.choices[0].delta.content; if (c) out += c; } catch (e) {}
          }
          if (out) feed(out);
          return pump();
        });
      }
      return pump();
    }).catch(function(e){ fail(e && e.message ? e.message : String(e)); });
    return;
  }

  var ctl = (typeof AbortController === 'function') ? new AbortController() : null;
  var guard = setTimeout(function(){
    if (ctl) ctl.abort();
    fail('等了 45 秒还没回话（/api/link）。看看 server.js 是不是还在跑。');
  }, 45000);
  fetch('/api/link', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ a: na.label, b: nb.label, nodeId: a, topic: (CLUSTERS[na.cluster] || {}).name || '' }),
    signal: ctl ? ctl.signal : undefined
  }).then(function(res){
    if (!res.ok){
      return res.text().then(function(t){ throw new Error('HTTP ' + res.status + ' · ' + String(t).slice(0, 120)); });
    }
    if (!res.body) throw new Error('浏览器拿不到流式响应');
    var rd = res.body.getReader(), dec = new TextDecoder();
    function pump(){
      return rd.read().then(function(r){
        if (r.done){ clearTimeout(guard); done(acc); return; }
        feed(dec.decode(r.value, { stream: true }));
        return pump();
      });
    }
    return pump();
  }).catch(function(e){
    clearTimeout(guard);
    if (e && e.name === 'AbortError') return;
    if (window.console && console.error) console.error('[link]', e);
    fail(e && e.message ? e.message : String(e));
  });
}

/* 卡片里的小按钮绑定（openNode 里统一绑一次，重说之后就地重绑这一次） */
function bindLrelBox(box, key){
  var go = box.querySelector('[data-lrel-go]');
  if (go) go.onclick = function(){ askLaneRel(this.dataset.lrelGo); };
  var cut = box.querySelector('[data-lrel-cut]');
  if (cut) cut.onclick = function(){
    var q2 = this.dataset.lrelCut.split('|');
    removeManualLane(q2[0], q2[1]);
    scheduleSave(); openNode(q2[0], false); showToast('这条线断掉了');
  };
}

/* ============ 聚焦模式：只显示你走过的路 ============ */
var focusMode = true, hiddenIds = {};
function refreshVisibility(){
  if (!focusMode || laneForced){
    hiddenIds = {};
    for (var a in NODES){ if (NODES[a].el) NODES[a].el.classList.remove('dim'); }
    for (var b=0;b<EDGES.length;b++){ if (EDGES[b].el) EDGES[b].el.classList.remove('dim'); }
    mmDirty = true; updateMinimap();
    return;
  }
  var keep = {}, cur = currentId ? NODES[currentId] : null;
  hiddenIds = {};
  for (var id in NODES){
    var n = NODES[id];
    var vis = false;
    if (!n.parentId) vis = true;                                  /* 星团原点永远在 */
    if (n.visited) vis = true;                                    /* 走过的路永远在 */
    if (n.rel === '追问') vis = true;                             /* 你亲口问过的 */
    if (cur && (n.id === cur.id || n.parentId === cur.id)) vis = true;  /* 当前节点的下一步 */
    keep[id] = vis;
    if (!vis) hiddenIds[id] = 1;
    if (n.el) n.el.classList.toggle('dim', !vis);
  }
  for (var j=0;j<EDGES.length;j++){
    var e = EDGES[j];
    if (!e.el) continue;
    e.el.classList.toggle('dim', !(keep[e.a] && keep[e.b]));
  }
  mmDirty = true; updateMinimap();
}

/* ============ 航线显隐 ============ */
var laneForced = false, laneBtn;
function setLanes(on){
  document.body.classList.toggle('lanes-on', !!on);
  if (laneBtn) laneBtn.classList.toggle('active', !!on);
}
function autoLanes(){
  if (laneForced){ setLanes(true); return; }
  var n = currentId ? NODES[currentId] : null;
  setLanes(!!(n && ((n.crossIds && n.crossIds.length) || (n.manualIds && n.manualIds.length)) && laneBtn));
}

/* ============ 面板 ============ */
var panel, pbody, crumbEl, currentId = null, historyStack = [];
function renderLecture(txt){
  return txt.replace(new RegExp('<t>(.+?)</t>','g'), '<span class="term" data-term="$1">$1</span>');
}
function openNode(id, push){
  var n = NODES[id];
  if (!n) return;
  var fresh = !n.visited;
  if (push !== false && currentId && currentId !== id) historyStack.push(currentId);
  currentId = id;
  n.visited = true;
  if (n.el) n.el.classList.add('visited');

  var lines = linksSvg.querySelectorAll('line');
  for (var i=0;i<lines.length;i++){
    var pid = lines[i].dataset.id.split('_');
    lines[i].classList.toggle('hot', pid[0] === id || pid[1] === id);
  }

  var cl = CLUSTERS[n.cluster];
  if ((LIVE || DIRECT) && !LECTURES[n.id]){ renderLive(n, cl); autoLanes(); refreshVisibility(); if (panelTab === 'cards') showCards(); return; }
  var ct = LECTURES[n.id] || contentOf(n.label, cl.name);
  var CU = ct.ui || {};
  var crumb = [], cur = n;
  while (cur){ crumb.unshift(shortLabel(cur.label, 14)); cur = cur.parentId ? NODES[cur.parentId] : null; }
  crumbEl.textContent = crumb.join('  ›  ');

  var html = '';
  if (n.kind === 'fact') html += '<div class="badge qb factb">事实 · 一句话就够</div>';
  else if (n.kind === 'question') html += '<div class="badge qb">' + (n.parentId ? '你的追问' : '问题原点') + '</div>';
  else html += '<div class="badge">' + (n.rel || '概念') + (n.why ? ' · ' + n.why : '') + '</div>';
  if (n.parentId && NODES[n.parentId]){
    html += '<p class="fromline">你是从「' + shortLabel(NODES[n.parentId].label, 14) + '」这条路过来的' + (n.why ? ' · 重点在于：' + n.why : '') + '</p>';
  }
  html += '<h2>' + n.label + '</h2>';
  if (n.kind === 'fact' && ct.fact) {
    html += '<div class="factbox"><b>答案</b><div class="fans">' + renderLecture(ct.fact) + '</div>'
          + '<div class="fnote">这是一句话的事实 —— 想弄懂它为什么是这样，按下面的按钮，同一格会重新长成一份讲义。</div></div>';
  } else {
    html += '<p class="summary">' + ct.s + '</p>';
  }
  if (!n.parentId && cl.aliases && cl.aliases.length){
    html += '<p class="aliasline">你也可以这样问它：' + cl.aliases.join('　·　') + '</p>';
  }
  html += '<div class="lecture">';
  if (ct.moldName && ct.moldName !== '默认') html += '<div class="moldtag">这一份用：' + ct.moldName + '</div>';
  if (ct.insight){
    html += '<div class="rv insight"><b>' + uiTitle(CU, 'insighthead', '一句话洞察') + '</b>'
          + (ct.common ? '<span class="isk">' + renderLecture(ct.common) + '</span>' : '')
          + renderLecture(ct.insight) + '</div>';
    if (ct.list && ct.list.length){
      html += '<div class="sec rv lstsec"><div class="sech">' + uiTitle(CU, 'list', '清单') + '</div><ul class="lstset">';
      for (var li2=0; li2<ct.list.length; li2++) html += '<li><b>' + renderLecture(ct.list[li2].item) + '</b>' + (ct.list[li2].why ? '<span class="lstwhy">' + renderLecture(ct.list[li2].why) + '</span>' : '') + '</li>';
      html += '</ul></div>';
    }
    if (ct.scene) html += '<div class="sec rv"><div class="sech">' + uiTitle(CU, 'scene', '画面') + '</div><p>' + renderLecture(ct.scene) + '</p></div>';
    if (ct.mechanism){
      html += '<div class="sec rv"><div class="sech">' + uiTitle(CU, 'mech', '它是怎么工作的') + '</div>';
      for (var m=0;m<ct.mechanism.length;m++) html += '<p>' + renderLecture(ct.mechanism[m]) + '</p>';
      html += '</div>';
    }
    if (ct.formula){
      html += '<div class="fbox rv">';
      html += '<div class="tex" data-tex="' + ct.formula.tex + '">' + ct.formula.tex + '</div>';
      if (ct.formula.read) html += '<div class="fread">读作：' + ct.formula.read + '</div>';
      if (ct.formula.symbols) for (var fi=0;fi<ct.formula.symbols.length;fi++) html += '<div class="fsym"><b>' + ct.formula.symbols[fi][0] + '</b>' + ct.formula.symbols[fi][1] + '</div>';
      if (ct.formula.example) html += '<div class="fex">' + ct.formula.example + '</div>';
      html += '</div>';
    }
    if (ct.bounds) html += '<div class="sec rv"><div class="sech">' + uiTitle(CU, 'bounds', '它在什么时候失效') + '</div><p>' + renderLecture(ct.bounds) + '</p></div>';
    if (ct.misconceptions){
      html += '<div class="sec rv"><div class="sech">' + uiTitle(CU, 'mis', '常见误解') + '</div>';
      for (var mi=0;mi<ct.misconceptions.length;mi++) html += '<p>' + renderLecture(ct.misconceptions[mi]) + '</p>';
      html += '</div>';
    }
  } else {
    for (var p=0;p<ct.p.length;p++) html += '<p class="rv">' + renderLecture(ct.p[p]) + '</p>';
  }
  html += '</div>';

  if (n.children.length){
    html += '<div class="kickerline">继续往下钻</div><div class="drills">';
    for (var c=0;c<n.children.length;c++){
      var ch = NODES[n.children[c]];
      if (ch.question) html += '<button class="asks" data-go="' + ch.id + '"><span class="askq">' + ch.question + '</span><span class="askc">' + shortLabel(ch.label, 12) + '</span></button>';
      else html += '<button data-go="' + ch.id + '">' + shortLabel(ch.label, 12) + '</button>';
    }
    html += '</div>';
  } else {
    if (n.kind !== 'fact') html += '<div class="kickerline">已经钻到底了 · 这里可以继续向 AI 追问</div>';
  }

  if (n.manualIds && n.manualIds.length){
    for (var mq=0; mq<n.manualIds.length; mq++){
      var mo = NODES[n.manualIds[mq]];
      if (!mo) continue;
      var le = laneEdge(n.id, mo.id) || {};
      var lk = n.id + '|' + mo.id;
      html += '<div class="lrel" data-lrel="' + lk + '">';
      html += '<button class="lrt" data-jump="' + mo.id + '" title="带我去这个节点">⌁ ' + shortLabel(mo.label, 14) + '</button>';
      if (le.rel){
        html += '<p class="lrp">' + (le.rt ? '<span class="lrtitle">' + escHtml(le.rt) + '</span>' : '') + escHtml(le.rel) + '</p>';
        html += '<p class="lrs"><button data-lrel-go="' + lk + '">让它再说一句</button> · <button data-lrel-cut="' + lk + '">断掉这条线</button></p>';
      } else {
        html += '<p class="lrp lrbusy">你连上了，但还没说清它俩是什么关系。</p>';
        html += '<p class="lrs"><button data-lrel-go="' + lk + '">让 AI 说一句 →</button> · <button data-lrel-cut="' + lk + '">断掉这条线</button></p>';
      }
      html += '</div>';
    }
  }

  if (n.crossIds && n.crossIds.length){
    var seen = {};
    html += '<div class="kickerline">同一个概念，也出现在</div>';
    html += '<p class="lanenote">它在这里是一个投影。另一个问题也把同一个概念拽了出来 —— 两个问题因此有了关系。</p>';
    html += '<div class="drills">';
    for (var q=0;q<n.crossIds.length;q++){
      var o = NODES[n.crossIds[q]];
      if (!o) continue;
      var oc = CLUSTERS[o.cluster];
      if (seen[oc.id]) continue;
      seen[oc.id] = 1;
      html += '<button class="lane" data-jump="' + o.id + '">✦ ' + shortLabel(oc.name, 12) + '</button>';
    }
    html += '</div>';
  }

  pbody.innerHTML = html;
  pbody.scrollTop = 0;
  panel.classList.add('open');
  if (n.kind === 'fact' && ct.fact) appendUpgrade(pbody, n);
  renderMath(pbody);

  var ps = pbody.querySelectorAll('.rv');
  if (fresh){
    var qi = 0;
    (function nextP(){
      if (qi >= ps.length) return;
      ps[qi].classList.add('on'); qi++;
      setTimeout(nextP, 145);
    })();
  } else {
    for (var pi=0; pi<ps.length; pi++) ps[pi].classList.add('on');
  }

  pbody.querySelectorAll('.term').forEach(function(t){
    t.addEventListener('click', function(){ drill(this.dataset.term, id); });
  });
  pbody.querySelectorAll('[data-go]').forEach(function(t){
    t.addEventListener('click', function(){
      openNode(this.dataset.go);
      focusNode(this.dataset.go, Math.max(V.k, 1.0));
      pulse(this.dataset.go);
    });
  });
  pbody.querySelectorAll('[data-jump]').forEach(function(t){
    t.addEventListener('click', function(){
      var oid = this.dataset.jump;
      openNode(oid);
      focusNode(oid, Math.max(V.k, 0.9));
      pulse(oid);
    });
  });
  pbody.querySelectorAll('[data-lrel-go]').forEach(function(t){
    t.addEventListener('click', function(){ askLaneRel(this.dataset.lrelGo); });
  });
  pbody.querySelectorAll('[data-lrel-cut]').forEach(function(t){
    t.addEventListener('click', function(){
      var q = this.dataset.lrelCut.split('|');
      removeManualLane(q[0], q[1]);
      scheduleSave(); openNode(id, false); showToast('这条线断掉了');
    });
  });
  autoLanes();
  refreshVisibility();
  updateTabCount(cardsFor(n).length);
  if (panelTab === 'cards') showCards();
  scheduleSave();
}
function pulse(id){
  var n = NODES[id];
  if (!n || !n.el) return;
  n.el.classList.remove('pulse'); void n.el.offsetWidth; n.el.classList.add('pulse');
}
function drill(term, fromId){
  var from = NODES[fromId];
  var cl = CLUSTERS[from.cluster];

  var list = INDEX[term] || [];
  for (var i=0;i<list.length;i++){
    var o = NODES[list[i]];
    if (!o || o.kind !== 'concept') continue;
    if (o.cluster === cl.id){ openNode(o.id); focusNode(o.id, Math.max(V.k,1.0)); pulse(o.id); return; }
  }

  var specs = childrenOf(term);
  if (!specs.length) specs = [ KNOWN[term] || [term, '延伸', '顺着这个词继续往下'] ];
  var a = from.parentId
    ? Math.atan2(from.y - cl.cy, from.x - cl.cx) + (from.children.length) * 0.9 - 0.9
    : -Math.PI/2 + from.children.length * 2.399;
  var r = from.parentId ? 150 : 210;
  var node = makeNode(cl, from, term, specs[0][1] || '相关', specs[0][2] || '从这里继续深入',
    from.x + Math.cos(a)*r, from.y + Math.sin(a)*r);
  EDGES.push({a:from.id, b:node.id, cluster:cl.id});
  var before = EDGES.length;
  linkCross(node);
  var madeLane = EDGES.length > before;
  mount();
  relayoutNode(from.id, true);
  revealNode(node.id, 60);
  openNode(node.id);
  pulse(node.id);
  if (madeLane){
    redrawEdges();
    showToast('两个问题拽出了同一个概念 · 已连上航线');
  }
}

/* ============ 提示 ============ */
var toastEl, toastTimer = null, toastAction = null;
function showToast(msg, actLabel, actFn){
  if (!toastEl) return;
  toastAction = (actLabel && actFn) ? actFn : null;
  toastEl.innerHTML = '';
  var _s = document.createElement('span'); _s.textContent = msg; toastEl.appendChild(_s);
  if (toastAction){
    var _b = document.createElement('button'); _b.className = 'tact'; _b.textContent = actLabel;
    _b.addEventListener('click', function(ev){
      ev.stopPropagation();
      var f = toastAction; toastAction = null;
      toastEl.classList.remove('on');
      if (f) f();
    });
    toastEl.appendChild(_b);
  }
  toastEl.classList.toggle('act', !!toastAction);
  toastEl.classList.add('on');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(function(){ toastEl.classList.remove('on'); toastAction = null; }, toastAction ? 7000 : 2600);
}

/* ============ 拖动 / 缩放 ============ */
var cdrag = null, suppressClick = false, onClusterDrop = null;
function startClusterDrag(clusterId, ev){
  var cl = CLUSTERS[clusterId];
  cdrag = { id:clusterId, sx:ev.clientX, sy:ev.clientY, ocx:cl.cx, ocy:cl.cy, moved:false };
  document.body.style.cursor = 'grabbing';
}
function moveCluster(cid, nx, ny){
  var cl = CLUSTERS[cid];
  var dx = nx - cl.cx, dy = ny - cl.cy;
  for (var i=0;i<cl.nodeIds.length;i++){
    var n = NODES[cl.nodeIds[i]];
    if (!n) continue;
    n.x += dx; n.y += dy;
    if (n.el){ n.el.style.left = n.x + 'px'; n.el.style.top = n.y + 'px'; }
  }
  cl.cx = nx; cl.cy = ny;
  if (cl.labelEl){ cl.labelEl.style.left = nx + 'px'; cl.labelEl.style.top = (ny - 300) + 'px'; }
  mmDirty = true;
  redrawEdges(); updateMinimap();
  scheduleSave();
}
function bindViewport(){
  var dragging = false, moved = false, sx=0, sy=0, ox=0, oy=0;
  viewport.addEventListener('mousedown', function(e){
    dragging = true; moved = false; sx = e.clientX; sy = e.clientY; ox = V.px; oy = V.py;
    viewport.classList.add('dragging');
  });
  window.addEventListener('mousemove', function(e){
    if (cdrag){
      var ddx = (e.clientX - cdrag.sx)/V.k, ddy = (e.clientY - cdrag.sy)/V.k;
      if (Math.abs(ddx) > 3 || Math.abs(ddy) > 3) cdrag.moved = true;
      if (cdrag.moved) moveClusterSoon(cdrag.id, cdrag.ocx + ddx, cdrag.ocy + ddy);
      return;
    }
    if (!dragging) return;
    var dx = e.clientX - sx, dy = e.clientY - sy;
    if (Math.abs(dx) + Math.abs(dy) > 4) moved = true;
    V.px = ox + dx; V.py = oy + dy; applySoon();
  });
  window.addEventListener('mouseup', function(){
    if (cdrag){
      var draggedId = cdrag.id, didMove = cdrag.moved;
      if (_dragQueued && _dragQ){ _dragQueued = false; var _q = _dragQ; _dragQ = null; moveCluster(_q.cid, _q.nx, _q.ny); }
      if (didMove) suppressClick = true;
      cdrag = null; document.body.style.cursor = '';
      if (didMove && onClusterDrop) onClusterDrop(draggedId);
      return;
    }
    if (!dragging) return;
    dragging = false;
    viewport.classList.remove('dragging');
    if (!moved){ panel.classList.remove('open'); currentId = null; autoLanes(); refreshVisibility(); }
  });
  var zoomTimer = null;
  viewport.addEventListener('wheel', function(e){
    e.preventDefault();
    document.body.classList.add('zooming');
    if (zoomTimer) clearTimeout(zoomTimer);
    zoomTimer = setTimeout(function(){ document.body.classList.remove('zooming'); }, 160);
    var rect = viewport.getBoundingClientRect();
    var mxp = e.clientX - rect.left, myp = e.clientY - rect.top;
    var wx = (mxp - V.px)/V.k, wy = (myp - V.py)/V.k;
    var k2 = clamp(V.k * (e.deltaY < 0 ? 1.13 : 1/1.13), 0.2, 2.6);
    V.px = mxp - wx*k2; V.py = myp - wy*k2; V.k = k2;
    applySoon();
  }, {passive:false});
}
function bindMinimap(){
  minimap.addEventListener('mousedown', function(e){
    e.stopPropagation();
    var g = mmGeo(), b = g.b, s = g.s;
    var rect = minimap.getBoundingClientRect();
    var wx = (e.clientX - rect.left - g.offx)/s + b.minX;
    var wy = (e.clientY - rect.top  - g.offy)/s + b.minY;
    setView(wx, wy, V.k, true);
  });
}

/* ============ 菜单 ============ */
function buildMenu(){
  var out = '<div class="cap">我问过的问题</div>';
  for (var cid in CLUSTERS){
    var cl = CLUSTERS[cid];
    out += '<button class="item" data-cluster="' + cid + '"><span><span class="cdot" style="background:hsl(' + cl.hue + ',70%,70%)"></span>' + shortLabel(cl.name, 18) + '</span><span class="meta">' + cl.nodeIds.length + ' 节点</span></button>';
  }
  out += '<div class="sep"></div>';
  out += '<button class="item" data-act="recent"><span>最近弄懂的</span><span class="meta">你点开过的</span></button>';
  out += '<button class="item" data-act="tpl"><span>模具</span><span class="meta">讲义长什么样</span></button>';
  out += '<button class="item" data-act="fit"><span>回到全景</span><span class="meta">看整个宇宙</span></button>';
  var menu = document.getElementById('menu');
  menu.innerHTML = out;
  menu.querySelectorAll('[data-cluster]').forEach(function(b){
    b.addEventListener('click', function(){
      var cl = CLUSTERS[this.dataset.cluster];
      setView(cl.cx, cl.cy, 0.95, true);
      menu.classList.remove('open');
    });
  });
  menu.querySelector('[data-act="fit"]').addEventListener('click', function(){
    fitAll(); menu.classList.remove('open');
  });
  var rmi = menu.querySelector('[data-act="recent"]');
  if (rmi) rmi.addEventListener('click', function(){ menu.classList.remove('open'); openRecent(); });
  var tmi = menu.querySelector('[data-act="tpl"]');
  if (tmi) tmi.addEventListener('click', function(){ menu.classList.remove('open'); openTpl(); });
}


/* ============ 出口：把这张星图变成一堆 .md ============
   零依赖 store-only ZIP（不压缩，只打包）。不做压缩是因为没有内置的同步 deflate，
   而几百 KB 文本压不压都一样；Windows 资源管理器、macOS 归档工具、Obsidian 都能直接打开。 */
var CRC_TABLE = null;
function crc32(u8){
  if (!CRC_TABLE){
    CRC_TABLE = new Uint32Array(256);
    for (var i = 0; i < 256; i++){
      var c = i;
      for (var k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      CRC_TABLE[i] = c >>> 0;
    }
  }
  var crc = 0 ^ (-1);
  for (var j = 0; j < u8.length; j++) crc = (crc >>> 8) ^ CRC_TABLE[(crc ^ u8[j]) & 0xFF];
  return (crc ^ (-1)) >>> 0;
}
function zipBuild(files){
  var enc = new TextEncoder(), parts = [], central = [], off = 0, i;
  for (i = 0; i < files.length; i++){
    var f = files[i];
    var data = (f.data instanceof Uint8Array) ? f.data : enc.encode(String(f.data));
    var nb = enc.encode(f.name), crc = crc32(data);
    var lh = new Uint8Array(30 + nb.length), dv = new DataView(lh.buffer);
    dv.setUint32(0, 0x04034b50, true); dv.setUint16(4, 20, true); dv.setUint16(6, 0x0800, true);
    dv.setUint16(8, 0, true); dv.setUint16(10, 0, true); dv.setUint16(12, 0x21, true);
    dv.setUint32(14, crc, true); dv.setUint32(18, data.length, true); dv.setUint32(22, data.length, true);
    dv.setUint16(26, nb.length, true); dv.setUint16(28, 0, true);
    lh.set(nb, 30);
    parts.push(lh, data);
    var cd = new Uint8Array(46 + nb.length), dv2 = new DataView(cd.buffer);
    dv2.setUint32(0, 0x02014b50, true); dv2.setUint16(4, 20, true); dv2.setUint16(6, 20, true);
    dv2.setUint16(8, 0x0800, true); dv2.setUint16(10, 0, true); dv2.setUint16(12, 0, true);
    dv2.setUint16(14, 0x21, true); dv2.setUint32(16, crc, true); dv2.setUint32(20, data.length, true);
    dv2.setUint32(24, data.length, true); dv2.setUint16(28, nb.length, true);
    dv2.setUint32(42, off, true);
    cd.set(nb, 46);
    central.push(cd);
    off += lh.length + data.length;
  }
  var csize = 0;
  for (i = 0; i < central.length; i++) csize += central[i].length;
  var eo = new Uint8Array(22), dv3 = new DataView(eo.buffer);
  dv3.setUint32(0, 0x06054b50, true); dv3.setUint16(8, files.length, true); dv3.setUint16(10, files.length, true);
  dv3.setUint32(12, csize, true); dv3.setUint32(16, off, true);
  var all = parts.concat(central); all.push(eo);
  return new Blob(all, { type: 'application/zip' });
}
function safeName(s){
  var t = String(s || ''), out = '';
  for (var i = 0; i < t.length; i++){
    var ch = t.charAt(i), c = t.charCodeAt(i);
    if (c === 92 || ch === '/' || ch === ':' || ch === '*' || ch === '?' || ch === '<' || ch === '>' || ch === '|' || c === 10 || c === 13 || c === 9) out += ' ';
    else out += ch;
  }
  out = out.split('  ').join(' ');
  while (out.charAt(0) === ' ' || out.charAt(0) === '.') out = out.slice(1);
  while (out.charAt(out.length - 1) === ' ' || out.charAt(out.length - 1) === '.') out = out.slice(0, -1);
  if (!out) out = '未命名';
  if (out.length > 56) out = out.slice(0, 56);
  return out;
}
function yq(s){ return JSON.stringify(String(s == null ? '' : s)); }
function pad2(x){ return x < 10 ? '0' + x : '' + x; }
function stampStr(d){ return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes()); }
function fileStamp(d){ return d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate()) + '-' + pad2(d.getHours()) + pad2(d.getMinutes()); }

function nodeKindLabel(n){
  return n.kind === 'question' ? '问题' : n.kind === 'fact' ? '事实' : n.kind === 'bridge' ? '关系' : '概念';
}
function nodeMd(n){
  var cl = CLUSTERS[n.cluster] || {};
  var L = LECTURES[n.id] || null;
  var o = [], i;
  o.push('---');
  o.push('title: ' + yq(n.label));
  o.push('cluster: ' + yq(cl.name || ''));
  o.push('kind: ' + yq(nodeKindLabel(n)));
  if (n.rel) o.push('rel: ' + yq(n.rel));
  o.push('tags: [星图, ' + (cl.name || '未归类') + ']');
  o.push('exported: ' + yq(stampStr(new Date())));
  o.push('---');
  o.push('');
  o.push('# ' + n.label);
  o.push('');
  if (n.question){ o.push('> ' + n.question); o.push(''); }
  if (n.why){ o.push('*' + n.why + '*'); o.push(''); }

  if (L){
    if (L.fact){ o.push('## 答案是'); o.push(''); o.push('**' + L.fact + '**'); o.push(''); }
    var LU = L.ui || {};
    if (L.moldName && L.moldName !== '默认'){ o.push('*这一份用：' + L.moldName + '*'); o.push(''); }
    if (L.common){ o.push('## ' + uiTitle(LU, 'common', '有些人以为')); o.push(''); o.push(L.common); o.push(''); }
    if (L.insight){ o.push('## ' + uiTitle(LU, 'insight', '其实')); o.push(''); o.push(L.insight); o.push(''); }
    if (L.scene){ o.push('## ' + uiTitle(LU, 'scene', '一个画面')); o.push(''); o.push(L.scene); o.push(''); }
    if (L.list && L.list.length){
      o.push('## ' + uiTitle(LU, 'list', '清单')); o.push('');
      for (i = 0; i < L.list.length; i++){
        var it = L.list[i];
        if (typeof it === 'string') o.push('- ' + it);
        else o.push('- **' + it.item + '**' + (it.why ? ' —— ' + it.why : ''));
      }
      o.push('');
    }
    if (L.mechanism && L.mechanism.length){
      o.push('## ' + uiTitle(LU, 'mech', '它是怎么工作的')); o.push('');
      for (i = 0; i < L.mechanism.length; i++){ o.push(L.mechanism[i]); o.push(''); }
    }
    if (L.formula){
      o.push('## 公式'); o.push('');
      o.push('    ' + (L.formula.tex || L.formula));
      o.push('');
      if (L.formula.symbols && L.formula.symbols.length){
        for (i = 0; i < L.formula.symbols.length; i++) o.push('- **' + L.formula.symbols[i][0] + '** ' + L.formula.symbols[i][1]);
        o.push('');
      }
    }
    if (L.bounds){ o.push('## ' + uiTitle(LU, 'bounds', '它在什么时候失效')); o.push(''); o.push(L.bounds); o.push(''); }
    if (L.misconceptions && L.misconceptions.length){
      o.push('## ' + uiTitle(LU, 'mis', '常见误解')); o.push('');
      for (i = 0; i < L.misconceptions.length; i++) o.push('- ' + L.misconceptions[i]);
      o.push('');
    }
    if (L.p && L.p.length){
      for (i = 0; i < L.p.length; i++){ o.push(L.p[i]); o.push(''); }
    }
  } else {
    o.push('*这个节点还没点开过，所以还没有讲义。打开它就能生成。*');
    o.push('');
  }

  var par = n.parentId ? NODES[n.parentId] : null;
  if (par){
    o.push('## 来路'); o.push('');
    o.push('- [[' + par.label + ']]' + (n.rel ? '（' + n.rel + '）' : ''));
    o.push('');
  }
  if (n.children && n.children.length){
    o.push('## 从它继续往下'); o.push('');
    for (i = 0; i < n.children.length; i++){
      var ch = NODES[n.children[i]];
      if (!ch) continue;
      o.push('- [[' + ch.label + ']]' + (ch.question ? ' —— ' + ch.question : ''));
    }
    o.push('');
  }
  if (n.manualIds && n.manualIds.length){
    o.push('## 你亲手连上的'); o.push('');
    for (i = 0; i < n.manualIds.length; i++){
      var mo = NODES[n.manualIds[i]];
      if (!mo) continue;
      var le = laneEdge(n.id, mo.id) || {};
      o.push('- [[' + mo.label + ']]' + (le.rel ? ' —— ' + (le.rt ? '**' + le.rt + '**：' : '') + le.rel : ''));
    }
    o.push('');
  }
  var cseen = {};
  if (n.crossIds && n.crossIds.length){
    var cx = [];
    for (i = 0; i < n.crossIds.length; i++){
      var co = NODES[n.crossIds[i]];
      if (!co || cseen[co.cluster]) continue;
      cseen[co.cluster] = 1; cx.push(co);
    }
    if (cx.length){
      o.push('## 同一个概念，也出现在'); o.push('');
      for (i = 0; i < cx.length; i++) o.push('- [[' + cx[i].label + ']]');
      o.push('');
    }
  }
  return o.join('\n');
}
function readmeMd(clusters, d){
  var totalN = 0, i;
  for (var k in NODES) totalN++;
  var o = [];
  o.push('# 星图导出 · ' + stampStr(d));
  o.push('');
  o.push('这是从「星图」里导出的一份纯文本副本：每张星图一个文件夹，每个节点一个 .md，');
  o.push('节点之间的关系用 Obsidian 的双链语法写好了 —— 直接用 Obsidian 打开这个文件夹（Open folder as vault）就能看。');
  o.push('');
  o.push('- 星团：' + clusters.length);
  o.push('- 节点：' + totalN);
  o.push('- 连线：' + EDGES.length);
  o.push('');
  o.push('## 它是什么，不是什么');
  o.push('');
  o.push('星图记录的不是「我整理好的知识」，而是「我一路问下来的顺序」。');
  o.push('所以这些笔记是毛坯：讲义由模型生成，可能有错，没有经过人工校对。');
  o.push('把它当草稿本，不要当参考资料。');
  o.push('');
  o.push('## 目录');
  o.push('');
  for (i = 0; i < clusters.length; i++){
    o.push('- ' + clusters[i]._dir + '/  （' + clusters[i].nodeIds.length + ' 节点，见 索引.md）');
  }
  o.push('');
  o.push('同一层还有 星图.json：完整的结构与坐标，想再导回来或做别的处理时用它。');
  o.push('');
  return o.join('\n');
}
function indexMd(cl, nodes){
  var o = [], i;
  o.push('# ' + cl.name);
  o.push('');
  o.push('*这个星团里的 ' + nodes.length + ' 个节点。*');
  o.push('');
  for (i = 0; i < nodes.length; i++){
    var n = nodes[i];
    o.push('- [[' + n.label + ']]' + (n.question ? ' —— ' + n.question : ''));
  }
  o.push('');
  return o.join('\n');
}
function downloadBlob(blob, name){
  var url = URL.createObjectURL(blob);
  var a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(function(){ document.body.removeChild(a); URL.revokeObjectURL(url); }, 1200);
}
function exportMarkdown(){
  var now = new Date(), files = [], i, cid, k;
  var clusters = [];
  for (cid in CLUSTERS) clusters.push(CLUSTERS[cid]);
  if (!clusters.length){ showToast('这张图上还没有东西可导出'); return; }
  clusters.sort(function(a, b){ return String(a.name || '').localeCompare(String(b.name || '')); });

  var dirUsed = {};
  for (i = 0; i < clusters.length; i++){
    var cl = clusters[i];
    var dn = safeName(cl.name || '未命名星团');
    if (dirUsed[dn]){ dirUsed[dn]++; dn = dn + ' ' + dirUsed[dn]; } else dirUsed[dn] = 1;
    cl._dir = dn;
    cl._nodes = [];
    for (k = 0; k < cl.nodeIds.length; k++){
      var nd = NODES[cl.nodeIds[k]];
      if (nd) cl._nodes.push(nd);
    }
  }

  files.push({ name: '星图导出/README.md', data: readmeMd(clusters, now) });

  for (i = 0; i < clusters.length; i++){
    var c2 = clusters[i];
    var fileUsed = {};
    for (var j = 0; j < c2._nodes.length; j++){
      var nn = c2._nodes[j];
      var fn = safeName(nn.label);
      if (fileUsed[fn]){ fileUsed[fn]++; fn = fn + ' ' + fileUsed[fn]; } else fileUsed[fn] = 1;
      files.push({ name: '星图导出/' + c2._dir + '/' + fn + '.md', data: nodeMd(nn) });
    }
    files.push({ name: '星图导出/' + c2._dir + '/索引.md', data: indexMd(c2, c2._nodes) });
  }
  files.push({ name: '星图导出/星图.json', data: JSON.stringify(buildPayload(), null, 1) });

  try {
    downloadBlob(zipBuild(files), '星图导出-' + fileStamp(now) + '.zip');
    showToast('导出了 ' + files.length + ' 个文件 · 用 Obsidian 打开这个文件夹就能看');
  } catch (e) {
    showToast('导出失败：' + (e && e.message ? e.message : e));
  }
}

/* ============ 最近弄懂的 ============
   generations 表本来只用来记 token，现在把它变成用户能看见的东西：
   这张星图不是一次想出来的，是这些次点开累积出来的。 */
function agoText(sec){
  var v = Number(sec) || 0;
  if (v > 1e12) v = v / 1000;        /* generations.created_at 存的是毫秒 */
  var t = Date.now() / 1000 - v;
  if (!v || t < 0) return '';
  if (t < 90) return '刚刚';
  if (t < 3600) return Math.round(t / 60) + ' 分钟前';
  if (t < 86400) return Math.round(t / 3600) + ' 小时前';
  if (t < 86400 * 30) return Math.round(t / 86400) + ' 天前';
  return Math.round(t / 86400 / 30) + ' 个月前';
}
function localRecent(){
  try { return JSON.parse(localStorage.getItem('starmap.recent') || '[]'); } catch (e) { return []; }
}
function pushLocalRecent(n, ok){
  if (!n) return;
  var arr = localRecent();
  for (var i = arr.length - 1; i >= 0; i--){ if (arr[i].nodeId === n.id) arr.splice(i, 1); }
  arr.unshift({ nodeId: n.id, label: n.label, at: Math.round(Date.now() / 1000), ok: ok ? 1 : 0 });
  if (arr.length > 60) arr.length = 60;
  try { localStorage.setItem('starmap.recent', JSON.stringify(arr)); } catch (e) {}
}
function recentRows(items){
  var html = '';
  for (var i = 0; i < items.length; i++){
    var it = items[i];
    var dead = !it.nodeId || !NODES[it.nodeId];
    var cl = dead ? null : CLUSTERS[NODES[it.nodeId].cluster];
    html += '<button class="recentrow' + (dead ? ' dead' : '') + '"' + (dead ? ' disabled' : ' data-rnode="' + it.nodeId + '"') + '>';
    html += '<span class="rd" style="' + (cl ? 'background:hsl(' + cl.hue + ',70%,66%)' : 'background:#c3c8d4') + '"></span>';
    html += '<span class="rn">' + escHtml(it.label || it.concept || '（没有名字）') + '</span>';
    if (it.ok === 0 || it.ok === false) html += '<span class="rk bad">没过自检</span>';
    html += '<span class="rm">' + (cl ? escHtml(shortLabel(cl.name, 10)) + ' · ' : '') + agoText(it.at) + '</span>';
    html += '</button>';
  }
  return html;
}
function openRecent(){
  var m = document.getElementById('recentModal');
  var box = document.getElementById('recentList');
  if (!m || !box) return;
  m.classList.add('on');
  box.innerHTML = '<p class="recentempty">正在取…</p>';
  var painted = false;
  function paint(items, note){
    if (painted) return;
    painted = true;
    items = items || [];
    var alive = [];
    for (var i = 0; i < items.length; i++){ if (items[i].nodeId && NODES[items[i].nodeId]) alive.push(items[i]); }
    items = alive;
    if (!items.length){
      box.innerHTML = '<p class="recentempty">还没有记录。' +
        (DIRECT ? '直连模式下只记录这台浏览器里的，点开一个节点试试。' : '点开任何一个节点，这里就会记下一条。') + '</p>';
      return;
    }
    box.innerHTML = recentRows(items);
    var sub = document.getElementById('recentSub');
    if (sub) sub.textContent = note + '这张星图不是一次想出来的 —— 它是这些次点开累积出来的。';
    box.querySelectorAll('[data-rnode]').forEach(function(b){
      b.addEventListener('click', function(){
        var id = this.dataset.rnode;
        m.classList.remove('on');
        openNode(id);
        focusNode(id, Math.max(V.k, 0.95));
        pulse(id);
      });
    });
  }
  if (DIRECT){ var lr0 = localRecent(); paint(lr0, '这台浏览器里记着 ' + lr0.length + ' 条。'); return; }
  var ctl = (typeof AbortController === 'function') ? new AbortController() : null;
  var guard = setTimeout(function(){
    if (painted) return;
    if (ctl) ctl.abort();
    var lr1 = localRecent();
    paint(lr1, lr1.length ? '服务器 8 秒没回话，这是浏览器里的记录。' : '服务器 8 秒没回话。');
    var sub = document.getElementById('recentSub');
    if (sub) sub.textContent = '服务器没回话（/api/recent）。先看看是不是服务端没起来，或者页面还开着旧版本。';
  }, 8000);
  fetch('/api/recent?limit=40', ctl ? { signal: ctl.signal } : {})
    .then(function(r){
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    })
    .then(function(j){
      clearTimeout(guard);
      if (!j || !j.db) throw new Error('没有连上数据库');
      paint(j.items || [], '本机记录了最近 ' + (j.items || []).length + ' 条。');
    })
    .catch(function(e){
      clearTimeout(guard);
      if (painted) return;
      var lr = localRecent();
      paint(lr, lr.length ? ('服务端没连上（' + (e && e.message || '未知错误') + '），这是浏览器里的记录。') : '');
      if (!lr.length){
        box.innerHTML = '<p class="recentempty">取不到记录：' + escHtml(String((e && e.message) || '未知错误')) +
          '。' + (DIRECT ? '直连模式下只记录这台浏览器里的。' : '检查一下 server.js 是不是还在跑。') + '</p>';
        painted = true;
      }
    });
}

/* ============ 模具：讲义长什么样，是一个文件 ============
   协议（几个 ## 标签、怎么解析）写死在 server.js 里，用户碰不到；
   用户能换的只是「怎么说」—— 一份 .rules 纯文本，追加在协议后面。
   所以随便改坏一个模具，最坏结果是讲义难看，解析和自检照旧。 */
function openTpl(){
  var m = document.getElementById('tplModal');
  var box = document.getElementById('tplList');
  var dirEl = document.getElementById('tplDir');
  var openBtn = document.getElementById('tplOpenDir');
  if (!m || !box) return;
  m.classList.add('on');
  if (DIRECT){
    box.innerHTML = '<p class="recentempty">直连模式（双击打开的这个文件）用的是页面内置的那一副模具，换不了。<br>想挑模具、改模具文件，请用 <b>start-server.bat</b> 起服务、打开 <code>127.0.0.1:5173</code>。</p>';
    dirEl.textContent = '';
    openBtn.style.display = 'none';
    return;
  }
  openBtn.style.display = '';
  box.innerHTML = '<p class="recentempty">正在读模板…</p>';
  fetch('/api/templates').then(function(r){
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  }).then(function(j){
    var items = j.items || [];
    dirEl.textContent = '模板文件：' + (j.dir || '') + '　（*.rules，纯文本，改完刷新页面就生效）';
    if (!items.length){
      box.innerHTML = '<p class="recentempty">模板目录是空的 —— 在 templates 里放一个 .rules 文件，这里就多一副模具。</p>';
      return;
    }
    var html = '';
    for (var i=0;i<items.length;i++){
      var t = items[i], on = (t.id === j.current);
      html += '<button class="tplrow' + (on ? ' on' : '') + '" data-tpl="' + escHtml(t.id) + '">';
      html += '<p class="tpln">' + escHtml(t.name) + (on ? '<span class="tplcur">正在用</span>' : '') + '</p>';
      if (t.desc) html += '<p class="tpld">' + escHtml(t.desc) + '</p>';
      html += '<p class="tplm">' + (t.chars || 0) + ' 字' + (t.empty ? ' · 空文件，等于不加要求' : '') + '</p>';
      html += '</button>';
    }
    box.innerHTML = html;
    box.querySelectorAll('[data-tpl]').forEach(function(b){
      b.addEventListener('click', function(){ pickTpl(this.dataset.tpl); });
    });
    if (!j.current) return;
  }).catch(function(e){
    box.innerHTML = '<p class="recentempty">读不到模板：' + escHtml(String((e && e.message) || e)) +
      '。检查一下 server.js 还在不在跑。</p>';
  });
}
function pickTpl(id){
  fetch('/api/templates', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ id: id }) })
    .then(function(r){ return r.json(); })
    .then(function(j){
      if (!j.ok){ showToast(j.error || '换不了这个模具'); return; }
      MOLD = j.template || '';
      MOLD_NAME = j.templateName || '默认';
      MOLD_UI = j.templateUi || {};
      LECTURES = {};                     /* 换模具 = 换一种讲法，前端存的旧讲义不能再用 */
      showToast('模具换成「' + MOLD_NAME + '」· 重新点开节点就是新讲法');
      openTpl();
      if (typeof currentId !== 'undefined' && currentId){
        setTimeout(function(){ openNode(currentId, false); }, 400);
      }
    })
    .catch(function(e){ showToast('换模具失败：' + ((e && e.message) || e)); });
}

/* ============ 用户追问 ============ */
function askFollow(){
  var inp = document.getElementById('followInput');
  if (!inp) return;
  var q = (inp.value || '').trim();
  if (!q || !currentId) return;
  var from = NODES[currentId];
  if (!from) return;
  var cl = CLUSTERS[from.cluster];
  inp.value = '';

  var a = -Math.PI/2 + from.children.length * 2.399;
  var r = from.parentId ? 178 : 245;
  var node = makeNode(cl, from, q, '追问', '由你提出', from.x + Math.cos(a)*r, from.y + Math.sin(a)*r);
  node.kind = 'question';
  EDGES.push({ a:from.id, b:node.id, cluster:cl.id });

  if (!LIVE && !DIRECT) LECTURES[node.id] = {
    s: '这是你在「' + from.label + '」这里提出的追问。',
    insight: '（原型占位）正式版里，这里会是 AI 针对你这个问题写的一段回答 —— 它同样要先给画面、再给洞察，而且不许用别的概念来定义。',
    scene: '你问的是：「' + q + '」。正式版里，回答会从一个不依赖任何专业词的画面开始。',
    mechanism: ['追问和点击子概念，是两条不同的路：点 AI 给的子概念，是顺着知识的结构走；自己追问，是顺着你的困惑走。',
                '两条路都会在星图上留下节点 —— 但问题节点是圆角矩形，一眼认得出，它们是你自己的，不是 AI 派给你的。'],
    bounds: '如果同一个概念下面反复冒出同一类追问，那说明这个概念的讲义没讲清楚 —— 这会成为回头优化讲义的信号。'
  };

  mount();
  relayoutNode(from.id, true);
  revealNode(node.id, 60);
  openNode(node.id);
  pulse(node.id);
  showToast('你的追问已经长成星图上的一个节点');
}

/* ============ 公式渲染 ============ */
function renderMath(scope){
  var els = scope.querySelectorAll('.tex');
  for (var i=0;i<els.length;i++){
    var tex = els[i].getAttribute('data-tex') || '';
    if (window.katex){
      try { window.katex.render(tex, els[i], { throwOnError:false, displayMode:true }); }
      catch (e) { els[i].textContent = tex; }
    } else {
      els[i].textContent = tex;
      els[i].style.fontFamily = 'ui-monospace,Consolas,monospace';
      els[i].style.fontSize = '16px';
    }
  }
}

/* ============ 合并两个星团 ============ */
function recolorNode(n, hue){
  if (!n.el) return;
  n.el.style.setProperty('--h', String(hue));   /* 配色由 CSS 依据 --h 现算，这里只改色相 */
}
function removeNode(id){
  var n = NODES[id];
  if (!n) return;
  if (n.el && n.el.parentNode) n.el.parentNode.removeChild(n.el);
  for (var i=EDGES.length-1;i>=0;i--){
    var e = EDGES[i];
    if (e.a === id || e.b === id){
      if (e.el && e.el.parentNode) e.el.parentNode.removeChild(e.el);
      EDGES.splice(i,1);
    }
  }
  if (n.parentId && NODES[n.parentId]){
    var pc = NODES[n.parentId].children, idx = pc.indexOf(id);
    if (idx >= 0) pc.splice(idx,1);
  }
  if (INDEX[n.label]){
    var k = INDEX[n.label].indexOf(id);
    if (k >= 0) INDEX[n.label].splice(k,1);
  }
  for (var m in NODES){
    if (NODES[m].crossIds){
      var p = NODES[m].crossIds.indexOf(id);
      if (p >= 0) NODES[m].crossIds.splice(p,1);
    }
    if (NODES[m].manualIds){
      var pm = NODES[m].manualIds.indexOf(id);
      if (pm >= 0) NODES[m].manualIds.splice(pm,1);
    }
  }
  /* 必须同时从所属星团的名单里抹掉。以前只删 NODES 不删 nodeIds，留下一个死 id：
     之后拖这个星团，moveCluster 每帧都会去读 undefined.x 并抛异常（一屏的红报错）。 */
  var _cl0 = CLUSTERS[n.cluster];
  if (_cl0 && _cl0.nodeIds){
    var _k0 = _cl0.nodeIds.indexOf(id);
    if (_k0 >= 0) _cl0.nodeIds.splice(_k0, 1);
    if (_cl0.rootId === id) _cl0.rootId = null;
  }
  delete NODES[id];
}
/* ---------- 删除 ---------- */
var askDeleteHook = null;   /* UI 层注入：弹确认卡 */
function subtreeIds(rootId){
  var out = [], stack = [rootId];
  while (stack.length){
    var id = stack.pop(), n = NODES[id];
    if (!n) continue;
    out.push(id);
    for (var i=0;i<n.children.length;i++) stack.push(n.children[i]);
  }
  return out;
}
/* 概念节点 → 连它下游一起删；问题原点 → 整个星团都删 */
function deleteNodeAt(id){
  var n = NODES[id];
  if (!n) return { n:0, cluster:false };
  pushUndo('删除「' + shortLabel(n.label, 10) + '」' + (n.parentId ? '' : '整个问题'));
  var clusterId = n.cluster, wholeCluster = !n.parentId, cl = CLUSTERS[clusterId];
  var ids = (wholeCluster && cl) ? cl.nodeIds.slice() : subtreeIds(id);
  var gone = 0;
  for (var i=0;i<ids.length;i++){
    if (!NODES[ids[i]]) continue;
    delete LECTURES[ids[i]];
    removeNode(ids[i]);
    gone++;
  }
  var hist = [];
  for (var h=0;h<historyStack.length;h++) if (NODES[historyStack[h]]) hist.push(historyStack[h]);
  historyStack = hist;
  if (!currentId || !NODES[currentId]){ panel.classList.remove('open'); currentId = null; }
  if (wholeCluster && CLUSTERS[clusterId]){
    if (CLUSTERS[clusterId].labelEl && CLUSTERS[clusterId].labelEl.parentNode) CLUSTERS[clusterId].labelEl.parentNode.removeChild(CLUSTERS[clusterId].labelEl);
    delete CLUSTERS[clusterId];
  }
  return { n: gone, cluster: !!wholeCluster };
}
/* ---------- 撤销：合并 / 删除是唯二不可逆的操作，动手前先存一份完整快照 ---------- */
var undoStack = [], UNDO_CAP = 8;
function pushUndo(label){
  try { undoStack.push({ label: label, st: JSON.stringify(buildPayload()) }); } catch (e) {}
  while (undoStack.length > UNDO_CAP) undoStack.shift();
}
function clearWorldDom(){
  var kill = world.querySelectorAll('.node,.clabel');
  for (var i=0;i<kill.length;i++) if (kill[i].parentNode) kill[i].parentNode.removeChild(kill[i]);
  while (linksSvg.firstChild) linksSvg.removeChild(linksSvg.firstChild);
}
function undoLast(){
  if (!undoStack.length){ showToast('没有可以撤销的操作'); return; }
  var u = undoStack.pop();
  try {
    var st = JSON.parse(u.st);
    clearWorldDom();
    restoreState(st);
    LECTURES = {};
    panel.classList.remove('open'); currentId = null;
    mount(); updateMinimap(); buildMenu(); layoutAll(false);
    for (var k in NODES){ var nn = NODES[k]; if (nn.el) nn.el.classList.add('show'); }
    scheduleSave();
    showToast('已撤销：' + u.label);
  } catch (e){ showToast('撤销失败：' + (e && e.message ? e.message : e)); }
}

/* 合并 = 让两个问题都留着，再为「它们之间的关系」单独生一个节点当新根。
   旧做法是删掉源星团的根、把孩子挂到对方根下 —— 那样用户问过的那个问题本身消失了，
   和「把不懂可视化」正好相反。 */
function bridgeHue(h1, h2){
  var d = (((h2 - h1) % 360) + 540) % 360 - 180;   /* 最短弧，落在 -180..180 */
  return ((h1 + d/2) % 360 + 360) % 360;
}
var bridgeSeq = 0;
function mergeCluster(srcId, dstId){
  var src = CLUSTERS[srcId], dst = CLUSTERS[dstId];
  if (!src || !dst || src === dst) return;
  var srcRoot = NODES[src.rootId], dstRoot = NODES[dst.rootId];
  if (!srcRoot || !dstRoot) return;

  pushUndo('合并「' + shortLabel(src.name, 10) + '」和「' + shortLabel(dst.name, 10) + '」');

  var nameA = src.name, nameB = dst.name;
  if (dst.aliases.indexOf(src.name) < 0) dst.aliases.push(src.name);
  for (var a=0;a<src.aliases.length;a++) if (dst.aliases.indexOf(src.aliases[a]) < 0) dst.aliases.push(src.aliases[a]);

  var bh = bridgeHue(src.hue, dst.hue);
  var bridge = { id:'b' + (++bridgeSeq) + '-' + Date.now().toString(36), cluster:dst.id, parentId:null,
                 kind:'bridge', label:'「' + shortLabel(nameA, 7) + '」的关系「' + shortLabel(nameB, 7) + '」',
                 rel:'关系', why:'', question:'',
                 x:(srcRoot.x + dstRoot.x)/2, y:(srcRoot.y + dstRoot.y)/2,
                 visited:false, children:[srcRoot.id, dstRoot.id], crossIds:[], manualIds:[] };
  NODES[bridge.id] = bridge;
  indexAdd(bridge);

  srcRoot.parentId = bridge.id;
  dstRoot.parentId = bridge.id;
  EDGES.push({ a:bridge.id, b:srcRoot.id, cluster:dst.id });
  EDGES.push({ a:bridge.id, b:dstRoot.id, cluster:dst.id });

  for (var j=0;j<src.nodeIds.length;j++){
    var id = src.nodeIds[j];
    if (!NODES[id]) continue;
    NODES[id].cluster = dst.id;
    dst.nodeIds.push(id);
  }
  dst.nodeIds.push(bridge.id);
  for (var r=0;r<dst.nodeIds.length;r++){ var rn = NODES[dst.nodeIds[r]]; if (rn) recolorNode(rn, bh); }

  if (src.labelEl && src.labelEl.parentNode) src.labelEl.parentNode.removeChild(src.labelEl);
  delete CLUSTERS[srcId];

  dst.rootId = bridge.id;
  dst.hue = bh;
  dst.name = shortLabel(nameA, 9) + ' ⇄ ' + shortLabel(nameB, 9);
  if (dst.labelEl) dst.labelEl.textContent = dst.name;

  mount(); updateMinimap(); buildMenu();
  relayoutCluster(dst);
  scheduleSave();
  showToast('两个问题连起来了 · 正在让它俩的关系有个名字', '撤销', undoLast);

  /* 关系本身也要讲：把桥当普通节点打开，走的是服务端的「关系讲义」分支 */
  if (LIVE || DIRECT) openNode(bridge.id);
}

/* 合并后重排：把根的一圈子节点均匀铺开，整棵子树跟着平移 */
var tweenToken = 0;
function tweenPositions(moves, dur){
  var my = ++tweenToken;          /* 新补间一开，旧补间自动停，避免互相打架 */
  var t0 = performance.now();
  var ids = {};                   /* 只动这些节点：边、星团名、小地图圆点都按这个集合筛 */
  for (var q=0;q<moves.length;q++) ids[moves[q].node.id] = 1;
  function step(t){
    if (my !== tweenToken) return;
    var p = Math.min(1, (t - t0)/dur), e = 1 - Math.pow(1-p, 3);
    for (var i=0;i<moves.length;i++){
      var m = moves[i];
      m.node.x = m.fx + (m.tx - m.fx)*e;
      m.node.y = m.fy + (m.ty - m.fy)*e;
      if (m.node.el){ m.node.el.style.left = m.node.x + 'px'; m.node.el.style.top = m.node.y + 'px'; }
    }
    syncLabels(ids); redrawEdges(ids); mmMoveOnly(moves);
    if (p < 1) requestAnimationFrame(step);
    else { mmDirty = true; updateMinimap(); }   /* 收尾时把整张小地图对齐一次 */
  }
  requestAnimationFrame(step);
}
function syncLabels(only){
  for (var cid in CLUSTERS){
    var cl = CLUSTERS[cid], rt = NODES[cl.rootId];
    if (cl.labelEl && rt){
      if (only && !only[rt.id]) continue;
      cl.labelEl.style.left = rt.x + 'px'; cl.labelEl.style.top = (rt.y - 300) + 'px';
    }
  }
}
/* 全局布局：每个星团按径向树铺开，再把互相重叠的星团推开，最后一次性补间 */
/* DEPTH_POW > 1：越深的层半径长得越快。第 1 层仍是 212px，第 2 层 540、第 3 层 935 ——
   同一层上的节点是按叶子数均分一圈的，半径不涨、叶子一多就压字。
   CLUSTER_CAP 是"一个星团聚到多大就不再涨"的安全阀，太小会把大星团整体压扁（节点盒子不会跟着缩）。 */
var LAYOUT_R = 212, CLUSTER_CAP = 1180, GAP = 150, DEPTH_POW = 1.35;
function layoutAll(animate, onlyId){
  var plan = [], all = [], cnt = {}, off = {};
  for (var cid in CLUSTERS){
    var cl = CLUSTERS[cid];
    var root = NODES[cl.rootId];
    if (!root) continue;
    all.push(cl);
    /* onlyId：只重排那一个星团。别的星团聚用上次算好的偏移、原地不动 ——
       加一个概念不该让几百个节点一起动。 */
    if (onlyId && cid !== onlyId && cl._off) continue;
    cnt = {}; off = {};
    (function calc(n){
      var c = 0;
      for (var i=0;i<n.children.length;i++){ var k = NODES[n.children[i]]; if (k) c += calc(k); }
      if (c === 0) c = 1;
      cnt[n.id] = c; return c;
    })(root);
    (function place(n, a0, a1, depth, sib){
      if (depth > 0){
        var a = (a0 + a1)/2;
        var r = LAYOUT_R * Math.pow(depth, DEPTH_POW) + (sib % 2) * 34;
        off[n.id] = { dx: Math.cos(a)*r, dy: Math.sin(a)*r };
      }
      var kids = [];
      for (var i=0;i<n.children.length;i++){ var k = NODES[n.children[i]]; if (k) kids.push(k); }
      if (!kids.length) return;
      var total = 0;
      for (var i=0;i<kids.length;i++) total += cnt[kids[i].id];
      var cur = a0, span = a1 - a0;
      for (var i=0;i<kids.length;i++){
        var share = span * (cnt[kids[i].id] / total);
        place(kids[i], cur, cur + share, depth + 1, i);
        cur += share;
      }
    })(root, -Math.PI/2, -Math.PI/2 + 2*Math.PI, 0, 0);
    /* 算这个星团的实际半径；太深就整体缩一点，别让一个星团无限膨胀 */
    var maxR = 340;
    for (var nid in off){
      var nn = NODES[nid];
      if (!nn) continue;
      var rr = Math.sqrt(off[nid].dx*off[nid].dx + off[nid].dy*off[nid].dy) + nn.label.length * 7 + 44;
      if (rr > maxR) maxR = rr;
    }
    if (maxR > CLUSTER_CAP){
      var k2 = CLUSTER_CAP / maxR;
      for (var nid2 in off){ off[nid2].dx *= k2; off[nid2].dy *= k2; }
      maxR = CLUSTER_CAP;
    }
    cl._off = off; cl._radius = maxR;
    plan.push(cl);
  }
  /* 只推开真正重叠的星团。都动的时候两边各让一半；
     指定 onlyId 时只有那一个让位（另一个当墙），否则"只补间变化的星团"就无从谈起。 */
  for (var iter=0; iter<90; iter++){
    var moved = false;
    for (var i=0;i<all.length;i++){
      for (var j=i+1;j<all.length;j++){
        var A = all[i], B = all[j];
        if (onlyId && A.id !== onlyId && B.id !== onlyId) continue;
        var dx = B.cx - A.cx, dy = B.cy - A.cy;
        var d = Math.sqrt(dx*dx + dy*dy) || 0.01;
        var need = A._radius + B._radius + GAP;
        if (d < need){
          var push = need - d, ux = dx/d, uy = dy/d;
          if (onlyId && A.id === onlyId){ A.cx -= ux*push; A.cy -= uy*push; }
          else if (onlyId && B.id === onlyId){ B.cx += ux*push; B.cy += uy*push; }
          else { push /= 2; A.cx -= ux*push; A.cy -= uy*push; B.cx += ux*push; B.cy += uy*push; }
          moved = true;
        }
      }
    }
    if (!moved) break;
  }
  /* 汇总成一次补间 */
  var moves = [];
  for (var p=0;p<plan.length;p++){
    var cl2 = plan[p], root2 = NODES[cl2.rootId];
    moves.push({ node: root2, fx: root2.x, fy: root2.y, tx: cl2.cx, ty: cl2.cy });
    for (var nid3 in cl2._off){
      var n3 = NODES[nid3];
      if (!n3) continue;
      moves.push({ node: n3, fx: n3.x, fy: n3.y, tx: cl2.cx + cl2._off[nid3].dx, ty: cl2.cy + cl2._off[nid3].dy });
    }
  }
  if (!moves.length) return;
  if (animate === false){
    for (var m=0;m<moves.length;m++){
      moves[m].node.x = moves[m].tx; moves[m].node.y = moves[m].ty;
      if (moves[m].node.el){ moves[m].node.el.style.left = moves[m].node.x + 'px'; moves[m].node.el.style.top = moves[m].node.y + 'px'; }
    }
    mmDirty = true;
    syncLabels(); redrawEdges(); updateMinimap();
  } else {
    tweenPositions(moves, 640);
  }
}
function relayoutCluster(cl, animate){ layoutAll(animate, cl && cl.id); }
function relayoutNode(parentId, animate){ var _p = NODES[parentId]; layoutAll(animate, _p ? _p.cluster : null); }

/* ============ 持久化：全量快照 + 防抖 ============ */
function restoreState(st){
  CLUSTERS = {}; NODES = {}; EDGES = []; INDEX = {}; mmDots = {};
  for (var i=0;i<st.clusters.length;i++){
    var c = st.clusters[i];
    var aliases = [];
    if (Object.prototype.toString.call(c.aliases) === '[object Array]') aliases = c.aliases.slice();
    else if (c.aliases){ try { aliases = JSON.parse(c.aliases) || []; } catch (e) { aliases = []; } }
    CLUSTERS[c.id] = { id:c.id, name:c.name, cx:c.cx, cy:c.cy, hue:c.hue, nodeIds:[], aliases:aliases, rootId:null };
  }
  for (var j=0;j<st.nodes.length;j++){
    var r = st.nodes[j];
    /* 兼容两种命名：服务端 sqlite 返回 snake_case，浏览器直连写出来的存档是 camelCase。
       以前只认 snake_case —— 双击打开时恢复出来的节点 cluster=undefined，
       mount() 去读 CLUSTERS[undefined].hue 直接抛异常，整个页面永远卡在首页。 */
    var _cid = (r.cluster_id != null) ? r.cluster_id : r.clusterId;
    var _pid = (r.parent_id  != null) ? r.parent_id  : r.parentId;
    var n = { id:r.id, kind:r.kind, label:r.label, cluster:_cid, parentId:_pid,
              x:r.x, y:r.y, rel:r.rel, why:r.why, question:r.question, visited:!!r.visited,
              children:[], crossIds:[], manualIds:[] };
    NODES[n.id] = n;
    var cl = CLUSTERS[n.cluster];
    if (!cl){ delete NODES[n.id]; continue; }   /* 指向一个已经不存在的问题：丢掉它，别让它把整个应用拖下水 */
    cl.nodeIds.push(n.id); if (!n.parentId) cl.rootId = n.id;
    if (n.parentId && NODES[n.parentId]) NODES[n.parentId].children.push(n.id);
    indexAdd(n);
  }
  for (var k=0;k<st.edges.length;k++){
    var e = st.edges[k];
    var ed = { a:e.a, b:e.b, cluster:(e.cluster_id != null ? e.cluster_id : e.clusterId) };
    if (e.cross) ed.cross = true;
    if (e.rel) ed.rel = e.rel;      /* 手动航线上的那句「它俩是什么关系」 */
    if (e.rt) ed.rt = e.rt;         /* 它的短名，画在连线上 */
    if (e.manual){ ed.manual = true; if (NODES[e.a]) NODES[e.a].manualIds.push(e.b); if (NODES[e.b]) NODES[e.b].manualIds.push(e.a); }
    else if (e.cross){ if (NODES[e.a]) NODES[e.a].crossIds.push(e.b); if (NODES[e.b]) NODES[e.b].crossIds.push(e.a); }
    EDGES.push(ed);
  }
  /* 兜底：修父子关系（存档里顺序可能颠倒、父节点可能没了），并清掉两端不全的边 */
  for (var idp in NODES){ var q0 = NODES[idp]; if (q0.parentId && !NODES[q0.parentId]) q0.parentId = null; }
  for (var idc in NODES){ NODES[idc].children = []; }
  for (var idq in NODES){ var w0 = NODES[idq]; if (w0.parentId) NODES[w0.parentId].children.push(idq); }
  var keepEdges = [];
  for (var me = 0; me < EDGES.length; me++){
    var ee = EDGES[me];
    if (!NODES[ee.a] || !NODES[ee.b]) continue;
    keepEdges.push(ee);
  }
  EDGES = keepEdges;
  var mx = 0;
  for (var id in NODES){ if (id.charAt(0) === 'n'){ var v = parseInt(id.slice(1), 10); if (v > mx) mx = v; } }
  seq = mx;
}
var saveTimer = null, saveDirty = false;
function scheduleSave(){
  saveDirty = true;
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(doSave, 900);
}
function buildPayload(){
  var payload = { clusters: [], nodes: [], edges: [] };
  for (var cid in CLUSTERS){
    var c = CLUSTERS[cid];
    payload.clusters.push({ id:c.id, name:c.name, cx:c.cx, cy:c.cy, hue:c.hue, aliases:c.aliases || [] });
  }
  for (var id in NODES){
    var n = NODES[id];
    payload.nodes.push({ id:n.id, clusterId:n.cluster, parentId:n.parentId, kind:n.kind, label:n.label,
                         rel:n.rel, why:n.why, question:n.question, x:n.x, y:n.y, visited:n.visited ? 1 : 0 });
  }
  for (var i=0;i<EDGES.length;i++){
    var e = EDGES[i];
    payload.edges.push({ a:e.a, b:e.b, clusterId:e.cluster, cross:e.cross ? 1 : 0, manual:e.manual ? 1 : 0,
                         rel:e.rel || null, rt:e.rt || null });
  }
  return payload;
}
function doSave(){
  if (!saveDirty) return;
  saveDirty = false;
  var payload = buildPayload();
  if (DIRECT){
    try { localStorage.setItem('starmap.state', JSON.stringify(payload)); }
    catch (e) { /* 浏览器不给存，那这次的星图就只在本次会话里活着 */ }
    return;
  }
  fetch('/api/state', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(payload) }).catch(function(){});
}

/* ============ 实时生成（通过本地服务器时自动开启） ============ */
function revealClusterNew(cl){
  var i = 0;
  for (var k in NODES){
    var n = NODES[k];
    if (n.cluster === cl.id && n.el && !n.el.classList.contains('show')){
      var _dd = i < 28 ? 80 + i * 120 : 80 + 28 * 120 + (i - 28) * 18; i++;
      (function(el, d){ setTimeout(function(){ el.classList.add('show'); }, d); })(n.el, _dd);
    }
  }
}
/* 注意：这里曾经有一个 growWithAI()，会在星团创建时先向 /api/seed 要一批子概念。
   它和"打开节点时从讲义的 ##CHILD 长出子概念"重复，导致同一个节点被挂两次 —— 已删除。
   现在子节点只有一个来源：讲义。*/
function liveParse(line){
  if (line.slice(0, 2) !== '##') return null;
  var i = line.indexOf(' ');
  if (i < 0) return null;
  return { tag: line.slice(2, i), rest: line.slice(i + 1).trim() };
}
function paintTex(el, tex){
  if (window.katex){
    try { window.katex.render(tex, el, { throwOnError: false, displayMode: true }); return; } catch (e) {}
  }
  el.textContent = tex;
  el.style.fontFamily = 'ui-monospace,Consolas,monospace';
  el.style.fontSize = '16px';
}
/* 模具可以给每一节起自己的名字（模板文件里的 @scene / @mech / @bounds …）。没写就用默认的。 */
function uiTitle(ui, key, fallback){
  var v = ui && ui[key];
  return (typeof v === 'string' && v) ? v : fallback;
}
function secTitle(key, fallback){ return uiTitle(MOLD_UI, key, fallback); }
function liveSec(box, state, key, title){
  if (state[key]) return state[key];
  var d = document.createElement('div'); d.className = 'sec';
  var h = document.createElement('div'); h.className = 'sech'; h.textContent = title;
  d.appendChild(h); box.appendChild(d); state[key] = d; return d;
}
function livePara(parent, text){
  /* 对照体模具每一段都是「❌ … ／ ✅ …」；把它排成两栏，别让两种说法混在一行里 */
  var m = /^❌\s*([\s\S]+?)\s*[／\/]\s*✅\s*([\s\S]+)$/.exec(text);
  if (m){
    var row = document.createElement('div'); row.className = 'dpair';
    var bad = document.createElement('div'); bad.className = 'dpbad'; bad.textContent = '❌ ' + m[1];
    var ok = document.createElement('div'); ok.className = 'dpok'; ok.textContent = '✅ ' + m[2];
    row.appendChild(bad); row.appendChild(ok); parent.appendChild(row); return;
  }
  var p = document.createElement('p'); p.textContent = text; parent.appendChild(p);
}
function liveList(box, state){
  if (state.listEl) return state.listEl;
  var d = document.createElement('div'); d.className = 'sec lstsec';
  var h = document.createElement('div'); h.className = 'sech'; h.textContent = secTitle('list', '清单');
  var ul = document.createElement('ul'); ul.className = 'lstset';
  d.appendChild(h); d.appendChild(ul);
  /* 清单必须排在「画面」上面 */
  var anchor = state.secScene || state.secMech || null;
  if (anchor && anchor.parentNode === box) box.insertBefore(d, anchor); else box.appendChild(d);
  state.listEl = { el: d, ul: ul };
  return state.listEl;
}
function liveInsight(box, state){
  if (state.insightEl) return;
  var d = document.createElement('div'); d.className = 'insight';
  var b = document.createElement('b'); b.textContent = secTitle('insighthead', '一句话洞察'); d.appendChild(b);
  state.commonEl = document.createElement('span'); state.commonEl.className = 'isk'; d.appendChild(state.commonEl);
  state.insightEl = document.createElement('span'); d.appendChild(state.insightEl);
  box.appendChild(d);
}
function liveFbox(box, state){
  if (state.fbox) return state.fbox;
  var el = document.createElement('div'); el.className = 'fbox';
  var tex = document.createElement('div'); tex.className = 'tex'; el.appendChild(tex);
  box.appendChild(el);
  state.fbox = { el: el, tex: tex };
  return state.fbox;
}
function liveFact(box, state){
  if (state.factEl) return state.factEl;
  var el = document.createElement('div'); el.className = 'factbox';
  var lb = document.createElement('b'); lb.textContent = '答案'; el.appendChild(lb);
  var sp = document.createElement('div'); sp.className = 'fans'; el.appendChild(sp);
  box.appendChild(el);
  state.factEl = sp;
  return state.factEl;
}
function handleLiveLine(state, line){
  var p = liveParse(line);
  if (!p) return;
  var tag = p.tag, rest = p.rest, box = state.box, d = state.data;
  if (tag === 'COMMON'){ liveInsight(box, state); state.commonEl.textContent = rest; d.common = rest; }
  else if (tag === 'INSIGHT'){ liveInsight(box, state); state.insightEl.textContent = rest; d.insight = rest; }
  else if (tag === 'FACT'){ liveFact(box, state).textContent = rest; d.fact = rest; }
  else if (tag === 'SCENE'){ livePara(liveSec(box, state, 'secScene', secTitle('scene', '画面')), rest); d.scene.push(rest); }
  else if (tag === 'MECH'){ livePara(liveSec(box, state, 'secMech', secTitle('mech', '它是怎么工作的')), rest); d.mech.push(rest); }
  else if (tag === 'FORMULA'){ var fb = liveFbox(box, state); fb.tex.setAttribute('data-tex', rest); paintTex(fb.tex, rest); d.formula = { tex: rest, read: '', symbols: [] }; }
  else if (tag === 'READ'){
    if (state.fbox && d.formula){
      var rt = rest;
      if (rt.slice(0, 3) === '读作：' || rt.slice(0, 3) === '读作:') rt = rt.slice(3).trim();
      d.formula.read = rt;
      var r = document.createElement('div'); r.className = 'fread'; r.textContent = '读作：' + rt;
      state.fbox.el.appendChild(r);
    }
  }
  else if (tag === 'SYM'){
    if (state.fbox && d.formula){
      var q = rest.split('|');
      var a = (q[0] || '').trim(), b = (q[1] || '').trim();
      d.formula.symbols.push([a, b]);
      var s = document.createElement('div'); s.className = 'fsym';
      var bb = document.createElement('b'); bb.textContent = a; s.appendChild(bb);
      s.appendChild(document.createTextNode(b));
      state.fbox.el.appendChild(s);
    }
  }
  else if (tag === 'BOUNDS'){ livePara(liveSec(box, state, 'secBounds', secTitle('bounds', '它在什么时候失效')), rest); d.bounds.push(rest); }
  else if (tag === 'MIS'){ livePara(liveSec(box, state, 'secMis', secTitle('mis', '常见误解')), rest); d.mis.push(rest); }
  else if (tag === 'LIST'){
    var lq = rest.split('|');
    var item = (lq[0] || '').trim(), why = (lq[1] || '').trim();
    if (item && d.list.length < 10){
      d.list.push({ item: item, why: why });
      var lw = liveList(box, state);
      var li = document.createElement('li');
      var ib = document.createElement('b'); ib.textContent = item; li.appendChild(ib);
      if (why){ var iw = document.createElement('span'); iw.className = 'lstwhy'; iw.textContent = why; li.appendChild(iw); }
      lw.ul.appendChild(li);
    }
  }
  else if (tag === 'CHILD'){
    var c = rest.split('|').map(function(s){ return s.trim(); });
    if (c.length >= 4 && !state.isFact && state.children.length < 4) state.children.push([c[0], c[2], c[3], c[1]]);   /* 事实模式下 ##CHILD 一律忽略：事实是终点 */
  }
  else if (tag === 'TITLE'){ state.title = rest; d.title = rest; }
  else if (tag === 'CHECK'){ state.check = rest; }
}
/* 事实是一句话的答案，但「知道」不是终点。这个按钮把同一格从「知道」推进到「懂」：
   节点从 fact 变回 question，重新按原理模式生成一遍，原来那句事实留在 why 里，不丢。 */
function appendUpgrade(box, n){
  if (!box || !n || n.kind !== 'fact') return;
  var b = document.createElement('button');
  b.className = 'upgrade';
  b.innerHTML = '<span>那它为什么会这样</span><span class="ar">→</span>';
  b.addEventListener('click', function(ev){ ev.stopPropagation(); upgradeFact(n); });
  box.appendChild(b);
}
function upgradeFact(n){
  if (!n || n.kind !== 'fact') return;
  var keep = (LECTURES[n.id] && LECTURES[n.id].fact) || n.why || '';
  n.kind = 'question';
  if (keep) n.why = keep;
  delete LECTURES[n.id];                 /* 丢掉事实缓存，让 openNode 重新走 renderLive（这次是原理模式） */
  if (n.el){
    n.el.classList.remove('fact');
    var inner2 = '<span class="qmk">✦</span>' + shortLabel(n.label);
    if (n.crossIds && n.crossIds.length) inner2 += '<span class="mk">◈</span>';
    if (n.rel) inner2 += '<span class="rel">' + n.rel + '</span>';
    n.el.innerHTML = inner2;
    applyTier(n, n.el);
  }
  scheduleSave();
  openNode(n.id, false);
  if (typeof showToast === 'function') showToast('这一格从现在起是一个问题');
}
function finishLive(n, state, cl){
  var rb = document.getElementById('regenBtn');
  if (rb) rb.classList.remove('spin');
  var d = state.data;
  LECTURES[n.id] = {
    ui: Object.assign({}, MOLD_UI),     /* 这份讲义自己的小节名：换回旧讲义时版式不会跟着当前模具漂移 */
    moldName: MOLD_NAME,
    s: d.fact || (d.scene.length ? d.scene[0] : ''),
    fact: d.fact,
    common: d.common, insight: d.insight,
    scene: d.scene.join(' '), mechanism: d.mech, formula: d.formula,
    bounds: d.bounds.join(' '), misconceptions: d.mis, list: d.list, p: []
  };
  if (n.kind === 'fact' && d.fact) appendUpgrade(state.box, n);
  if (state.children.length && n.children.length === 0){
    var fresh = [];
    for (var ci = 0; ci < state.children.length; ci++){
      var lab = state.children[ci][0];
      var dup = false;
      for (var nk in NODES){
        if (NODES[nk].cluster === cl.id && NODES[nk].label === lab){ dup = true; break; }
      }
      if (!dup) fresh.push(state.children[ci]);
    }
    if (fresh.length){
      layoutChildren(cl, n, fresh);
      mount();
      revealClusterNew(cl);
      relayoutNode(n.id, true);
      updateMinimap();
    }
  }
  if (state.title && n.kind === 'bridge'){
    n.label = shortLabel(state.title, 14);
    indexAdd(n);
    var bInner = '<span class="bmk">⇄</span>' + n.label;
    if (n.crossIds && n.crossIds.length) bInner += '<span class="mk">◈</span>';
    if (n.rel) bInner += '<span class="rel">' + n.rel + '</span>';
    if (n.el) n.el.innerHTML = bInner;
    if (currentId === n.id){
      var h2b = pbody.querySelector('h2'); if (h2b) h2b.textContent = n.label;
      crumbEl.textContent = n.label;
    }
    scheduleSave();
  }
  pushLocalRecent(n, state.check.indexOf('fail') !== 0);
  if (state.check.indexOf('fail') === 0){
    if (window.console) console.warn('[生成自检] ' + n.label + ' -> ' + state.check);
    var det = document.createElement('details');
    det.className = 'selfcheck';
    var sm = document.createElement('summary');
    sm.textContent = '本次生成未通过自检（点击查看）';
    det.appendChild(sm);
    var pp = document.createElement('p');
    pp.textContent = state.check.slice(5).trim();
    det.appendChild(pp);
    state.box.appendChild(det);
  }
  updateTabCount(cardsFor(n).length);
  if (panelTab === 'cards' && currentId === n.id) showCards();
}
function renderLive(n, cl, bust){
  var crumb = [], cur = n;
  while (cur){ crumb.unshift(shortLabel(cur.label, 14)); cur = cur.parentId ? NODES[cur.parentId] : null; }
  crumbEl.textContent = crumb.join('  ›  ');
  var ls = linksSvg.querySelectorAll('line');
  for (var i = 0; i < ls.length; i++){ var pid = ls[i].dataset.id.split('_'); ls[i].classList.toggle('hot', pid[0] === n.id || pid[1] === n.id); }

  pbody.innerHTML = '';
  panel.classList.add('open');

  var badge = document.createElement('div');
  badge.className = 'badge' + (n.kind === 'question' ? ' qb' : '') + (n.kind === 'fact' ? ' qb factb' : '');
  badge.textContent = n.kind === 'fact' ? '事实 · 一句话就够' : (n.kind === 'question' ? (n.parentId ? '你的追问' : '问题原点') : ((n.rel || '概念') + (n.why ? ' · ' + n.why : '')));
  pbody.appendChild(badge);
  if (n.parentId && NODES[n.parentId]){
    var fl = document.createElement('p'); fl.className = 'fromline';
    fl.textContent = '你是从「' + shortLabel(NODES[n.parentId].label, 14) + '」这条路过来的' + (n.why ? ' · 重点在于：' + n.why : '');
    pbody.appendChild(fl);
  }
  var h2 = document.createElement('h2'); h2.textContent = n.label; pbody.appendChild(h2);

  var box = document.createElement('div'); box.className = 'lecture'; pbody.appendChild(box);
  if (MOLD_NAME && MOLD_NAME !== '默认'){
    var mt = document.createElement('div'); mt.className = 'moldtag';
    mt.textContent = '这一份用：' + MOLD_NAME;
    box.appendChild(mt);
  }
  var tip = document.createElement('p'); tip.className = 'lanenote'; tip.textContent = '正在生成…';
  box.appendChild(tip);

  var state = { box: box, children: [], check: 'ok', tip: tip, isFact: n.kind === 'fact', data: { fact: '', common: '', insight: '', scene: [], mech: [], bounds: [], mis: [], list: [], formula: null } };

  /* 两档名单：本星团的必须复用（防止同一个东西在团里长出两个名字）；别团的名字只当同义词表。
     以前把全图的名字混成一份发过去，模型会把它当候选菜单，数学题也答成机器学习。 */
  var seen = [], known = [];
  for (var ci = 0; ci < cl.nodeIds.length; ci++){
    var cn = NODES[cl.nodeIds[ci]];
    if (cn && cn.id !== n.id && cn.kind === 'concept' && seen.indexOf(cn.label) < 0) seen.push(cn.label);
  }
  for (var k in NODES){
    var m = NODES[k];
    if (m.id !== n.id && m.kind === 'concept' && m.cluster !== n.cluster && seen.indexOf(m.label) < 0 && known.indexOf(m.label) < 0) known.push(m.label);
  }

  /* 桥节点不是「一个概念」：它没有自己的含义，它讲的是两个孩子之间的关系 */
  var isFact = n.kind === 'fact';
  var isBridge = n.kind === 'bridge', bKids = [];
  if (isBridge){ for (var bi=0;bi<n.children.length;bi++){ var bk = NODES[n.children[bi]]; if (bk) bKids.push(bk.label); } }
  var reqBody = {
    template: MOLD,        /* 哪一副模具；空 = 服务端 config.json 里存的那副 */
    nodeId: n.id,          /* 「最近弄懂的」靠它反查节点；以前没发，服务端永远记成空 */
    concept: (isBridge && bKids[0]) ? bKids[0] : n.label,
    topic:   (isBridge && bKids[1]) ? bKids[1] : cl.name,
    parent: n.parentId ? NODES[n.parentId].label : '',
    rel: n.rel || '', why: n.why || '',
    relation: isBridge,
    mode: isFact ? 'fact' : '',
    answer: n.rel === '追问',
    bust: !!bust,
    seen: isBridge ? [] : seen.slice(0, 24),
    known: isBridge ? [] : known.slice(0, 24)
  };
  if (DIRECT){ runDirect(n, cl, state, reqBody); return; }

  fetch('/api/lecture', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(reqBody)
  }).then(function(res){
    if (!res.ok) throw new Error('HTTP ' + res.status);
    var reader = res.body.getReader(), dec = new TextDecoder(), buf = '';
    function pump(){
      return reader.read().then(function(r){
        if (r.done){
          if (state.tip && state.tip.parentNode) state.tip.parentNode.removeChild(state.tip);
          finishLive(n, state, cl);
          return;
        }
        buf += dec.decode(r.value, { stream: true });
        var idx;
        while ((idx = buf.indexOf('\n')) >= 0){
          handleLiveLine(state, buf.slice(0, idx).split('\r').join(''));
          buf = buf.slice(idx + 1);
        }
        return pump();
      });
    }
    return pump();
  }).catch(function(e){
    var rb2 = document.getElementById('regenBtn');
    if (rb2) rb2.classList.remove('spin');
    if (state.tip && state.tip.parentNode) state.tip.parentNode.removeChild(state.tip);
    var p = document.createElement('p'); p.className = 'rv on';
    p.textContent = '生成失败：' + (e && e.message ? e.message : e);
    box.appendChild(p);
  });
}

/* ============ 直连模式：浏览器直接调模型 ============ */
var RULES = [
  '你很会讲课：不靠术语，靠让人看见。用户在探索一张知识星图，刚点开一个概念，你要写一份极短的讲义。',
  '',
  '【输出格式：行协议，必须严格遵守】',
  '每行以 ## 开头，标签 + 空格 + 内容。不要输出任何其他文字，不要用 markdown 代码块，不要用列表符号。',
  '',
  '##COMMON 有些人以为：<一句流行的错误理解>',
  '##INSIGHT 其实<一句真相>',
  '##LIST <条目> | <一句为什么它值得一提>   ← 只在清单型问题下使用，最多 10 行；其它情况不要输出这一行',
  '##SCENE <一个经常发生的典型场景：不超过两句，主语是「你」，有一个你身上的动作、一个量词或可感的量，最后一句说清它为什么会这样。可以用「会」「一…就…」表示反复发生；不出现任何专业名词>',
  '##MECH <它是怎么工作的，一段；可以有多行 ##MECH>',
  '##FORMULA <公式。用 Unicode 直接写：θ η λ ∇ ≤ 等，不要写 LaTeX 反斜杠>',
  '##READ <把公式念成中文。不要自己加「读作：」前缀，前端会统一加>',
  '##SYM <符号> | <它是什么>',
  '##BOUNDS <它在什么时候失效或不成立>',
  '##MIS <一个常见误解>',
  '##CHILD <子概念名> | <它回答的下一个问题> | <关系词> | <一句话为什么值得点进去>',
  '',
  '【硬性规则】',
  '1. 洞察必须深刻化：##INSIGHT 里必须出现「其实/从更高层视角看/是......的特例/」其中之一。禁止写成定义句。',
  '2. 场景必须自足：##SCENE 里不许出现任何专业名词，不许出现其他概念的名字。读者只看这一节，也要知道发生了什么、以及为什么会这样 —— 所以最后一句必须给原因，但原因只能用日常词讲（「因为水泥地咬得住鞋底」，不是「因为摩擦系数大」）。',
  '3. 公式若写，必须同时给出 ##READ 和至少两个 ##SYM；若这个概念没有合适的公式，就整体省略这三行。',
  '4. 必须写 ##BOUNDS。',
  '5. ##CHILD 最多 4 行，第二个字段必须是「下一个困惑」，不是「相关概念」。每个子概念都必须能从「本次要讲的概念」本身自然引出；如果这个概念你了解得太少、想不出真正相关的子概念，就少写几个（允许只写 1 个甚至完全不写），绝对不许拿别的领域的术语来凑数。',
  '6. 禁止用别的概念来定义当前概念。顺序永远是：画面 → 现象 → 最后才给它名字。',
  '7. 正文总长不超过 400 字（公式与符号表不算）。宁可短。',
  '8. 清单型问题（问「有哪些 / 哪几个 / 分几类 / 都包括 / 包含哪些」）必须先用 ##LIST 逐条列出来，一条一行，最多 10 行，每条都跟一句"为什么它值得一提"；此时禁止纠错式开场，#COMMON 不要写成"你以为……其实不是"，改成「清单如下：」。',
  '9. 句子要短，但要连得上：句与句之间必须有显式的关联词（因为 / 所以 / 但 / 而 / 如果 / 一旦 / 反而 / 比如 / 换成 / 于是 / 一…就…）。不许用三个短句并排代替一句推理。一句话在列举多项时允许稍长。',
  '10. 长度：整份正文不超过 560 字。各节上限 COMMON 35 / INSIGHT 50 / SCENE 100 / MECH 每段 65 / BOUNDS 65 / MIS 45；##CHILD 每行四个字段合起来不超过 60 字，单个字段不超过 24 字。宁可少写。',
  '11. 三层分工：##INSIGHT 只给判断（你以为 X，其实 Y）加一个例证，不许讲原因；##SCENE 给过程和原因；##MECH 给机制（条件 / 方向 / 公式 / 上限），不许再讲故事。记法：判断 · 案发现场 · 法条。',
  '',
  '【范例 · 原理模式】下面这份是合格的样子（440 字）。学它的密度、连接词和场景结尾那句解释，不要照抄它的句式和画面：',
  '##COMMON 常见说法是「摩擦力是阻力，越小越好」。不过这个说法只对了一半。',
  '##INSIGHT 它确实会阻碍运动，但并不总是阻力 —— 比如你走路时，地面给你的摩擦力反而是向前的推力。',
  '##SCENE 在冰面上迈一步，鞋底一打滑，人就往后仰；换成水泥地，同样一脚，人却能往前走，因为水泥地咬得住鞋底。',
  '##MECH 摩擦要成立，必须同时满足三个条件：两面接触并挤压，表面粗糙，且有相对运动或这种趋势。',
  '##MECH 摩擦力的方向沿接触面切线，与相对滑动方向相反。静摩擦随外力增大而增大，但有一个上限；一旦滑起来，就变成 f=μN。',
  '##BOUNDS 不过，如果两个面被彻底隔开 —— 气垫、磁悬浮、一层油膜 —— 接触消失，那么这个式子也就不再适用；而且绝对光滑的面并不存在。',
  '##MIS 另一个误解是它总是坏事。可是如果没有它，握笔、刹车、传送带都做不成，代价只是磨损与发热。',
  '##CHILD 静摩擦 | 静摩擦为什么有上限？ | 参数 | 因为到了上限，鞋底开始打滑',
  '##CHILD 滚动摩擦 | 轮子为什么比拖着走省力？ | 变体 | 同样重量下，阻力小一个数量级',
  '##CHILD 润滑 | 油膜到底隔开了什么？ | 技巧 | 因为它隔开的是两个面的接触',
  '',
  '【反例 · 这样写不合格】下面这段准确、完整，但它是教科书，不是讲义：',
  '「摩擦力是两物体接触面之间，阻碍它们相对运动或相对运动趋势的力。产生条件有：两物体接触并相互挤压、接触面粗糙、存在相对运动或相对运动趋势。摩擦力分三类：静摩擦、滑动摩擦和滚动摩擦……」',
  '不合格的原因：① 第一句就是定义，读者没有被放进任何场景；②「分三类」是名词清单，不是「下一个困惑」；③ 没有一个动作、一个量词，读者没法把自己的经验对上去；④ 没有落差，读完不会有「原来我搞反了」那一下。',
  '判断标准：一段话如果换个概念名也照样成立，它就是教科书，重写。',
  '',
  '关系词只能从这些里选：前置 / 参数 / 上游 / 陷阱 / 变体 / 技巧 / 应用 / 对比 / 延伸'
].join('\n');

/* 事实模式的追加规则：与 server.js 的 FACT_ADD 逐字一致。
   两边一旦不一致，双击打开（直连）和经服务端走会给出一长一短两种答案。 */
var FACT_ADD = '\n\n【本次追加 · 事实模式】\n用户要的只是一个事实，不是理解。所以：\n' +
  '1. 第一行必须是 ##FACT <直接答案，一句话，不超过 45 字>。不许用 ##COMMON / ##INSIGHT 开场，不许先讲背景再给答案，不许制造悬念。\n' +
  '2. 给完答案之后，最多再写 ##MECH <它为什么会是这样，一到两段>。\n' +
  '3. 禁止输出 ##COMMON / ##INSIGHT / ##SCENE / ##BOUNDS / ##LIST / ##CHILD —— 事实问题不需要反直觉开场，也不需要「它在什么时候失效」；事实是一个终点，不是新探索的起点，继续深入交给前端那个「为什么会这样」按钮。\n' +
  '4. 即使答案很平淡、很无聊、一句话就说完，也要照直说。不要为了显得深刻而制造悬念。\n' +
  '5. 若答案有争议或你不确定，##FACT 里写清楚「通常认为……」，宁可承认不确定，也绝不编造具体数字、年份或人名。';

function buildUserPrompt(b){
  if (b.mode === 'fact'){
    return ['用户要的只是一个事实，不是理解。他问的是：' + b.concept,
            '当前正在探索的问题：' + b.topic,
            (b.known && b.known.length) ? ('星图里别的星团已经有这些名字（同义词表，不是候选菜单）：' + b.known.join('、')) : '',
            '第一行必须直接给出答案，不要铺垫、不要「大多数人以为」式开场、不要悬念。',
            '如果你不确定、或者答案本身有争议，就在 ##FACT 里直说「通常认为是……，但有分歧」并指出分歧在哪 —— 绝对不许编一个数字或一个年份。'].filter(Boolean).join('\n');
  }
  if (b.relation){
    return ['用户把星图里两个问题连到了一起：',
            '问题 A：' + b.concept,
            '问题 B：' + b.topic,
            '这一节要讲的不是 A、也不是 B，而是「A 和 B 之间到底是什么关系」。',
            '按这个顺序讲：① 它们其实是同一件事的两个侧面（共同点）；② 关键差别在哪；③ 谁更基础、该先弄清谁；④ 给一个能同时串起两者的具体例子。',
            '开头必须原样各点一次 A 和 B 的名字（让读者知道在讲哪两件事），但之后不要再分别复述它们各自的内容 —— 通篇只讲它们之间的关系。',
            '仍然严格遵守行协议：##COMMON 写它们共同的那个直觉，##BOUNDS 写这个类比什么时候不成立，##MIS 写把它们混为一谈的常见误解。',
            '并且第一行必须是 ##TITLE <不超过 12 个字，概括这两个问题的关系，例如「同一个硬币的两面」>。'].join('\n');
  }
  if (b.answer){
    return ['用户在「' + b.parent + '」这一节提出了一个追问：' + b.concept,
            '当前正在探索的问题：' + b.topic,
            '请直接回答这个追问，仍然严格遵守上面的行协议。'].join('\n');
  }
  return ['当前正在探索的问题：' + b.topic,
          '本次要讲的概念：' + b.concept,
          b.parent ? ('来路：从「' + b.parent + '」过来，关系=' + (b.rel || '') + '，为什么=' + (b.why || '')) : '这是这个星团的原点。',
          '这个星团里已经有的概念：' + (b.seen && b.seen.length ? b.seen.join('、') : '无'),
          '如果你的子概念里有任何一个和上面重复，必须原样复用已有的那个名字，不要另造新词。',
          (b.known && b.known.length) ? ('星图里别的星团已经有这些名字（把它当同义词表看，不是候选菜单）：' + b.known.join('、') +
            '。只有当你的子概念确实就是同一个东西时才复用；就算字面一模一样，只要语境不同（例如数学里的正则化和机器学习里的正则化）也绝对不要复用。不要为了让名字出现在图上，就把别的学科的概念塞进来。') : '',
          '也不要在正文里重复解释上面这些概念。'].filter(Boolean).join('\n');
}

/* ---------- 自动质检 ----------
   判据从「有没有形容词」换成「有没有结构」：
     · 长度按节算（每节有上限，总长另算）
     · 场景三件套：给原因、是一类事件（不是一次经历）、有一个量词或可感的量
     · 子概念必须写成问句，字段不许长，关系词必须在表里
     · 洞察必须是对照结构，不许靠「只有」「特例」蒙混
     · 全文的关联词密度 —— 用短句并排代替推理是最常见的退化
   这一段在 app/js/19-direct.js 里有一份逐字相同的副本（直连模式要在浏览器里跑），
   两边都用 selfCheckCommon 这个名字，改一处必须同步改另一处，可以直接 diff 检查。
   --------------------------------------------------------- */
const QTY = /[0-9０-９]|[一二三四五六七八九十百千万两半]|次|遍|步|秒|分钟|小时|天|年|个|只|件|条|张|块|斤|米|层|双|回/;
const CAUSE = /因为|所以|于是|就|才|一旦/;
const ONCE = /有一天|那天|某天|我曾经|记得那|有一次/;
const LINK = /因为|所以|因此|但是|但|可是|然而|不过|而且|而|如果|一旦|就|反而|相反|比如|例如|换成|于是|却|并不|并非/;
const ALT = /不是[^。；]{1,24}而是|而非|并非|反而|恰恰|其实|相反|确实[^。；]{1,20}但|既能[^。；]{1,24}也能|一[^。；]{1,12}就/;
const REL_WORDS = ['前置', '参数', '上游', '陷阱', '变体', '技巧', '应用', '对比', '延伸'];
const ENUM_Q = /有哪些|哪几个|哪几种|分几类|分为几类|都包括|包含哪些|有哪几/;
/* SCENE 给到 100：规则 2 要求场景最后一句交代原因，再加上「一类事件 + 动作 + 量词」，
   实测一条 63 字的场景被判超 —— 50 这个数是在还没加「必须给原因」时定的。
   各节上限之和 545，总上限取 560。 */
const BUDGET = { common: 35, insight: 50, scene: 100, mech: 130, bounds: 65, mis: 45 };
const CHILD_FIELD = 24, CHILD_LINE = 60;
/* 阈值是拿 63 份旧讲义的分位数校过的：关联词密度中位 0.60、平均句长中位 33.8。
   定在 0.6 / 35 的意思是「比过去的典型水平略高一点」。门槛若定在理想值上，
   结果是几乎每份都报红，检查就没有信息量了。 */
const MAX_TOTAL = 560, MIN_LINK_PER_SENT = 0.6, MAX_SENT_AVG = 35;
function isEnumQuestion(s) { return !!s && ENUM_Q.test(s); }
function charCount(s) { let n = 0; for (const c of String(s == null ? '' : s)) n++; return n; }
function sentenceCount(s) { return String(s == null ? '' : s).split(/[。；？!?]/).filter(function (x) { return x.trim(); }).length || 1; }
function overBy(out, label, text, max) {
  const n = charCount(text);
  if (n > max) out.push(label + ' 超了（' + n + ' / ' + max + ' 字）');
}
/* p 的形状：
   { common, insight, fact, scene:[], mech:[], bounds:[], mis:[], list:[], children:[{concept,question,relation,why}] } */
function selfCheckCommon(p, concept, parent, isRel, isFact) {
  const problems = [];
  /* 关系讲义天然要同时点名 A 和 B，所以「洞察/场景里出现名字」这几条对它不适用 */
  const childNames = p.children.map(function (c) { return c.concept; });
  const sceneAll = p.scene.join(' ');
  if (!isRel && !isFact) {
    for (let i = 0; i < childNames.length; i++) {
      const n = childNames[i];
      if (n && n.length >= 2 && p.insight.indexOf(n) >= 0) problems.push('洞察里出现了子概念「' + n + '」（耦合）');
    }
    for (let i = 0; i < childNames.length; i++) {
      const n = childNames[i];
      if (n && n.length >= 2 && sceneAll.indexOf(n) >= 0) problems.push('场景里出现了子概念「' + n + '」（不自足）');
    }
    /* 场景现在要求写「因为」，最容易顺手写成「因为摩擦力」—— 名字一出现，解释就退化成定义了 */
    if (sceneAll && concept && sceneAll.indexOf(concept) >= 0) problems.push('场景里出现了本节点名（解释被写成了点名词）');
  }
  /* 事实模式（用户明确说「我只想知道一个事实」）：模具整个不一样，下面这些检查全部不适用。
     事实只需要一件事 —— 答案在第一行，而且是一句话。 */
  if (isFact) {
    if (!p.fact) problems.push('事实模式没有写 ##FACT 直答');
    else if (charCount(p.fact) > 45) problems.push('##FACT 太长（' + charCount(p.fact) + ' 字，上限 45）—— 事实要一句话说完');
    if (p.insight) problems.push('事实模式不该写 ##INSIGHT（那是原理模式的反直觉开场）');
    if (p.common) problems.push('事实模式不该写 ##COMMON（别把用户的问题当他的误解）');
    return problems;
  }
  /* ---- 长度：按节算 ---- */
  const totalText = [p.common, p.insight, sceneAll, p.mech.join(' '), p.bounds.join(' '), p.mis.join(' ')]
    .concat(p.children.map(function (c) { return c.concept + c.question + c.relation + c.why; })).join('');
  overBy(problems, '整份讲义', totalText, MAX_TOTAL);
  overBy(problems, '##COMMON', p.common, BUDGET.common);
  overBy(problems, '##INSIGHT', p.insight, BUDGET.insight);
  overBy(problems, '##SCENE', sceneAll, BUDGET.scene);
  overBy(problems, '##MECH', p.mech.join(''), BUDGET.mech);
  overBy(problems, '##BOUNDS', p.bounds.join(''), BUDGET.bounds);
  overBy(problems, '##MIS', p.mis.join(''), BUDGET.mis);
  /* ---- 场景：一类事件 + 给原因 + 有量词 ---- */
  if (sceneAll) {
    if (ONCE.test(sceneAll)) problems.push('场景写成了一次性叙事（「有一天 / 那天 / 我曾经」）—— 要写一类经常发生的事');
    if (!QTY.test(sceneAll)) problems.push('场景里没有量词或可感的量');
    if (!CAUSE.test(sceneAll)) problems.push('场景没有给出原因（要有 因为 / 所以 / 于是 / 就 / 才 / 一旦）');
  }
  /* ---- 洞察：必须是对照结构 ---- */
  if (!p.insight) problems.push('没有写洞察');
  else if (!ALT.test(p.insight)) problems.push('洞察里没有对照结构（不是…而是 / 并非 / 反而 / 恰恰 / 其实 / 确实…但 / 既能…也能 / 一…就…）');
  /* ---- 结构完整性 ---- */
  if (!p.bounds.length) problems.push('没有写失效条件');
  if (!p.children.length) problems.push('没有给出子概念');
  if (p.children.length > 4) problems.push('子概念超过 4 个');
  /* ---- 子概念：必须是问句，字段不许长，关系词必须在表里 ---- */
  for (let i = 0; i < p.children.length; i++) {
    const c = p.children[i];
    if (!/[？?]\s*$/.test(c.question || '')) problems.push('子概念「' + c.concept + '」的第二个字段不是问句（要以「？」结尾）');
    if (charCount(c.concept) > CHILD_FIELD || charCount(c.question) > CHILD_FIELD || charCount(c.why) > CHILD_FIELD) problems.push('子概念「' + c.concept + '」有个字段超过 ' + CHILD_FIELD + ' 字');
    if (charCount(c.concept + c.question + c.relation + c.why) > CHILD_LINE) problems.push('子概念「' + c.concept + '」整行超过 ' + CHILD_LINE + ' 字');
    if (REL_WORDS.indexOf(c.relation) < 0) problems.push('子概念「' + c.concept + '」的关系词不在允许的 9 个里（' + c.relation + '）');
    /* 图上不许 A→B→A 绕圈 */
    if (!isRel) {
      if (c.concept === concept) problems.push('子概念「' + c.concept + '」就是本节点（循环）');
      if (parent && c.concept === parent) problems.push('子概念「' + c.concept + '」指回了来路「' + parent + '」（循环）');
    }
  }
  /* ---- 清单型问题必须真的给出清单 ---- */
  if (!isRel && isEnumQuestion(concept) && !p.list.length) problems.push('这是清单型问题，却没有给 ##LIST 清单');
  /* ---- 语体：关联词密度 + 平均句长 ---- */
  const prose = [p.common, p.insight, sceneAll, p.mech.join(' '), p.bounds.join(' '), p.mis.join(' ')].join(' ');
  const ss = sentenceCount(prose);
  const links = (prose.match(new RegExp(LINK.source, 'g')) || []).length;
  if (links / ss < MIN_LINK_PER_SENT) problems.push('关联词太少（' + (links / ss).toFixed(2) + ' 个/句，要 ≥ ' + MIN_LINK_PER_SENT + '）—— 别用短句并排代替推理');
  if (charCount(prose) / ss > MAX_SENT_AVG) problems.push('句子太长（平均 ' + Math.round(charCount(prose) / ss) + ' 字/句，上限 ' + MAX_SENT_AVG + '）');
  return problems;
}
/* 浏览器这边没有 parseLineProtocol，先把 state 归一成和 server.js 一样的 p 形状，
   后面的判定逻辑逐字共用 selfCheckCommon —— 两份必须保持一致，直接 diff 就能查。 */
function normFromState(state) {
  var d = state.data || {};
  return {
    common: d.common || '', insight: d.insight || '', fact: d.fact || '',
    scene: d.scene || [], mech: d.mech || [], bounds: d.bounds || [], mis: d.mis || [],
    list: d.list || [],
    children: (state.children || []).map(function (c) {
      /* state.children 的顺序是 [概念, 关系词, 理由, 问题]（见 18-live.js:142），和行协议里的字段顺序不同 */
      return { concept: c[0], relation: c[1], why: c[2], question: c[3] };
    })
  };
}
function selfCheckClient(state, concept, isRel, isFact) {
  return selfCheckCommon(normFromState(state), concept, null, isRel, isFact);
}
function runDirect(n, cl, state, b){
  var cfg = cfgStore();
  var key = cfg.apiKey || '';
  var stopSpin = function(){ var rb = document.getElementById('regenBtn'); if (rb) rb.classList.remove('spin'); };
  var dropTip = function(){ if (state.tip && state.tip.parentNode) state.tip.parentNode.removeChild(state.tip); };
  if (!key){
    dropTip(); stopSpin();
    var p0 = document.createElement('p'); p0.className = 'rv on';
    p0.textContent = '还没有配置 API Key —— 点顶栏「设置」填一个就能用了。';
    state.box.appendChild(p0);
    return;
  }
  var reqBody = Object.assign({}, b, { seen: b.seen });
  var enumQ = b.mode !== 'fact' && !b.relation && (isEnumQuestion(b.concept) || isEnumQuestion(b.topic));
  var sysRules = b.mode === 'fact'
    ? RULES + FACT_ADD
    : b.relation
    ? RULES + '\n\n【本次追加】\n这一节讲的是两个问题之间的关系，不是某一个概念。第一行必须输出 ##TITLE <不超过 12 字的短标题>，概括这两个问题之间是什么关系；然后照常给 ##COMMON / ##SCENE / ##INSIGHT / ##BOUNDS / ##MIS / ##CHILD（子概念给的是「想弄懂这层关系，下一步该点哪个概念」）。'
    : enumQ
    ? RULES + '\n\n【本次追加】\n这个问题是清单型问题：请务必用 ##LIST 逐条列出来，一条一行「##LIST <条目> | <一句为什么它值得一提>」，最多 10 行，并且排在 ##SCENE 之前。不要用纠错式开场。'
    : RULES;
  fetch(stripSlash(cfg.baseUrl || 'https://api.deepseek.com/v1') + '/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + key },
    body: JSON.stringify({
      model: cfg.model || 'deepseek-chat',
      messages: [{ role: 'system', content: sysRules }, { role: 'user', content: buildUserPrompt(reqBody) }],
      stream: true,
      temperature: 0.7
    })
  }).then(function(res){
    if (!res.ok) return res.text().then(function(t){ throw new Error('HTTP ' + res.status + ' · ' + t.slice(0, 160)); });
    var reader = res.body.getReader(), dec = new TextDecoder(), sse = '', pend = '';
    function pump(){
      return reader.read().then(function(r){
        if (r.done){
          if (pend.trim()) handleLiveLine(state, pend.trim());
          var probs = selfCheckClient(state, b.concept, b.relation, b.mode === 'fact');
          state.check = probs.length ? ('fail ' + probs.join('；')) : 'ok';
          dropTip(); stopSpin();
          finishLive(n, state, cl);
          return;
        }
        sse += dec.decode(r.value, { stream: true });
        var i;
        while ((i = sse.indexOf('\n')) >= 0){
          var line = sse.slice(0, i).trim(); sse = sse.slice(i + 1);
          if (line.slice(0, 5) !== 'data:') continue;
          var dd = line.slice(5).trim();
          if (dd === '[DONE]') continue;
          try {
            var j = JSON.parse(dd);
            var c = j.choices && j.choices[0] && j.choices[0].delta && j.choices[0].delta.content;
            if (!c) continue;
            pend += c;
            var k;
            while ((k = pend.indexOf('\n')) >= 0){
              handleLiveLine(state, pend.slice(0, k).split('\r').join(''));
              pend = pend.slice(k + 1);
            }
          } catch (e) {}
        }
        return pump();
      });
    }
    return pump();
  }).catch(function(e){
    dropTip(); stopSpin();
    var p = document.createElement('p'); p.className = 'rv on';
    p.textContent = '生成失败：' + (e && e.message ? e.message : e);
    state.box.appendChild(p);
  });
}

/* 配置读写：必须在顶层。直连模式的 runDirect() 也要用它们，
   而 runDirect 定义在 window.onload 回调之外 —— 放进回调里就会 ReferenceError: cfgStore is not defined。 */
function cfgStore(){
  var c = {};
  try { c = JSON.parse(localStorage.getItem('starmap.cfg') || '{}'); } catch (e) { c = {}; }
  return c;
}
function cfgStoreSave(obj){
  try { localStorage.setItem('starmap.cfg', JSON.stringify(obj)); return true; } catch (e) { return false; }
}
function stripSlash(u){ var b = u || ''; while (b.length && b.charAt(b.length - 1) === '/') b = b.slice(0, -1); return b; }

/* ============ 启动 ============ */
window.addEventListener('load', function(){
  world = document.getElementById('world');
  linksSvg = document.getElementById('links');
  viewport = document.getElementById('viewport');
  panel = document.getElementById('panel');
  pbody = document.getElementById('pbody');
  crumbEl = document.getElementById('crumb');
  minimap = document.getElementById('minimap');
  mmInner = document.getElementById('mmInner');
  mmView = document.getElementById('mmView');
  toastEl = document.getElementById('toast');
  laneBtn = document.getElementById('laneBtn');

  var box = document.getElementById('stars');
  for (var i=0;i<64;i++){
    var s = document.createElement('div');
    s.className = 'star';
    var sz = Math.random()*1.8 + 0.4;
    s.style.width = sz + 'px'; s.style.height = sz + 'px';
    s.style.left = (Math.random()*100) + '%'; s.style.top = (Math.random()*100) + '%';
    s.style.opacity = (0.16 + Math.random()*0.62).toFixed(2);
    if (i % 5 === 0){                       /* 每 5 颗留一颗会眨眼，其余恒定 —— 肉眼看不出差别，省下 80% 的动画 */
      s.className = 'star tw';
      s.style.animationDelay = (Math.random()*4) + 's';
      s.style.animationDuration = (3 + Math.random()*4) + 's';
    }
    box.appendChild(s);
  }

  bindViewport(); bindMinimap();

  function bootGraph(st){
    if (st && st.clusters && st.clusters.length){ restoreState(st); return true; }
    createCluster('机器学习', -1500, -180, childrenOf('机器学习'));
    createCluster('期权是什么', 1500, 420, childrenOf('期权是什么'));
    return false;
  }
  function afterGraph(restored){
    mount();
    if (window.__diag) window.__diag('启动完成 · 星团 ' + Object.keys(CLUSTERS).length + ' · 节点 ' + Object.keys(NODES).length +
      (restored ? ' · 已恢复存档' : ' · 无存档(演示数据)') +
      ' · viewport ' + viewport.clientWidth + '×' + viewport.clientHeight + ' · V.k=' + V.k.toFixed(2));
    V.px = viewport.clientWidth/2; V.py = viewport.clientHeight/2; V.k = 0.5; apply();
    for (var cid in CLUSTERS) revealCluster(CLUSTERS[cid], 200);
    updateMinimap();
    if (restored){
      landing.classList.add('gone');
      uni.classList.add('on');
      started = true;
      buildMenu();
      fitAll();
      showToast('欢迎回来 · 已恢复你的星图');
    }
  }
  whenMode(function(){
    if (window.__diag) window.__diag('模式 ' + (DIRECT ? '直连浏览器' : '本地服务端') + ' · LIVE=' + LIVE + ' DIRECT=' + DIRECT);
    if (DIRECT){
      var raw = null;
      try { raw = JSON.parse(localStorage.getItem('starmap.state') || 'null'); } catch (e) { raw = null; }
      afterGraph(bootGraph(raw));
      return;
    }
    fetch('/api/state')
      .then(function(r){ return r.json(); })
      .then(function(st){ afterGraph(bootGraph(st)); })
      .catch(function(){ afterGraph(bootGraph(null)); });
  });

  var input = document.getElementById('q');
  var uni = document.getElementById('universe');
  var landing = document.getElementById('landing');
  var started = false;

  document.getElementById('chips').addEventListener('click', function(e){
    if (e.target.tagName === 'BUTTON'){ input.value = e.target.textContent; input.focus(); }
  });

  function locate(node, msg){
    landing.classList.add('gone');
    uni.classList.add('on');
    started = true;
    buildMenu();
    setTimeout(function(){ openNode(node.id); setView(node.x, node.y, 1.0, true); }, 260);
    if (msg) showToast(msg);
  }

  var pending = null;
  var askMode = 'principle';   /* 'principle' | 'fact'：首页那两个 chip 决定整条链路用哪副模具 */

  function openCard(title, text, primary, secondary){
    document.getElementById('mbT').textContent = title;
    document.getElementById('mbQ').textContent = text;
    document.getElementById('mbSame').textContent = primary;
    document.getElementById('mbNew').textContent = secondary;
    document.getElementById('mergeBox').classList.add('on');
  }
  function closeCard(){ document.getElementById('mergeBox').classList.remove('on'); pending = null; }

  /* 输入里提到了图里已有的概念吗？取最长匹配 */
  function mentionedConcept(q){
    var best = null;
    for (var id in NODES){
      var n = NODES[id];
      if (n.kind !== 'concept' || n.label.length < 2) continue;
      if (q.indexOf(n.label) >= 0 && (!best || n.label.length > best.length)) best = n.label;
    }
    return best;
  }

  function createNew(q, anchorLabel, mode){
    var spot = freeSpot();
    var specs = childrenOf(q);
    if (!specs.length){
      specs = genericSpecs(q);
      if (anchorLabel){
        specs = specs.filter(function(s){ return s[0] !== anchorLabel; });
        specs.unshift([anchorLabel, '已有', '你之前问过这个概念']);
      }
    }
    if (LIVE || DIRECT) specs = [];
    var nc = createCluster(q, spot.x, spot.y, specs);
    if (mode === 'fact' && NODES[nc.rootId]) NODES[nc.rootId].kind = 'fact';
    mount();
    revealCluster(nc, 500);
    landing.classList.add('gone'); uni.classList.add('on'); started = true;
    buildMenu();
    var lane = false;
    for (var i=0;i<nc.nodeIds.length;i++){ var _cn = NODES[nc.nodeIds[i]]; if (_cn && _cn.crossIds.length) lane = true; }
    setTimeout(function(){ setView(nc.cx, nc.cy, 1.0, true); }, 120);
    setTimeout(function(){ openNode(nc.rootId); }, 900);
    if (lane) setTimeout(function(){ showToast('它和你之前问过的概念连上了航线'); }, 1300);
  }

  function enter(){
    var q = (input.value || '梯度下降').trim();
    if (!q) return;

    /* 1. 一模一样的问题 */
    for (var cid in CLUSTERS){
      if (CLUSTERS[cid].name === q){
        var cl = CLUSTERS[cid];
        landing.classList.add('gone'); uni.classList.add('on'); started = true; buildMenu();
        setTimeout(function(){ setView(cl.cx, cl.cy, 1.0, true); }, 120);
        setTimeout(function(){ openNode(cl.rootId); }, 700);
        showToast('这个问题已经在你的星图里了');
        return;
      }
    }
    /* 2. 输入本身就是图里已有的概念 → 定位 */
    for (var id in NODES){
      var n = NODES[id];
      if (n.parentId && n.label === q){
        locate(n, '「' + shortLabel(q, 12) + '」已经在你的星图里了 · 已为你定位');
        return;
      }
    }
    /* 3. 问题里提到了已有的概念 → 问一句 */
    var mc = mentionedConcept(q);
    if (mc){
      pending = { type:'concept', q:q, label:mc };
      openCard('这个问题里有一个你学过的概念', '「' + mc + '」', '带我看看它', '我要问个新的');
      return;
    }
    /* 4. 很像的旧问题 → 问一句，绝不擅自合并 */
    var best = null, bestS = 0;
    for (var cid2 in CLUSTERS){
      var s2 = sim(q, CLUSTERS[cid2].name);
      if (s2 > bestS){ bestS = s2; best = CLUSTERS[cid2]; }
    }
    if (best && bestS >= 0.5){
      pending = { type:'merge', q:q, cl:best };
      openCard('你好像问过一个很像的问题', '「' + best.name + '」', '算同一个 · 带我去', '不一样 · 问新的');
      return;
    }
    /* 5. 全新的问题 → 新星团 */
    createNew(q, null, askMode);
  }
  document.getElementById('mbSame').addEventListener('click', function(){
    if (!pending) return;
    var p = pending; closeCard();
    if (p.type === 'delete'){ doDelete(p.id); return; }
    if (p.type === 'cluster'){ mergeCluster(p.src, p.dst); return; }
    if (p.type === 'merge'){
      if (p.cl.aliases.indexOf(p.q) < 0) p.cl.aliases.push(p.q);
      landing.classList.add('gone'); uni.classList.add('on'); started = true; buildMenu();
      setTimeout(function(){ setView(p.cl.cx, p.cl.cy, 1.0, true); }, 120);
      setTimeout(function(){ openNode(p.cl.rootId); }, 700);
      showToast('已并入同一个问题');
      return;
    }
    for (var id in NODES){
      if (NODES[id].parentId && NODES[id].label === p.label){
        locate(NODES[id], '已为你定位到「' + p.label + '」');
        return;
      }
    }
  });
  document.getElementById('mbNew').addEventListener('click', function(){
    if (!pending) return;
    var p = pending; closeCard();
    if (p.type === 'cluster' || p.type === 'delete') return;
    createNew(p.q, p.type === 'concept' ? p.label : null, askMode);
  });
  /* 「事实 / 原理」分诊：这是产品显式的一部分，不是提示词里的小开关。
     原理走现在这套讲义（画面 → 洞察 → 机制）；事实走 ##FACT 直答，答案在第一行。 */
  function setAskMode(m){
    askMode = (m === 'fact') ? 'fact' : 'principle';
    var bs = document.querySelectorAll('#modes .modebtn');
    for (var i=0;i<bs.length;i++) bs[i].classList.toggle('active', bs[i].dataset.m === askMode);
    var h1 = document.getElementById('landH1');
    if (h1) h1.innerHTML = askMode === 'fact' ? '今天，想<em>知道</em>什么？' : '今天，想<em>搞懂</em>什么？';
    var hn = document.getElementById('landHint');
    if (hn) hn.textContent = askMode === 'fact'
      ? '按 Enter 开始 · 答案会直接给出来，不绕圈子'
      : '按 Enter 开始 · 你的问题会在这里长成一片星图';
  }
  (function(){
    var bs = document.querySelectorAll('#modes .modebtn');
    for (var i=0;i<bs.length;i++) bs[i].addEventListener('click', function(){ setAskMode(this.dataset.m); });
  })();
  document.getElementById('go').addEventListener('click', enter);
  input.addEventListener('keydown', function(e){ if (e.key === 'Enter') enter(); });

  document.getElementById('brandBtn').addEventListener('click', function(e){
    e.stopPropagation(); document.getElementById('menu').classList.toggle('open');
  });
  document.addEventListener('click', function(){ document.getElementById('menu').classList.remove('open'); closeSearch(); });

  /* ============ 顶栏搜索：图里有就定位过去，没有就当场当成提问 ============ */
  var sIn = document.getElementById('searchInput');
  var sRes = document.getElementById('sres');
  var sActs = [], sIdx = -1;   /* escHtml 用外层全局那份 */
  function searchMatches(q){
    q = (q || '').trim().toLowerCase();
    var out = [];
    if (!q) return out;
    for (var id in NODES){
      var n = NODES[id];
      if (!CLUSTERS[n.cluster]) continue;
      var p = n.label.toLowerCase().indexOf(q);
      if (p < 0 && (n.rel || '').toLowerCase().indexOf(q) < 0) continue;
      out.push({ kind:'node', id:id, label:n.label, cluster:n.cluster, isQ:n.kind === 'question' || n.kind === 'fact',
                 score:(p > 0 ? 1 : 0) + (n.kind === 'question' || n.kind === 'fact' ? 0.1 : 0.2) + Math.min(n.label.length, 30) / 100 });
    }
    for (var cid in CLUSTERS){
      var c = CLUSTERS[cid], hit = c.name.toLowerCase().indexOf(q) >= 0;
      for (var a = 0; !hit && a < (c.aliases || []).length; a++) hit = String(c.aliases[a]).toLowerCase().indexOf(q) >= 0;
      if (hit) out.push({ kind:'cluster', id:cid, label:c.name, cluster:cid, score:0.5 });
    }
    out.sort(function(x, y){ return x.score - y.score; });
    return out.slice(0, 7);
  }
  function paintSearch(){
    var rows = sRes.querySelectorAll('.row');
    for (var i = 0; i < rows.length; i++) rows[i].classList.toggle('active', Number(rows[i].dataset.i) === sIdx);
  }
  function renderSearch(q){
    q = q || '';
    var mt = searchMatches(q), html = '';
    sActs = [];
    for (var i = 0; i < mt.length; i++){
      var m = mt[i], cl = CLUSTERS[m.cluster];
      sActs.push(m);
      html += '<div class="row" data-i="' + i + '">'
            + '<span class="bdg' + (m.isQ ? ' q' : '') + '">' + (m.kind === 'cluster' ? '星团' : (m.isQ ? '问题' : '概念')) + '</span>'
            + '<span class="cdot" style="background:hsl(' + (cl ? cl.hue : 222) + ',70%,70%)"></span>'
            + '<span class="lb">' + escHtml(m.label) + '</span>'
            + '<span class="sub">' + (m.kind === 'cluster' ? '看这个星团' : escHtml(shortLabel(cl ? cl.name : '', 12))) + '</span></div>';
    }
    if (q.trim()){
      if (!mt.length) html += '<div class="hint">星图里还没有这个</div>';
      sActs.push({ kind:'ask', label:q.trim(), mode:'principle' });
      html += '<div class="row askrow" data-i="' + (sActs.length - 1) + '"><span class="bdg q">提问</span><span class="lb">💡 弄懂一个原理：「' + escHtml(shortLabel(q.trim(), 16)) + '」</span><span class="sub">↵</span></div>';
      sActs.push({ kind:'ask', label:q.trim(), mode:'fact' });
      html += '<div class="row askrow" data-i="' + (sActs.length - 1) + '"><span class="bdg q">提问</span><span class="lb">🔎 只要一个事实：「' + escHtml(shortLabel(q.trim(), 16)) + '」</span><span class="sub">一行答案</span></div>';
    }
    sRes.innerHTML = html;
    sRes.classList.toggle('open', !!q.trim());
    sIdx = q.trim() ? 0 : -1;
    paintSearch();
  }
  function closeSearch(){ sRes.classList.remove('open'); sIdx = -1; }
  function goAct(a){
    if (!a) return;
    sIn.value = ''; renderSearch('');
    if (a.kind === 'ask'){
      input.value = a.label;
      setAskMode(a.mode);
      landing.classList.add('gone'); uni.classList.add('on'); started = true;
      enter();
      return;
    }
    if (a.kind === 'cluster'){
      var c = CLUSTERS[a.id];
      locate(NODES[c.rootId], '「' + shortLabel(c.name, 12) + '」· 已为你定位');
      return;
    }
    locate(NODES[a.id], '已为你定位到「' + shortLabel(a.label, 12) + '」');
  }
  sIn.addEventListener('input', function(){ renderSearch(this.value); });
  sIn.addEventListener('focus', function(){ if (this.value.trim()) renderSearch(this.value); });
  sIn.addEventListener('keydown', function(e){
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp'){
      if (!sActs.length) return;
      e.preventDefault();
      sIdx = (sIdx + (e.key === 'ArrowDown' ? 1 : -1) + sActs.length) % sActs.length;
      paintSearch();
    } else if (e.key === 'Enter'){
      if (!sActs.length) return;
      e.preventDefault();
      goAct(sActs[sIdx < 0 ? 0 : sIdx]);
    } else if (e.key === 'Escape'){
      this.value = ''; renderSearch(''); this.blur();
    }
  });
  sRes.addEventListener('mousedown', function(ev){
    var el = ev.target, row = null;
    while (el && el !== sRes){ if (el.classList && el.classList.contains('row')){ row = el; break; } el = el.parentNode; }
    if (!row) return;
    ev.preventDefault();
    goAct(sActs[Number(row.dataset.i)]);
  });
  document.addEventListener('keydown', function(e){
    if (!uni.classList.contains('on')) return;
    var tag = (document.activeElement && document.activeElement.tagName) || '';
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    if (e.key === '/' || ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K'))){
      e.preventDefault(); sIn.focus(); sIn.select();
    }
  });
  var focusBtn = document.getElementById('focusBtn');
  focusBtn.addEventListener('click', function(){
    focusMode = !focusMode;
    focusBtn.classList.toggle('active', focusMode);
    refreshVisibility();
    showToast(focusMode ? '只显示你走过的路' : '显示全部节点');
  });

  laneBtn.addEventListener('click', function(){
    laneForced = !laneForced;
    clearPick();
    if (laneForced){
      panel.classList.remove('open');
      currentId = null;
    }
    autoLanes();
    refreshVisibility();
    showToast(laneForced ? '航线模式：点两个节点把它们连起来（再点一次可删除）' : '已退出航线模式');
  });

  document.getElementById('followBtn').addEventListener('click', askFollow);
  document.getElementById('followInput').addEventListener('keydown', function(e){ if (e.key === 'Enter') askFollow(); });

  /* ---------- 模型配置弹窗 ---------- */
  var PRESETS = {
    deepseek:  ['https://api.deepseek.com/v1', 'deepseek-chat'],
    zhipu:     ['https://open.bigmodel.cn/api/paas/v4', 'glm-4-flash'],
    dashscope: ['https://dashscope.aliyuncs.com/compatible-mode/v1', 'qwen-plus'],
    moonshot:  ['https://api.moonshot.cn/v1', 'moonshot-v1-8k'],
    openai:    ['https://api.openai.com/v1', 'gpt-4o-mini']
  };
  var cfgModal = document.getElementById('cfgModal');
  var cfgMsgEl = document.getElementById('cfgMsg');
  function cfgSay(t, cls){ cfgMsgEl.textContent = t; cfgMsgEl.className = 'cfgmsg' + (cls ? ' ' + cls : ''); }
  function cfgOpen(){ cfgModal.classList.add('on'); }
  function cfgClose(){ cfgModal.classList.remove('on'); }
  function cfgHint(mode){
    var s = document.getElementById('cfgSub'), n = document.getElementById('cfgNote');
    if (mode === 'direct'){
      s.textContent = '在线版（直连模式）：这个页面直接调用模型接口，不经过任何服务器。API Key 只保存在你自己的浏览器里。';
      n.textContent = '保存后会重新加载当前节点。想让 Key 不进浏览器，就改用 start-server.bat 启动、从 localhost 打开。';
    } else {
      s.textContent = '本地服务模式：填一次就写入本机 config.json。API Key 只在你和本机服务端之间传递，网页源码里搜不到。';
      n.textContent = '保存成功后会自动重新加载当前节点。Key 留空表示不修改。';
    }
  }
  function cfgLoad(){
    if (DIRECT){
      cfgHint('direct');
      var c = cfgStore();
      document.getElementById('cfgBase').value = c.baseUrl || 'https://api.deepseek.com/v1';
      document.getElementById('cfgModel').value = c.model || 'deepseek-chat';
      document.getElementById('cfgKey').value = c.apiKey || '';
      cfgSay(c.apiKey ? ('当前：' + (c.model || 'deepseek-chat') + ' · 直连模式') : '还没有配置 API Key。', c.apiKey ? 'ok' : 'err');
      return;
    }
    if (!LIVE){ cfgHint('server'); cfgSay('还没有连上任何模式，请稍后重试。', 'err'); return; }
    cfgHint('server');
    fetch('/api/config').then(function(r){ return r.json(); }).then(function(j){
      document.getElementById('cfgBase').value = j.baseUrl || '';
      document.getElementById('cfgModel').value = j.model || '';
      document.getElementById('cfgKey').placeholder = j.hasKey ? ('已配置 ' + j.mask + '（留空不改）') : 'sk-…';
      if (j.hasKey) cfgSay('当前：' + j.model + ' · ' + j.mask, 'ok');
      else cfgSay('还没有配置 API Key。', 'err');
    }).catch(function(e){ cfgSay('读取配置失败：' + e.message, 'err'); });
  }
  document.getElementById('cfgBtn').addEventListener('click', function(){ cfgOpen(); cfgLoad(); });
  document.getElementById('cfgClose').addEventListener('click', cfgClose);
  cfgModal.addEventListener('click', function(e){ if (e.target === cfgModal) cfgClose(); });
  /* 关于 / 合规弹窗 */
  var aboutModal = document.getElementById('aboutModal');
  function aboutOpenFn(){ aboutModal.classList.add('on'); }
  function aboutCloseFn(){ aboutModal.classList.remove('on'); }
  document.getElementById('aboutOpen').addEventListener('click', aboutOpenFn);
  document.getElementById('aboutOpenL').addEventListener('click', aboutOpenFn);
  document.getElementById('aboutClose').addEventListener('click', aboutCloseFn);
  aboutModal.addEventListener('click', function(e){ if (e.target === aboutModal) aboutCloseFn(); });
  document.addEventListener('keydown', function(e){ if (e.key === 'Escape' && aboutModal.classList.contains('on')) aboutCloseFn(); });
  /* 导出 / 最近弄懂的 */
  var recentModal = document.getElementById('recentModal');
  document.getElementById('exportBtn').addEventListener('click', exportMarkdown);
  document.getElementById('recentClose').addEventListener('click', function(){ recentModal.classList.remove('on'); });
  recentModal.addEventListener('click', function(e){ if (e.target === recentModal) recentModal.classList.remove('on'); });
  document.addEventListener('keydown', function(e){ if (e.key === 'Escape' && recentModal.classList.contains('on')) recentModal.classList.remove('on'); });
  /* 模具 */
  var tplModal = document.getElementById('tplModal');
  document.getElementById('tplClose').addEventListener('click', function(){ tplModal.classList.remove('on'); });
  tplModal.addEventListener('click', function(e){ if (e.target === tplModal) tplModal.classList.remove('on'); });
  document.getElementById('tplOpenDir').addEventListener('click', function(){
    fetch('/api/templates/open', { method:'POST' })
      .then(function(r){ return r.json(); })
      .then(function(j){ if (!j.ok) showToast('打不开文件夹，路径是：' + (j.dir || '未知')); })
      .catch(function(){ showToast('打不开文件夹'); });
  });
  document.addEventListener('keydown', function(e){ if (e.key === 'Escape' && tplModal.classList.contains('on')) tplModal.classList.remove('on'); });
  document.querySelectorAll('[data-prov]').forEach(function(b){
    b.addEventListener('click', function(){
      var p = PRESETS[this.dataset.prov];
      if (!p) return;
      document.getElementById('cfgBase').value = p[0];
      document.getElementById('cfgModel').value = p[1];
      cfgSay('已填入 ' + this.textContent + ' 的默认地址与模型，还差一个 Key。');
    });
  });
  document.getElementById('cfgSave').addEventListener('click', function(){
    var vBase = document.getElementById('cfgBase').value.trim() || 'https://api.deepseek.com/v1';
    var vModel = document.getElementById('cfgModel').value.trim() || 'deepseek-chat';
    var vKey = document.getElementById('cfgKey').value.trim();
    if (DIRECT){
      var old = cfgStore();
      if (!cfgStoreSave({ baseUrl: vBase, model: vModel, apiKey: vKey || old.apiKey || '' })){
        cfgSay('这个浏览器不允许本地存储，无法保存。', 'err'); return;
      }
      cfgSay('已保存在本机浏览器 ✓ 正在重新加载当前节点…', 'ok');
      LECTURES = {};
      if (typeof currentId !== 'undefined' && currentId) setTimeout(function(){ openNode(currentId, false); }, 400);
      return;
    }
    if (!LIVE){ cfgSay('还没有连上任何模式，无法保存。', 'err'); return; }
    cfgSay('保存中…');
    fetch('/api/config', { method:'POST', headers:{'Content-Type':'application/json'},
      body: JSON.stringify({
        baseUrl: document.getElementById('cfgBase').value,
        model: document.getElementById('cfgModel').value,
        apiKey: document.getElementById('cfgKey').value
      })
    }).then(function(r){ return r.json(); }).then(function(j){
      if (!j.ok){ cfgSay(j.error || '保存失败', 'err'); return; }
      document.getElementById('cfgKey').value = '';
      document.getElementById('cfgKey').placeholder = j.hasKey ? ('已配置 ' + j.mask + '（留空不改）') : 'sk-…';
      cfgSay('已保存 ✓ 正在重新加载当前节点…', 'ok');
      LECTURES = {};
      if (typeof currentId !== 'undefined' && currentId) setTimeout(function(){ openNode(currentId, false); }, 500);
    }).catch(function(e){ cfgSay('保存失败：' + e.message, 'err'); });
  });
  document.getElementById('cfgTest').addEventListener('click', function(){
    if (DIRECT){
      var c = cfgStore();
      var k = document.getElementById('cfgKey').value.trim() || c.apiKey || '';
      if (!k){ cfgSay('还没有配置 API Key。', 'err'); return; }
      cfgSay('正在测试…');
      fetch(stripSlash(document.getElementById('cfgBase').value.trim() || c.baseUrl || 'https://api.deepseek.com/v1') + '/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + k },
        body: JSON.stringify({ model: document.getElementById('cfgModel').value.trim() || c.model || 'deepseek-chat', messages: [{ role: 'user', content: '只回复两个字：可以' }] })
      }).then(function(r){
        return r.text().then(function(t){
          if (!r.ok){ cfgSay('连接失败 HTTP ' + r.status + '：' + t.slice(0, 180), 'err'); return; }
          var j = {}; try { j = JSON.parse(t); } catch (e) {}
          var s = j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content;
          cfgSay('连接成功 ✓ 模型回了：' + (s || '(空)'), 'ok');
        });
      }).catch(function(e){ cfgSay('连接失败：' + e.message, 'err'); });
      return;
    }
    if (!LIVE){ cfgSay('还没有连上任何模式，无法测试。', 'err'); return; }
    cfgSay('正在测试…');
    fetch('/api/test', { method:'POST' }).then(function(r){ return r.json(); }).then(function(j){
      if (j.ok) cfgSay('连接成功 ✓ 模型回了：' + (j.sample || ''), 'ok');
      else cfgSay('连接失败：' + j.error, 'err');
    }).catch(function(e){ cfgSay('测试失败：' + e.message, 'err'); });
  });
  setTimeout(function(){
    whenMode(function(){
      if (DIRECT){ if (!cfgStore().apiKey) cfgOpen(); return; }
      if (LIVE){
        fetch('/api/config').then(function(r){ return r.json(); }).then(function(j){
          if (j && j.template){ MOLD = j.template; MOLD_NAME = j.templateName || '默认'; MOLD_UI = j.templateUi || {}; }
        }).catch(function(){});
        fetch('/api/health').then(function(r){ return r.json(); }).then(function(j){ if (!j.hasKey) cfgOpen(); }).catch(function(){});
      }
    });
  }, 1000);

  var mergeMode = false;
  var mergeBtn = document.getElementById('mergeBtn');
  mergeBtn.addEventListener('click', function(){
    mergeMode = !mergeMode;
    mergeBtn.classList.toggle('active', mergeMode);
    showToast(mergeMode ? '合并模式：把一个星团拖到另一个上面' : '已退出合并模式');
  });
  onClusterDrop = function(srcId){
    if (!mergeMode) return;
    var src = CLUSTERS[srcId];
    if (!src) return;
    var best = null, bestD = 1e9;
    for (var cid in CLUSTERS){
      if (cid === srcId) continue;
      var c = CLUSTERS[cid];
      var dx = c.cx - src.cx, dy = c.cy - src.cy;
      var d = Math.sqrt(dx*dx + dy*dy);
      if (d < bestD){ bestD = d; best = c; }
    }
    if (best && bestD < 720){
      pending = { type:'cluster', src:srcId, dst:best.id };
      openCard('这两个问题要合成一个吗', '「' + shortLabel(src.name,10) + '」 ＋ 「' + shortLabel(best.name,10) + '」', '合并', '还是分开');
    } else {
      showToast('把它拖到另一个星团上面，就能合并');
    }
  };
  document.getElementById('zIn').addEventListener('click', function(){
    setView((viewport.clientWidth/2 - V.px)/V.k, (viewport.clientHeight/2 - V.py)/V.k, clamp(V.k*1.35,0.2,2.6), true);
  });
  document.getElementById('zOut').addEventListener('click', function(){
    setView((viewport.clientWidth/2 - V.px)/V.k, (viewport.clientHeight/2 - V.py)/V.k, clamp(V.k/1.35,0.2,2.6), true);
  });
  document.getElementById('fitBtn').addEventListener('click', fitAll);
  document.getElementById('homeBtn').addEventListener('click', function(){
    uni.classList.remove('on');
    landing.classList.remove('gone');
    panel.classList.remove('open');
    currentId = null; laneForced = false; autoLanes(); refreshVisibility();
  });
  document.getElementById('closeBtn').addEventListener('click', function(){
    panel.classList.remove('open'); currentId = null; autoLanes(); refreshVisibility();
  });
  document.getElementById('regenBtn').addEventListener('click', function(){
    if (!currentId) return;
    var rn = NODES[currentId];
    if (!rn) return;
    if (!LIVE && !DIRECT){
      showToast('离线模拟模式：双击打开时请先在「设置」里填 API Key');
      return;
    }
    delete LECTURES[currentId];                       /* 清前端缓存 */
    this.classList.add('spin');
    renderLive(rn, CLUSTERS[rn.cluster], true);       /* true = 绕过服务端缓存 */
    showToast('正在重新生成…');
  });
  function askDelete(id){
    var n = NODES[id];
    if (!n) return;
    var cl = CLUSTERS[n.cluster], whole = !n.parentId;
    var cnt = (whole && cl) ? cl.nodeIds.length : subtreeIds(id).length;
    pending = { type:'delete', id:id };
    openCard('确定要删除吗',
      whole ? ('「' + shortLabel(n.label, 14) + '」是这个问题原点 —— 删掉它，整个星团里的 ' + cnt + ' 个节点会一起消失。')
            : ('「' + shortLabel(n.label, 14) + '」和它下游的 ' + (cnt - 1) + ' 个节点会一起消失。'),
      '删除', '算了');
  }
  askDeleteHook = askDelete;
  function doDelete(id){
    var n = NODES[id];
    var lb = n ? shortLabel(n.label, 12) : '';
    var r = deleteNodeAt(id);
    mount(); buildMenu(); refreshVisibility(); autoLanes();
    if (!Object.keys(CLUSTERS).length){
      uni.classList.remove('on'); landing.classList.remove('gone'); started = false; currentId = null;
      panel.classList.remove('open'); setView(0, 0, 1, false);
    } else {
      layoutAll(true);
    }
    updateMinimap(); scheduleSave();
    showToast('已删除「' + lb + '」· 共 ' + r.n + ' 个节点');
  }
  document.getElementById('delBtn').addEventListener('click', function(){ if (currentId) askDelete(currentId); });
  document.addEventListener('keydown', function(e){
    if (!currentId) return;
    var t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    if (e.key === 'Delete' || e.key === 'Backspace') askDelete(currentId);
  });
  document.querySelectorAll('#ptabs button').forEach(function(b){
    b.addEventListener('click', function(){ setTab(this.dataset.tab); });
  });
  document.getElementById('backBtn').addEventListener('click', function(){
    var prev = historyStack.pop();
    if (prev){ openNode(prev, false); focusNode(prev, Math.max(V.k,1.0)); }
  });
  window.addEventListener('resize', function(){ apply(); });
});