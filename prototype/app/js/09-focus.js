/* 09-focus.js
   聚焦模式与航线显隐
   聚焦 = 只显示你走过的路；航线是否常显是另一个开关。两者都只改 class，不动数据。
*/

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

