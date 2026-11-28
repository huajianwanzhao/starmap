/* 19-direct.js
   直连模式：浏览器直接调模型
   服务器不在（比如双击打开 file://）时启用。提示词与质检规则在本文件里各有一份，
   必须和 server.js 的 PROTOCOL / FACT_ADD / selfCheck 逐字一致 —— 改一边就得改另一边。
   模型配置（baseUrl / model / Key）存在 localStorage。
*/

/* ============ 直连模式：浏览器直接调模型 ============ */
var RULES = [
  '你是一个教科书级的解释者。用户在探索一张知识星图，刚点开一个概念，你要写一份极短的讲义。',
  '',
  '【输出格式：行协议，必须严格遵守】',
  '每行以 ## 开头，标签 + 空格 + 内容。不要输出任何其他文字，不要用 markdown 代码块，不要用列表符号。',
  '',
  '##COMMON 有些人以为：<一句流行的错误理解>',
  '##INSIGHT 其实<一句真相>',
  '##LIST <条目> | <一句为什么它值得一提>   ← 只在清单型问题下使用，最多 10 行；其它情况不要输出这一行',
  '##SCENE <一个具体画面：不出现任何专业名词，不超过两句，必须含一个具体数字或量词，以及一个身体动作或感官>',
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
  '2. 画面必须自足，若没有合适的画面，就省略画面：##SCENE 里不许出现任何专业名词，不许出现其他概念的名字。',
  '3. 公式若写，必须同时给出 ##READ 和至少两个 ##SYM；若这个概念没有合适的公式，就整体省略这三行。',
  '4. 必须写 ##BOUNDS。',
  '5. ##CHILD 最多 4 行，第二个字段必须是「下一个困惑」，不是「相关概念」。每个子概念都必须能从「本次要讲的概念」本身自然引出；如果这个概念你了解得太少、想不出真正相关的子概念，就少写几个（允许只写 1 个甚至完全不写），绝对不许拿别的领域的术语来凑数。',
  '6. 禁止用别的概念来定义当前概念。顺序永远是：画面 → 现象 → 最后才给它名字。',
  '7. 正文总长不超过 400 字（公式与符号表不算）。宁可短。',
  '8. 清单型问题（问「有哪些 / 哪几个 / 分几类 / 都包括 / 包含哪些」）必须先用 ##LIST 逐条列出来，一条一行，最多 10 行，每条都跟一句"为什么它值得一提"；此时禁止纠错式开场，#COMMON 不要写成"你以为……其实不是"，改成「清单如下：」。',
  '',
  '关系词只能从这些里选：前置 / 参数 / 上游 / 陷阱 / 变体 / 技巧 / 应用 / 对比 / 延伸'
].join('\n');

/* 事实模式的追加规则：与 server.js 的 FACT_ADD 逐字一致。
   两边一旦不一致，双击打开（直连）和经服务端走会给出一长一短两种答案。 */
var FACT_ADD = '\n\n【本次追加 · 事实模式】\n用户要的只是一个事实，不是理解。所以：\n' +
  '1. 第一行必须是 ##FACT <直接答案，一句话，不超过 40 字>。不许用 ##COMMON / ##INSIGHT 开场，不许先讲背景再给答案，不许制造悬念。\n' +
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

/* 清单型问题（「有哪些」）：服务端 isEnumQuestion 有一份，客户端必须一致，
   否则直连模式下这类问题不会生成 ##LIST，退化成普通讲义。 */
var ENUM_Q = /有哪些|哪几个|哪几种|分几类|分为几类|都包括|包含哪些|有哪几/;
function isEnumQuestion(s){ return !!s && ENUM_Q.test(s); }

var CHK_DIGITS = '0123456789０１２３４５６７８９一二三四五六七八九十百千万两';
var CHK_TURNS = ['其实', '并不是', '并非', '反而', '恰恰', '只有', '更高层', '特例'];
function chkDigit(s){ for (var i=0;i<s.length;i++) if (CHK_DIGITS.indexOf(s.charAt(i)) >= 0) return true; return false; }
function chkTurn(s){ for (var i=0;i<CHK_TURNS.length;i++) if (s.indexOf(CHK_TURNS[i]) >= 0) return true; return false; }
function selfCheckClient(state, concept, isRel, isFact){
  var d = state.data, problems = [], childNames = [], i;
  for (i=0;i<state.children.length;i++) childNames.push(state.children[i][0]);
  var insight = d.insight || '', sceneAll = (d.scene || []).join(' ');
  /* 关系讲义天然要同时点名 A 和 B，所以「出现本节点名/子概念名」这几条对它不适用 */
  /* 「洞察里出现本节点名」按用户改的规则 1 关掉：新规则只说禁止定义句，不再禁止点名 */
  if (!isRel && !isFact){
    for (i=0;i<childNames.length;i++){
      var nm = childNames[i];
      if (nm && nm.length >= 2 && insight.indexOf(nm) >= 0) problems.push('洞察里出现了子概念「' + nm + '」（耦合）');
      if (nm && nm.length >= 2 && sceneAll.indexOf(nm) >= 0) problems.push('画面里出现了子概念「' + nm + '」（不自足）');
    }
    if (sceneAll && concept && sceneAll.indexOf(concept) >= 0) problems.push('画面里出现了本节点名（不自足）');
  }
  /* 事实模式（用户明确说「我只想知道一个事实」）：模具整个不一样，下面这些检查全部不适用 */
  if (isFact){
    if (!d.fact) problems.push('事实模式没有写 ##FACT 直答');
    else if (d.fact.length > 60) problems.push('##FACT 太长（' + d.fact.length + ' 字）—— 事实要一句话说完');
    if (d.insight) problems.push('事实模式不该写 ##INSIGHT');
    if (d.common) problems.push('事实模式不该写 ##COMMON');
    return problems;
  }
  if (d.scene.length && !chkDigit(sceneAll)) problems.push('画面里没有具体数字或量词');
  if (!insight) problems.push('没有写洞察');
  else if (!chkTurn(insight)) problems.push('洞察里没有转折词');
  if (!d.bounds.length) problems.push('没有写失效条件');
  if (!state.children.length) problems.push('没有给出子概念');
  if (state.children.length > 4) problems.push('子概念超过 4 个');
  if (!isRel && isEnumQuestion(concept) && !(d.list || []).length) problems.push('这是清单型问题，却没有给 ##LIST 清单');
  return problems;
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

