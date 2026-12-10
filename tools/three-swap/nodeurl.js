// 从 `libtv node <key>` 的 JSON 里只取这个节点自己的成品 URL（data.url），没有就输出空
let s = '';
process.stdin.on('data', (d) => (s += d)).on('end', () => {
  try { const u = JSON.parse(s).data.url; console.log(Array.isArray(u) ? (u[0] || '') : (u || '')); } catch { console.log(''); }
});
