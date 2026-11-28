#!/usr/bin/env node
/* 单文件版打包器：index.html + app/css/*.css + app/js/*.js  →  星图.html
   ---------------------------------------------------------------
   为什么还要单文件版：它可以双击打开、可以整份发给别人、也是 build-live.js 的输入。
   但它是**产物**，不要手改 —— 改 app/ 下的文件，然后跑：

       node build-single.js          # 只拼 星图.html
       node build-single.js --all    # 顺带跑 build-live.js（03-live.html + live/）

   拼接规则只有两条：
     1) 连续的 <link rel="stylesheet" href="app/css/…"> 行 → 一个 <style> 块，顺序照抄；
     2) 连续的 <script src="app/js/…"></script> 行 → 两段 <script>：
        00-diagnostic.js 独自一段（它要在最前面接错误），其余全部并成第二段。
        之所以是两段，是因为 build-live.js 按「恰好两段内联脚本」校验。

   每个源文件开头那段注释只是拆分版的目录说明，拼接时会被去掉 ——
   所以拼出来的 星图.html 和拆分前逐行一致，git 里只多一行「自动生成」标记。
*/
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = __dirname;
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8').replace(/\r\n/g, '\n');
const fail = (msg) => { console.error('× ' + msg); process.exit(1); };

/* 去掉文件开头那一段注释（含紧随其后的一个空行） */
const stripHeader = (src) => src.replace(/^\uFEFF?\/\*[\s\S]*?\*\/[ \t]*\r?\n(?:\r?\n)?/, '');

/* ---------- 1) 读 index.html，把两类标签换成内联块 ---------- */
let html = read('index.html');

const CSS_TAG = /^[ \t]*<link rel="stylesheet" href="(app\/css\/[^"]+)" \/>[ \t]*$/gm;
const JS_TAG = /^[ \t]*<script src="(app\/js\/[^"]+)"><\/script>[ \t]*$/gm;

function spliceRun(src, re, makeBlock, what) {
  const m = [...src.matchAll(re)];
  if (!m.length) fail('index.html 里找不到任何 ' + what + ' 标签');
  const first = m[0], last = m[m.length - 1];
  const start = first.index;
  const end = last.index + last[0].length;
  const names = m.map((x) => x[1]);
  return src.slice(0, start) + makeBlock(names) + src.slice(end);
}

html = spliceRun(html, CSS_TAG, (names) => {
  const css = names.map((n) => stripHeader(read(n))).join('');
  return '<style>\n' + css + '</style>';
}, 'app/css');

html = spliceRun(html, JS_TAG, (names) => {
  if (names.length < 2) fail('app/js 至少要有两段（诊断浮层 + 主程序）');
  const head = stripHeader(read(names[0]));
  const rest = names.slice(1).map((n) => stripHeader(read(n))).join('');
  return '<script>\n' + head + '</script>\n<script>\n' + rest + '</script>';
}, 'app/js');

/* 生成标记：放在 <style> 前面，肉眼可见这一份是拼出来的 */
html = html.replace(
  '<style>',
  '<!-- 自动生成：node build-single.js（源：index.html + app/**）—— 不要直接改这个文件 -->\n<style>'
);

/* 原文件末尾没有换行，这里保持一致，重打包的 diff 里就只剩上面那一行 */
fs.writeFileSync(path.join(ROOT, '星图.html'), html.replace(/\n$/, ''), 'utf8');

/* ---------- 2) 自检：标签引用的文件必须都在，也别有文件漏引用 ---------- */
const cssOnDisk = fs.readdirSync(path.join(ROOT, 'app/css')).filter((f) => f.endsWith('.css')).sort();
const jsOnDisk = fs.readdirSync(path.join(ROOT, 'app/js')).filter((f) => f.endsWith('.js')).sort();
const indexSrc = read('index.html');
const cssUsed = [...indexSrc.matchAll(CSS_TAG)].map((x) => path.basename(x[1]));
const jsUsed = [...indexSrc.matchAll(JS_TAG)].map((x) => path.basename(x[1]));

const gone = cssUsed.concat(jsUsed).filter((f) => !cssOnDisk.includes(f) && !jsOnDisk.includes(f));
if (gone.length) fail('index.html 引用了不存在的文件：' + gone.join(', '));
const miss = cssOnDisk.filter((f) => !cssUsed.includes(f)).concat(jsOnDisk.filter((f) => !jsUsed.includes(f)));
if (miss.length) console.warn('! app/ 里有文件没被 index.html 引用（不会被拼进去）：' + miss.join(', '));

console.log('✓ 已生成 星图.html（' + html.split('\n').length + ' 行 · '
  + (Buffer.byteLength(html) / 1024).toFixed(0) + 'KB · '
  + cssUsed.length + ' 份样式 + ' + jsUsed.length + ' 份脚本内联）');

/* ---------- 3) --all：接着生成两个在线版 ---------- */
if (process.argv.includes('--all')) {
  console.log('— 接着跑 build-live.js');
  try {
    execFileSync(process.execPath, [path.join(ROOT, 'build-live.js')], { cwd: ROOT, stdio: 'inherit' });
  } catch (e) {
    fail('build-live.js 失败（多半是 星图.html 里那 4 处待替换的文案被改了）');
  }
}
