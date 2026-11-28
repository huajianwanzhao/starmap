/* 00-diagnostic.js
   诊断浮层（最先执行）
   挂 window.onerror / unhandledrejection，把错误写进右下角那个小窗；顺带探一下
   localStorage、2.6 秒后检查首屏有没有正常切换、动态加载 KaTeX。
   它必须排在最前面 —— 后面任何一个文件初始化时抛错，都要被它接住。
*/

(function(){
  var d = document.getElementById('diag');
  var buf = [];
  function paint(){ d.textContent = buf.join('\n'); }
  window.__diag = function(s){ buf.push(String(s)); paint(); };
  window.addEventListener('error', function(e){ window.__diag('❌ ' + e.message + ' @' + e.lineno + ':' + e.colno); });
  window.addEventListener('unhandledrejection', function(e){
    var r = e.reason; window.__diag('❌ ' + ((r && r.message) || r));
  });
  window.__diag('协议 ' + location.protocol + (location.protocol === 'file:' ? '（双击打开）' : ''));
  try { localStorage.setItem('__t', '1'); localStorage.removeItem('__t'); window.__diag('localStorage 可用 ✓'); }
  catch (e) { window.__diag('❌ localStorage 不可用：' + e.message); }
  setTimeout(function(){
    var lo = document.getElementById('landing'), un = document.getElementById('universe');
    window.__diag('landing.gone=' + (!!lo && lo.classList.contains('gone')) +
                  ' · universe.on=' + (!!un && un.classList.contains('on')) +
                  ' · star=' + document.querySelectorAll('.star').length);
    if (lo && lo.classList.contains('gone') && !(un && un.classList.contains('on'))){
      lo.classList.remove('gone');
      window.__diag('⚠ 状态异常，已强制退回首页');
    }
  }, 2600);
  /* KaTeX 动态加载：3 秒内没回来就放弃，公式用纯文本 */
  var ks = document.createElement('script');
  ks.src = 'https://cdn.jsdelivr.net/npm/katex@0.16.9/dist/katex.min.js';
  ks.async = true;
  ks.onload = function(){ window.__diag('KaTeX 就绪（公式可排版）'); };
  ks.onerror = function(){ window.__diag('⚠ KaTeX 加载失败（没网/CDN 不通）→ 公式用纯文本'); };
  document.head.appendChild(ks);
  d.addEventListener('click', function(){ d.style.display = 'none'; });
})();
