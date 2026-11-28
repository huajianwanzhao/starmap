/* 16-layout.js
   全局布局
   每个星团按径向树铺开（越深的层半径涨得越快，DEPTH_POW > 1），再把互相重叠的星团推开，
   最后一次性补间到新位置。这里只算坐标，不造也不删节点。
*/

/* 全局布局：每个星团按径向树铺开，再把互相重叠的星团推开，最后一次性补间 */
/* DEPTH_POW > 1：越深的层半径长得越快。第 1 层仍是 212px，第 2 层 540、第 3 层 935 ——
   同一层上的节点是按叶子数均分一圈的，半径不涨、叶子一多就压字。
   CLUSTER_CAP 是"一个星团聚到多大就不再涨"的安全阀，太小会把大星团整体压扁（节点盒子不会跟着缩）。 */
var LAYOUT_R = 212, CLUSTER_CAP = 1180, GAP = 150, DEPTH_POW = 1.35;
function layoutAll(animate, onlyId){
  var plan = [], all = [], cnt = {}, off = {};
  for (var cid in CLUSTERS){
    var cl = CLUSTERS[cid];
    var root = NODES[cl.rootId];
    if (!root) continue;
    all.push(cl);
    /* onlyId：只重排那一个星团。别的星团聚用上次算好的偏移、原地不动 ——
       加一个概念不该让几百个节点一起动。 */
    if (onlyId && cid !== onlyId && cl._off) continue;
    cnt = {}; off = {};
    (function calc(n){
      var c = 0;
      for (var i=0;i<n.children.length;i++){ var k = NODES[n.children[i]]; if (k) c += calc(k); }
      if (c === 0) c = 1;
      cnt[n.id] = c; return c;
    })(root);
    (function place(n, a0, a1, depth, sib){
      if (depth > 0){
        var a = (a0 + a1)/2;
        var r = LAYOUT_R * Math.pow(depth, DEPTH_POW) + (sib % 2) * 34;
        off[n.id] = { dx: Math.cos(a)*r, dy: Math.sin(a)*r };
      }
      var kids = [];
      for (var i=0;i<n.children.length;i++){ var k = NODES[n.children[i]]; if (k) kids.push(k); }
      if (!kids.length) return;
      var total = 0;
      for (var i=0;i<kids.length;i++) total += cnt[kids[i].id];
      var cur = a0, span = a1 - a0;
      for (var i=0;i<kids.length;i++){
        var share = span * (cnt[kids[i].id] / total);
        place(kids[i], cur, cur + share, depth + 1, i);
        cur += share;
      }
    })(root, -Math.PI/2, -Math.PI/2 + 2*Math.PI, 0, 0);
    /* 算这个星团的实际半径；太深就整体缩一点，别让一个星团无限膨胀 */
    var maxR = 340;
    for (var nid in off){
      var nn = NODES[nid];
      if (!nn) continue;
      var rr = Math.sqrt(off[nid].dx*off[nid].dx + off[nid].dy*off[nid].dy) + nn.label.length * 7 + 44;
      if (rr > maxR) maxR = rr;
    }
    if (maxR > CLUSTER_CAP){
      var k2 = CLUSTER_CAP / maxR;
      for (var nid2 in off){ off[nid2].dx *= k2; off[nid2].dy *= k2; }
      maxR = CLUSTER_CAP;
    }
    cl._off = off; cl._radius = maxR;
    plan.push(cl);
  }
  /* 只推开真正重叠的星团。都动的时候两边各让一半；
     指定 onlyId 时只有那一个让位（另一个当墙），否则"只补间变化的星团"就无从谈起。 */
  for (var iter=0; iter<90; iter++){
    var moved = false;
    for (var i=0;i<all.length;i++){
      for (var j=i+1;j<all.length;j++){
        var A = all[i], B = all[j];
        if (onlyId && A.id !== onlyId && B.id !== onlyId) continue;
        var dx = B.cx - A.cx, dy = B.cy - A.cy;
        var d = Math.sqrt(dx*dx + dy*dy) || 0.01;
        var need = A._radius + B._radius + GAP;
        if (d < need){
          var push = need - d, ux = dx/d, uy = dy/d;
          if (onlyId && A.id === onlyId){ A.cx -= ux*push; A.cy -= uy*push; }
          else if (onlyId && B.id === onlyId){ B.cx += ux*push; B.cy += uy*push; }
          else { push /= 2; A.cx -= ux*push; A.cy -= uy*push; B.cx += ux*push; B.cy += uy*push; }
          moved = true;
        }
      }
    }
    if (!moved) break;
  }
  /* 汇总成一次补间 */
  var moves = [];
  for (var p=0;p<plan.length;p++){
    var cl2 = plan[p], root2 = NODES[cl2.rootId];
    moves.push({ node: root2, fx: root2.x, fy: root2.y, tx: cl2.cx, ty: cl2.cy });
    for (var nid3 in cl2._off){
      var n3 = NODES[nid3];
      if (!n3) continue;
      moves.push({ node: n3, fx: n3.x, fy: n3.y, tx: cl2.cx + cl2._off[nid3].dx, ty: cl2.cy + cl2._off[nid3].dy });
    }
  }
  if (!moves.length) return;
  if (animate === false){
    for (var m=0;m<moves.length;m++){
      moves[m].node.x = moves[m].tx; moves[m].node.y = moves[m].ty;
      if (moves[m].node.el){ moves[m].node.el.style.left = moves[m].node.x + 'px'; moves[m].node.el.style.top = moves[m].node.y + 'px'; }
    }
    mmDirty = true;
    syncLabels(); redrawEdges(); updateMinimap();
  } else {
    tweenPositions(moves, 640);
  }
}
function relayoutCluster(cl, animate){ layoutAll(animate, cl && cl.id); }
function relayoutNode(parentId, animate){ var _p = NODES[parentId]; layoutAll(animate, _p ? _p.cluster : null); }

