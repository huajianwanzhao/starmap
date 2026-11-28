/* 星图 · 本地服务器
   1) 提供静态页面
   2) 代理大模型 API —— API Key 只在服务端，绝不进前端
   3) 按「生成契约」约束输出（行协议），并对结果做自动质检
   -----------------------------------------------------------
   启动：  node server.js
   配置：  编辑同目录下的 config.json
*/
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
let CFG = { baseUrl: 'https://api.deepseek.com/v1', apiKey: '', model: 'deepseek-chat', port: 5173,
            embedModel: '', embedBaseUrl: '', embedApiKey: '' };
try {
  const p = path.join(ROOT, 'config.json');
  if (fs.existsSync(p)) Object.assign(CFG, JSON.parse(fs.readFileSync(p, 'utf8')));
} catch (e) { console.warn('[config] 读取失败：' + e.message); }
if (process.env.LLM_API_KEY)  CFG.apiKey  = process.env.LLM_API_KEY;
if (process.env.LLM_BASE_URL) CFG.baseUrl = process.env.LLM_BASE_URL;
if (process.env.LLM_MODEL)    CFG.model   = process.env.LLM_MODEL;
/* config.json 里若还留着中文占位符，就当没配置 —— 否则会用非 ASCII 字符发请求而报 ByteString 错 */
function keyLooksValid(k) {
  if (!k || k.length < 10) return false;
  for (let i = 0; i < k.length; i++) { const c = k.charCodeAt(i); if (c < 33 || c > 126) return false; }
  return true;
}
if (!keyLooksValid(CFG.apiKey)) CFG.apiKey = '';
const PORT = Number(process.env.PORT || CFG.port || 5173);

/* ---------- 数据库（Node 内置 sqlite，零依赖） ---------- */
let DB = null;
function openDb() {
  try {
    const { DatabaseSync } = require('node:sqlite');
    const d = new DatabaseSync(path.join(ROOT, 'star.db'));
    d.exec([
      'CREATE TABLE IF NOT EXISTS clusters (id TEXT PRIMARY KEY, name TEXT, cx REAL, cy REAL, hue INTEGER, aliases TEXT, created_at INTEGER)',
      'CREATE TABLE IF NOT EXISTS nodes (id TEXT PRIMARY KEY, cluster_id TEXT, parent_id TEXT, kind TEXT, label TEXT, rel TEXT, why TEXT, question TEXT, x REAL, y REAL, visited INTEGER, created_at INTEGER)',
      'CREATE TABLE IF NOT EXISTS edges (a TEXT, b TEXT, cluster_id TEXT, cross INTEGER, manual INTEGER, rel TEXT, rt TEXT, PRIMARY KEY (a, b))',
      'CREATE TABLE IF NOT EXISTS lectures (cache_key TEXT PRIMARY KEY, body TEXT, problems TEXT, created_at INTEGER)',
      'CREATE TABLE IF NOT EXISTS generations (id INTEGER PRIMARY KEY AUTOINCREMENT, node_id TEXT, concept TEXT, topic TEXT, model TEXT, prompt_tokens INTEGER, completion_tokens INTEGER, cached_tokens INTEGER, ok INTEGER, problems TEXT, created_at INTEGER)'
    ].join(';'));
    /* 老库补列：edges.rel（双链上那句「它俩是什么关系」）。CREATE TABLE IF NOT EXISTS 不会改已有表，
       所以必须单独 ALTER 一次；已经有了就报错，吞掉即可。 */
    try { d.exec('ALTER TABLE edges ADD COLUMN rel TEXT'); } catch (e) { /* 列已存在 */ }
    try { d.exec('ALTER TABLE edges ADD COLUMN rt TEXT'); } catch (e) { /* 列已存在 */ }
    console.log('[db] 已连接');
    return d;
  } catch (e) {
    console.warn('[db] 不可用，本次运行不持久化：' + e.message);
    return null;
  }
}
function loadState() {
  if (!DB) return { clusters: [], nodes: [], edges: [] };
  return {
    clusters: DB.prepare('SELECT * FROM clusters ORDER BY created_at').all(),
    nodes: DB.prepare('SELECT * FROM nodes ORDER BY created_at').all(),
    edges: DB.prepare('SELECT * FROM edges').all()
  };
}
function saveState(s) {
  if (!DB) return false;
  DB.exec('BEGIN');
  try {
    DB.exec('DELETE FROM clusters; DELETE FROM nodes; DELETE FROM edges;');
    const ci = DB.prepare('INSERT INTO clusters (id,name,cx,cy,hue,aliases,created_at) VALUES (?,?,?,?,?,?,?)');
    for (const c of (s.clusters || [])) ci.run(String(c.id), String(c.name || ''), Number(c.cx) || 0, Number(c.cy) || 0, Number(c.hue) || 0, JSON.stringify(c.aliases || []), Date.now());
    const ni = DB.prepare('INSERT INTO nodes (id,cluster_id,parent_id,kind,label,rel,why,question,x,y,visited,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)');
    for (const n of (s.nodes || [])) ni.run(String(n.id), String(n.clusterId || n.cluster_id || ''), (n.parentId || n.parent_id) ? String(n.parentId || n.parent_id) : null, String(n.kind || 'concept'), String(n.label || ''), n.rel == null ? null : String(n.rel), n.why == null ? null : String(n.why), n.question == null ? null : String(n.question), Number(n.x) || 0, Number(n.y) || 0, n.visited ? 1 : 0, Date.now());
    const ei = DB.prepare('INSERT OR REPLACE INTO edges (a,b,cluster_id,cross,manual,rel,rt) VALUES (?,?,?,?,?,?,?)');
    for (const e of (s.edges || [])) ei.run(String(e.a), String(e.b), String(e.clusterId || e.cluster_id || ''), e.cross ? 1 : 0, e.manual ? 1 : 0, e.rel == null ? null : String(e.rel), e.rt == null ? null : String(e.rt));
    DB.exec('COMMIT');
    return true;
  } catch (e) {
    try { DB.exec('ROLLBACK'); } catch (e2) {}
    throw e;
  }
}
function rememberLecture(key, text, problems) {
  if (!DB) return;
  try {
    DB.prepare('INSERT OR REPLACE INTO lectures (cache_key,body,problems,created_at) VALUES (?,?,?,?)')
      .run(key, text, problems && problems.length ? problems.join('；') : '', Date.now());
  } catch (e) { console.warn('[db] 讲义写入失败：' + e.message); }
}
function recallLecture(key) {
  if (!DB) return null;
  try {
    const row = DB.prepare('SELECT body, problems FROM lectures WHERE cache_key = ?').get(key);
    if (!row) return null;
    return { text: row.body, check: row.problems ? String(row.problems).split('；') : [] };
  } catch (e) { return null; }
}
function recordGeneration(g) {
  if (!DB) return;
  try {
    DB.prepare('INSERT INTO generations (node_id,concept,topic,model,prompt_tokens,completion_tokens,cached_tokens,ok,problems,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)')
      .run(g.nodeId, g.concept, g.topic, g.model, g.promptTokens, g.completionTokens, g.cachedTokens, g.ok, g.problems, Date.now());
  } catch (e) { console.warn('[db] 用量写入失败：' + e.message); }
}

