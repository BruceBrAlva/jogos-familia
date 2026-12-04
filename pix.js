// Gerador de Pix: monta o "Pix copia e cola" (BR Code do Banco Central) e o QR code dele.
// Tudo roda no navegador: nenhum banco ou serviço de fora participa.
(() => {
  'use strict';

  const campo = (id, v) => id + String(v.length).padStart(2, '0') + v;
  // nome e cidade no BR Code: sem acento, só letras, números e espaço
  const limpo = (s, max) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9 ]/g, '').replace(/\s+/g, ' ').trim().toUpperCase().slice(0, max);

  // CRC16-CCITT (0x1021, começa em 0xFFFF), como pede o manual do BR Code
  function crc16(s) {
    let c = 0xFFFF;
    for (let i = 0; i < s.length; i++) {
      c ^= s.charCodeAt(i) << 8;
      for (let k = 0; k < 8; k++) c = c & 0x8000 ? ((c << 1) ^ 0x1021) & 0xFFFF : (c << 1) & 0xFFFF;
    }
    return c.toString(16).toUpperCase().padStart(4, '0');
  }

  function cpfValido(d) {
    if (!/^\d{11}$/.test(d) || /^(\d)\1+$/.test(d)) return false;
    const dv = n => { let s = 0; for (let i = 0; i < n; i++) s += +d[i] * (n + 1 - i); return (s * 10) % 11 % 10 === +d[n]; };
    return dv(9) && dv(10);
  }

  // A chave do quadro "Pix" da planilha pode estar escrita de vários jeitos;
  // o BR Code exige o formato do DICT: CPF/CNPJ só números, celular +55..., e-mail minúsculo.
  function normalizarChave(bruta) {
    const s = String(bruta || '').trim();
    if (s.includes('@')) return { tipo: 'e-mail', chave: s.toLowerCase() };
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s)) return { tipo: 'chave aleatória', chave: s.toLowerCase() };
    const d = s.replace(/\D/g, '');
    if (s.startsWith('+')) return { tipo: 'celular', chave: '+' + d };
    if (d.length === 14) return { tipo: 'CNPJ', chave: d };
    // 11 números pode ser CPF ou celular: escrito com ( ) ou espaço é celular; senão, CPF válido é CPF
    if (d.length === 11 && !/[()\s]/.test(s) && cpfValido(d)) return { tipo: 'CPF', chave: d };
    if (d.length === 10 || d.length === 11) return { tipo: 'celular', chave: '+55' + d };
    if (d.length === 13 && d.startsWith('55')) return { tipo: 'celular', chave: '+' + d };
    return { tipo: 'chave', chave: s };
  }

  // Código que aparece no extrato de quem recebe (até 25 letras e números)
  const codigo = (de, para, quando = new Date()) =>
    ('JF' + limpo(de, 8) + limpo(para, 8) + String(quando.getDate()).padStart(2, '0') + String(quando.getMonth() + 1).padStart(2, '0'))
      .replace(/ /g, '').slice(0, 25);

  function copiaECola({ chave, nome, cidade = 'BRASIL', valor, txid = '***', info = '' }) {
    let conta = campo('00', 'br.gov.bcb.pix') + campo('01', chave);
    if (info) { const extra = campo('02', limpo(info, 40)); if ((conta + extra).length <= 99) conta += extra; }
    if (conta.length > 99) throw new Error('Chave Pix comprida demais para o QR code');
    const v = Math.round(Number(valor) * 100) / 100;
    const p = campo('00', '01')
      + campo('26', conta)
      + campo('52', '0000')
      + campo('53', '986')                       // real
      + (v > 0 ? campo('54', v.toFixed(2)) : '')
      + campo('58', 'BR')
      + campo('59', limpo(nome, 25) || 'PIX')
      + campo('60', limpo(cidade, 15) || 'BRASIL')
      + campo('62', campo('05', String(txid).replace(/[^A-Za-z0-9*]/g, '').slice(0, 25) || '***'))
      + '6304';
    return p + crc16(p);
  }

  // QR code em SVG (sempre escuro no fundo branco, para qualquer câmera ler)
  function qrSVG(texto, px = 232) {
    const qr = window.qrcode(0, 'M');
    qr.addData(texto, 'Byte');
    qr.make();
    const n = qr.getModuleCount(), m = 4, t = n + m * 2;
    let d = '';
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c + m} ${r + m}h1v1h-1z`;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${t} ${t}" width="${px}" height="${px}" shape-rendering="crispEdges" role="img" aria-label="QR code do Pix"><rect width="${t}" height="${t}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
  }

  window.PixBR = { copiaECola, normalizarChave, codigo, qrSVG, crc16 };
})();
