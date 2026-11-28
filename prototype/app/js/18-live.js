/* 18-live.js
   实时生成（走本地服务，流式）
   打开一个节点 → POST /api/lecture → 服务器代理模型，把 ##TAG 一行一行流回来 →
   handleLiveLine 边收边排版，finishLive 收尾（落库、长叶子、记一笔）。
   这是「有服务端」的路径：Key 只在服务器，前端只看见字。
*/

/* ============ 实时生成（通过本地服务器时自动开启） ============ */
function revealClusterNew(cl){
  var i = 0;
  for (var k in NODES){
    var n = NODES[k];
    if (n.cluster === cl.id && n.el && !n.el.classList.contains('show')){
      var _dd = i < 28 ? 80 + i * 120 : 80 + 28 * 120 + (i - 28) * 18; i++;
      (function(el, d){ setTimeout(function(){ el.classList.add('show'); }, d); })(n.el, _dd);
    }
  }
}
/* 注意：这里曾经有一个 growWithAI()，会在星团创建时先向 /api/seed 要一批子概念。
   它和"打开节点时从讲义的 ##CHILD 长出子概念"重复，导致同一个节点被挂两次 —— 已删除。
   现在子节点只有一个来源：讲义。*/
function liveParse(line){
  if (line.slice(0, 2) !== '##') return null;
  var i = line.indexOf(' ');
  if (i < 0) return null;
  return { tag: line.slice(2, i), rest: line.slice(i + 1).trim() };
}
function paintTex(el, tex){
  if (window.katex){
    try { window.katex.render(tex, el, { throwOnError: false, displayMode: true }); return; } catch (e) {}
  }
  el.textContent = tex;
  el.style.fontFamily = 'ui-monospace,Consolas,monospace';
  el.style.fontSize = '16px';
}
/* 模具可以给每一节起自己的名字（模板文件里的 @scene / @mech / @bounds …）。没写就用默认的。 */
function uiTitle(ui, key, fallback){
  var v = ui && ui[key];
  return (typeof v === 'string' && v) ? v : fallback;
}
function secTitle(key, fallback){ return uiTitle(MOLD_UI, key, fallback); }
function liveSec(box, state, key, title){
  if (state[key]) return state[key];
  var d = document.createElement('div'); d.className = 'sec';
  var h = document.createElement('div'); h.className = 'sech'; h.textContent = title;
  d.appendChild(h); box.appendChild(d); state[key] = d; return d;
}
function livePara(parent, text){
  /* 对照体模具每一段都是「❌ … ／ ✅ …」；把它排成两栏，别让两种说法混在一行里 */
  var m = /^❌\s*([\s\S]+?)\s*[／\/]\s*✅\s*([\s\S]+)$/.exec(text);
  if (m){
    var row = document.createElement('div'); row.className = 'dpair';
    var bad = document.createElement('div'); bad.className = 'dpbad'; bad.textContent = '❌ ' + m[1];
    var ok = document.createElement('div'); ok.className = 'dpok'; ok.textContent = '✅ ' + m[2];
    row.appendChild(bad); row.appendChild(ok); parent.appendChild(row); return;
  }
  var p = document.createElement('p'); p.textContent = text; parent.appendChild(p);
}
function liveList(box, state){
  if (state.listEl) return state.listEl;
  var d = document.createElement('div'); d.className = 'sec lstsec';
  var h = document.createElement('div'); h.className = 'sech'; h.textContent = secTitle('list', '清单');
  var ul = document.createElement('ul'); ul.className = 'lstset';
  d.appendChild(h); d.appendChild(ul);
  /* 清单必须排在「画面」上面 */
  var anchor = state.secScene || state.secMech || null;
  if (anchor && anchor.parentNode === box) box.insertBefore(d, anchor); else box.appendChild(d);
  state.listEl = { el: d, ul: ul };
  return state.listEl;
}
function liveInsight(box, state){
  if (state.insightEl) return;
  var d = document.createElement('div'); d.className = 'insight';
  var b = document.createElement('b'); b.textContent = secTitle('insighthead', '一句话洞察'); d.appendChild(b);
  state.commonEl = document.createElement('span'); state.commonEl.className = 'isk'; d.appendChild(state.commonEl);
  state.insightEl = document.createElement('span'); d.appendChild(state.insightEl);
  box.appendChild(d);
}
function liveFbox(box, state){
  if (state.fbox) return state.fbox;
  var el = document.createElement('div'); el.className = 'fbox';
  var tex = document.createElement('div'); tex.className = 'tex'; el.appendChild(tex);
  box.appendChild(el);
  state.fbox = { el: el, tex: tex };
  return state.fbox;
}
function liveFact(box, state){
  if (state.factEl) return state.factEl;
  var el = document.createElement('div'); el.className = 'factbox';
  var lb = document.createElement('b'); lb.textContent = '答案'; el.appendChild(lb);
  var sp = document.createElement('div'); sp.className = 'fans'; el.appendChild(sp);
  box.appendChild(el);
  state.factEl = sp;
  return state.factEl;
}
function handleLiveLine(state, line){
  var p = liveParse(line);
  if (!p) return;
  var tag = p.tag, rest = p.rest, box = state.box, d = state.data;
  if (tag === 'COMMON'){ liveInsight(box, state); state.commonEl.textContent = rest; d.common = rest; }
  else if (tag === 'INSIGHT'){ liveInsight(box, state); state.insightEl.textContent = rest; d.insight = rest; }
  else if (tag === 'FACT'){ liveFact(box, state).textContent = rest; d.fact = rest; }
  else if (tag === 'SCENE'){ livePara(liveSec(box, state, 'secScene', secTitle('scene', '画面')), rest); d.scene.push(rest); }
  else if (tag === 'MECH'){ livePara(liveSec(box, state, 'secMech', secTitle('mech', '它是怎么工作的')), rest); d.mech.push(rest); }
  else if (tag === 'FORMULA'){ var fb = liveFbox(box, state); fb.tex.setAttribute('data-tex', rest); paintTex(fb.tex, rest); d.formula = { tex: rest, read: '', symbols: [] }; }
  else if (tag === 'READ'){
    if (state.fbox && d.formula){
      var rt = rest;
      if (rt.slice(0, 3) === '读作：' || rt.slice(0, 3) === '读作:') rt = rt.slice(3).trim();
      d.formula.read = rt;
      var r = document.createElement('div'); r.className = 'fread'; r.textContent = '读作：' + rt;
      state.fbox.el.appendChild(r);
    }
  }
  else if (tag === 'SYM'){
    if (state.fbox && d.formula){
      var q = rest.split('|');
      var a = (q[0] || '').trim(), b = (q[1] || '').trim();
      d.formula.symbols.push([a, b]);
      var s = document.createElement('div'); s.className = 'fsym';
      var bb = document.createElement('b'); bb.textContent = a; s.appendChild(bb);
      s.appendChild(document.createTextNode(b));
      state.fbox.el.appendChild(s);
    }
  }
  else if (tag === 'BOUNDS'){ livePara(liveSec(box, state, 'secBounds', secTitle('bounds', '它在什么时候失效')), rest); d.bounds.push(rest); }
  else if (tag === 'MIS'){ livePara(liveSec(box, state, 'secMis', secTitle('mis', '常见误解')), rest); d.mis.push(rest); }
  else if (tag === 'LIST'){
    var lq = rest.split('|');
    var item = (lq[0] || '').trim(), why = (lq[1] || '').trim();
    if (item && d.list.length < 10){
      d.list.push({ item: item, why: why });
      var lw = liveList(box, state);
      var li = document.createElement('li');
      var ib = document.createElement('b'); ib.textContent = item; li.appendChild(ib);
      if (why){ var iw = document.createElement('span'); iw.className = 'lstwhy'; iw.textContent = why; li.appendChild(iw); }
      lw.ul.appendChild(li);
    }
  }
  else if (tag === 'CHILD'){
    var c = rest.split('|').map(function(s){ return s.trim(); });
    if (c.length >= 4 && !state.isFact && state.children.length < 4) state.children.push([c[0], c[2], c[3], c[1]]);   /* 事实模式下 ##CHILD 一律忽略：事实是终点 */
  }
  else if (tag === 'TITLE'){ state.title = rest; d.title = rest; }
  else if (tag === 'CHECK'){ state.check = rest; }
}
/* 事实是一句话的答案，但「知道」不是终点。这个按钮把同一格从「知道」推进到「懂」：
   节点从 fact 变回 question，重新按原理模式生成一遍，原来那句事实留在 why 里，不丢。 */