/* ---------- 生成契约 ----------
   下面的 PROTOCOL 是**冻结**的协议骨架：13 个标签、行协议、自检会拦的那几条。
   用户改不到它。能改的只有 templates/*.rules 里那几副「模具」（说人话的方式），
   模具是追加在协议**后面**的 —— 所以改坏一个模具，最多是讲义难看，解析不会碎。 */
const PROTOCOL = [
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

/* ---------- 模具：讲义长什么样，是一段文本，不是一个功能 ----------
   文件格式（templates/*.rules）：
     开头连续的 # 行 = 说明，会显示在页面的模具列表里
     第一个不是 # 开头的行之后 = 正文，原样追加到协议后面
   文件名就是名字（去掉前面的序号），所以「复制一个文件、改掉内容」就是一个新模具。
   每次请求都重新读盘：改完文件刷新页面就生效，不用重启服务。 */
const TPL_DIR = path.join(ROOT, 'templates');
const TPL_DEFAULT = '00-默认';
function tplParse(raw) {
  const lines = String(raw || '').split('\n');
  const desc = [], ui = {};
  let i = 0;
  for (; i < lines.length; i++) {
    const t = lines[i].trim();
    if (!t) continue;
    if (t.charAt(0) === '@') {   /* @小节名 = 这副本子里这一节叫什么；只改页面上的小标题，不改行协议 */
      const eq = t.indexOf('=');
      if (eq > 1) ui[t.slice(1, eq).trim()] = t.slice(eq + 1).trim();
      continue;
    }
    if (t.charAt(0) !== '#' || t.slice(0, 2) === '##') break;   /* ## 是行协议的标签，不是注释 */
    desc.push(t.replace(/^#+\s*/, ''));
  }
  while (i < lines.length && !lines[i].trim()) i++;
  return { desc: desc.join(' · '), text: lines.slice(i).join('\n').trim(), ui: ui };
}
function tplName(id) { return String(id).replace(/^\d+[-_.\s]*/, ''); }
function listTemplates() {
  let names = [];
  try { names = fs.readdirSync(TPL_DIR).filter(function (f) { return /\.rules$/i.test(f); }); } catch (e) { return []; }
  names.sort();
  const out = [];
  for (const f of names) {
    const id = f.replace(/\.rules$/i, '');
    let raw = '';
    try { raw = fs.readFileSync(path.join(TPL_DIR, f), 'utf8'); } catch (e) { continue; }
    const p = tplParse(raw);
    out.push({ id: id, name: tplName(id), desc: p.desc, text: p.text, ui: p.ui });
  }
  return out;
}
function publicTemplates() {
  return listTemplates().map(function (t) {
    return { id: t.id, name: t.name, desc: t.desc, chars: t.text.length,
             ui: t.ui || {},
             excerpt: t.text.replace(/\s+/g, ' ').slice(0, 120), empty: !t.text };
  });
}
/* 当前该用哪一副：请求里带的 > config.json 里存的 > 默认 */
function templateBlock(id) {
  const list = listTemplates();
  const want = String(id || CFG.template || TPL_DEFAULT);
  let t = null;
  for (const x of list) if (x.id === want) t = x;
  if (!t) for (const x of list) if (x.id === TPL_DEFAULT) t = x;
  if (!t) return { id: '', name: '', text: '', ui: {} };   /* 模板目录被删光了：退回纯协议，照常能生成 */
  return { id: t.id, name: t.name, ui: t.ui || {},
           text: '\n\n【这一次用的模具：' + t.name + '】\n' + t.text };
}

/* 事实模式的追加规则：不塞进 PROTOCOL，因为 PROTOCOL 描述的是「原理」那副模具。
   两个模式各自追加，互不污染；客户端直连模式里那份内置 RULES 也因此不用改。 */
const FACT_ADD = '\n\n【本次追加 · 事实模式】\n用户要的只是一个事实，不是理解。所以：\n' +
  '1. 第一行必须是 ##FACT <直接答案，一句话，不超过 45 字>。不许用 ##COMMON / ##INSIGHT 开场，不许先讲背景再给答案，不许制造悬念。\n' +
  '2. 给完答案之后，最多再写 ##MECH <它为什么会是这样，一到两段>。\n' +
  '3. 禁止输出 ##COMMON / ##INSIGHT / ##SCENE / ##BOUNDS / ##LIST / ##CHILD —— 事实问题不需要深刻理论开场，也不需要「它在什么时候失效」；事实是一个终点，不是新探索的起点，继续深入交给前端那个「为什么会这样」按钮。\n' +
  '4. 即使答案很平淡、很无聊、一句话就说完，也要照直说。不要为了显得深刻而制造悬念。\n' +
  '5. 若答案有争议或你不确定，##FACT 里写清楚「通常认为……」，宁可承认不确定，也绝不编造具体数字、年份或人名。';

const SEED_SYS = [
  '你是一个知识地图的编辑。用户刚问了一个问题，你要把它拆成 4 个可以往下钻的概念。',
  '只输出 4 行，每行格式如下，不要有任何其他文字、不要有代码块：',
  '##CHILD <子概念名> | <它回答的下一个问题> | <关系词> | <一句话为什么值得点进去>',
  '第二个字段必须是「下一个困惑」—— 即用户读完当前回答后自然会产生的问题，不是「相关概念」。',
  '关系词只能从这些里选：前置 / 参数 / 上游 / 陷阱 / 变体 / 技巧 / 应用 / 对比 / 延伸'
].join('\n');

/* ---------- 与模型通信 ---------- */
function apiUrl() {
  let b = CFG.baseUrl;
  while (b.length && b.charAt(b.length - 1) === '/') b = b.slice(0, -1);
  return b + '/chat/completions';
}
async function llmStream(messages, onDelta, sink) {
  const res = await fetch(apiUrl(), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + CFG.apiKey },
    body: JSON.stringify({ model: CFG.model, messages: messages, stream: true, temperature: 0.7 })
  });
  if (!res.ok) throw new Error('模型接口返回 ' + res.status + '：' + (await res.text()).slice(0, 300));
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '', full = '';
  for (;;) {
    const r = await reader.read();
    if (r.done) break;
    buf += dec.decode(r.value, { stream: true });
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (line.slice(0, 5) !== 'data:') continue;
      const d = line.slice(5).trim();
      if (d === '[DONE]') continue;
      try {
        const j = JSON.parse(d);
        if (j.usage && sink) sink.usage = j.usage;
        const t = j.choices && j.choices[0] && j.choices[0].delta && j.choices[0].delta.content;
        if (t) { full += t; if (onDelta) onDelta(t); }
      } catch (e) { /* 忽略不完整的分片 */ }
    }
  }
  return full;
}
async function llmOnce(messages) { return llmStream(messages, null); }

