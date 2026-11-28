/* 15-merge.js
   合并、删除、撤销
   合并 = 两个星团都留着，另生一个「它们之间的关系」节点当新根；
   删除分两种：概念节点连带下游，问题原点整个星团；
   撤销只服务于这两个不可逆操作 —— 动手前 pushUndo 存一份完整快照（最多 8 份）。
*/

/* ============ 合并两个星团 ============ */
function recolorNode(n, hue){
  if (!n.el) return;
  n.el.style.setProperty('--h', String(hue));   /* 配色由 CSS 依据 --h 现算，这里只改色相 */
}
function removeNode(id){
  var n = NODES[id];
  if (!n) return;
  if (n.el && n.el.parentNode) n.el.parentNode.removeChild(n.el);
  for (var i=EDGES.length-1;i>=0;i--){
    var e = EDGES[i];
    if (e.a === id || e.b === id){
      if (e.el && e.el.parentNode) e.el.parentNode.removeChild(e.el);
      EDGES.splice(i,1);
    }
  }
  if (n.parentId && NODES[n.parentId]){
    var pc = NODES[n.parentId].children, idx = pc.indexOf(id);
    if (idx >= 0) pc.splice(idx,1);
  }
  if (INDEX[n.label]){
    var k = INDEX[n.label].indexOf(id);
    if (k >= 0) INDEX[n.label].splice(k,1);
  }
  for (var m in NODES){
    if (NODES[m].crossIds){
      var p = NODES[m].crossIds.indexOf(id);
      if (p >= 0) NODES[m].crossIds.splice(p,1);
    }
    if (NODES[m].manualIds){
      var pm = NODES[m].manualIds.indexOf(id);
      if (pm >= 0) NODES[m].manualIds.splice(pm,1);
    }
  }
  /* 必须同时从所属星团的名单里抹掉。以前只删 NODES 不删 nodeIds，留下一个死 id：
     之后拖这个星团，moveCluster 每帧都会去读 undefined.x 并抛异常（一屏的红报错）。 */
  var _cl0 = CLUSTERS[n.cluster];
  if (_cl0 && _cl0.nodeIds){
    var _k0 = _cl0.nodeIds.indexOf(id);
    if (_k0 >= 0) _cl0.nodeIds.splice(_k0, 1);
    if (_cl0.rootId === id) _cl0.rootId = null;
  }
  delete NODES[id];
}
/* ---------- 删除 ---------- */
var askDeleteHook = null;   /* UI 层注入：弹确认卡 */
function subtreeIds(rootId){
  var out = [], stack = [rootId];
  while (stack.length){
    var id = stack.pop(), n = NODES[id];
    if (!n) continue;
    out.push(id);
    for (var i=0;i<n.children.length;i++) stack.push(n.children[i]);
  }
  return out;
}
/* 概念节点 → 连它下游一起删；问题原点 → 整个星团都删 */
function deleteNodeAt(id){
  var n = NODES[id];
  if (!n) return { n:0, cluster:false };
  pushUndo('删除「' + shortLabel(n.label, 10) + '」' + (n.parentId ? '' : '整个问题'));
  var clusterId = n.cluster, wholeCluster = !n.parentId, cl = CLUSTERS[clusterId];
  var ids = (wholeCluster && cl) ? cl.nodeIds.slice() : subtreeIds(id);
  var gone = 0;
  for (var i=0;i<ids.length;i++){
    if (!NODES[ids[i]]) continue;
    delete LECTURES[ids[i]];
    removeNode(ids[i]);
    gone++;
  }
  var hist = [];
  for (var h=0;h<historyStack.length;h++) if (NODES[historyStack[h]]) hist.push(historyStack[h]);
  historyStack = hist;
  if (!currentId || !NODES[currentId]){ panel.classList.remove('open'); currentId = null; }
  if (wholeCluster && CLUSTERS[clusterId]){
    if (CLUSTERS[clusterId].labelEl && CLUSTERS[clusterId].labelEl.parentNode) CLUSTERS[clusterId].labelEl.parentNode.removeChild(CLUSTERS[clusterId].labelEl);
    delete CLUSTERS[clusterId];
  }
  return { n: gone, cluster: !!wholeCluster };
}
/* ---------- 撤销：合并 / 删除是唯二不可逆的操作，动手前先存一份完整快照 ---------- */
var undoStack = [], UNDO_CAP = 8;
function pushUndo(label){
  try { undoStack.push({ label: label, st: JSON.stringify(buildPayload()) }); } catch (e) {}
  while (undoStack.length > UNDO_CAP) undoStack.shift();
}
function clearWorldDom(){
  var kill = world.querySelectorAll('.node,.clabel');
  for (var i=0;i<kill.length;i++) if (kill[i].parentNode) kill[i].parentNode.removeChild(kill[i]);
  while (linksSvg.firstChild) linksSvg.removeChild(linksSvg.firstChild);
}
function undoLast(){
  if (!undoStack.length){ showToast('没有可以撤销的操作'); return; }
  var u = undoStack.pop();
  try {
    var st = JSON.parse(u.st);
    clearWorldDom();
    restoreState(st);
    LECTURES = {};
    panel.classList.remove('open'); currentId = null;
    mount(); updateMinimap(); buildMenu(); layoutAll(false);
    for (var k in NODES){ var nn = NODES[k]; if (nn.el) nn.el.classList.add('show'); }
    scheduleSave();
    showToast('已撤销：' + u.label);
  } catch (e){ showToast('撤销失败：' + (e && e.message ? e.message : e)); }
}

