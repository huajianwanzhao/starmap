/* 14-templates.js
   模具、追问、公式渲染
   模具 = 讲义「长什么样」，定义在服务端 templates/*.rules；这里只做选择和展示，
   真正的拼接在 server.js。追问 = 面板底部那个输入框。renderMath 把 KaTeX 的输出再排版一次。
*/

/* ============ 模具：讲义长什么样，是一个文件 ============
   协议（几个 ## 标签、怎么解析）写死在 server.js 里，用户碰不到；
   用户能换的只是「怎么说」—— 一份 .rules 纯文本，追加在协议后面。
   所以随便改坏一个模具，最坏结果是讲义难看，解析和自检照旧。 */
function openTpl(){
  var m = document.getElementById('tplModal');
  var box = document.getElementById('tplList');
  var dirEl = document.getElementById('tplDir');
  var openBtn = document.getElementById('tplOpenDir');
  if (!m || !box) return;
  m.classList.add('on');
  if (DIRECT){
    box.innerHTML = '<p class="recentempty">直连模式（双击打开的这个文件）用的是页面内置的那一副模具，换不了。<br>想挑模具、改模具文件，请用 <b>start-server.bat</b> 起服务、打开 <code>127.0.0.1:5173</code>。</p>';
    dirEl.textContent = '';
    openBtn.style.display = 'none';
    return;
  }
  openBtn.style.display = '';
  box.innerHTML = '<p class="recentempty">正在读模板…</p>';
  fetch('/api/templates').then(function(r){
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  }).then(function(j){
    var items = j.items || [];
    dirEl.textContent = '模板文件：' + (j.dir || '') + '　（*.rules，纯文本，改完刷新页面就生效）';
    if (!items.length){
      box.innerHTML = '<p class="recentempty">模板目录是空的 —— 在 templates 里放一个 .rules 文件，这里就多一副模具。</p>';
      return;
    }
    var html = '';
    for (var i=0;i<items.length;i++){
      var t = items[i], on = (t.id === j.current);
      html += '<button class="tplrow' + (on ? ' on' : '') + '" data-tpl="' + escHtml(t.id) + '">';
      html += '<p class="tpln">' + escHtml(t.name) + (on ? '<span class="tplcur">正在用</span>' : '') + '</p>';
      if (t.desc) html += '<p class="tpld">' + escHtml(t.desc) + '</p>';
      html += '<p class="tplm">' + (t.chars || 0) + ' 字' + (t.empty ? ' · 空文件，等于不加要求' : '') + '</p>';
      html += '</button>';
    }
    box.innerHTML = html;
    box.querySelectorAll('[data-tpl]').forEach(function(b){
      b.addEventListener('click', function(){ pickTpl(this.dataset.tpl); });
    });
    if (!j.current) return;
  }).catch(function(e){
    box.innerHTML = '<p class="recentempty">读不到模板：' + escHtml(String((e && e.message) || e)) +
      '。检查一下 server.js 还在不在跑。</p>';
  });
}
function pickTpl(id){
  fetch('/api/templates', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ id: id }) })
    .then(function(r){ return r.json(); })
    .then(function(j){
      if (!j.ok){ showToast(j.error || '换不了这个模具'); return; }
      MOLD = j.template || '';
      MOLD_NAME = j.templateName || '默认';
      MOLD_UI = j.templateUi || {};
      LECTURES = {};                     /* 换模具 = 换一种讲法，前端存的旧讲义不能再用 */
      showToast('模具换成「' + MOLD_NAME + '」· 重新点开节点就是新讲法');
      openTpl();
      if (typeof currentId !== 'undefined' && currentId){
        setTimeout(function(){ openNode(currentId, false); }, 400);
      }
    })
    .catch(function(e){ showToast('换模具失败：' + ((e && e.message) || e)); });
}

/* ============ 用户追问 ============ */
function askFollow(){
  var inp = document.getElementById('followInput');
  if (!inp) return;
  var q = (inp.value || '').trim();
  if (!q || !currentId) return;
  var from = NODES[currentId];
  if (!from) return;
  var cl = CLUSTERS[from.cluster];
  inp.value = '';

  var a = -Math.PI/2 + from.children.length * 2.399;
  var r = from.parentId ? 178 : 245;
  var node = makeNode(cl, from, q, '追问', '由你提出', from.x + Math.cos(a)*r, from.y + Math.sin(a)*r);
  node.kind = 'question';
  EDGES.push({ a:from.id, b:node.id, cluster:cl.id });

  if (!LIVE && !DIRECT) LECTURES[node.id] = {
    s: '这是你在「' + from.label + '」这里提出的追问。',
    insight: '（原型占位）正式版里，这里会是 AI 针对你这个问题写的一段回答 —— 它同样要先给画面、再给洞察，而且不许用别的概念来定义。',
    scene: '你问的是：「' + q + '」。正式版里，回答会从一个不依赖任何专业词的画面开始。',
    mechanism: ['追问和点击子概念，是两条不同的路：点 AI 给的子概念，是顺着知识的结构走；自己追问，是顺着你的困惑走。',
                '两条路都会在星图上留下节点 —— 但问题节点是圆角矩形，一眼认得出，它们是你自己的，不是 AI 派给你的。'],
    bounds: '如果同一个概念下面反复冒出同一类追问，那说明这个概念的讲义没讲清楚 —— 这会成为回头优化讲义的信号。'
  };

  mount();
  relayoutNode(from.id, true);
  revealNode(node.id, 60);
  openNode(node.id);
  pulse(node.id);
  showToast('你的追问已经长成星图上的一个节点');
}

/* ============ 公式渲染 ============ */
function renderMath(scope){
  var els = scope.querySelectorAll('.tex');
  for (var i=0;i<els.length;i++){
    var tex = els[i].getAttribute('data-tex') || '';
    if (window.katex){
      try { window.katex.render(tex, els[i], { throwOnError:false, displayMode:true }); }
      catch (e) { els[i].textContent = tex; }
    } else {
      els[i].textContent = tex;
      els[i].style.fontFamily = 'ui-monospace,Consolas,monospace';
      els[i].style.fontSize = '16px';
    }
  }
}