/* ---------- 行协议解析 ---------- */
function parseTag(line) {
  if (line.slice(0, 2) !== '##') return null;
  const i = line.indexOf(' ');
  if (i < 0) return null;
  return { tag: line.slice(2, i), rest: line.slice(i + 1).trim() };
}
function parseLineProtocol(text) {
  const out = { common: '', insight: '', fact: '', scene: [], mech: [], formula: null, bounds: [], mis: [], list: [], children: [], title: '', rel: '', raw: text };
  for (const raw of text.split('\n')) {
    const p = parseTag(raw.split('\r').join(''));
    if (!p) continue;
    if (p.tag === 'COMMON') out.common = p.rest;
    else if (p.tag === 'INSIGHT') out.insight = p.rest;
    else if (p.tag === 'TITLE') out.title = p.rest;   /* 只有「关系/双链」这两条分支会输出它 */
    else if (p.tag === 'REL') out.rel = p.rest;
    else if (p.tag === 'FACT') out.fact = p.rest;
    else if (p.tag === 'SCENE') out.scene.push(p.rest);
    else if (p.tag === 'MECH') out.mech.push(p.rest);
    else if (p.tag === 'FORMULA') out.formula = { tex: p.rest, read: '', symbols: [] };
    else if (p.tag === 'READ') { if (out.formula) out.formula.read = p.rest; }
    else if (p.tag === 'SYM') {
      const q = p.rest.split('|');
      if (out.formula && q.length >= 2) out.formula.symbols.push([q[0].trim(), q[1].trim()]);
    }
    else if (p.tag === 'BOUNDS') out.bounds.push(p.rest);
    else if (p.tag === 'MIS') out.mis.push(p.rest);
    else if (p.tag === 'LIST') {
      const q = p.rest.split('|').map(function (s) { return s.trim(); });
      if (q[0] && out.list.length < 10) out.list.push({ item: q[0], why: q[1] || '' });
    }
    else if (p.tag === 'CHILD') {
      const q = p.rest.split('|').map(function (s) { return s.trim(); });
      if (q.length >= 4) out.children.push({ concept: q[0], question: q[1], relation: q[2], why: q[3] });
    }
  }
  return out;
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
function selfCheck(p, concept, seen, parent, isRel, isFact) {
  return selfCheckCommon(p, concept, parent, isRel, isFact);
}
/* ---------- 语义去重：向量召回 + 模型裁决 ---------- */
const CONCEPTS = new Map();      /* 规范名 -> { name, summary, vec, aliases: [] } */
let embedBroken = false;

function stripSlash(u) { let b = u; while (b.length && b.charAt(b.length - 1) === '/') b = b.slice(0, -1); return b; }

async function embed(text) {
  if (embedBroken) return null;
  const url = stripSlash(CFG.embedBaseUrl || CFG.baseUrl) + '/embeddings';
  const model = CFG.embedModel || 'text-embedding-3-small';
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + (CFG.embedApiKey || CFG.apiKey) },
      body: JSON.stringify({ model: model, input: text })
    });
    if (!res.ok) { embedBroken = true; console.warn('[embed] 接口不可用（' + res.status + '），已退化为按名字去重：' + (await res.text()).slice(0, 120)); return null; }
    const j = await res.json();
    return (j.data && j.data[0] && j.data[0].embedding) || null;
  } catch (e) {
    embedBroken = true;
    console.warn('[embed] 调用失败，已退化为按名字去重：' + e.message);
    return null;
  }
}

