/* 03-graph.js
   建图：只改数据，不碰 DOM
   makeNode / createCluster 往 NODES、CLUSTERS、EDGES 里写；layoutChildren 决定子节点摆在哪；
   linkCross 处理「同一个概念被两个问题分别拽出来」—— 各自一个投影，中间留一条默认不画的航线。
*/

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