function appendUpgrade(box, n){
  if (!box || !n || n.kind !== 'fact') return;
  var b = document.createElement('button');
  b.className = 'upgrade';
  b.innerHTML = '<span>那它为什么会这样</span><span class="ar">→</span>';
  b.addEventListener('click', function(ev){ ev.stopPropagation(); upgradeFact(n); });
  box.appendChild(b);
}
function upgradeFact(n){
  if (!n || n.kind !== 'fact') return;
  var keep = (LECTURES[n.id] && LECTURES[n.id].fact) || n.why || '';
  n.kind = 'question';
  if (keep) n.why = keep;
  delete LECTURES[n.id];                 /* 丢掉事实缓存，让 openNode 重新走 renderLive（这次是原理模式） */
  if (n.el){
    n.el.classList.remove('fact');
    var inner2 = '<span class="qmk">✦</span>' + shortLabel(n.label);
    if (n.crossIds && n.crossIds.length) inner2 += '<span class="mk">◈</span>';
    if (n.rel) inner2 += '<span class="rel">' + n.rel + '</span>';
    n.el.innerHTML = inner2;
    applyTier(n, n.el);
  }
  scheduleSave();
  openNode(n.id, false);
  if (typeof showToast === 'function') showToast('这一格从现在起是一个问题');
}
function finishLive(n, state, cl){
  var rb = document.getElementById('regenBtn');
  if (rb) rb.classList.remove('spin');
  var d = state.data;
  LECTURES[n.id] = {
    ui: Object.assign({}, MOLD_UI),     /* 这份讲义自己的小节名：换回旧讲义时版式不会跟着当前模具漂移 */
    moldName: MOLD_NAME,
    s: d.fact || (d.scene.length ? d.scene[0] : ''),
    fact: d.fact,
    common: d.common, insight: d.insight,
    scene: d.scene.join(' '), mechanism: d.mech, formula: d.formula,
    bounds: d.bounds.join(' '), misconceptions: d.mis, list: d.list, p: []
  };
  if (n.kind === 'fact' && d.fact) appendUpgrade(state.box, n);
  if (state.children.length && n.children.length === 0){
    var fresh = [];
    for (var ci = 0; ci < state.children.length; ci++){
      var lab = state.children[ci][0];
      var dup = false;
      for (var nk in NODES){
        if (NODES[nk].cluster === cl.id && NODES[nk].label === lab){ dup = true; break; }
      }
      if (!dup) fresh.push(state.children[ci]);
    }
    if (fresh.length){
      layoutChildren(cl, n, fresh);
      mount();
      revealClusterNew(cl);
      relayoutNode(n.id, true);
      updateMinimap();
    }
  }
  if (state.title && n.kind === 'bridge'){
    n.label = shortLabel(state.title, 14);
    indexAdd(n);
    var bInner = '<span class="bmk">⇄</span>' + n.label;
    if (n.crossIds && n.crossIds.length) bInner += '<span class="mk">◈</span>';
    if (n.rel) bInner += '<span class="rel">' + n.rel + '</span>';
    if (n.el) n.el.innerHTML = bInner;
    if (currentId === n.id){
      var h2b = pbody.querySelector('h2'); if (h2b) h2b.textContent = n.label;
      crumbEl.textContent = n.label;
    }
    scheduleSave();
  }
  pushLocalRecent(n, state.check.indexOf('fail') !== 0);
  if (state.check.indexOf('fail') === 0){
    if (window.console) console.warn('[生成自检] ' + n.label + ' -> ' + state.check);
    var det = document.createElement('details');
    det.className = 'selfcheck';
    var sm = document.createElement('summary');
    sm.textContent = '本次生成未通过自检（点击查看）';
    det.appendChild(sm);
    var pp = document.createElement('p');
    pp.textContent = state.check.slice(5).trim();
    det.appendChild(pp);
    state.box.appendChild(det);
  }
  updateTabCount(cardsFor(n).length);
  if (panelTab === 'cards' && currentId === n.id) showCards();
}
function renderLive(n, cl, bust){
  var crumb = [], cur = n;
  while (cur){ crumb.unshift(shortLabel(cur.label, 14)); cur = cur.parentId ? NODES[cur.parentId] : null; }
  crumbEl.textContent = crumb.join('  ›  ');
  var ls = linksSvg.querySelectorAll('line');
  for (var i = 0; i < ls.length; i++){ var pid = ls[i].dataset.id.split('_'); ls[i].classList.toggle('hot', pid[0] === n.id || pid[1] === n.id); }

  pbody.innerHTML = '';
  panel.classList.add('open');

  var badge = document.createElement('div');
  badge.className = 'badge' + (n.kind === 'question' ? ' qb' : '') + (n.kind === 'fact' ? ' qb factb' : '');
  badge.textContent = n.kind === 'fact' ? '事实 · 一句话就够' : (n.kind === 'question' ? (n.parentId ? '你的追问' : '问题原点') : ((n.rel || '概念') + (n.why ? ' · ' + n.why : '')));
  pbody.appendChild(badge);
  if (n.parentId && NODES[n.parentId]){
    var fl = document.createElement('p'); fl.className = 'fromline';
    fl.textContent = '你是从「' + shortLabel(NODES[n.parentId].label, 14) + '」这条路过来的' + (n.why ? ' · 重点在于：' + n.why : '');
    pbody.appendChild(fl);
  }
  var h2 = document.createElement('h2'); h2.textContent = n.label; pbody.appendChild(h2);

  var box = document.createElement('div'); box.className = 'lecture'; pbody.appendChild(box);
  if (MOLD_NAME && MOLD_NAME !== '默认'){
    var mt = document.createElement('div'); mt.className = 'moldtag';
    mt.textContent = '这一份用：' + MOLD_NAME;
    box.appendChild(mt);
  }
  var tip = document.createElement('p'); tip.className = 'lanenote'; tip.textContent = '正在生成…';
  box.appendChild(tip);

  var state = { box: box, children: [], check: 'ok', tip: tip, isFact: n.kind === 'fact', data: { fact: '', common: '', insight: '', scene: [], mech: [], bounds: [], mis: [], list: [], formula: null } };

  /* 两档名单：本星团的必须复用（防止同一个东西在团里长出两个名字）；别团的名字只当同义词表。
     以前把全图的名字混成一份发过去，模型会把它当候选菜单，数学题也答成机器学习。 */
  var seen = [], known = [];
  for (var ci = 0; ci < cl.nodeIds.length; ci++){
    var cn = NODES[cl.nodeIds[ci]];
    if (cn && cn.id !== n.id && cn.kind === 'concept' && seen.indexOf(cn.label) < 0) seen.push(cn.label);
  }
  for (var k in NODES){
    var m = NODES[k];
    if (m.id !== n.id && m.kind === 'concept' && m.cluster !== n.cluster && seen.indexOf(m.label) < 0 && known.indexOf(m.label) < 0) known.push(m.label);
  }

  /* 桥节点不是「一个概念」：它没有自己的含义，它讲的是两个孩子之间的关系 */
  var isFact = n.kind === 'fact';
  var isBridge = n.kind === 'bridge', bKids = [];
  if (isBridge){ for (var bi=0;bi<n.children.length;bi++){ var bk = NODES[n.children[bi]]; if (bk) bKids.push(bk.label); } }
  var reqBody = {
    template: MOLD,        /* 哪一副模具；空 = 服务端 config.json 里存的那副 */
    nodeId: n.id,          /* 「最近弄懂的」靠它反查节点；以前没发，服务端永远记成空 */
    concept: (isBridge && bKids[0]) ? bKids[0] : n.label,
    topic:   (isBridge && bKids[1]) ? bKids[1] : cl.name,
    parent: n.parentId ? NODES[n.parentId].label : '',
    rel: n.rel || '', why: n.why || '',
    relation: isBridge,
    mode: isFact ? 'fact' : '',
    answer: n.rel === '追问',
    bust: !!bust,
    seen: isBridge ? [] : seen.slice(0, 24),
    known: isBridge ? [] : known.slice(0, 24)
  };
  if (DIRECT){ runDirect(n, cl, state, reqBody); return; }

  fetch('/api/lecture', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(reqBody)
  }).then(function(res){
    if (!res.ok) throw new Error('HTTP ' + res.status);
    var reader = res.body.getReader(), dec = new TextDecoder(), buf = '';
    function pump(){
      return reader.read().then(function(r){
        if (r.done){
          if (state.tip && state.tip.parentNode) state.tip.parentNode.removeChild(state.tip);
          finishLive(n, state, cl);
          return;
        }
        buf += dec.decode(r.value, { stream: true });
        var idx;
        while ((idx = buf.indexOf('\n')) >= 0){
          handleLiveLine(state, buf.slice(0, idx).split('\r').join(''));
          buf = buf.slice(idx + 1);
        }
        return pump();
      });
    }
    return pump();
  }).catch(function(e){
    var rb2 = document.getElementById('regenBtn');
    if (rb2) rb2.classList.remove('spin');
    if (state.tip && state.tip.parentNode) state.tip.parentNode.removeChild(state.tip);
    var p = document.createElement('p'); p.className = 'rv on';
    p.textContent = '生成失败：' + (e && e.message ? e.message : e);
    box.appendChild(p);
  });
}

