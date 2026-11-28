/* 19-direct.js
   直连模式：浏览器直接调模型
   服务器不在（比如双击打开 file://）时启用。提示词与质检规则在本文件里各有一份，
   必须和 server.js 的 PROTOCOL / FACT_ADD / selfCheck 逐字一致 —— 改一边就得改另一边。
   模型配置（baseUrl / model / Key）存在 localStorage。
*/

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

