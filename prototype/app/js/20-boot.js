/* 20-boot.js
   启动：把上面所有东西接到 DOM 上
   一个 window.onload 里的装配过程：取 DOM 引用 → 撒星星 → bindViewport → 恢复状态 →
   首屏提问（enter / createNew / locate）→ 顶栏搜索 → 各种弹窗与按钮 → 全局快捷键。
   这一份最长，因为它是「接线」：几乎所有 UI 事件都在这里绑定。
   想继续拆它，唯一的障碍是它闭包里共享的 pending / askMode / started 这几个变量。
*/

/* ============ 启动 ============ */
window.addEventListener('load', function(){
  world = document.getElementById('world');
  linksSvg = document.getElementById('links');
  viewport = document.getElementById('viewport');
  panel = document.getElementById('panel');
  pbody = document.getElementById('pbody');
  crumbEl = document.getElementById('crumb');
  minimap = document.getElementById('minimap');
  mmInner = document.getElementById('mmInner');
  mmView = document.getElementById('mmView');
  toastEl = document.getElementById('toast');
  laneBtn = document.getElementById('laneBtn');

  var box = document.getElementById('stars');
  for (var i=0;i<64;i++){
    var s = document.createElement('div');
    s.className = 'star';
    var sz = Math.random()*1.8 + 0.4;
    s.style.width = sz + 'px'; s.style.height = sz + 'px';
    s.style.left = (Math.random()*100) + '%'; s.style.top = (Math.random()*100) + '%';
    s.style.opacity = (0.16 + Math.random()*0.62).toFixed(2);
    if (i % 5 === 0){                       /* 每 5 颗留一颗会眨眼，其余恒定 —— 肉眼看不出差别，省下 80% 的动画 */
      s.className = 'star tw';
      s.style.animationDelay = (Math.random()*4) + 's';
      s.style.animationDuration = (3 + Math.random()*4) + 's';
    }
    box.appendChild(s);
  }

  bindViewport(); bindMinimap();

  function bootGraph(st){
    if (st && st.clusters && st.clusters.length){ restoreState(st); return true; }
    createCluster('机器学习', -1500, -180, childrenOf('机器学习'));
    createCluster('期权是什么', 1500, 420, childrenOf('期权是什么'));
    return false;
  }
  function afterGraph(restored){
    mount();
    if (window.__diag) window.__diag('启动完成 · 星团 ' + Object.keys(CLUSTERS).length + ' · 节点 ' + Object.keys(NODES).length +
      (restored ? ' · 已恢复存档' : ' · 无存档(演示数据)') +
      ' · viewport ' + viewport.clientWidth + '×' + viewport.clientHeight + ' · V.k=' + V.k.toFixed(2));
    V.px = viewport.clientWidth/2; V.py = viewport.clientHeight/2; V.k = 0.5; apply();
    for (var cid in CLUSTERS) revealCluster(CLUSTERS[cid], 200);
    updateMinimap();
    if (restored){
      landing.classList.add('gone');
      uni.classList.add('on');
      started = true;
      buildMenu();
      fitAll();
      showToast('欢迎回来 · 已恢复你的星图');
    }
  }
  whenMode(function(){
    if (window.__diag) window.__diag('模式 ' + (DIRECT ? '直连浏览器' : '本地服务端') + ' · LIVE=' + LIVE + ' DIRECT=' + DIRECT);
    if (DIRECT){
      var raw = null;
      try { raw = JSON.parse(localStorage.getItem('starmap.state') || 'null'); } catch (e) { raw = null; }
      afterGraph(bootGraph(raw));
      return;
    }
    fetch('/api/state')
      .then(function(r){ return r.json(); })
      .then(function(st){ afterGraph(bootGraph(st)); })
      .catch(function(){ afterGraph(bootGraph(null)); });
  });

  var input = document.getElementById('q');
  var uni = document.getElementById('universe');
  var landing = document.getElementById('landing');
  var started = false;

  document.getElementById('chips').addEventListener('click', function(e){
    if (e.target.tagName === 'BUTTON'){ input.value = e.target.textContent; input.focus(); }
  });

  function locate(node, msg){
    landing.classList.add('gone');
    uni.classList.add('on');
    started = true;
    buildMenu();
    setTimeout(function(){ openNode(node.id); setView(node.x, node.y, 1.0, true); }, 260);
    if (msg) showToast(msg);
  }

  var pending = null;
  var askMode = 'principle';   /* 'principle' | 'fact'：首页那两个 chip 决定整条链路用哪副模具 */

  function openCard(title, text, primary, secondary){
    document.getElementById('mbT').textContent = title;
    document.getElementById('mbQ').textContent = text;
    document.getElementById('mbSame').textContent = primary;
    document.getElementById('mbNew').textContent = secondary;
    document.getElementById('mergeBox').classList.add('on');
  }
  function closeCard(){ document.getElementById('mergeBox').classList.remove('on'); pending = null; }

  /* 输入里提到了图里已有的概念吗？取最长匹配 */
  function mentionedConcept(q){
    var best = null;
    for (var id in NODES){
      var n = NODES[id];
      if (n.kind !== 'concept' || n.label.length < 2) continue;
      if (q.indexOf(n.label) >= 0 && (!best || n.label.length > best.length)) best = n.label;
    }
    return best;
  }

  function createNew(q, anchorLabel, mode){
    var spot = freeSpot();
    var specs = childrenOf(q);
    if (!specs.length){
      specs = genericSpecs(q);
      if (anchorLabel){
        specs = specs.filter(function(s){ return s[0] !== anchorLabel; });
        specs.unshift([anchorLabel, '已有', '你之前问过这个概念']);
      }
    }
    if (LIVE || DIRECT) specs = [];
    var nc = createCluster(q, spot.x, spot.y, specs);
    if (mode === 'fact' && NODES[nc.rootId]) NODES[nc.rootId].kind = 'fact';
    mount();
    revealCluster(nc, 500);
    landing.classList.add('gone'); uni.classList.add('on'); started = true;
    buildMenu();
    var lane = false;
    for (var i=0;i<nc.nodeIds.length;i++){ var _cn = NODES[nc.nodeIds[i]]; if (_cn && _cn.crossIds.length) lane = true; }
    setTimeout(function(){ setView(nc.cx, nc.cy, 1.0, true); }, 120);
    setTimeout(function(){ openNode(nc.rootId); }, 900);
    if (lane) setTimeout(function(){ showToast('它和你之前问过的概念连上了航线'); }, 1300);
  }

  function enter(){
    var q = (input.value || '梯度下降').trim();
    if (!q) return;

    /* 1. 一模一样的问题 */
    for (var cid in CLUSTERS){
      if (CLUSTERS[cid].name === q){
        var cl = CLUSTERS[cid];
        landing.classList.add('gone'); uni.classList.add('on'); started = true; buildMenu();
        setTimeout(function(){ setView(cl.cx, cl.cy, 1.0, true); }, 120);
        setTimeout(function(){ openNode(cl.rootId); }, 700);
        showToast('这个问题已经在你的星图里了');
        return;
      }
    }
    /* 2. 输入本身就是图里已有的概念 → 定位 */
    for (var id in NODES){
      var n = NODES[id];
      if (n.parentId && n.label === q){
        locate(n, '「' + shortLabel(q, 12) + '」已经在你的星图里了 · 已为你定位');
        return;
      }
    }
    /* 3. 问题里提到了已有的概念 → 问一句 */
    var mc = mentionedConcept(q);
    if (mc){
      pending = { type:'concept', q:q, label:mc };
      openCard('这个问题里有一个你学过的概念', '「' + mc + '」', '带我看看它', '我要问个新的');
      return;
    }
    /* 4. 很像的旧问题 → 问一句，绝不擅自合并 */
    var best = null, bestS = 0;
    for (var cid2 in CLUSTERS){
      var s2 = sim(q, CLUSTERS[cid2].name);
      if (s2 > bestS){ bestS = s2; best = CLUSTERS[cid2]; }
    }
    if (best && bestS >= 0.5){
      pending = { type:'merge', q:q, cl:best };
      openCard('你好像问过一个很像的问题', '「' + best.name + '」', '算同一个 · 带我去', '不一样 · 问新的');
      return;
    }
    /* 5. 全新的问题 → 新星团 */
    createNew(q, null, askMode);
  }
  document.getElementById('mbSame').addEventListener('click', function(){
    if (!pending) return;
    var p = pending; closeCard();
    if (p.type === 'delete'){ doDelete(p.id); return; }
    if (p.type === 'cluster'){ mergeCluster(p.src, p.dst); return; }
    if (p.type === 'merge'){
      if (p.cl.aliases.indexOf(p.q) < 0) p.cl.aliases.push(p.q);
      landing.classList.add('gone'); uni.classList.add('on'); started = true; buildMenu();
      setTimeout(function(){ setView(p.cl.cx, p.cl.cy, 1.0, true); }, 120);
      setTimeout(function(){ openNode(p.cl.rootId); }, 700);
      showToast('已并入同一个问题');
      return;
    }
    for (var id in NODES){
      if (NODES[id].parentId && NODES[id].label === p.label){
        locate(NODES[id], '已为你定位到「' + p.label + '」');
        return;
      }
    }
  });
  document.getElementById('mbNew').addEventListener('click', function(){
    if (!pending) return;
    var p = pending; closeCard();
    if (p.type === 'cluster' || p.type === 'delete') return;
    createNew(p.q, p.type === 'concept' ? p.label : null, askMode);
  });
  /* 「事实 / 原理」分诊：这是产品显式的一部分，不是提示词里的小开关。
     原理走现在这套讲义（画面 → 洞察 → 机制）；事实走 ##FACT 直答，答案在第一行。 */
  function setAskMode(m){
    askMode = (m === 'fact') ? 'fact' : 'principle';
    var bs = document.querySelectorAll('#modes .modebtn');
    for (var i=0;i<bs.length;i++) bs[i].classList.toggle('active', bs[i].dataset.m === askMode);
    var h1 = document.getElementById('landH1');
    if (h1) h1.innerHTML = askMode === 'fact' ? '今天，想<em>知道</em>什么？' : '今天，想<em>搞懂</em>什么？';
    var hn = document.getElementById('landHint');
    if (hn) hn.textContent = askMode === 'fact'
      ? '按 Enter 开始 · 答案会直接给出来，不绕圈子'
      : '按 Enter 开始 · 你的问题会在这里长成一片星图';
  }
  (function(){
    var bs = document.querySelectorAll('#modes .modebtn');
    for (var i=0;i<bs.length;i++) bs[i].addEventListener('click', function(){ setAskMode(this.dataset.m); });
  })();
  document.getElementById('go').addEventListener('click', enter);
  input.addEventListener('keydown', function(e){ if (e.key === 'Enter') enter(); });

  document.getElementById('brandBtn').addEventListener('click', function(e){
    e.stopPropagation(); document.getElementById('menu').classList.toggle('open');
  });
  document.addEventListener('click', function(){ document.getElementById('menu').classList.remove('open'); closeSearch(); });

  /* ============ 顶栏搜索：图里有就定位过去，没有就当场当成提问 ============ */
  var sIn = document.getElementById('searchInput');
  var sRes = document.getElementById('sres');
  var sActs = [], sIdx = -1;   /* escHtml 用外层全局那份 */
  function searchMatches(q){
    q = (q || '').trim().toLowerCase();
    var out = [];
    if (!q) return out;
    for (var id in NODES){
      var n = NODES[id];
      if (!CLUSTERS[n.cluster]) continue;
      var p = n.label.toLowerCase().indexOf(q);
      if (p < 0 && (n.rel || '').toLowerCase().indexOf(q) < 0) continue;
      out.push({ kind:'node', id:id, label:n.label, cluster:n.cluster, isQ:n.kind === 'question' || n.kind === 'fact',
                 score:(p > 0 ? 1 : 0) + (n.kind === 'question' || n.kind === 'fact' ? 0.1 : 0.2) + Math.min(n.label.length, 30) / 100 });
    }
    for (var cid in CLUSTERS){
      var c = CLUSTERS[cid], hit = c.name.toLowerCase().indexOf(q) >= 0;
      for (var a = 0; !hit && a < (c.aliases || []).length; a++) hit = String(c.aliases[a]).toLowerCase().indexOf(q) >= 0;
      if (hit) out.push({ kind:'cluster', id:cid, label:c.name, cluster:cid, score:0.5 });
    }
    out.sort(function(x, y){ return x.score - y.score; });
    return out.slice(0, 7);
  }
  function paintSearch(){
    var rows = sRes.querySelectorAll('.row');
    for (var i = 0; i < rows.length; i++) rows[i].classList.toggle('active', Number(rows[i].dataset.i) === sIdx);
  }
  function renderSearch(q){
    q = q || '';
    var mt = searchMatches(q), html = '';
    sActs = [];
    for (var i = 0; i < mt.length; i++){
      var m = mt[i], cl = CLUSTERS[m.cluster];
      sActs.push(m);
      html += '<div class="row" data-i="' + i + '">'
            + '<span class="bdg' + (m.isQ ? ' q' : '') + '">' + (m.kind === 'cluster' ? '星团' : (m.isQ ? '问题' : '概念')) + '</span>'
            + '<span class="cdot" style="background:hsl(' + (cl ? cl.hue : 222) + ',70%,70%)"></span>'
            + '<span class="lb">' + escHtml(m.label) + '</span>'
            + '<span class="sub">' + (m.kind === 'cluster' ? '看这个星团' : escHtml(shortLabel(cl ? cl.name : '', 12))) + '</span></div>';
    }
    if (q.trim()){
      if (!mt.length) html += '<div class="hint">星图里还没有这个</div>';
      sActs.push({ kind:'ask', label:q.trim(), mode:'principle' });
      html += '<div class="row askrow" data-i="' + (sActs.length - 1) + '"><span class="bdg q">提问</span><span class="lb">💡 弄懂一个原理：「' + escHtml(shortLabel(q.trim(), 16)) + '」</span><span class="sub">↵</span></div>';
      sActs.push({ kind:'ask', label:q.trim(), mode:'fact' });
      html += '<div class="row askrow" data-i="' + (sActs.length - 1) + '"><span class="bdg q">提问</span><span class="lb">🔎 只要一个事实：「' + escHtml(shortLabel(q.trim(), 16)) + '」</span><span class="sub">一行答案</span></div>';
    }
    sRes.innerHTML = html;
    sRes.classList.toggle('open', !!q.trim());
    sIdx = q.trim() ? 0 : -1;
    paintSearch();
  }
  function closeSearch(){ sRes.classList.remove('open'); sIdx = -1; }
  function goAct(a){
    if (!a) return;
    sIn.value = ''; renderSearch('');
    if (a.kind === 'ask'){
      input.value = a.label;
      setAskMode(a.mode);
      landing.classList.add('gone'); uni.classList.add('on'); started = true;
      enter();
      return;
    }
    if (a.kind === 'cluster'){
      var c = CLUSTERS[a.id];
      locate(NODES[c.rootId], '「' + shortLabel(c.name, 12) + '」· 已为你定位');
      return;
    }
    locate(NODES[a.id], '已为你定位到「' + shortLabel(a.label, 12) + '」');
  }
  sIn.addEventListener('input', function(){ renderSearch(this.value); });
  sIn.addEventListener('focus', function(){ if (this.value.trim()) renderSearch(this.value); });
  sIn.addEventListener('keydown', function(e){
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp'){
      if (!sActs.length) return;
      e.preventDefault();
      sIdx = (sIdx + (e.key === 'ArrowDown' ? 1 : -1) + sActs.length) % sActs.length;
      paintSearch();
    } else if (e.key === 'Enter'){
      if (!sActs.length) return;
      e.preventDefault();
      goAct(sActs[sIdx < 0 ? 0 : sIdx]);
    } else if (e.key === 'Escape'){
      this.value = ''; renderSearch(''); this.blur();
    }
  });
  sRes.addEventListener('mousedown', function(ev){
    var el = ev.target, row = null;
    while (el && el !== sRes){ if (el.classList && el.classList.contains('row')){ row = el; break; } el = el.parentNode; }
    if (!row) return;
    ev.preventDefault();
    goAct(sActs[Number(row.dataset.i)]);
  });
  document.addEventListener('keydown', function(e){
    if (!uni.classList.contains('on')) return;
    var tag = (document.activeElement && document.activeElement.tagName) || '';
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    if (e.key === '/' || ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K'))){
      e.preventDefault(); sIn.focus(); sIn.select();
    }
  });
  var focusBtn = document.getElementById('focusBtn');
  focusBtn.addEventListener('click', function(){
    focusMode = !focusMode;
    focusBtn.classList.toggle('active', focusMode);
    refreshVisibility();
    showToast(focusMode ? '只显示你走过的路' : '显示全部节点');
  });

  laneBtn.addEventListener('click', function(){
    laneForced = !laneForced;
    clearPick();
    if (laneForced){
      panel.classList.remove('open');
      currentId = null;
    }
    autoLanes();
    refreshVisibility();
    showToast(laneForced ? '航线模式：点两个节点把它们连起来（再点一次可删除）' : '已退出航线模式');
  });

  document.getElementById('followBtn').addEventListener('click', askFollow);
  document.getElementById('followInput').addEventListener('keydown', function(e){ if (e.key === 'Enter') askFollow(); });

  /* ---------- 模型配置弹窗 ---------- */
  var PRESETS = {
    deepseek:  ['https://api.deepseek.com/v1', 'deepseek-chat'],
    zhipu:     ['https://open.bigmodel.cn/api/paas/v4', 'glm-4-flash'],
    dashscope: ['https://dashscope.aliyuncs.com/compatible-mode/v1', 'qwen-plus'],
    moonshot:  ['https://api.moonshot.cn/v1', 'moonshot-v1-8k'],
    openai:    ['https://api.openai.com/v1', 'gpt-4o-mini']
  };
  var cfgModal = document.getElementById('cfgModal');
  var cfgMsgEl = document.getElementById('cfgMsg');
  function cfgSay(t, cls){ cfgMsgEl.textContent = t; cfgMsgEl.className = 'cfgmsg' + (cls ? ' ' + cls : ''); }
  function cfgOpen(){ cfgModal.classList.add('on'); }
  function cfgClose(){ cfgModal.classList.remove('on'); }
  function cfgHint(mode){
    var s = document.getElementById('cfgSub'), n = document.getElementById('cfgNote');
    if (mode === 'direct'){
      s.textContent = '直连模式：这个页面直接调用模型接口，不经过任何服务器。API Key 只保存在你自己的浏览器里。';
      n.textContent = '保存后会重新加载当前节点。想让 Key 不进浏览器，就改用 start-server.bat 启动、从 localhost 打开。';
    } else {
      s.textContent = '本地服务模式：填一次就写入本机 config.json。API Key 只在你和本机服务端之间传递，网页源码里搜不到。';
      n.textContent = '保存成功后会自动重新加载当前节点。Key 留空表示不修改。';
    }
  }
  function cfgLoad(){
    if (DIRECT){
      cfgHint('direct');
      var c = cfgStore();
      document.getElementById('cfgBase').value = c.baseUrl || 'https://api.deepseek.com/v1';
      document.getElementById('cfgModel').value = c.model || 'deepseek-chat';
      document.getElementById('cfgKey').value = c.apiKey || '';
      cfgSay(c.apiKey ? ('当前：' + (c.model || 'deepseek-chat') + ' · 直连模式') : '还没有配置 API Key。', c.apiKey ? 'ok' : 'err');
      return;
    }
    if (!LIVE){ cfgHint('server'); cfgSay('还没有连上任何模式，请稍后重试。', 'err'); return; }
    cfgHint('server');
    fetch('/api/config').then(function(r){ return r.json(); }).then(function(j){
      document.getElementById('cfgBase').value = j.baseUrl || '';
      document.getElementById('cfgModel').value = j.model || '';
      document.getElementById('cfgKey').placeholder = j.hasKey ? ('已配置 ' + j.mask + '（留空不改）') : 'sk-…';
      if (j.hasKey) cfgSay('当前：' + j.model + ' · ' + j.mask, 'ok');
      else cfgSay('还没有配置 API Key。', 'err');
    }).catch(function(e){ cfgSay('读取配置失败：' + e.message, 'err'); });
  }
  document.getElementById('cfgBtn').addEventListener('click', function(){ cfgOpen(); cfgLoad(); });
  document.getElementById('cfgClose').addEventListener('click', cfgClose);
  cfgModal.addEventListener('click', function(e){ if (e.target === cfgModal) cfgClose(); });
  /* 关于 / 合规弹窗 */
  var aboutModal = document.getElementById('aboutModal');
  function aboutOpenFn(){ aboutModal.classList.add('on'); }
  function aboutCloseFn(){ aboutModal.classList.remove('on'); }
  document.getElementById('aboutOpen').addEventListener('click', aboutOpenFn);
  document.getElementById('aboutOpenL').addEventListener('click', aboutOpenFn);
  document.getElementById('aboutClose').addEventListener('click', aboutCloseFn);
  aboutModal.addEventListener('click', function(e){ if (e.target === aboutModal) aboutCloseFn(); });
  document.addEventListener('keydown', function(e){ if (e.key === 'Escape' && aboutModal.classList.contains('on')) aboutCloseFn(); });
  /* 导出 / 最近弄懂的 */
  var recentModal = document.getElementById('recentModal');
  document.getElementById('exportBtn').addEventListener('click', exportMarkdown);
  document.getElementById('recentClose').addEventListener('click', function(){ recentModal.classList.remove('on'); });
  recentModal.addEventListener('click', function(e){ if (e.target === recentModal) recentModal.classList.remove('on'); });
  document.addEventListener('keydown', function(e){ if (e.key === 'Escape' && recentModal.classList.contains('on')) recentModal.classList.remove('on'); });
  /* 模具 */
  var tplModal = document.getElementById('tplModal');
  document.getElementById('tplClose').addEventListener('click', function(){ tplModal.classList.remove('on'); });
  tplModal.addEventListener('click', function(e){ if (e.target === tplModal) tplModal.classList.remove('on'); });
  document.getElementById('tplOpenDir').addEventListener('click', function(){
    fetch('/api/templates/open', { method:'POST' })
      .then(function(r){ return r.json(); })
      .then(function(j){ if (!j.ok) showToast('打不开文件夹，路径是：' + (j.dir || '未知')); })
      .catch(function(){ showToast('打不开文件夹'); });
  });
  document.addEventListener('keydown', function(e){ if (e.key === 'Escape' && tplModal.classList.contains('on')) tplModal.classList.remove('on'); });
  document.querySelectorAll('[data-prov]').forEach(function(b){
    b.addEventListener('click', function(){
      var p = PRESETS[this.dataset.prov];
      if (!p) return;
      document.getElementById('cfgBase').value = p[0];
      document.getElementById('cfgModel').value = p[1];
      cfgSay('已填入 ' + this.textContent + ' 的默认地址与模型，还差一个 Key。');
    });
  });
  document.getElementById('cfgSave').addEventListener('click', function(){
    var vBase = document.getElementById('cfgBase').value.trim() || 'https://api.deepseek.com/v1';
    var vModel = document.getElementById('cfgModel').value.trim() || 'deepseek-chat';
    var vKey = document.getElementById('cfgKey').value.trim();
    if (DIRECT){
      var old = cfgStore();
      if (!cfgStoreSave({ baseUrl: vBase, model: vModel, apiKey: vKey || old.apiKey || '' })){
        cfgSay('这个浏览器不允许本地存储，无法保存。', 'err'); return;
      }
      cfgSay('已保存在本机浏览器 ✓ 正在重新加载当前节点…', 'ok');
      LECTURES = {};
      if (typeof currentId !== 'undefined' && currentId) setTimeout(function(){ openNode(currentId, false); }, 400);
      return;
    }
    if (!LIVE){ cfgSay('还没有连上任何模式，无法保存。', 'err'); return; }
    cfgSay('保存中…');
    fetch('/api/config', { method:'POST', headers:{'Content-Type':'application/json'},
      body: JSON.stringify({
        baseUrl: document.getElementById('cfgBase').value,
        model: document.getElementById('cfgModel').value,
        apiKey: document.getElementById('cfgKey').value
      })
    }).then(function(r){ return r.json(); }).then(function(j){
      if (!j.ok){ cfgSay(j.error || '保存失败', 'err'); return; }
      document.getElementById('cfgKey').value = '';
      document.getElementById('cfgKey').placeholder = j.hasKey ? ('已配置 ' + j.mask + '（留空不改）') : 'sk-…';
      cfgSay('已保存 ✓ 正在重新加载当前节点…', 'ok');
      LECTURES = {};
      if (typeof currentId !== 'undefined' && currentId) setTimeout(function(){ openNode(currentId, false); }, 500);
    }).catch(function(e){ cfgSay('保存失败：' + e.message, 'err'); });
  });
  document.getElementById('cfgTest').addEventListener('click', function(){
    if (DIRECT){
      var c = cfgStore();
      var k = document.getElementById('cfgKey').value.trim() || c.apiKey || '';
      if (!k){ cfgSay('还没有配置 API Key。', 'err'); return; }
      cfgSay('正在测试…');
      fetch(stripSlash(document.getElementById('cfgBase').value.trim() || c.baseUrl || 'https://api.deepseek.com/v1') + '/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + k },
        body: JSON.stringify({ model: document.getElementById('cfgModel').value.trim() || c.model || 'deepseek-chat', messages: [{ role: 'user', content: '只回复两个字：可以' }] })
      }).then(function(r){
        return r.text().then(function(t){
          if (!r.ok){ cfgSay('连接失败 HTTP ' + r.status + '：' + t.slice(0, 180), 'err'); return; }
          var j = {}; try { j = JSON.parse(t); } catch (e) {}
          var s = j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content;
          cfgSay('连接成功 ✓ 模型回了：' + (s || '(空)'), 'ok');
        });
      }).catch(function(e){ cfgSay('连接失败：' + e.message, 'err'); });
      return;
    }
    if (!LIVE){ cfgSay('还没有连上任何模式，无法测试。', 'err'); return; }
    cfgSay('正在测试…');
    fetch('/api/test', { method:'POST' }).then(function(r){ return r.json(); }).then(function(j){
      if (j.ok) cfgSay('连接成功 ✓ 模型回了：' + (j.sample || ''), 'ok');
      else cfgSay('连接失败：' + j.error, 'err');
    }).catch(function(e){ cfgSay('测试失败：' + e.message, 'err'); });
  });
  setTimeout(function(){
    whenMode(function(){
      if (DIRECT){ if (!cfgStore().apiKey) cfgOpen(); return; }
      if (LIVE){
        fetch('/api/config').then(function(r){ return r.json(); }).then(function(j){
          if (j && j.template){ MOLD = j.template; MOLD_NAME = j.templateName || '默认'; MOLD_UI = j.templateUi || {}; }
        }).catch(function(){});
        fetch('/api/health').then(function(r){ return r.json(); }).then(function(j){ if (!j.hasKey) cfgOpen(); }).catch(function(){});
      }
    });
  }, 1000);

  var mergeMode = false;
  var mergeBtn = document.getElementById('mergeBtn');
  mergeBtn.addEventListener('click', function(){
    mergeMode = !mergeMode;
    mergeBtn.classList.toggle('active', mergeMode);
    showToast(mergeMode ? '合并模式：把一个星团拖到另一个上面' : '已退出合并模式');
  });
  onClusterDrop = function(srcId){
    if (!mergeMode) return;
    var src = CLUSTERS[srcId];
    if (!src) return;
    var best = null, bestD = 1e9;
    for (var cid in CLUSTERS){
      if (cid === srcId) continue;
      var c = CLUSTERS[cid];
      var dx = c.cx - src.cx, dy = c.cy - src.cy;
      var d = Math.sqrt(dx*dx + dy*dy);
      if (d < bestD){ bestD = d; best = c; }
    }
    if (best && bestD < 720){
      pending = { type:'cluster', src:srcId, dst:best.id };
      openCard('这两个问题要合成一个吗', '「' + shortLabel(src.name,10) + '」 ＋ 「' + shortLabel(best.name,10) + '」', '合并', '还是分开');
    } else {
      showToast('把它拖到另一个星团上面，就能合并');
    }
  };
  document.getElementById('zIn').addEventListener('click', function(){
    setView((viewport.clientWidth/2 - V.px)/V.k, (viewport.clientHeight/2 - V.py)/V.k, clamp(V.k*1.35,0.2,2.6), true);
  });
  document.getElementById('zOut').addEventListener('click', function(){
    setView((viewport.clientWidth/2 - V.px)/V.k, (viewport.clientHeight/2 - V.py)/V.k, clamp(V.k/1.35,0.2,2.6), true);
  });
  document.getElementById('fitBtn').addEventListener('click', fitAll);
  document.getElementById('homeBtn').addEventListener('click', function(){
    uni.classList.remove('on');
    landing.classList.remove('gone');
    panel.classList.remove('open');
    currentId = null; laneForced = false; autoLanes(); refreshVisibility();
  });
  document.getElementById('closeBtn').addEventListener('click', function(){
    panel.classList.remove('open'); currentId = null; autoLanes(); refreshVisibility();
  });
  document.getElementById('regenBtn').addEventListener('click', function(){
    if (!currentId) return;
    var rn = NODES[currentId];
    if (!rn) return;
    if (!LIVE && !DIRECT){
      showToast('离线模拟模式：双击打开时请先在「设置」里填 API Key');
      return;
    }
    delete LECTURES[currentId];                       /* 清前端缓存 */
    this.classList.add('spin');
    renderLive(rn, CLUSTERS[rn.cluster], true);       /* true = 绕过服务端缓存 */
    showToast('正在重新生成…');
  });
  function askDelete(id){
    var n = NODES[id];
    if (!n) return;
    var cl = CLUSTERS[n.cluster], whole = !n.parentId;
    var cnt = (whole && cl) ? cl.nodeIds.length : subtreeIds(id).length;
    pending = { type:'delete', id:id };
    openCard('确定要删除吗',
      whole ? ('「' + shortLabel(n.label, 14) + '」是这个问题原点 —— 删掉它，整个星团里的 ' + cnt + ' 个节点会一起消失。')
            : ('「' + shortLabel(n.label, 14) + '」和它下游的 ' + (cnt - 1) + ' 个节点会一起消失。'),
      '删除', '算了');
  }
  askDeleteHook = askDelete;
  function doDelete(id){
    var n = NODES[id];
    var lb = n ? shortLabel(n.label, 12) : '';
    var r = deleteNodeAt(id);
    mount(); buildMenu(); refreshVisibility(); autoLanes();
    if (!Object.keys(CLUSTERS).length){
      uni.classList.remove('on'); landing.classList.remove('gone'); started = false; currentId = null;
      panel.classList.remove('open'); setView(0, 0, 1, false);
    } else {
      layoutAll(true);
    }
    updateMinimap(); scheduleSave();
    showToast('已删除「' + lb + '」· 共 ' + r.n + ' 个节点');
  }
  document.getElementById('delBtn').addEventListener('click', function(){ if (currentId) askDelete(currentId); });
  document.addEventListener('keydown', function(e){
    if (!currentId) return;
    var t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    if (e.key === 'Delete' || e.key === 'Backspace') askDelete(currentId);
  });
  document.querySelectorAll('#ptabs button').forEach(function(b){
    b.addEventListener('click', function(){ setTab(this.dataset.tab); });
  });
  document.getElementById('backBtn').addEventListener('click', function(){
    var prev = historyStack.pop();
    if (prev){ openNode(prev, false); focusNode(prev, Math.max(V.k,1.0)); }
  });
  window.addEventListener('resize', function(){ apply(); });
});