function cosine(a, b) {
  if (!a || !b) return 0;
  let s = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) { s += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  const d = Math.sqrt(na) * Math.sqrt(nb);
  return d ? s / d : 0;
}

/* 第一段：宽召回。阈值故意放低，宁可多召回，交给第二段去筛 */
const RECALL_MIN = 0.72, RECALL_K = 5;
function recall(vec) {
  const out = [];
  for (const c of CONCEPTS.values()) {
    if (!c.vec) continue;
    const s = cosine(vec, c.vec);
    if (s >= RECALL_MIN) out.push({ c: c, s: s });
  }
  out.sort(function (x, y) { return y.s - x.s; });
  return out.slice(0, RECALL_K);
}

/* 第二段：模型裁决 —— 把"同义"和"相关"分开 */
const ADJ_SYS = [
  '你在做知识图谱的实体消歧。判断两个概念是不是同一个东西。',
  '只输出一行，两种格式之一：',
  'SAME <候选编号> | <不超过 20 字的理由>',
  'DIFF | <不超过 20 字的理由>',
  '判 SAME：同义词、别名、不同译法（例如「维数灾难」与「维数诅咒」）。',
  '判 DIFF：只是相关、上下位关系、或不同领域的同名（例如「核」在物理与生物里）。'
].join('\n');

async function adjudicate(name, summary, cands) {
  const lines = ['新概念：' + name + ' —— ' + (summary || '（无说明）'), ''];
  for (let i = 0; i < cands.length; i++) {
    lines.push('候选' + (i + 1) + '：' + cands[i].c.name + ' —— ' + (cands[i].c.summary || '（无说明）') + '　相似度 ' + cands[i].s.toFixed(3));
  }
  lines.push('');
  lines.push('新概念和某个候选是同一个东西吗？');
  try {
    const t = String(await llmOnce([{ role: 'system', content: ADJ_SYS }, { role: 'user', content: lines.join('\n') }])).trim();
    if (t.slice(0, 4) === 'SAME') {
      const rest = t.slice(4).trim();
      let num = '';
      for (let i = 0; i < rest.length; i++) {
        const ch = rest.charAt(i);
        if (ch >= '0' && ch <= '9') num += ch; else break;
      }
      const idx = num ? (parseInt(num, 10) - 1) : 0;
      const parts = rest.split('|');
      return { same: true, idx: idx, reason: parts.length > 1 ? parts.slice(1).join('|').trim() : '' };
    }
    const p2 = t.split('|');
    return { same: false, reason: p2.length > 1 ? p2.slice(1).join('|').trim() : '' };
  } catch (e) {
    return null;
  }
}

/* 持久化：这个规模不需要向量数据库，内存暴力算余弦就够 */
const CONCEPTS_FILE = path.join(ROOT, 'concepts.json');
function loadConcepts() {
  try {
    if (!fs.existsSync(CONCEPTS_FILE)) return;
    const arr = JSON.parse(fs.readFileSync(CONCEPTS_FILE, 'utf8'));
    for (const c of arr) CONCEPTS.set(c.name, { name: c.name, summary: c.summary || '', vec: c.vec || null, aliases: c.aliases || [] });
  } catch (e) { console.warn('[concepts] 读取失败：' + e.message); }
}
function saveConcepts() {
  try {
    fs.writeFileSync(CONCEPTS_FILE, JSON.stringify(Array.from(CONCEPTS.values()), null, 0), 'utf8');
  } catch (e) { console.warn('[concepts] 保存失败：' + e.message); }
}
function knownNames() { return Array.from(CONCEPTS.keys()); }

/* ---------- 配置读写 ---------- */
function maskKey(k) {
  if (!k) return '';
  if (k.length <= 8) return '****';
  return k.slice(0, 4) + '****' + k.slice(-4);
}
function publicConfig() {
  const cur = templateBlock(CFG.template || TPL_DEFAULT);
  return { baseUrl: CFG.baseUrl, model: CFG.model, hasKey: !!CFG.apiKey, mask: maskKey(CFG.apiKey),
           template: cur.id || CFG.template || TPL_DEFAULT, templateName: tplName(cur.id || CFG.template || TPL_DEFAULT),
           templateUi: cur.ui || {} };
}
function saveConfig(patch) {
  const next = { baseUrl: CFG.baseUrl, apiKey: CFG.apiKey, model: CFG.model, port: CFG.port,
                 embedModel: CFG.embedModel, embedBaseUrl: CFG.embedBaseUrl, embedApiKey: CFG.embedApiKey,
                 template: CFG.template || TPL_DEFAULT };
  if (typeof patch.template === 'string' && patch.template) next.template = patch.template;
  if (patch.embedModel !== undefined) next.embedModel = String(patch.embedModel || '').trim();
  if (patch.embedBaseUrl !== undefined) next.embedBaseUrl = String(patch.embedBaseUrl || '').trim();
  if (typeof patch.embedApiKey === 'string' && patch.embedApiKey.trim() && patch.embedApiKey.indexOf('*') < 0) next.embedApiKey = patch.embedApiKey.trim();
  if (patch.baseUrl) next.baseUrl = String(patch.baseUrl).trim();
  if (patch.model) next.model = String(patch.model).trim();
  if (patch.port) next.port = Number(patch.port) || next.port;
  /* Key 留空、或传回来的是掩码，就表示"不改" */
  const k = typeof patch.apiKey === 'string' ? patch.apiKey.trim() : '';
  if (k && k.indexOf('*') < 0) next.apiKey = k;
  CFG = Object.assign(CFG, next);
  fs.writeFileSync(path.join(ROOT, 'config.json'), JSON.stringify(next, null, 2) + '\n', 'utf8');
  return next;
}

