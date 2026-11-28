#!/usr/bin/env node
// Servidor local simples: node scripts/servir.js  →  http://localhost:8080
const http = require('http'), fs = require('fs'), path = require('path');
const raiz = path.join(__dirname, '..');
const tipos = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' };
const porta = +process.env.PORT || 8080;
http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split('?')[0]);
  const arq = path.join(raiz, url === '/' ? 'index.html' : url);
  if (!arq.startsWith(raiz)) { res.writeHead(403); return res.end(); }
  fs.readFile(arq, (err, buf) => {
    if (err) { res.writeHead(404); return res.end('não encontrado'); }
    res.writeHead(200, { 'Content-Type': (tipos[path.extname(arq)] || 'application/octet-stream') + '; charset=utf-8' });
    res.end(buf);
  });
}).listen(porta, () => console.log(`Site em http://localhost:${porta}`));
