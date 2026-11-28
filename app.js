(() => {
  'use strict';
  const D = window.DADOS;
  const PESSOAS = D.pessoas.map(p => p.nome);

  // ---------- utilidades ----------
  const $ = s => document.querySelector(s);
  const $$ = s => [...document.querySelectorAll(s)];
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
  const R$ = v => brl.format(Math.abs(v) < 0.005 ? 0 : v);
  const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  const mesAno = iso => iso ? `${MESES[+iso.slice(5, 7) - 1]}/${iso.slice(0, 4)}` : '—';
  const r2 = v => Math.round(v * 100) / 100;
  const sinal = v => Math.abs(v) < 0.005 ? 'zero' : v > 0 ? 'pos' : 'neg';

  const jogos = D.jogos.map(j => ({ ...j, cota: j.participantes.length ? j.preco / j.participantes.length : 0 }));
  const abertos = jogos.filter(j => !j.acertado);

  let eu = localStorage.getItem('eu') || '';
  if (!PESSOAS.includes(eu)) eu = '';


  // ---------- cálculos ----------
  // dividas[a][b] = quanto "a" deve para "b" (só jogos em aberto)
  function calcularDividas() {
    const dividas = {}, jogosPar = {};
    for (const a of PESSOAS) { dividas[a] = {}; for (const b of PESSOAS) dividas[a][b] = 0; }
    for (const j of abertos) {
      for (const p of j.participantes) {
        if (p === j.conta) continue;
        dividas[p][j.conta] += j.cota;
        (jogosPar[p + '>' + j.conta] = jogosPar[p + '>' + j.conta] || []).push(j);
      }
    }
    return { dividas, jogosPar };
  }
  const { dividas, jogosPar } = calcularDividas();

  const saldo = {};
  for (const p of PESSOAS) saldo[p] = 0;
  for (const a of PESSOAS) for (const b of PESSOAS) { saldo[a] -= dividas[a][b]; saldo[b] += dividas[a][b]; }

  function acertosDiretos() {
    const lista = [];
    for (let i = 0; i < PESSOAS.length; i++) for (let k = i + 1; k < PESSOAS.length; k++) {
      const a = PESSOAS[i], b = PESSOAS[k];
      const liq = dividas[a][b] - dividas[b][a];
      if (Math.abs(liq) < 0.005) continue;
      const [de, para] = liq > 0 ? [a, b] : [b, a];
      lista.push({ de, para, valor: Math.abs(liq), jogos: jogosPar[de + '>' + para] || [], contra: jogosPar[para + '>' + de] || [] });
    }
    return lista.sort((x, y) => y.valor - x.valor);
  }

  function acertosSimplificados() {
    const cred = [], deb = [];
    for (const p of PESSOAS) {
      const s = r2(saldo[p]);
      if (s > 0) cred.push({ p, v: s }); else if (s < 0) deb.push({ p, v: -s });
    }
    const lista = [];
    while (cred.length && deb.length) {
      cred.sort((a, b) => b.v - a.v); deb.sort((a, b) => b.v - a.v);
      const c = cred[0], d = deb[0];
      const v = Math.min(c.v, d.v);
      lista.push({ de: d.p, para: c.p, valor: v });
      c.v = r2(c.v - v); d.v = r2(d.v - v);
      if (c.v < 0.01) cred.shift();
      if (d.v < 0.01) deb.shift();
    }
    return lista;
  }

  // ---------- topo ----------
  const sel = $('#eu');
  for (const p of PESSOAS) sel.add(new Option(p, p));
  sel.value = eu;
  sel.addEventListener('change', () => { eu = sel.value; localStorage.setItem('eu', eu); renderTudo(); });

  const datas = jogos.map(j => j.data).filter(Boolean).sort();
  $('#sub').textContent = `${jogos.length} jogos · ${mesAno(datas[0])} a ${mesAno(datas[datas.length - 1])}`;
  $('#gerado').textContent = D.geradoEm.split('-').reverse().join('/');

  function irPara(aba) {
    $$('.abas button').forEach(b => b.setAttribute('aria-selected', b.dataset.aba === aba));
    $$('.aba').forEach(s => s.classList.toggle('ativa', s.id === aba));
    if (location.hash !== '#' + aba) history.replaceState(null, '', '#' + aba);
  }
  $$('.abas button').forEach(b => b.addEventListener('click', () => irPara(b.dataset.aba)));
  const abrirHash = () => {
    const h = location.hash.slice(1);
    if ($$('.aba').some(s => s.id === h)) irPara(h);
  };
  window.addEventListener('hashchange', abrirHash);
  abrirHash();

  // ---------- resumo ----------
  function renderResumo() {
    const total = jogos.reduce((s, j) => s + j.preco, 0);
    const divididos = jogos.filter(j => j.participantes.length > 1);
    const emAberto = acertosDiretos().reduce((s, a) => s + a.valor, 0);
    const kpis = [
      { rot: 'Jogos', val: jogos.length, det: `${divididos.length} divididos` },
      { rot: 'Total gasto', val: R$(total), det: `média de ${R$(total / jogos.length)} por jogo` },
      { rot: 'Economia dividindo', val: R$(divididos.reduce((s, j) => s + j.preco * (j.participantes.length - 1), 0)), det: 'o que se pagaria comprando cada um o seu' },
      { rot: 'Em aberto', val: R$(emAberto), det: `${abertos.filter(j => j.participantes.length > 1).length} jogos divididos sem acerto` },
    ];
    if (eu) kpis.splice(1, 0, { rot: `Saldo de ${eu}`, val: `<span class="${sinal(saldo[eu])}">${R$(saldo[eu])}</span>`, det: saldo[eu] > 0.005 ? 'tem a receber' : saldo[eu] < -0.005 ? 'tem a pagar' : 'tudo certo' });
    $('#kpis').innerHTML = kpis.map(k => `<div class="kpi"><div class="rot">${esc(k.rot)}</div><div class="val">${k.val}</div><div class="det">${esc(k.det)}</div></div>`).join('');

    const linhas = PESSOAS.map(p => {
      const meus = jogos.filter(j => j.participantes.includes(p));
      return {
        p, n: meus.length,
        div: meus.filter(j => j.participantes.length > 1).length,
        parte: meus.reduce((s, j) => s + j.cota, 0),
        pagou: jogos.filter(j => j.conta === p).reduce((s, j) => s + j.preco, 0),
        saldo: saldo[p],
      };
    }).sort((a, b) => b.parte - a.parte);
    $('#tab-pessoas tbody').innerHTML = linhas.map(l => `
      <tr class="${l.p === eu ? 'destaque' : ''}">
        <td class="nome-jogo">${esc(l.p)}</td>
        <td class="num">${l.n}</td>
        <td class="num">${l.div}</td>
        <td class="num">${R$(l.parte)}</td>
        <td class="num">${R$(l.pagou)}</td>
        <td class="num ${sinal(l.saldo)}">${l.saldo > 0.005 ? '+' : ''}${R$(l.saldo)}</td>
      </tr>`).join('');

    // gráfico por mês (sua parte, se "eu" estiver escolhido)
    const porMes = {};
    for (const j of jogos) {
      if (!j.data) continue;
      if (eu && !j.participantes.includes(eu)) continue;
      const k = j.data.slice(0, 7);
      porMes[k] = (porMes[k] || 0) + (eu ? j.cota : j.preco);
    }
    const ini = datas[0].slice(0, 7), fim = datas[datas.length - 1].slice(0, 7);
    const meses = [];
    for (let [y, m] = ini.split('-').map(Number); `${y}-${String(m).padStart(2, '0')}` <= fim; m === 12 ? (y++, m = 1) : m++)
      meses.push(`${y}-${String(m).padStart(2, '0')}`);
    const max = Math.max(...meses.map(k => porMes[k] || 0), 1);
    $('#dica-meses').textContent = eu ? `Parte de ${eu} em cada mês` : 'Preço cheio dos jogos comprados em cada mês';
    $('#grafico').innerHTML = meses.map(k => {
      const v = porMes[k] || 0;
      return `<div class="barra" title="${mesAno(k)}: ${R$(v)}">
        <span class="v">${v ? Math.round(v) : ''}</span>
        <div class="b" style="height:${(v / max) * 160}px"></div>
        <span class="m">${MESES[+k.slice(5) - 1]}${k.slice(5) === '01' || k === meses[0] ? '<br>' + k.slice(2, 4) : '<br>&nbsp;'}</span>
      </div>`;
    }).join('');
  }

  // ---------- acertos ----------
  let modo = 'direto';
  $$('.seg button').forEach(b => b.addEventListener('click', () => {
    modo = b.dataset.modo;
    $$('.seg button').forEach(x => x.setAttribute('aria-pressed', x === b));
    renderAcertos();
  }));

  function renderAcertos() {
    let lista = modo === 'direto' ? acertosDiretos() : acertosSimplificados();
    if (eu) lista = lista.filter(a => a.de === eu || a.para === eu);
    $('#dica-modo').textContent = modo === 'direto'
      ? 'Cada um paga direto para o dono da conta de cada jogo, com o que um deve ao outro já descontado. Só entram jogos com "Acertado?" = Não.'
      : 'Junta todos os saldos e chega no menor número de Pix possível. Pode acontecer de você pagar alguém com quem não dividiu jogo; o total de cada um é o mesmo.';
    if (!lista.length) {
      $('#lista-acertos').innerHTML = `<p class="vazio">${eu ? `${esc(eu)} não deve nada nem tem nada a receber.` : 'Nada em aberto: todos os jogos estão acertados.'}</p>`;
      return;
    }
    $('#lista-acertos').innerHTML = lista.map(a => {
      const det = a.jogos ? `
        <details><summary>${a.jogos.length} jogo(s)${a.contra.length ? ` − ${a.contra.length} que ${esc(a.para)} deve` : ''}</summary>
          <ul>
            ${a.jogos.map(j => `<li><span>${esc(j.nome)}</span> · ${mesAno(j.data)} · ${R$(j.cota)}</li>`).join('')}
            ${a.contra.map(j => `<li>− <span>${esc(j.nome)}</span> (na conta de ${esc(a.de)}) · ${mesAno(j.data)} · ${R$(j.cota)}</li>`).join('')}
          </ul>
        </details>` : '';
      return `<div class="acerto ${eu && (a.de === eu || a.para === eu) ? 'meu' : ''}">
        <div class="acerto-linha">
          <div><span class="quem">${esc(a.de)}</span><span class="seta">paga para</span><span class="quem">${esc(a.para)}</span></div>
          <span class="valor">${R$(a.valor)}</span>
        </div>${det}
      </div>`;
    }).join('');
  }

  // ---------- jogos ----------
  const fPessoa = $('#f-pessoa'), fConta = $('#f-conta');
  for (const p of PESSOAS) { fPessoa.add(new Option(p, p)); fConta.add(new Option(p, p)); }
  let ord = { campo: 'data', dir: -1 };
  ['#busca', '#f-pessoa', '#f-conta', '#f-status', '#f-tipo'].forEach(s => $(s).addEventListener('input', renderJogos));
  $$('#tab-jogos th[data-ord]').forEach(th => th.addEventListener('click', () => {
    const c = th.dataset.ord;
    ord = { campo: c, dir: ord.campo === c ? -ord.dir : (c === 'nome' || c === 'conta' ? 1 : -1) };
    renderJogos();
  }));

  const semAcento = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

  function renderJogos() {
    const q = semAcento($('#busca').value.trim());
    const fp = fPessoa.value, fc = fConta.value, fs = $('#f-status').value, ft = $('#f-tipo').value;
    let lista = jogos.filter(j =>
      (!q || semAcento(j.nome).includes(q)) &&
      (!fp || j.participantes.includes(fp)) &&
      (!fc || j.conta === fc) &&
      (!fs || (fs === 'acertado') === j.acertado) &&
      (!ft || (ft === 'dividido') === (j.participantes.length > 1)));
    const { campo, dir } = ord;
    lista.sort((a, b) => {
      const x = a[campo] ?? '', y = b[campo] ?? '';
      const c = typeof x === 'string' ? x.localeCompare(y, 'pt-BR') : x - y;
      return c * dir || (b.data || '').localeCompare(a.data || '');
    });
    $$('#tab-jogos th[data-ord]').forEach(th => {
      th.classList.toggle('ord-asc', th.dataset.ord === campo && dir === 1);
      th.classList.toggle('ord-desc', th.dataset.ord === campo && dir === -1);
    });
    $('#tab-jogos tbody').innerHTML = lista.map(j => `
      <tr class="${eu && j.participantes.includes(eu) ? 'destaque' : ''}">
        <td class="nome-jogo">${esc(j.nome)}</td>
        <td>${mesAno(j.data)}</td>
        <td>${esc(j.conta)}</td>
        <td><div class="chips">${j.participantes.map(p => `<span class="chip ${p === j.conta ? 'dono' : ''} ${p === eu ? 'eu' : ''}">${esc(p)}</span>`).join('')}</div></td>
        <td class="num">${R$(j.preco)}</td>
        <td class="num">${R$(j.cota)}</td>
        <td>${j.participantes.length < 2 ? '<span class="dica">sozinho</span>' : j.acertado ? '<span class="tag acertado">Acertado</span>' : '<span class="tag aberto">Em aberto</span>'}</td>
      </tr>`).join('') || '<tr><td colspan="7" class="vazio">Nenhum jogo com esses filtros.</td></tr>';
    const tot = lista.reduce((s, j) => s + j.preco, 0);
    const parte = fp ? lista.reduce((s, j) => s + j.cota, 0) : null;
    $('#rodape-jogos').textContent = `${lista.length} jogo(s) · ${R$(tot)} no total` + (parte != null ? ` · parte de ${fp}: ${R$(parte)}` : '');
  }

  // ---------- correções ----------
  function renderCorrecoes() {
    const grupos = [
      ['aviso', 'Avisos da última importação'],
      ['historico', 'Correções feitas na planilha em 28/11/2026'],
    ];
    $('#lista-correcoes').innerHTML = grupos.map(([t, titulo]) => {
      const itens = D.correcoes.filter(c => c.tipo === t);
      if (!itens.length) return '';
      return `<div class="grupo"><h3>${esc(titulo)}</h3><ol>${itens.map(c => `<li>${esc(c.texto)}</li>`).join('')}</ol></div>`;
    }).join('') + (D.notas.length ? `<div class="grupo"><h3>Anotações da planilha</h3><ol>${D.notas.map(n => `<li>${mesAno(n.data)}: ${esc(n.texto)}</li>`).join('')}</ol></div>` : '');
  }

  function renderTudo() { renderResumo(); renderAcertos(); renderJogos(); }
  renderTudo();
  renderCorrecoes();
})();
