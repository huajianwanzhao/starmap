/* 13-recent.js
   「最近弄懂的」
   两种数据源：本地服务模式读 /api/recent（star.db 里的 generations），直连模式读 localStorage。
   openRecent() 负责拼出那个弹窗。
*/

/* ============ 最近弄懂的 ============
   generations 表本来只用来记 token，现在把它变成用户能看见的东西：
   这张星图不是一次想出来的，是这些次点开累积出来的。 */
function agoText(sec){
  var v = Number(sec) || 0;
  if (v > 1e12) v = v / 1000;        /* generations.created_at 存的是毫秒 */
  var t = Date.now() / 1000 - v;
  if (!v || t < 0) return '';
  if (t < 90) return '刚刚';
  if (t < 3600) return Math.round(t / 60) + ' 分钟前';
  if (t < 86400) return Math.round(t / 3600) + ' 小时前';
  if (t < 86400 * 30) return Math.round(t / 86400) + ' 天前';
  return Math.round(t / 86400 / 30) + ' 个月前';
}
function localRecent(){
  try { return JSON.parse(localStorage.getItem('starmap.recent') || '[]'); } catch (e) { return []; }
}
function pushLocalRecent(n, ok){
  if (!n) return;
  var arr = localRecent();
  for (var i = arr.length - 1; i >= 0; i--){ if (arr[i].nodeId === n.id) arr.splice(i, 1); }
  arr.unshift({ nodeId: n.id, label: n.label, at: Math.round(Date.now() / 1000), ok: ok ? 1 : 0 });
  if (arr.length > 60) arr.length = 60;
  try { localStorage.setItem('starmap.recent', JSON.stringify(arr)); } catch (e) {}
}
function recentRows(items){
  var html = '';
  for (var i = 0; i < items.length; i++){
    var it = items[i];
    var dead = !it.nodeId || !NODES[it.nodeId];
    var cl = dead ? null : CLUSTERS[NODES[it.nodeId].cluster];
    html += '<button class="recentrow' + (dead ? ' dead' : '') + '"' + (dead ? ' disabled' : ' data-rnode="' + it.nodeId + '"') + '>';
    html += '<span class="rd" style="' + (cl ? 'background:hsl(' + cl.hue + ',70%,66%)' : 'background:#c3c8d4') + '"></span>';
    html += '<span class="rn">' + escHtml(it.label || it.concept || '（没有名字）') + '</span>';
    if (it.ok === 0 || it.ok === false) html += '<span class="rk bad">没过自检</span>';
    html += '<span class="rm">' + (cl ? escHtml(shortLabel(cl.name, 10)) + ' · ' : '') + agoText(it.at) + '</span>';
    html += '</button>';
  }
  return html;
}
function openRecent(){
  var m = document.getElementById('recentModal');
  var box = document.getElementById('recentList');
  if (!m || !box) return;
  m.classList.add('on');
  box.innerHTML = '<p class="recentempty">正在取…</p>';
  var painted = false;
  function paint(items, note){
    if (painted) return;
    painted = true;
    items = items || [];
    var alive = [];
    for (var i = 0; i < items.length; i++){ if (items[i].nodeId && NODES[items[i].nodeId]) alive.push(items[i]); }
    items = alive;
    if (!items.length){
      box.innerHTML = '<p class="recentempty">还没有记录。' +
        (DIRECT ? '直连模式下只记录这台浏览器里的，点开一个节点试试。' : '点开任何一个节点，这里就会记下一条。') + '</p>';
      return;
    }
    box.innerHTML = recentRows(items);
    var sub = document.getElementById('recentSub');
    if (sub) sub.textContent = note + '这张星图不是一次想出来的 —— 它是这些次点开累积出来的。';
    box.querySelectorAll('[data-rnode]').forEach(function(b){
      b.addEventListener('click', function(){
        var id = this.dataset.rnode;
        m.classList.remove('on');
        openNode(id);
        focusNode(id, Math.max(V.k, 0.95));
        pulse(id);
      });
    });
  }
  if (DIRECT){ var lr0 = localRecent(); paint(lr0, '这台浏览器里记着 ' + lr0.length + ' 条。'); return; }
  var ctl = (typeof AbortController === 'function') ? new AbortController() : null;
  var guard = setTimeout(function(){
    if (painted) return;
    if (ctl) ctl.abort();
    var lr1 = localRecent();
    paint(lr1, lr1.length ? '服务器 8 秒没回话，这是浏览器里的记录。' : '服务器 8 秒没回话。');
    var sub = document.getElementById('recentSub');
    if (sub) sub.textContent = '服务器没回话（/api/recent）。先看看是不是服务端没起来，或者页面还开着旧版本。';
  }, 8000);
  fetch('/api/recent?limit=40', ctl ? { signal: ctl.signal } : {})
    .then(function(r){
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    })
    .then(function(j){
      clearTimeout(guard);
      if (!j || !j.db) throw new Error('没有连上数据库');
      paint(j.items || [], '本机记录了最近 ' + (j.items || []).length + ' 条。');
    })
    .catch(function(e){
      clearTimeout(guard);
      if (painted) return;
      var lr = localRecent();
      paint(lr, lr.length ? ('服务端没连上（' + (e && e.message || '未知错误') + '），这是浏览器里的记录。') : '');
      if (!lr.length){
        box.innerHTML = '<p class="recentempty">取不到记录：' + escHtml(String((e && e.message) || '未知错误')) +
          '。' + (DIRECT ? '直连模式下只记录这台浏览器里的。' : '检查一下 server.js 是不是还在跑。') + '</p>';
        painted = true;
      }
    });
}