/* 合并 = 让两个问题都留着，再为「它们之间的关系」单独生一个节点当新根。
   旧做法是删掉源星团的根、把孩子挂到对方根下 —— 那样用户问过的那个问题本身消失了，
   和「把不懂可视化」正好相反。 */
function bridgeHue(h1, h2){
  var d = (((h2 - h1) % 360) + 540) % 360 - 180;   /* 最短弧，落在 -180..180 */
  return ((h1 + d/2) % 360 + 360) % 360;
}
var bridgeSeq = 0;
function mergeCluster(srcId, dstId){
  var src = CLUSTERS[srcId], dst = CLUSTERS[dstId];
  if (!src || !dst || src === dst) return;
  var srcRoot = NODES[src.rootId], dstRoot = NODES[dst.rootId];
  if (!srcRoot || !dstRoot) return;

  pushUndo('合并「' + shortLabel(src.name, 10) + '」和「' + shortLabel(dst.name, 10) + '」');

  var nameA = src.name, nameB = dst.name;
  if (dst.aliases.indexOf(src.name) < 0) dst.aliases.push(src.name);
  for (var a=0;a<src.aliases.length;a++) if (dst.aliases.indexOf(src.aliases[a]) < 0) dst.aliases.push(src.aliases[a]);

  var bh = bridgeHue(src.hue, dst.hue);
  var bridge = { id:'b' + (++bridgeSeq) + '-' + Date.now().toString(36), cluster:dst.id, parentId:null,
                 kind:'bridge', label:'「' + shortLabel(nameA, 7) + '」的关系「' + shortLabel(nameB, 7) + '」',
                 rel:'关系', why:'', question:'',
                 x:(srcRoot.x + dstRoot.x)/2, y:(srcRoot.y + dstRoot.y)/2,
                 visited:false, children:[srcRoot.id, dstRoot.id], crossIds:[], manualIds:[] };
  NODES[bridge.id] = bridge;
  indexAdd(bridge);

  srcRoot.parentId = bridge.id;
  dstRoot.parentId = bridge.id;
  EDGES.push({ a:bridge.id, b:srcRoot.id, cluster:dst.id });
  EDGES.push({ a:bridge.id, b:dstRoot.id, cluster:dst.id });

  for (var j=0;j<src.nodeIds.length;j++){
    var id = src.nodeIds[j];
    if (!NODES[id]) continue;
    NODES[id].cluster = dst.id;
    dst.nodeIds.push(id);
  }
  dst.nodeIds.push(bridge.id);
  for (var r=0;r<dst.nodeIds.length;r++){ var rn = NODES[dst.nodeIds[r]]; if (rn) recolorNode(rn, bh); }

  if (src.labelEl && src.labelEl.parentNode) src.labelEl.parentNode.removeChild(src.labelEl);
  delete CLUSTERS[srcId];

  dst.rootId = bridge.id;
  dst.hue = bh;
  dst.name = shortLabel(nameA, 9) + ' ⇄ ' + shortLabel(nameB, 9);
  if (dst.labelEl) dst.labelEl.textContent = dst.name;

  mount(); updateMinimap(); buildMenu();
  relayoutCluster(dst);
  scheduleSave();
  showToast('两个问题连起来了 · 正在让它俩的关系有个名字', '撤销', undoLast);

  /* 关系本身也要讲：把桥当普通节点打开，走的是服务端的「关系讲义」分支 */
  if (LIVE || DIRECT) openNode(bridge.id);
}

/* 合并后重排：把根的一圈子节点均匀铺开，整棵子树跟着平移 */
var tweenToken = 0;
function tweenPositions(moves, dur){
  var my = ++tweenToken;          /* 新补间一开，旧补间自动停，避免互相打架 */
  var t0 = performance.now();
  var ids = {};                   /* 只动这些节点：边、星团名、小地图圆点都按这个集合筛 */
  for (var q=0;q<moves.length;q++) ids[moves[q].node.id] = 1;
  function step(t){
    if (my !== tweenToken) return;
    var p = Math.min(1, (t - t0)/dur), e = 1 - Math.pow(1-p, 3);
    for (var i=0;i<moves.length;i++){
      var m = moves[i];
      m.node.x = m.fx + (m.tx - m.fx)*e;
      m.node.y = m.fy + (m.ty - m.fy)*e;
      if (m.node.el){ m.node.el.style.left = m.node.x + 'px'; m.node.el.style.top = m.node.y + 'px'; }
    }
    syncLabels(ids); redrawEdges(ids); mmMoveOnly(moves);
    if (p < 1) requestAnimationFrame(step);
    else { mmDirty = true; updateMinimap(); }   /* 收尾时把整张小地图对齐一次 */
  }
  requestAnimationFrame(step);
}
function syncLabels(only){
  for (var cid in CLUSTERS){
    var cl = CLUSTERS[cid], rt = NODES[cl.rootId];
    if (cl.labelEl && rt){
      if (only && !only[rt.id]) continue;
      cl.labelEl.style.left = rt.x + 'px'; cl.labelEl.style.top = (rt.y - 300) + 'px';
    }
  }
}
