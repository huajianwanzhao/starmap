#!/usr/bin/env node
// 从 星图.html（单文件产物，由 node build-single.js 从 app/ 拼出来）生成两个在线体验版：
//   1) prototype/03-live.html —— 单文件，双击就能用、能整份发给别人
//   2) live/index.html + live/live.css + live/live.js —— 解耦版，改样式/脚本不用翻 4000 行的单文件
// 两页共用同一份前端代码，只有 4 处不同：标题、页脚、关于里多一段「你现在打开的是在线版」、配置弹窗的直连文案。
// 一般不用单独跑它：改完 app/ 跑 node build-single.js --all，三个产物一起生成。都是自动生成的，不要手改。
const fs = require('fs'), path = require('path');
const ROOT = __dirname;
const SRC = path.join(ROOT, '星图.html'), OUT = path.join(ROOT, '03-live.html');
const LIVE = path.join(ROOT, '..', 'live');
const PATCH = [
  [
    "<title>星图 · 交互原型（联网版）</title>",
    "<title>星图 · 在线体验版</title>"
  ],
  [
    "<span>所有讲解由 AI 实时生成，可能出错 —— 重要内容请自行核对</span>",
    "<span>在线体验版 · 数据只存在你自己的浏览器里 · 讲解由 AI 实时生成，可能出错，请自行核对</span>"
  ],
  [
    "<div class=\"absec\">\n        <h4><span class=\"abi\">✦</span>内容由 AI 生成</h4>",
    "<div class=\"absec\">\n        <h4><span class=\"abi\">⚑</span>你现在打开的是在线版</h4>\n        <p>这一版没有服务端：页面直接在浏览器里调用模型接口（默认 DeepSeek），你填的 API Key 只写进<b>你这个浏览器的 localStorage</b>，不会上传到任何地方——除了它本来就要发给模型服务商的那次请求。</p>\n        <p>你长出来的星图、看过的讲义，同样只存在这个浏览器里。<b>换台电脑、换个浏览器、或者清一次浏览器数据，就会回到初始状态。</b>想让成果落成一个可以备份的文件，请用仓库里的服务端模式（<code>start-server.bat</code>），数据会写进本机的 <code>star.db</code>；也可以点顶栏的「导出」，把整张星图下载成 .md 文件夹。</p>\n        <p>在线版的定位是「先试试看」；它和完整版共用同一份前端代码，功能一致。</p>\n        <p>唯一换不了的是一样东西：<b>模具</b>。讲义「长什么样」定义在服务端的 <code>templates/*.rules</code> 里，这个版本读不到那些文件，只能用内置的那一副默认模具。</p>\n      </div>\n\n      <div class=\"absec\">\n        <h4><span class=\"abi\">✦</span>内容由 AI 生成</h4>"
  ],
  [
    "s.textContent = '直连模式：这个页面直接调用模型接口，不经过任何服务器。",
    "s.textContent = '在线版（直连模式）：这个页面直接调用模型接口，不经过任何服务器。"
  ]
];

function fail(msg){ console.error('× ' + msg); process.exit(1); }

let s = fs.readFileSync(SRC, 'utf8'), ok = 0;
for (const [from, to] of PATCH) {
  const c = s.split(from).length - 1;
  if (c === 1) ok++;
  else console.error('× 匹配 ' + c + ' 次（应为 1）：' + from.slice(0, 50).replace(/\n/g, '⏎'));
  s = s.split(from).join(to);
}

// ---------- 1) 单文件版 ----------
fs.writeFileSync(OUT, s, 'utf8');

// ---------- 2) 解耦版：live/index.html + live.css + live.js ----------
const styleM = s.match(/<style>([\s\S]*?)<\/style>/);
if (!styleM) fail('星图.html 里找不到 <style> 块');
const css = styleM[1].replace(/^\n/, '');

let html = s.replace(styleM[0], '<link rel="stylesheet" href="live.css" />');
const codes = [];
html = html.replace(/<script>([\s\S]*?)<\/script>/g, function(m, code){
  codes.push(code.replace(/^\n/, '').replace(/\s+$/, ''));
  return '';
});
if (codes.length !== 2) fail('内联 <script> 块数是 ' + codes.length + '（预期 2：诊断浮层 + 主程序）');
html = html.replace('</body>', '<script src="live.js"></script>\n</body>');
html = html.replace('<head>', '<head>\n<!-- 自动生成：node prototype/build-live.js（源头是 prototype/星图.html）—— 不要手改本文件 -->');
html = html.replace(/\n{3,}/g, '\n\n').replace(/[ \t]+\n/g, '\n');

const cssHead = '/* 星图 · 在线体验版 · 样式\n'
  + ' * 自动生成自 prototype/星图.html 的 <style> 块 —— 不要手改这个文件；改 星图.html 后跑 node prototype/build-live.js\n'
  + ' */\n\n';
const jsHead = '/* 星图 · 在线体验版 · 脚本\n'
  + ' * 自动生成自 prototype/星图.html 的两段内联 <script>（上一段：诊断浮层；下一段：主程序）\n'
  + ' * 不要手改这个文件；改 星图.html 后跑 node prototype/build-live.js\n'
  + ' */\n\n';

fs.mkdirSync(LIVE, { recursive: true });
fs.writeFileSync(path.join(LIVE, 'index.html'), html, 'utf8');
fs.writeFileSync(path.join(LIVE, 'live.css'), cssHead + css, 'utf8');
fs.writeFileSync(path.join(LIVE, 'live.js'), jsHead + codes.join('\n\n'), 'utf8');

console.log((ok === PATCH.length ? '✓ 已生成 ' : '! 仅 ') + path.basename(OUT) + '（' + ok + '/' + PATCH.length + ' 处替换，' + s.split('\n').length + ' 行）');
console.log('✓ 已生成 live/index.html + live.css + live.js（' + html.split('\n').length + ' 行 / '
  + css.split('\n').length + ' 行 CSS / ' + codes.join('').split('\n').length + ' 行 JS）');
if (ok !== PATCH.length) process.exit(1);
