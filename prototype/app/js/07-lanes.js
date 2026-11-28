/* 07-lanes.js
   手动航线：自己把两个节点连起来
   航线模式下点第一个、再点第二个，就多一条边（edge.manual = 1）；再点一次取消。
   跨星团的情况也在这里处理。
*/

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

