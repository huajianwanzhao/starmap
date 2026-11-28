/* 06-cards.js
   闪卡：从讲义派生，零 API 成本
   把已经拿到的讲义切成「正面问题 / 背面答案」用于自测，顺带管面板顶部的 tab 和计数。
   卡是从讲义里抠出来的，不会再请求一次模型。
*/

/* ============ 闪卡：从讲义派生，零 API 成本 ============ */
var panelTab = 'lecture', fcList = [], fcIdx = 0;
function cardsFor(n){
  var L = LECTURES[n.id];
  if (!L){ var cl = CLUSTERS[n.cluster]; L = contentOf(n.label, cl ? cl.name : ''); }
  if (!L) return [];
  var out = [], name = n.label;
  var one = L.insight || L.s;
  if (one) out.push({ tag: '一句话', q: '一句话讲清「' + name + '」', a: one });
  var wrong = [];
  if (L.common) wrong.push(L.common);
  if (L.misconceptions && L.misconceptions.length) wrong = wrong.concat(L.misconceptions);
  if (wrong.length) out.push({ tag: '易错', q: '大多数人在这里是怎么想错的？', a: wrong.join('　') });
  if (L.bounds) out.push({ tag: '边界', q: '「' + name + '」在什么时候不成立？', a: L.bounds });
  if (L.formula && L.formula.tex) out.push({ tag: '公式', q: '写出「' + name + '」的公式，并说清每个符号', a: null, formula: L.formula });
  if (L.scene) out.push({ tag: '画面', q: '给一个不出现任何专业名词的具体画面', a: L.scene });
  return out;
}
function updateTabCount(k){
  var b = document.querySelector('#ptabs button[data-tab="cards"]');
  if (b) b.textContent = k ? ('闪卡 ' + k) : '闪卡';
}
function paintCard(){
  var c = fcList[fcIdx];
  if (!c) return;
  var card = document.getElementById('fcCard');
  if (!card) return;
  card.classList.remove('flipped');
  document.getElementById('fcTag').textContent = c.tag;
  document.getElementById('fcQ').textContent = c.q;
  var A = document.getElementById('fcA');
  A.innerHTML = '';
  if (c.formula){
    var tex = document.createElement('div');
    tex.className = 'tex';
    tex.setAttribute('data-tex', c.formula.tex);
    tex.textContent = c.formula.tex;
    A.appendChild(tex);
    if (c.formula.read){ var r = document.createElement('div'); r.className = 'fc-read'; r.textContent = '读作：' + c.formula.read; A.appendChild(r); }
    if (c.formula.symbols){
      for (var i=0;i<c.formula.symbols.length;i++){
        var s = document.createElement('div'); s.className = 'fc-sym';
        var b = document.createElement('b'); b.textContent = c.formula.symbols[i][0];
        s.appendChild(b); s.appendChild(document.createTextNode(' ' + c.formula.symbols[i][1]));
        A.appendChild(s);
      }
    }
    renderMath(A);
  } else {
    A.textContent = c.a || '';
  }
  document.getElementById('fcPos').textContent = (fcIdx + 1) + ' / ' + fcList.length;
}
function showCards(){
  var n = NODES[currentId];
  if (!n) return;
  fcList = cardsFor(n);
  fcIdx = 0;
  updateTabCount(fcList.length);
  if (!fcList.length){
    pbody.innerHTML = '<p class="lanenote">这张卡还没有内容 —— 等讲义生成完，再点「闪卡」。</p>';
    return;
  }
  pbody.innerHTML =
    '<div class="fc"><div class="fc-card" id="fcCard"><div class="fc-inner">' +
      '<div class="fc-face fc-front"><div class="fc-tag" id="fcTag"></div><div class="fc-text" id="fcQ"></div><div class="fc-hint">点击卡片翻面 · 空格键</div></div>' +
      '<div class="fc-face fc-back"><div class="fc-tag">答案</div><div class="fc-text" id="fcA"></div></div>' +
    '</div></div>' +
    '<div class="fc-bar"><button id="fcPrev">←</button><span id="fcPos"></span><button id="fcNext">→</button></div></div>';
  pbody.scrollTop = 0;
  paintCard();
  document.getElementById('fcCard').addEventListener('click', flipCard);
  document.getElementById('fcPrev').addEventListener('click', function(e){ e.stopPropagation(); moveCard(-1); });
  document.getElementById('fcNext').addEventListener('click', function(e){ e.stopPropagation(); moveCard(1); });
}
function flipCard(){
  var c = document.getElementById('fcCard');
  if (c) c.classList.toggle('flipped');
}
function moveCard(d){
  if (!fcList.length) return;
  fcIdx = (fcIdx + d + fcList.length) % fcList.length;
  paintCard();
}
function setTab(t){
  panelTab = t;
  var bs = document.querySelectorAll('#ptabs button');
  for (var i=0;i<bs.length;i++) bs[i].classList.toggle('on', bs[i].dataset.tab === t);
  if (t === 'cards') showCards();
  else if (currentId) openNode(currentId, false);
}
document.addEventListener('keydown', function(e){
  if (panelTab !== 'cards' || !panel || !panel.classList.contains('open')) return;
  var ae = document.activeElement;
  if (ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA')) return;
  if (e.key === 'ArrowLeft') moveCard(-1);
  else if (e.key === 'ArrowRight') moveCard(1);
  else if (e.key === ' ' || e.key === 'Spacebar'){ e.preventDefault(); flipCard(); }
});

