/* 12-export.js
   出口：把整张星图导出成 .md 文件夹
   零依赖 store-only ZIP（只打包不压缩 —— Windows 资源管理器、macOS 归档、Obsidian 都能直接打开），
   外加 crc32、文件名清洗、每个星团一张 md、一个 index.md、一个 README.md。
*/

/* ============ 出口：把这张星图变成一堆 .md ============
   零依赖 store-only ZIP（不压缩，只打包）。不做压缩是因为没有内置的同步 deflate，
   而几百 KB 文本压不压都一样；Windows 资源管理器、macOS 归档工具、Obsidian 都能直接打开。 */
var CRC_TABLE = null;
function crc32(u8){
  if (!CRC_TABLE){
    CRC_TABLE = new Uint32Array(256);
    for (var i = 0; i < 256; i++){
      var c = i;
      for (var k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      CRC_TABLE[i] = c >>> 0;
    }
  }
  var crc = 0 ^ (-1);
  for (var j = 0; j < u8.length; j++) crc = (crc >>> 8) ^ CRC_TABLE[(crc ^ u8[j]) & 0xFF];
  return (crc ^ (-1)) >>> 0;
}
function zipBuild(files){
  var enc = new TextEncoder(), parts = [], central = [], off = 0, i;
  for (i = 0; i < files.length; i++){
    var f = files[i];
    var data = (f.data instanceof Uint8Array) ? f.data : enc.encode(String(f.data));
    var nb = enc.encode(f.name), crc = crc32(data);
    var lh = new Uint8Array(30 + nb.length), dv = new DataView(lh.buffer);
    dv.setUint32(0, 0x04034b50, true); dv.setUint16(4, 20, true); dv.setUint16(6, 0x0800, true);
    dv.setUint16(8, 0, true); dv.setUint16(10, 0, true); dv.setUint16(12, 0x21, true);
    dv.setUint32(14, crc, true); dv.setUint32(18, data.length, true); dv.setUint32(22, data.length, true);
    dv.setUint16(26, nb.length, true); dv.setUint16(28, 0, true);
    lh.set(nb, 30);
    parts.push(lh, data);
    var cd = new Uint8Array(46 + nb.length), dv2 = new DataView(cd.buffer);
    dv2.setUint32(0, 0x02014b50, true); dv2.setUint16(4, 20, true); dv2.setUint16(6, 20, true);
    dv2.setUint16(8, 0x0800, true); dv2.setUint16(10, 0, true); dv2.setUint16(12, 0, true);
    dv2.setUint16(14, 0x21, true); dv2.setUint32(16, crc, true); dv2.setUint32(20, data.length, true);
    dv2.setUint32(24, data.length, true); dv2.setUint16(28, nb.length, true);
    dv2.setUint32(42, off, true);
    cd.set(nb, 46);
    central.push(cd);
    off += lh.length + data.length;
  }
  var csize = 0;
  for (i = 0; i < central.length; i++) csize += central[i].length;
  var eo = new Uint8Array(22), dv3 = new DataView(eo.buffer);
  dv3.setUint32(0, 0x06054b50, true); dv3.setUint16(8, files.length, true); dv3.setUint16(10, files.length, true);
  dv3.setUint32(12, csize, true); dv3.setUint32(16, off, true);
  var all = parts.concat(central); all.push(eo);
  return new Blob(all, { type: 'application/zip' });
}
function safeName(s){
  var t = String(s || ''), out = '';
  for (var i = 0; i < t.length; i++){
    var ch = t.charAt(i), c = t.charCodeAt(i);
    if (c === 92 || ch === '/' || ch === ':' || ch === '*' || ch === '?' || ch === '<' || ch === '>' || ch === '|' || c === 10 || c === 13 || c === 9) out += ' ';
    else out += ch;
  }
  out = out.split('  ').join(' ');
  while (out.charAt(0) === ' ' || out.charAt(0) === '.') out = out.slice(1);
  while (out.charAt(out.length - 1) === ' ' || out.charAt(out.length - 1) === '.') out = out.slice(0, -1);
  if (!out) out = '未命名';
  if (out.length > 56) out = out.slice(0, 56);
  return out;
}
function yq(s){ return JSON.stringify(String(s == null ? '' : s)); }
function pad2(x){ return x < 10 ? '0' + x : '' + x; }
function stampStr(d){ return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes()); }
function fileStamp(d){ return d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate()) + '-' + pad2(d.getHours()) + pad2(d.getMinutes()); }