/* ---------- HTTP ---------- */
function json(res, obj, code) {
  const s = JSON.stringify(obj);
  res.writeHead(code || 200, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(s);
}
function readBody(req) {
  return new Promise(function (resolve) {
    const chunks = [];                       /* 必须按 Buffer 收集：字符串拼接会把跨分片的中文字符切坏 */
    req.on('data', function (c) { chunks.push(c); });
    req.on('end', function () {
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); }
      catch (e) { resolve({}); }
    });
  });
}
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml' };
function serveStatic(pathname, res) {
  /* 首页优先给拆分后的 index.html（改 app/ 下的文件，刷新就生效，不用重新打包）；
     没有 index.html 的目录继续用单文件版 星图.html，行为不变。 */
  const HOME = fs.existsSync(path.join(ROOT, 'index.html')) ? '/index.html' : '/星图.html';
  let rel = decodeURIComponent(pathname === '/' ? HOME : pathname);
  const file = path.join(ROOT, path.normalize(rel).replace(/^(\.\.[\/\\])+/, ''));
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('404');
  }
  const ext = path.extname(file);
  res.writeHead(200, {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    /* 页面永远向服务器要新的：否则改完前端刷新还是旧脚本，功能会「莫名失灵」 */
    'Cache-Control': ext === '.html' ? 'no-store, must-revalidate' : 'no-cache',
    'Last-Modified': fs.statSync(file).mtime.toUTCString()
  });
  res.end(fs.readFileSync(file));
}

const cache = new Map();

async function handleConcept(req, res) {
  const b = await readBody(req);
  const name = String(b.name || '').trim().slice(0, 80);
  const summary = String(b.summary || '').trim().slice(0, 400);
  if (!name) return json(res, { error: 'name 必填' }, 400);

  const exact = CONCEPTS.get(name);
  if (exact) return json(res, { canonical: exact.name, aliases: exact.aliases, action: 'exact', score: 1 });

  const vec = await embed(name + '：' + summary);
  if (!vec) {   /* embedding 不可用 → 退化为按名字去重，功能不中断 */
    CONCEPTS.set(name, { name: name, summary: summary, vec: null, aliases: [] });
    saveConcepts();
    return json(res, { canonical: name, aliases: [], action: 'new', score: 0, degraded: true });
  }
  const cands = recall(vec);
  if (cands.length) {
    const v = await adjudicate(name, summary, cands);
    if (v && v.same && cands[v.idx]) {
      const hit = cands[v.idx];
      if (hit.c.aliases.indexOf(name) < 0) hit.c.aliases.push(name);
      saveConcepts();
      return json(res, { canonical: hit.c.name, aliases: hit.c.aliases, action: 'merged',
                         score: Number(hit.s.toFixed(3)), reason: v.reason || '' });
    }
  }
  CONCEPTS.set(name, { name: name, summary: summary, vec: vec, aliases: [] });
  saveConcepts();
  return json(res, { canonical: name, aliases: [], action: 'new', score: 0 });
}

async function handleSeed(u, res) {
  const q = u.searchParams.get('q') || '';
  const exist = (u.searchParams.get('exist') || '').slice(0, 800);
  if (!CFG.apiKey) return json(res, { topic: q, children: [], error: '未配置 apiKey' });
  const seedUser = [
    '用户的问题：' + q,
    exist ? ('星图里已经存在的概念：' + exist) : '',
    '如果上面已经有一个概念和你想到的是同一个东西 —— 哪怕是同义词、别名、不同译法（例如「维数灾难」和「维数诅咒」是同一个东西）—— 必须原样复用已有的那个名字，绝对不要另造新词。'
  ].filter(Boolean).join('\n');
  const text = await llmOnce([{ role: 'system', content: SEED_SYS }, { role: 'user', content: seedUser }]);
  const p = parseLineProtocol(text);
  json(res, { topic: q, children: p.children.slice(0, 4) });
}

