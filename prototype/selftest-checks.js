/* 开发者自检：在 prototype/ 下运行 node selftest-checks.js。

   它做两件事：① 校验 server.js 与 app/js/19-direct.js 里的 selfCheckCommon 是否逐字一致（这两份是手工同步的，最容易漏改）；

   ② 用四份 fixture（合格范例 / 教科书体 / 电报体 / 超长事实）冒烟一遍判据。改提示词或判据之后跑它。 */

const fs = require('fs');
const vm = require('vm');

/* ---------- 1) 两份 selfCheckCommon 必须逐字一致 ---------- */
const sv = fs.readFileSync('server.js', 'utf8');
const cl = fs.readFileSync('app/js/19-direct.js', 'utf8');
const A = '/* ---------- 自动质检';
function block(src, endMark) {
  const i = src.indexOf(A);
  const j = src.indexOf(endMark);
  if (i < 0 || j < 0) throw new Error('取块失败 ' + endMark);
  return src.slice(i, j);
}
const bs = block(sv, 'function selfCheck(p, concept');
const bc = block(cl, '/* 浏览器这边没有 parseLineProtocol');
console.log('两份 selfCheckCommon 一致:', bs === bc, '(' + bs.length + ' 字符)');
if (bs !== bc) {
  for (let i = 0; i < Math.max(bs.length, bc.length); i++) if (bs[i] !== bc[i]) { console.log('第一处不同 @' + i, JSON.stringify(bs.slice(i - 40, i + 40)), '||', JSON.stringify(bc.slice(i - 40, i + 40))); break; }
}

/* ---------- 2) 载入客户端那份，跑三个 fixture ---------- */
const ctx = { console, localStorage: { getItem() { return null; }, setItem() {} } };
vm.createContext(ctx);
vm.runInContext(cl, ctx);

function parse(lines) {
  const p = { common: '', insight: '', fact: '', scene: [], mech: [], formula: null, bounds: [], mis: [], list: [], children: [] };
  for (const ln of lines) {
    if (ln.slice(0, 2) !== '##') continue;
    const i = ln.indexOf(' ');
    const t = ln.slice(2, i), v = ln.slice(i + 1).trim();
    if (t === 'COMMON') p.common = v;
    else if (t === 'INSIGHT') p.insight = v;
    else if (t === 'FACT') p.fact = v;
    else if (t === 'SCENE') p.scene.push(v);
    else if (t === 'MECH') p.mech.push(v);
    else if (t === 'BOUNDS') p.bounds.push(v);
    else if (t === 'MIS') p.mis.push(v);
    else if (t === 'LIST') p.list.push(v);
    else if (t === 'CHILD') { const q = v.split('|').map(s => s.trim()); p.children.push({ concept: q[0], question: q[1], relation: q[2], why: q[3] }); }
  }
  return p;
}
function toState(p) {
  return { data: { common: p.common, insight: p.insight, fact: p.fact, scene: p.scene, mech: p.mech, bounds: p.bounds, mis: p.mis, list: p.list },
           children: p.children.map(c => [c.concept, c.relation, c.why, c.question]) };  /* 与 18-live.js:142 的真实顺序一致 */
}

const GOOD = [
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
];
const TEXTBOOK = [
  '##INSIGHT 摩擦力是两物体接触面之间，阻碍它们相对运动的力。',
  '##SCENE 摩擦力在生活中很常见。',
  '##BOUNDS 情况复杂时就不适用了。',
  '##CHILD 静摩擦 | 静摩擦是静摩擦 | 分类 | 很重要',
];
const TELEGRAPH = [
  '##COMMON 常见说法：摩擦力是阻力，越小越好。',
  '##INSIGHT 它既能阻碍运动，也能推动运动。走路时地面给你的，正是向前的推力。',
  '##SCENE 冰面上迈一步，鞋底打滑，人往后仰；水泥地上同样一脚，人往前走。',
  '##MECH 摩擦要同时满足三条：两个面接触并相互挤压、表面粗糙、有相对运动或这种趋势。',
  '##BOUNDS 抽掉空气，或在两面之间加一层油膜，它就不再成立。',
  '##MIS 以为它总是坏事。没有它，握笔、刹车、传送带都不成立；代价是磨损与发热。',
  '##CHILD 静摩擦 | 静摩擦为什么有上限？ | 参数 | 上限一到，鞋底就开始打滑',
  '##CHILD 滚动摩擦 | 轮子为什么比拖着走省力？ | 变体 | 同一份重量，滚动阻力小一个数量级',
];

for (const [name, lines, concept] of [['范例（应通过）', GOOD, '摩擦力'], ['教科书体（应挂）', TEXTBOOK, '摩擦力'], ['电报体（应挂）', TELEGRAPH, '摩擦力']]) {
  const p = parse(lines);
  const out = ctx.selfCheckClient(toState(p), concept, false, false);
  console.log('\n' + name + ' → ' + out.length + ' 条');
  out.forEach(x => console.log('   · ' + x));
}
const factTooLong = { data: { common: '', insight: '', fact: '光在真空里的速度大约是每秒三十万公里整，这个数字从上世纪八十年代起被用来反向定义米的长度，所以它现在没有误差。', scene: [], mech: [], bounds: [], mis: [], list: [] }, children: [] };
console.log('\n事实超长（应挂）→', ctx.selfCheckClient(factTooLong, '光速是多少', false, true));