function nodeKindLabel(n){
  return n.kind === 'question' ? '问题' : n.kind === 'fact' ? '事实' : n.kind === 'bridge' ? '关系' : '概念';
}
function nodeMd(n){
  var cl = CLUSTERS[n.cluster] || {};
  var L = LECTURES[n.id] || null;
  var o = [], i;
  o.push('---');
  o.push('title: ' + yq(n.label));
  o.push('cluster: ' + yq(cl.name || ''));
  o.push('kind: ' + yq(nodeKindLabel(n)));
  if (n.rel) o.push('rel: ' + yq(n.rel));
  o.push('tags: [星图, ' + (cl.name || '未归类') + ']');
  o.push('exported: ' + yq(stampStr(new Date())));
  o.push('---');
  o.push('');
  o.push('# ' + n.label);
  o.push('');
  if (n.question){ o.push('> ' + n.question); o.push(''); }
  if (n.why){ o.push('*' + n.why + '*'); o.push(''); }

  if (L){
    if (L.fact){ o.push('## 答案是'); o.push(''); o.push('**' + L.fact + '**'); o.push(''); }
    var LU = L.ui || {};
    if (L.moldName && L.moldName !== '默认'){ o.push('*这一份用：' + L.moldName + '*'); o.push(''); }
    if (L.common){ o.push('## ' + uiTitle(LU, 'common', '有些人以为')); o.push(''); o.push(L.common); o.push(''); }
    if (L.insight){ o.push('## ' + uiTitle(LU, 'insight', '其实')); o.push(''); o.push(L.insight); o.push(''); }
    if (L.scene){ o.push('## ' + uiTitle(LU, 'scene', '一个画面')); o.push(''); o.push(L.scene); o.push(''); }
    if (L.list && L.list.length){
      o.push('## ' + uiTitle(LU, 'list', '清单')); o.push('');
      for (i = 0; i < L.list.length; i++){
        var it = L.list[i];
        if (typeof it === 'string') o.push('- ' + it);
        else o.push('- **' + it.item + '**' + (it.why ? ' —— ' + it.why : ''));
      }
      o.push('');
    }
    if (L.mechanism && L.mechanism.length){
      o.push('## ' + uiTitle(LU, 'mech', '它是怎么工作的')); o.push('');
      for (i = 0; i < L.mechanism.length; i++){ o.push(L.mechanism[i]); o.push(''); }
    }
    if (L.formula){
      o.push('## 公式'); o.push('');
      o.push('    ' + (L.formula.tex || L.formula));
      o.push('');
      if (L.formula.symbols && L.formula.symbols.length){
        for (i = 0; i < L.formula.symbols.length; i++) o.push('- **' + L.formula.symbols[i][0] + '** ' + L.formula.symbols[i][1]);
        o.push('');
      }
    }
    if (L.bounds){ o.push('## ' + uiTitle(LU, 'bounds', '它在什么时候失效')); o.push(''); o.push(L.bounds); o.push(''); }
    if (L.misconceptions && L.misconceptions.length){
      o.push('## ' + uiTitle(LU, 'mis', '常见误解')); o.push('');
      for (i = 0; i < L.misconceptions.length; i++) o.push('- ' + L.misconceptions[i]);
      o.push('');
    }
    if (L.p && L.p.length){
      for (i = 0; i < L.p.length; i++){ o.push(L.p[i]); o.push(''); }
    }
  } else {
    o.push('*这个节点还没点开过，所以还没有讲义。打开它就能生成。*');
    o.push('');
  }

  var par = n.parentId ? NODES[n.parentId] : null;
  if (par){
    o.push('## 来路'); o.push('');
    o.push('- [[' + par.label + ']]' + (n.rel ? '（' + n.rel + '）' : ''));
    o.push('');
  }
  if (n.children && n.children.length){
    o.push('## 从它继续往下'); o.push('');
    for (i = 0; i < n.children.length; i++){
      var ch = NODES[n.children[i]];
      if (!ch) continue;
      o.push('- [[' + ch.label + ']]' + (ch.question ? ' —— ' + ch.question : ''));
    }
    o.push('');
  }
  if (n.manualIds && n.manualIds.length){
    o.push('## 你亲手连上的'); o.push('');
    for (i = 0; i < n.manualIds.length; i++){
      var mo = NODES[n.manualIds[i]];
      if (!mo) continue;
      var le = laneEdge(n.id, mo.id) || {};
      o.push('- [[' + mo.label + ']]' + (le.rel ? ' —— ' + (le.rt ? '**' + le.rt + '**：' : '') + le.rel : ''));
    }
    o.push('');
  }
  var cseen = {};
  if (n.crossIds && n.crossIds.length){
    var cx = [];
    for (i = 0; i < n.crossIds.length; i++){
      var co = NODES[n.crossIds[i]];
      if (!co || cseen[co.cluster]) continue;
      cseen[co.cluster] = 1; cx.push(co);
    }
    if (cx.length){
      o.push('## 同一个概念，也出现在'); o.push('');
      for (i = 0; i < cx.length; i++) o.push('- [[' + cx[i].label + ']]');
      o.push('');
    }
  }
  return o.join('\n');
}
function readmeMd(clusters, d){
  var totalN = 0, i;
  for (var k in NODES) totalN++;
  var o = [];
  o.push('# 星图导出 · ' + stampStr(d));
  o.push('');
  o.push('这是从「星图」里导出的一份纯文本副本：每张星图一个文件夹，每个节点一个 .md，');
  o.push('节点之间的关系用 Obsidian 的双链语法写好了 —— 直接用 Obsidian 打开这个文件夹（Open folder as vault）就能看。');
  o.push('');
  o.push('- 星团：' + clusters.length);
  o.push('- 节点：' + totalN);
  o.push('- 连线：' + EDGES.length);
  o.push('');
  o.push('## 它是什么，不是什么');
  o.push('');
  o.push('星图记录的不是「我整理好的知识」，而是「我一路问下来的顺序」。');
  o.push('所以这些笔记是毛坯：讲义由模型生成，可能有错，没有经过人工校对。');
  o.push('把它当草稿本，不要当参考资料。');
  o.push('');
  o.push('## 目录');
  o.push('');
  for (i = 0; i < clusters.length; i++){
    o.push('- ' + clusters[i]._dir + '/  （' + clusters[i].nodeIds.length + ' 节点，见 索引.md）');
  }
  o.push('');
  o.push('同一层还有 星图.json：完整的结构与坐标，想再导回来或做别的处理时用它。');
  o.push('');
  return o.join('\n');
}
function indexMd(cl, nodes){
  var o = [], i;
  o.push('# ' + cl.name);
  o.push('');
  o.push('*这个星团里的 ' + nodes.length + ' 个节点。*');
  o.push('');
  for (i = 0; i < nodes.length; i++){
    var n = nodes[i];
    o.push('- [[' + n.label + ']]' + (n.question ? ' —— ' + n.question : ''));
  }
  o.push('');
  return o.join('\n');
}
function downloadBlob(blob, name){
  var url = URL.createObjectURL(blob);
  var a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(function(){ document.body.removeChild(a); URL.revokeObjectURL(url); }, 1200);
}
function exportMarkdown(){
  var now = new Date(), files = [], i, cid, k;
  var clusters = [];
  for (cid in CLUSTERS) clusters.push(CLUSTERS[cid]);
  if (!clusters.length){ showToast('这张图上还没有东西可导出'); return; }
  clusters.sort(function(a, b){ return String(a.name || '').localeCompare(String(b.name || '')); });

  var dirUsed = {};
  for (i = 0; i < clusters.length; i++){
    var cl = clusters[i];
    var dn = safeName(cl.name || '未命名星团');
    if (dirUsed[dn]){ dirUsed[dn]++; dn = dn + ' ' + dirUsed[dn]; } else dirUsed[dn] = 1;
    cl._dir = dn;
    cl._nodes = [];
    for (k = 0; k < cl.nodeIds.length; k++){
      var nd = NODES[cl.nodeIds[k]];
      if (nd) cl._nodes.push(nd);
    }
  }

  files.push({ name: '星图导出/README.md', data: readmeMd(clusters, now) });

  for (i = 0; i < clusters.length; i++){
    var c2 = clusters[i];
    var fileUsed = {};
    for (var j = 0; j < c2._nodes.length; j++){
      var nn = c2._nodes[j];
      var fn = safeName(nn.label);
      if (fileUsed[fn]){ fileUsed[fn]++; fn = fn + ' ' + fileUsed[fn]; } else fileUsed[fn] = 1;
      files.push({ name: '星图导出/' + c2._dir + '/' + fn + '.md', data: nodeMd(nn) });
    }
    files.push({ name: '星图导出/' + c2._dir + '/索引.md', data: indexMd(c2, c2._nodes) });
  }
  files.push({ name: '星图导出/星图.json', data: JSON.stringify(buildPayload(), null, 1) });

  try {
    downloadBlob(zipBuild(files), '星图导出-' + fileStamp(now) + '.zip');
    showToast('导出了 ' + files.length + ' 个文件 · 用 Obsidian 打开这个文件夹就能看');
  } catch (e) {
    showToast('导出失败：' + (e && e.message ? e.message : e));
  }
}