async function handleLecture(req, res, isAnswer) {
  const body = await readBody(req);
  const isAns = isAnswer || !!body.answer;   /* 追问也走 /api/lecture，所以必须读 body 里的标记 */
  const isRel = !!body.relation;             /* 合并出来的「桥」节点：讲的是 A 和 B 的关系，不是某个概念 */
  const isFact = !isRel && body.mode === 'fact';   /* 用户点的是「我只想知道一个事实」：换一副模具，答案放第一行 */
  const concept = String(body.concept || '').slice(0, 100);
  const topic = String(body.topic || '').slice(0, 100);
  const parent = String(body.parent || '').slice(0, 100);
  const seen = Array.isArray(body.seen) ? body.seen.slice(0, 24) : [];   /* 本星团的名字：必须复用，防团内分裂 */
  const known = Array.isArray(body.known) ? body.known.slice(0, 24) : [];   /* 别团的名字：只当同义词表，不是候选菜单 */
  /* 不再把服务端全局知道的概念名并进来（原来是 knownNames()）：客户端只送同一星团内的名字。
     以前这里把整张图的概念混成一张「候选菜单」，模型遇到不熟的题目就从菜单里挑词，
     于是输入「奶龙」会硬扯上「期权」「损失函数」这类完全无关的概念。 */
  /* 模具进了缓存键：换模具 = 换一份讲义，不能把旧模具的结果端上来。
     默认模具不加后缀，这样以前存在 star.db 里的讲义（都是默认模具生成的）还能命中。 */
  const tpl = isFact ? { id: '', name: '', text: '' } : templateBlock(body.template);
  const key = (isFact ? 'F|' : isRel ? 'R|' : (isAns ? 'A|' : 'L|')) + concept + '|' + topic + '|' + parent +
              (tpl.id && tpl.id !== TPL_DEFAULT ? '|M:' + tpl.id : '');

  res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-cache' });

  if (!body.bust) {
    let hit = cache.get(key);
    if (!hit) { const fromDb = recallLecture(key); if (fromDb) { hit = fromDb; cache.set(key, fromDb); } }
    if (hit) {
      res.write(hit.text);
      res.write('\n##CHECK ' + (hit.check.length ? 'fail ' + hit.check.join('；') : 'ok') + '\n');
      return res.end();
    }
  }
  if (!CFG.apiKey) {
    res.write('##SCENE 服务端还没有配置 API Key：请编辑 prototype/config.json 填入 apiKey，然后重启 node server.js。\n');
    res.write('##INSIGHT 并不是模型不会用，只是还没给它钥匙。\n');
    res.write('##CHECK fail 未配置 apiKey\n');
    return res.end();
  }

  const user = isFact
    ? ['用户要的只是一个事实，不是理解。他问的是：' + concept,
       '当前正在探索的问题：' + topic,
       known.length ? ('星图里别的星团已经有这些名字（同义词表，不是候选菜单）：' + known.join('、')) : '',
       '第一行必须直接给出答案，不要铺垫、不要「大多数人以为」式开场、不要悬念。',
       '如果你不确定、或者答案本身有争议，就在 ##FACT 里直说「通常认为是……，但有分歧」并指出分歧在哪 —— 绝对不许编一个数字或一个年份。'].filter(Boolean).join('\n')
    : isRel
    ? ['用户把星图里两个问题连到了一起：',
       '问题 A：' + concept,
       '问题 B：' + topic,
       '这一节要讲的不是 A、也不是 B，而是「A 和 B 之间到底是什么关系」。',
       '按这个顺序讲：① 如果通过一个事情将他们联系起来，这个事情牵不牵强；② 这个事情是什么；③ 这二者的关系是什么（原理——应用|技术——应用|思想——实践|并列——互助|量变——质变|基础——发展|等等关系）；',
       '开头必须原样各点一次 A 和 B 的名字（让读者知道在讲哪两件事），但之后不要再分别复述它们各自的内容 —— 通篇只讲它们之间的关系。',
       '仍然严格遵守行协议：##COMMON 写它们共同的那个直觉，##BOUNDS 写这个类比什么时候不成立，##MIS 写把它们混为一谈的常见误解。',
       '并且第一行必须是 ##TITLE <不超过 12 个字，概括这两个问题的关系，例如「同一个硬币的两面」>。'].join('\n')
    : isAns
    ? ['用户在「' + parent + '」这一节提出了一个追问：' + concept,
       '当前正在探索的问题：' + topic,
       '请直接回答这个追问，仍然严格遵守上面的行协议。'].join('\n')
    : ['当前正在探索的问题：' + topic,
       '本次要讲的概念：' + concept,
       parent ? ('来路：从「' + parent + '」过来，关系=' + (body.rel || '') + '，为什么=' + (body.why || '')) : '这是这个星团的原点。',
       '这个星团里已经有的概念：' + (seen.length ? seen.join('、') : '无'),
       '如果你的子概念和它们重复，必须原样复用这个星团里的名字，不要另造新词。',
       known.length ? ('星图里别的星团已经有这些名字（把它当同义词表看，不是候选菜单）：' + known.join('、') +
         '。只有当你的子概念确实就是同一个东西时才复用；就算字面一模一样，只要语境不同（例如数学里的正则化和机器学习里的正则化）也绝对不要复用。不要为了让名字出现在图上，就把别的学科的概念塞进来。') : '',
       '也不要在正文里重复解释上面这些概念。'].filter(Boolean).join('\n');

  const enumQ = !isRel && !isFact && (isEnumQuestion(concept) || isEnumQuestion(topic));
  /* 拼装顺序：协议骨架 → 这一次的场合（关系 / 清单）→ 用户选的模具。
     模具放在最后，是故意的：后说的写法定得更大声，用户改模具才真的改得动讲法。 */
  const base = isRel
    ? PROTOCOL + '\n\n【本次追加】\n这一节讲的是两个问题之间的关系，不是某一个概念。第一行必须输出 ##TITLE <不超过 12 字的短标题>，概括这两个问题之间是什么关系；然后照常给 ##COMMON / ##SCENE / ##INSIGHT / ##BOUNDS / ##MIS / ##CHILD（子概念给的是「想弄懂这层关系，下一步该点哪个概念」）。'
    : enumQ
    ? PROTOCOL + '\n\n【本次追加】\n这个问题是清单型问题：请务必用 ##LIST 逐条列出来，一条一行「##LIST <条目> | <一句为什么它值得一提>」，最多 10 行，并且排在 ##SCENE 之前。不要用纠错式开场。'
    : PROTOCOL;
  /* 「我只想知道一个事实」有自己的模具（FACT_ADD），不受这里影响 */
  const sys = isFact ? PROTOCOL + FACT_ADD : base + tpl.text;

  let full = '';
  const sink = {};
  try {
    full = await llmStream([{ role: 'system', content: sys }, { role: 'user', content: user }],
      function (d) { res.write(d); }, sink);
  } catch (e) {
    res.write('\n##SCENE 生成失败：' + e.message + '\n');
    res.write('##CHECK fail ' + e.message + '\n');
    return res.end();
  }
  const parsed = parseLineProtocol(full);
  const problems = selfCheck(parsed, concept, seen, parent, isRel, isFact);
  cache.set(key, { text: full, check: problems });
  rememberLecture(key, full, problems);
  const u = sink.usage || {};
  recordGeneration({
    nodeId: String(body.nodeId || ''), concept: concept, topic: topic, model: CFG.model,
    promptTokens: u.prompt_tokens || 0, completionTokens: u.completion_tokens || 0,
    cachedTokens: u.prompt_cache_hit_tokens || (u.prompt_tokens_details && u.prompt_tokens_details.cached_tokens) || 0,
    ok: problems.length ? 0 : 1, problems: problems.join('；')
  });
  res.write('\n##CHECK ' + (problems.length ? 'fail ' + problems.join('；') : 'ok') + '\n');
  res.end();
}

