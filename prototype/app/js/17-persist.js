/* 17-persist.js
   持久化：全量快照 + 防抖
   buildPayload() 组装整张图，scheduleSave() 防抖后写出去：
   本地服务模式 POST /api/state 落进 star.db，直连模式写 localStorage。
   restoreState() 是反方向，启动时把快照灌回 NODES / CLUSTERS。
*/

/* ============ 持久化：全量快照 + 防抖 ============ */
function restoreState(st){
  CLUSTERS = {}; NODES = {}; EDGES = []; INDEX = {}; mmDots = {};
  for (var i=0;i<st.clusters.length;i++){
    var c = st.clusters[i];
    var aliases = [];
    if (Object.prototype.toString.call(c.aliases) === '[object Array]') aliases = c.aliases.slice();
    else if (c.aliases){ try { aliases = JSON.parse(c.aliases) || []; } catch (e) { aliases = []; } }
    CLUSTERS[c.id] = { id:c.id, name:c.name, cx:c.cx, cy:c.cy, hue:c.hue, nodeIds:[], aliases:aliases, rootId:null };
  }
  for (var j=0;j<st.nodes.length;j++){
    var r = st.nodes[j];
    /* 兼容两种命名：服务端 sqlite 返回 snake_case，浏览器直连写出来的存档是 camelCase。
       以前只认 snake_case —— 双击打开时恢复出来的节点 cluster=undefined，
       mount() 去读 CLUSTERS[undefined].hue 直接抛异常，整个页面永远卡在首页。 */
    var _cid = (r.cluster_id != null) ? r.cluster_id : r.clusterId;
    var _pid = (r.parent_id  != null) ? r.parent_id  : r.parentId;
    var n = { id:r.id, kind:r.kind, label:r.label, cluster:_cid, parentId:_pid,
              x:r.x, y:r.y, rel:r.rel, why:r.why, question:r.question, visited:!!r.visited,
              children:[], crossIds:[], manualIds:[] };
    NODES[n.id] = n;
    var cl = CLUSTERS[n.cluster];
    if (!cl){ delete NODES[n.id]; continue; }   /* 指向一个已经不存在的问题：丢掉它，别让它把整个应用拖下水 */
    cl.nodeIds.push(n.id); if (!n.parentId) cl.rootId = n.id;
    if (n.parentId && NODES[n.parentId]) NODES[n.parentId].children.push(n.id);
    indexAdd(n);
  }
  for (var k=0;k<st.edges.length;k++){
    var e = st.edges[k];
    var ed = { a:e.a, b:e.b, cluster:(e.cluster_id != null ? e.cluster_id : e.clusterId) };
    if (e.cross) ed.cross = true;
    if (e.rel) ed.rel = e.rel;      /* 手动航线上的那句「它俩是什么关系」 */
    if (e.rt) ed.rt = e.rt;         /* 它的短名，画在连线上 */
    if (e.manual){ ed.manual = true; if (NODES[e.a]) NODES[e.a].manualIds.push(e.b); if (NODES[e.b]) NODES[e.b].manualIds.push(e.a); }
    else if (e.cross){ if (NODES[e.a]) NODES[e.a].crossIds.push(e.b); if (NODES[e.b]) NODES[e.b].crossIds.push(e.a); }
    EDGES.push(ed);
  }
  /* 兜底：修父子关系（存档里顺序可能颠倒、父节点可能没了），并清掉两端不全的边 */
  for (var idp in NODES){ var q0 = NODES[idp]; if (q0.parentId && !NODES[q0.parentId]) q0.parentId = null; }
  for (var idc in NODES){ NODES[idc].children = []; }
  for (var idq in NODES){ var w0 = NODES[idq]; if (w0.parentId) NODES[w0.parentId].children.push(idq); }
  var keepEdges = [];
  for (var me = 0; me < EDGES.length; me++){
    var ee = EDGES[me];
    if (!NODES[ee.a] || !NODES[ee.b]) continue;
    keepEdges.push(ee);
  }
  EDGES = keepEdges;
  var mx = 0;
  for (var id in NODES){ if (id.charAt(0) === 'n'){ var v = parseInt(id.slice(1), 10); if (v > mx) mx = v; } }
  seq = mx;
}
var saveTimer = null, saveDirty = false;
function scheduleSave(){
  saveDirty = true;
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(doSave, 900);
}
function buildPayload(){
  var payload = { clusters: [], nodes: [], edges: [] };
  for (var cid in CLUSTERS){
    var c = CLUSTERS[cid];
    payload.clusters.push({ id:c.id, name:c.name, cx:c.cx, cy:c.cy, hue:c.hue, aliases:c.aliases || [] });
  }
  for (var id in NODES){
    var n = NODES[id];
    payload.nodes.push({ id:n.id, clusterId:n.cluster, parentId:n.parentId, kind:n.kind, label:n.label,
                         rel:n.rel, why:n.why, question:n.question, x:n.x, y:n.y, visited:n.visited ? 1 : 0 });
  }
  for (var i=0;i<EDGES.length;i++){
    var e = EDGES[i];
    payload.edges.push({ a:e.a, b:e.b, clusterId:e.cluster, cross:e.cross ? 1 : 0, manual:e.manual ? 1 : 0,
                         rel:e.rel || null, rt:e.rt || null });
  }
  return payload;
}
function doSave(){
  if (!saveDirty) return;
  saveDirty = false;
  var payload = buildPayload();
  if (DIRECT){
    try { localStorage.setItem('starmap.state', JSON.stringify(payload)); }
    catch (e) { /* 浏览器不给存，那这次的星图就只在本次会话里活着 */ }
    return;
  }
  fetch('/api/state', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(payload) }).catch(function(){});
}

