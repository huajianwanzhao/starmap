/* 08-links.js
   双链：让模型说清「这两个节点是什么关系」
   打开一条手动航线时，把两个概念名发给模型，换回一句关系描述，缓存在边的 rel 上；
   卡片里那个「重说」按钮绑的就是它。直连模式复用同一份提示词（LINK_RULES_CLIENT）。
*/

/* ---------- 双链：让 AI 说清两个节点之间是什么关系 ----------
   只回两行 ##TITLE / ##REL。和 server.js 的 LINK_RULES 逐字一致，
   否则经服务端和双击打开会给两种结果。 */
var LINK_RULES_CLIENT = [
  '你在帮用户把一个知识星图上的两个节点连起来。用户认为它们有关系，你要用一句话说清是什么关系，并给它一个短名字。',
  '',
  '【输出格式：只有两行，不要任何其他文字，不要 markdown，不要代码块】',
  '##TITLE <不超过 12 个字，能当这条连线标签用的短名，例如「同一个硬币的两面」>',
  '##REL <一句话，不超过 40 字，说清 A 和 B 是什么关系>',
  '',
  '【硬性规则】',
  '1. 关系必须是具体的：谁是谁的前提、谁是谁的特例、同一件事的两个层面、一个用来解释另一个……',
  '2. 不许写「它们有关联」「互相影响」这类放在任何两个东西上都成立的空话。',
  '3. 如果这两者其实没有真正的关系，就在 ##REL 里直说「严格说这两者没有直接关系」，不要硬编。',
  '4. 不要分别复述 A 是什么、B 是什么 —— 只讲它们之间。'
].join('\n');

function parseLinkText(t){
  var o = { title: '', rel: '' };
  var ls = String(t || '').split('\n');
  for (var i = 0; i < ls.length; i++){
    var s = ls[i].trim();
    if (s.indexOf('##TITLE') === 0) o.title = s.slice(7).trim();
    else if (s.indexOf('##REL') === 0) o.rel = s.slice(5).trim();
  }
  return o;
}

function askLaneRel(key){
  var q = String(key).split('|'), a = q[0], b = q[1];
  var na = NODES[a], nb = NODES[b];
  if (!na || !nb) return;
  var box = pbody.querySelector('[data-lrel="' + key + '"]');
  if (!box) return;
  if (!laneEdge(a, b)) addManualLane(a, b);
  var line = laneEdge(a, b);
  var acc = '';

  function paint(txt, busy){
    var o = parseLinkText(txt);
    var el = box.querySelector('.lrp');
    if (!el){ el = document.createElement('p'); el.className = 'lrp'; box.appendChild(el); }
    if (o.rel){
      el.classList.remove('lrbusy');
      el.innerHTML = (o.title ? '<span class="lrtitle">' + escHtml(o.title) + '</span>' : '') + escHtml(o.rel);
    } else if (busy){
      el.classList.add('lrbusy');
      el.textContent = o.title ? ('「' + o.title + '」…') : '正在想这两个之间是什么关系…';
    }
  }
  function feed(chunk){ acc += chunk; paint(acc, true); }

  function done(txt){
    var o = parseLinkText(txt);
    if (!o.rel){
      paint(acc, false);
      var el = box.querySelector('.lrp');
      if (el){ el.classList.add('lrbusy'); el.textContent = '这一句没接上，再点一次试试。'; }
      return;
    }
    line.rel = o.rel;
    line.rt = o.title || '';
    if (line.el) line.el.classList.add('labeled');
    paint(txt, false);
    var lrs = box.querySelector('.lrs');
    if (lrs){ lrs.innerHTML = '<button data-lrel-go="' + key + '">让它再说一句</button> · <button class="lrnew" data-lrel-cut="' + key + '">断掉这条线</button>'; }
    bindLrelBox(box, key);
    scheduleSave();
    showToast('这条线有名字了：' + shortLabel(o.title || o.rel, 18));
  }
  function fail(msg){
    var el = box.querySelector('.lrp');
    if (el){ el.classList.add('lrbusy'); el.textContent = '生成失败：' + msg; }
  }

  paint('', true);

  if (DIRECT){
    var cfg = cfgStore(), key0 = cfg.apiKey || '';
    if (!key0){ fail('还没有配置 API Key'); if (typeof cfgOpen === 'function') cfgOpen(); return; }
    fetch(stripSlash(cfg.baseUrl || 'https://api.deepseek.com/v1') + '/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + key0 },
      body: JSON.stringify({
        model: cfg.model || 'deepseek-chat',
        messages: [{ role: 'system', content: LINK_RULES_CLIENT },
                   { role: 'user', content: '节点 A：' + na.label + '\n节点 B：' + nb.label + '\n\n这两者之间是什么关系？' }],
        stream: true, temperature: 0.5
      })
    }).then(function(res){
      if (!res.ok) return res.text().then(function(t){ throw new Error('HTTP ' + res.status + ' · ' + t.slice(0, 120)); });
      var rd = res.body.getReader(), dec = new TextDecoder(), sse = '';
      function pump(){
        return rd.read().then(function(r){
          if (r.done){ done(acc); return; }
          sse += dec.decode(r.value, { stream: true });
          var i, out = '';
          while ((i = sse.indexOf('\n')) >= 0){
            var ln = sse.slice(0, i).trim(); sse = sse.slice(i + 1);
            if (ln.slice(0, 5) !== 'data:') continue;
            var dd = ln.slice(5).trim();
            if (dd === '[DONE]') continue;
            try { var j = JSON.parse(dd); var c = j.choices && j.choices[0] && j.choices[0].delta && j.choices[0].delta.content; if (c) out += c; } catch (e) {}
          }
          if (out) feed(out);
          return pump();
        });
      }
      return pump();
    }).catch(function(e){ fail(e && e.message ? e.message : String(e)); });
    return;
  }

  var ctl = (typeof AbortController === 'function') ? new AbortController() : null;
  var guard = setTimeout(function(){
    if (ctl) ctl.abort();
    fail('等了 45 秒还没回话（/api/link）。看看 server.js 是不是还在跑。');
  }, 45000);
  fetch('/api/link', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ a: na.label, b: nb.label, nodeId: a, topic: (CLUSTERS[na.cluster] || {}).name || '' }),
    signal: ctl ? ctl.signal : undefined
  }).then(function(res){
    if (!res.ok){
      return res.text().then(function(t){ throw new Error('HTTP ' + res.status + ' · ' + String(t).slice(0, 120)); });
    }
    if (!res.body) throw new Error('浏览器拿不到流式响应');
    var rd = res.body.getReader(), dec = new TextDecoder();
    function pump(){
      return rd.read().then(function(r){
        if (r.done){ clearTimeout(guard); done(acc); return; }
        feed(dec.decode(r.value, { stream: true }));
        return pump();
      });
    }
    return pump();
  }).catch(function(e){
    clearTimeout(guard);
    if (e && e.name === 'AbortError') return;
    if (window.console && console.error) console.error('[link]', e);
    fail(e && e.message ? e.message : String(e));
  });
}

/* 卡片里的小按钮绑定（openNode 里统一绑一次，重说之后就地重绑这一次） */
function bindLrelBox(box, key){
  var go = box.querySelector('[data-lrel-go]');
  if (go) go.onclick = function(){ askLaneRel(this.dataset.lrelGo); };
  var cut = box.querySelector('[data-lrel-cut]');
  if (cut) cut.onclick = function(){
    var q2 = this.dataset.lrelCut.split('|');
    removeManualLane(q2[0], q2[1]);
    scheduleSave(); openNode(q2[0], false); showToast('这条线断掉了');
  };
}

