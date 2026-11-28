/* 10-panel.js
   讲义面板与提示条
   openNode() 是这一屏的总入口：把一份讲义铺成「主诉 / 洞察 / 画面 / 机制 / 公式 /
   边界 / 误解 / 子概念」若干节，并挂上各种小按钮；drill() 处理正文里 <t>概念</t> 的点选
   （这也是子节点唯一的来源）；showToast() 是底部那条淡出提示。
*/

/* ============ 面板 ============ */
var panel, pbody, crumbEl, currentId = null, historyStack = [];
function renderLecture(txt){
  return txt.replace(new RegExp('<t>(.+?)</t>','g'), '<span class="term" data-term="$1">$1</span>');
}
function openNode(id, push){
  var n = NODES[id];
  if (!n) return;
  var fresh = !n.visited;
  if (push !== false && currentId && currentId !== id) historyStack.push(currentId);
  currentId = id;
  n.visited = true;
  if (n.el) n.el.classList.add('visited');

  var lines = linksSvg.querySelectorAll('line');
  for (var i=0;i<lines.length;i++){
    var pid = lines[i].dataset.id.split('_');
    lines[i].classList.toggle('hot', pid[0] === id || pid[1] === id);
  }

  var cl = CLUSTERS[n.cluster];
  if ((LIVE || DIRECT) && !LECTURES[n.id]){ renderLive(n, cl); autoLanes(); refreshVisibility(); if (panelTab === 'cards') showCards(); return; }
  var ct = LECTURES[n.id] || contentOf(n.label, cl.name);
  var CU = ct.ui || {};
  var crumb = [], cur = n;
  while (cur){ crumb.unshift(shortLabel(cur.label, 14)); cur = cur.parentId ? NODES[cur.parentId] : null; }
  crumbEl.textContent = crumb.join('  ›  ');

  var html = '';
  if (n.kind === 'fact') html += '<div class="badge qb factb">事实 · 一句话就够</div>';
  else if (n.kind === 'question') html += '<div class="badge qb">' + (n.parentId ? '你的追问' : '问题原点') + '</div>';
  else html += '<div class="badge">' + (n.rel || '概念') + (n.why ? ' · ' + n.why : '') + '</div>';
  if (n.parentId && NODES[n.parentId]){
    html += '<p class="fromline">你是从「' + shortLabel(NODES[n.parentId].label, 14) + '」这条路过来的' + (n.why ? ' · 重点在于：' + n.why : '') + '</p>';
  }
  html += '<h2>' + n.label + '</h2>';
  if (n.kind === 'fact' && ct.fact) {
    html += '<div class="factbox"><b>答案</b><div class="fans">' + renderLecture(ct.fact) + '</div>'
          + '<div class="fnote">这是一句话的事实 —— 想弄懂它为什么是这样，按下面的按钮，同一格会重新长成一份讲义。</div></div>';
  } else {
    html += '<p class="summary">' + ct.s + '</p>';
  }
  if (!n.parentId && cl.aliases && cl.aliases.length){
    html += '<p class="aliasline">你也可以这样问它：' + cl.aliases.join('　·　') + '</p>';
  }
  html += '<div class="lecture">';
  if (ct.moldName && ct.moldName !== '默认') html += '<div class="moldtag">这一份用：' + ct.moldName + '</div>';
  if (ct.insight){
    html += '<div class="rv insight"><b>' + uiTitle(CU, 'insighthead', '一句话洞察') + '</b>'
          + (ct.common ? '<span class="isk">' + renderLecture(ct.common) + '</span>' : '')
          + renderLecture(ct.insight) + '</div>';
    if (ct.list && ct.list.length){
      html += '<div class="sec rv lstsec"><div class="sech">' + uiTitle(CU, 'list', '清单') + '</div><ul class="lstset">';
      for (var li2=0; li2<ct.list.length; li2++) html += '<li><b>' + renderLecture(ct.list[li2].item) + '</b>' + (ct.list[li2].why ? '<span class="lstwhy">' + renderLecture(ct.list[li2].why) + '</span>' : '') + '</li>';
      html += '</ul></div>';
    }
    if (ct.scene) html += '<div class="sec rv"><div class="sech">' + uiTitle(CU, 'scene', '画面') + '</div><p>' + renderLecture(ct.scene) + '</p></div>';
    if (ct.mechanism){
      html += '<div class="sec rv"><div class="sech">' + uiTitle(CU, 'mech', '它是怎么工作的') + '</div>';
      for (var m=0;m<ct.mechanism.length;m++) html += '<p>' + renderLecture(ct.mechanism[m]) + '</p>';
      html += '</div>';
    }
    if (ct.formula){
      html += '<div class="fbox rv">';
      html += '<div class="tex" data-tex="' + ct.formula.tex + '">' + ct.formula.tex + '</div>';
      if (ct.formula.read) html += '<div class="fread">读作：' + ct.formula.read + '</div>';
      if (ct.formula.symbols) for (var fi=0;fi<ct.formula.symbols.length;fi++) html += '<div class="fsym"><b>' + ct.formula.symbols[fi][0] + '</b>' + ct.formula.symbols[fi][1] + '</div>';
      if (ct.formula.example) html += '<div class="fex">' + ct.formula.example + '</div>';
      html += '</div>';
    }
    if (ct.bounds) html += '<div class="sec rv"><div class="sech">' + uiTitle(CU, 'bounds', '它在什么时候失效') + '</div><p>' + renderLecture(ct.bounds) + '</p></div>';
    if (ct.misconceptions){
      html += '<div class="sec rv"><div class="sech">' + uiTitle(CU, 'mis', '常见误解') + '</div>';
      for (var mi=0;mi<ct.misconceptions.length;mi++) html += '<p>' + renderLecture(ct.misconceptions[mi]) + '</p>';
      html += '</div>';
    }
  } else {
    for (var p=0;p<ct.p.length;p++) html += '<p class="rv">' + renderLecture(ct.p[p]) + '</p>';
  }
  html += '</div>';

  if (n.children.length){
    html += '<div class="kickerline">继续往下钻</div><div class="drills">';
    for (var c=0;c<n.children.length;c++){
      var ch = NODES[n.children[c]];
      if (ch.question) html += '<button class="asks" data-go="' + ch.id + '"><span class="askq">' + ch.question + '</span><span class="askc">' + shortLabel(ch.label, 12) + '</span></button>';
      else html += '<button data-go="' + ch.id + '">' + shortLabel(ch.label, 12) + '</button>';
    }
    html += '</div>';
  } else {
    if (n.kind !== 'fact') html += '<div class="kickerline">已经钻到底了 · 这里可以继续向 AI 追问</div>';
  }

  if (n.manualIds && n.manualIds.length){
    for (var mq=0; mq<n.manualIds.length; mq++){
      var mo = NODES[n.manualIds[mq]];
      if (!mo) continue;
      var le = laneEdge(n.id, mo.id) || {};
      var lk = n.id + '|' + mo.id;
      html += '<div class="lrel" data-lrel="' + lk + '">';
      html += '<button class="lrt" data-jump="' + mo.id + '" title="带我去这个节点">⌁ ' + shortLabel(mo.label, 14) + '</button>';
      if (le.rel){
        html += '<p class="lrp">' + (le.rt ? '<span class="lrtitle">' + escHtml(le.rt) + '</span>' : '') + escHtml(le.rel) + '</p>';
        html += '<p class="lrs"><button data-lrel-go="' + lk + '">让它再说一句</button> · <button data-lrel-cut="' + lk + '">断掉这条线</button></p>';
      } else {
        html += '<p class="lrp lrbusy">你连上了，但还没说清它俩是什么关系。</p>';
        html += '<p class="lrs"><button data-lrel-go="' + lk + '">让 AI 说一句 →</button> · <button data-lrel-cut="' + lk + '">断掉这条线</button></p>';
      }
      html += '</div>';
    }
  }

  if (n.crossIds && n.crossIds.length){
    var seen = {};
    html += '<div class="kickerline">同一个概念，也出现在</div>';
    html += '<p class="lanenote">它在这里是一个投影。另一个问题也把同一个概念拽了出来 —— 两个问题因此有了关系。</p>';
    html += '<div class="drills">';
    for (var q=0;q<n.crossIds.length;q++){
      var o = NODES[n.crossIds[q]];
      if (!o) continue;
      var oc = CLUSTERS[o.cluster];
      if (seen[oc.id]) continue;
      seen[oc.id] = 1;
      html += '<button class="lane" data-jump="' + o.id + '">✦ ' + shortLabel(oc.name, 12) + '</button>';
    }
    html += '</div>';
  }

  pbody.innerHTML = html;
  pbody.scrollTop = 0;
  panel.classList.add('open');
  if (n.kind === 'fact' && ct.fact) appendUpgrade(pbody, n);
  renderMath(pbody);

  var ps = pbody.querySelectorAll('.rv');
  if (fresh){
    var qi = 0;
    (function nextP(){
      if (qi >= ps.length) return;
      ps[qi].classList.add('on'); qi++;
      setTimeout(nextP, 145);
    })();
  } else {
    for (var pi=0; pi<ps.length; pi++) ps[pi].classList.add('on');
  }

  pbody.querySelectorAll('.term').forEach(function(t){
    t.addEventListener('click', function(){ drill(this.dataset.term, id); });
  });
  pbody.querySelectorAll('[data-go]').forEach(function(t){
    t.addEventListener('click', function(){
      openNode(this.dataset.go);
      focusNode(this.dataset.go, Math.max(V.k, 1.0));
      pulse(this.dataset.go);
    });
  });
  pbody.querySelectorAll('[data-jump]').forEach(function(t){
    t.addEventListener('click', function(){
      var oid = this.dataset.jump;
      openNode(oid);
      focusNode(oid, Math.max(V.k, 0.9));
      pulse(oid);
    });
  });
  pbody.querySelectorAll('[data-lrel-go]').forEach(function(t){
    t.addEventListener('click', function(){ askLaneRel(this.dataset.lrelGo); });
  });
  pbody.querySelectorAll('[data-lrel-cut]').forEach(function(t){
    t.addEventListener('click', function(){
      var q = this.dataset.lrelCut.split('|');
      removeManualLane(q[0], q[1]);
      scheduleSave(); openNode(id, false); showToast('这条线断掉了');
    });
  });
  autoLanes();
  refreshVisibility();
  updateTabCount(cardsFor(n).length);
  if (panelTab === 'cards') showCards();
  scheduleSave();
}
function pulse(id){
  var n = NODES[id];
  if (!n || !n.el) return;
  n.el.classList.remove('pulse'); void n.el.offsetWidth; n.el.classList.add('pulse');
}
function drill(term, fromId){
  var from = NODES[fromId];
  var cl = CLUSTERS[from.cluster];

  var list = INDEX[term] || [];
  for (var i=0;i<list.length;i++){
    var o = NODES[list[i]];
    if (!o || o.kind !== 'concept') continue;
    if (o.cluster === cl.id){ openNode(o.id); focusNode(o.id, Math.max(V.k,1.0)); pulse(o.id); return; }
  }

  var specs = childrenOf(term);
  if (!specs.length) specs = [ KNOWN[term] || [term, '延伸', '顺着这个词继续往下'] ];
  var a = from.parentId
    ? Math.atan2(from.y - cl.cy, from.x - cl.cx) + (from.children.length) * 0.9 - 0.9
    : -Math.PI/2 + from.children.length * 2.399;
  var r = from.parentId ? 150 : 210;
  var node = makeNode(cl, from, term, specs[0][1] || '相关', specs[0][2] || '从这里继续深入',
    from.x + Math.cos(a)*r, from.y + Math.sin(a)*r);
  EDGES.push({a:from.id, b:node.id, cluster:cl.id});
  var before = EDGES.length;
  linkCross(node);
  var madeLane = EDGES.length > before;
  mount();
  relayoutNode(from.id, true);
  revealNode(node.id, 60);
  openNode(node.id);
  pulse(node.id);
  if (madeLane){
    redrawEdges();
    showToast('两个问题拽出了同一个概念 · 已连上航线');
  }
}

/* ============ 提示 ============ */
var toastEl, toastTimer = null, toastAction = null;
function showToast(msg, actLabel, actFn){
  if (!toastEl) return;
  toastAction = (actLabel && actFn) ? actFn : null;
  toastEl.innerHTML = '';
  var _s = document.createElement('span'); _s.textContent = msg; toastEl.appendChild(_s);
  if (toastAction){
    var _b = document.createElement('button'); _b.className = 'tact'; _b.textContent = actLabel;
    _b.addEventListener('click', function(ev){
      ev.stopPropagation();
      var f = toastAction; toastAction = null;
      toastEl.classList.remove('on');
      if (f) f();
    });
    toastEl.appendChild(_b);
  }
  toastEl.classList.toggle('act', !!toastAction);
  toastEl.classList.add('on');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(function(){ toastEl.classList.remove('on'); toastAction = null; }, toastAction ? 7000 : 2600);
}

