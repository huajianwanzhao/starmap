/* 05-view.js
   视图：平移、缩放、补间、小地图
   V = {px, py, k} 是唯一的世界坐标状态，apply() 把它写进 transform；
   拖拽 / 滚轮经 applySoon() 合并成每帧一次；小地图圆点是复用元素只改样式
   （每帧重建 innerHTML 曾是卡顿主因）。
*/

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

