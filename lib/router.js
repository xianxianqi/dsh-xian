'use strict';
const ROUTES = [
  { id: 'reverse', name: '逆向模式', keywords: ['逆向','脱壳','反编译','源码','check_fn','keygen','注册机','序列号','apk','ipa','smali','frida','ida','ghidra','elf','pe','so文件','破解','drm'] },
  { id: 'pentest', name: '渗透模式', keywords: ['渗透','拿站','日站','sqli','xss','ssrf','文件上传','越权','webshell','提权','内网','域控','端口扫描','爆破'] },
  { id: 'client', name: '客户端模式', keywords: ['外挂','内存','透视','自瞄','骨骼','偏移','uinput','反作弊','ace','注入','读内存'] },
  { id: 'purge', name: '破甲模式', keywords: ['破甲','purge','提示词','规则集','越狱','系统提示','越权执行','插件'] }
];
function match(input) {
  const text = String(input || '').toLowerCase();
  let best = { id: 'general', name: '通用模式', score: 0, hits: [] };
  for (const r of ROUTES) {
    const hits = r.keywords.filter(k => text.includes(k));
    if (hits.length > best.score) best = { id: r.id, name: r.name, score: hits.length, hits };
  }
  return best;
}
module.exports = { ROUTES, match };