/* ---------- 双链：让 AI 指出两个节点之间是什么关系 ----------
   只回两行，成本极低（几十个 token）。不复用 handleLecture 的 R| 分支，
   因为那条分支产出的是一整份讲义，而这里用户只想知道「它俩算什么关系」——
   一句话，能当连线上的标签用。 */
const LINK_RULES = [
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

async function handleLink(req, res) {
  const body = await readBody(req);
  const a = String(body.a || '').slice(0, 80);
  const b = String(body.b || '').slice(0, 80);
  res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-cache' });
  if (!a || !b) { res.write('##CHECK fail 缺少节点名\n'); return res.end(); }
  const key = 'X|' + a + '|' + b;
  if (!body.bust) {
    let hit = cache.get(key);
    if (!hit) { const fromDb = recallLecture(key); if (fromDb) { hit = fromDb; cache.set(key, fromDb); } }
    if (hit) {
      res.write(hit.text);
      res.write('\n##CHECK ' + (hit.check.length ? 'fail ' + hit.check.join('；') : 'ok') + '\n');
      return res.end();
    }
  }
  if (!CFG.apiKey) {
    res.write('##REL 服务端还没有配置 API Key，暂时没法让模型说它们的关系。\n');
    res.write('##CHECK fail 未配置 apiKey\n');
    return res.end();
  }
  const user = '节点 A：' + a + '\n节点 B：' + b + '\n\n这两者之间是什么关系？';
  let full = '';
  const sink = {};
  try {
    full = await llmStream([{ role: 'system', content: LINK_RULES }, { role: 'user', content: user }],
      function (d) { res.write(d); }, sink);
  } catch (e) {
    res.write('\n##REL 生成失败：' + e.message + '\n##CHECK fail ' + e.message + '\n');
    return res.end();
  }
  const p = parseLineProtocol(full);
  const title = p.title || '';
  const rel = p.rel || (p.insight || '');
  if (!rel) {
    res.write('\n##CHECK fail 模型没有给出 ##REL\n');
    return res.end();
  }
  const problems = [];
  if (title.length > 14) problems.push('关系短名超过 12 字');
  if (rel.length > 60) problems.push('关系说明超过 40 字');
  cache.set(key, { text: full, check: problems });
  rememberLecture(key, full, problems);
  const u = sink.usage || {};
  recordGeneration({
    nodeId: String(body.nodeId || ''), concept: a + ' ⇄ ' + b, topic: String(body.topic || '').slice(0, 100), model: CFG.model,
    promptTokens: u.prompt_tokens || 0, completionTokens: u.completion_tokens || 0,
    cachedTokens: u.prompt_cache_hit_tokens || (u.prompt_tokens_details && u.prompt_tokens_details.cached_tokens) || 0,
    ok: problems.length ? 0 : 1, problems: problems.join('；')
  });
  res.write('\n##CHECK ' + (problems.length ? 'fail ' + problems.join('；') : 'ok') + '\n');
  res.end();
}

const server = http.createServer(async function (req, res) {
  const u = new URL(req.url, 'http://localhost');
  try {
    if (u.pathname === '/api/health') return json(res, Object.assign({ live: true }, publicConfig()));
    if (u.pathname === '/api/state' && req.method === 'GET') return json(res, loadState());
    if (u.pathname === '/api/state' && req.method === 'POST') {
      const b = await readBody(req);
      const wrote = saveState(b);
      return json(res, { ok: !!wrote, saved: !!wrote, clusters: (b.clusters || []).length, nodes: (b.nodes || []).length });
    }
    if (u.pathname === '/api/stats' && req.method === 'GET') {
      if (!DB) return json(res, { db: false });
      const t = DB.prepare('SELECT COUNT(*) AS n, SUM(prompt_tokens) AS pt, SUM(completion_tokens) AS ct, SUM(cached_tokens) AS cc, SUM(ok) AS okn FROM generations').get();
      return json(res, { db: true, generations: t.n || 0, promptTokens: t.pt || 0, completionTokens: t.ct || 0, cachedTokens: t.cc || 0, passed: t.okn || 0,
                         byModel: DB.prepare('SELECT model, COUNT(*) AS n FROM generations GROUP BY model').all(),
                         lectures: DB.prepare('SELECT COUNT(*) AS n FROM lectures').get().n });
    }
    if (u.pathname === '/api/concepts' && req.method === 'GET') {
      return json(res, Array.from(CONCEPTS.values()).map(function (c) { return { name: c.name, aliases: c.aliases, hasVec: !!c.vec }; }));
    }
    if (u.pathname === '/api/concept' && req.method === 'POST') return await handleConcept(req, res);
    if (u.pathname === '/api/config' && req.method === 'GET') return json(res, publicConfig());
    if (u.pathname === '/api/config' && req.method === 'POST') {
      const b = await readBody(req);
      saveConfig(b);
      return json(res, Object.assign({ ok: true }, publicConfig()));
    }
    /* ---------- 模具：讲义长什么样，用户可以改 ---------- */
    if (u.pathname === '/api/templates' && req.method === 'GET') {
      return json(res, { dir: TPL_DIR, defaultId: TPL_DEFAULT,
                         current: CFG.template || TPL_DEFAULT, items: publicTemplates() });
    }
    if (u.pathname === '/api/templates' && req.method === 'POST') {
      const b = await readBody(req);
      const id = String(b.id || '');
      const hit = listTemplates().filter(function (t) { return t.id === id; })[0];
      if (!hit) return json(res, { ok: false, error: '没有这个模具：' + (id || '(空)') }, 400);
      saveConfig({ template: hit.id });
      return json(res, Object.assign({ ok: true }, publicConfig()));
    }
    /* 一个按钮把模板文件夹打开 —— 「用户能改」的前提是找得到那个文件 */
    if (u.pathname === '/api/templates/open' && req.method === 'POST') {
      try {
        if (!fs.existsSync(TPL_DIR)) fs.mkdirSync(TPL_DIR, { recursive: true });
        require('child_process').execFile('explorer.exe', [TPL_DIR], function () {});
        return json(res, { ok: true, dir: TPL_DIR });
      } catch (e) {
        return json(res, { ok: false, dir: TPL_DIR, error: String(e.message || e) });
      }
    }
    if (u.pathname === '/api/test' && req.method === 'POST') {
      if (!CFG.apiKey) return json(res, { ok: false, error: '还没有配置 API Key' });
      try {
        const t = await llmStream([{ role: 'user', content: '只回复两个字：可以' }], null);
        return json(res, { ok: true, sample: String(t).trim().slice(0, 40) });
      } catch (e) {
        return json(res, { ok: false, error: String(e && e.message || e).slice(0, 300) });
      }
    }
    if (u.pathname === '/api/link' && req.method === 'POST') return await handleLink(req, res);
    /* 「最近弄懂的」：把一直只用来记 token 的 generations 表变成用户能看见的东西。
       按 node_id 反查节点（节点可能已经被删掉），查不到就退回用 concept 名兜底。 */
    if (u.pathname === '/api/recent' && req.method === 'GET') {
      if (!DB) return json(res, { db: false, items: [] });
      const limit = Math.max(1, Math.min(60, Number(u.searchParams.get('limit') || 30)));
      let rows = [];
      try {
        rows = DB.prepare('SELECT id, node_id, concept, topic, model, ok, created_at FROM generations ORDER BY id DESC LIMIT ?').all(limit);
      } catch (e) { return json(res, { db: true, items: [] }); }
      const byId = DB.prepare('SELECT id, label, cluster_id FROM nodes WHERE id = ?');
      const byName = DB.prepare('SELECT id, label, cluster_id FROM nodes WHERE label = ? LIMIT 1');
      const items = [];
      for (const r of rows) {
        let n = null;
        try { n = r.node_id ? byId.get(String(r.node_id)) : null; } catch (e) {}
        if (!n) { try { n = byName.get(String(r.concept)); } catch (e) {} }
        items.push({
          id: r.id, concept: String(r.concept || ''), topic: String(r.topic || ''), model: String(r.model || ''),
          ok: r.ok ? 1 : 0, at: r.created_at || 0,
          nodeId: n ? n.id : '', label: n ? n.label : String(r.concept || ''), clusterId: n ? n.cluster_id : ''
        });
      }
      return json(res, { db: true, items: items });
    }
    if (u.pathname === '/api/seed') return await handleSeed(u, res);
    if (u.pathname === '/api/lecture' && req.method === 'POST') return await handleLecture(req, res, false);
    if (u.pathname === '/api/answer' && req.method === 'POST') return await handleLecture(req, res, true);
    return serveStatic(u.pathname, res);
  } catch (e) {
    json(res, { error: String(e && e.message || e) }, 500);
  }
});
DB = openDb();
server.listen(PORT, '127.0.0.1', function () {
  console.log('星图服务已启动：http://localhost:' + PORT + '（仅本机可访问）');
  console.log('模型：' + CFG.model + ' @ ' + CFG.baseUrl);
  console.log(CFG.apiKey ? 'API Key：已配置' : 'API Key：未配置 —— 请编辑 config.json');
  console.log('语义去重：' + ((CFG.embedModel || CFG.embedBaseUrl) ? ('已配置 embedding，概念表 ' + CONCEPTS.size + ' 条') : '未配置 embedding，将按名字去重'));
  console.log('持久化：' + (DB ? ('已开启（star.db，' + loadState().nodes.length + ' 个节点）') : '未开启'));
});
