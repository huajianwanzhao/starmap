/* 11-viewport.js
   鼠标与滚轮、顶栏菜单
   bindViewport / bindMinimap：拖画布、拖星团、以指针为中心滚轮缩放、双击回全景；
   buildMenu 生成左上角那个「我问过的问题」下拉。
*/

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


