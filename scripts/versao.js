// Troca o ?v=... dos arquivos no index.html por um número novo.
// Rode antes de publicar uma mudança no CSS ou no JS: node scripts/versao.js
// Assim o navegador de todo mundo baixa os arquivos novos juntos, sem misturar com os antigos.
const fs = require('fs'), path = require('path');
const arq = path.join(__dirname, '..', 'index.html');
const d = new Date(), z = n => String(n).padStart(2, '0');
const v = `${d.getFullYear()}${z(d.getMonth() + 1)}${z(d.getDate())}${z(d.getHours())}${z(d.getMinutes())}`;
const html = fs.readFileSync(arq, 'utf8');
const novo = html.replace(/\?v=[\w-]+/g, '?v=' + v);
fs.writeFileSync(arq, novo);
console.log(`index.html: versão ${v} (${(html.match(/\?v=[\w-]+/g) || []).length} arquivos)`);
