/* 04-render.js
   渲染：数据 → DOM
   mount() 把每个节点变成一个绝对定位的 div（三档层级写在 class 上），redrawEdges 画航线，
   revealNode / revealCluster 负责出场动画。这里只负责造元素，坐标变换在 05-view.js。
*/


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

