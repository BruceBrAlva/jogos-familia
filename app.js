(() => {
  'use strict';
  const SNAP = window.DADOS;
  const API = (window.CONFIG && window.CONFIG.api || '').trim();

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
  const semAcento = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const hoje = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
  const lerPreco = s => { s = String(s).trim().replace(/[R$\s]/g, ''); if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.'); return s === '' ? NaN : Number(s); };
  const precoTexto = v => v.toFixed(2).replace('.', ',');

  // ---------- estado ----------
  let PESSOAS = SNAP.pessoas.map(p => p.nome);
  let jogos = [];
  let fonte = 'copia';          // 'copia' (data/dados.js) ou 'vivo' (planilha)
  let lidoEm = null;
  let senha = localStorage.getItem('senha') || '';
  let eu = localStorage.getItem('eu') || '';
  let modo = 'direto';
  let ord = { campo: 'data', dir: -1 };
  let salvando = 0;

  const podeEditar = () => !!API && !!senha && fonte === 'vivo';

  function definirDados(d) {
    PESSOAS = (d.pessoas || []).map(p => typeof p === 'string' ? p : p.nome);
    jogos = d.jogos.map(j => ({ ...j, pagaram: j.pagaram || [], obs: j.obs || '' }));
    calcular();
  }

  // pago: dono da conta, jogo todo acertado, ou nome na lista "Já pagaram"
  const pagou = (j, p) => p === j.conta || j.acertado || j.pagaram.includes(p);
  const devendo = j => j.participantes.filter(p => !pagou(j, p));

  let dividas, jogosPar, saldo;
  function calcular() {
    for (const j of jogos) {
      j.cota = j.participantes.length ? j.preco / j.participantes.length : 0;
      j.devem = devendo(j);
      j.aberto = j.devem.length > 0 ? 1 : 0;
    }
    dividas = {}; jogosPar = {}; saldo = {};
    for (const a of PESSOAS) { dividas[a] = {}; saldo[a] = 0; for (const b of PESSOAS) dividas[a][b] = 0; }
    for (const j of jogos) for (const p of j.devem) {
      if (!dividas[p] || dividas[p][j.conta] === undefined) continue;
      dividas[p][j.conta] += j.cota;
      (jogosPar[p + '>' + j.conta] = jogosPar[p + '>' + j.conta] || []).push(j);
    }
    for (const a of PESSOAS) for (const b of PESSOAS) { saldo[a] -= dividas[a][b]; saldo[b] += dividas[a][b]; }
  }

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
    for (const p of PESSOAS) { const s = r2(saldo[p]); if (s > 0) cred.push({ p, v: s }); else if (s < 0) deb.push({ p, v: -s }); }
    const lista = [];
    while (cred.length && deb.length) {
      cred.sort((a, b) => b.v - a.v); deb.sort((a, b) => b.v - a.v);
      const c = cred[0], d = deb[0], v = Math.min(c.v, d.v);
      lista.push({ de: d.p, para: c.p, valor: v });
      c.v = r2(c.v - v); d.v = r2(d.v - v);
      if (c.v < 0.01) cred.shift();
      if (d.v < 0.01) deb.shift();
    }
    return lista;
  }

  // ---------- comunicação com a planilha ----------
  let fila = Promise.resolve();

  async function chamar(payload) {
    const r = await fetch(API, { method: 'POST', body: JSON.stringify({ ...payload, senha }) });
    const j = await r.json();
    if (!j.ok) throw new Error(j.erro || 'Erro desconhecido');
    return j;
  }

  async function carregar() {
    if (!API) return;
    try {
      const r = await fetch(API + '?acao=listar');
      const j = await r.json();
      if (!j.ok) throw new Error(j.erro);
      fonte = 'vivo'; lidoEm = new Date();
      definirDados(j.dados);
    } catch (e) {
      fonte = 'copia';
      toast('Não consegui ler a planilha agora. Mostrando a última cópia salva.');
    }
    renderTudo();
    if (podeEditar() && !pix) carregarPix();
  }

  // ---------- chaves Pix (só com a senha, porque o site é público) ----------
  let pix = null;               // [{pessoa, chave}] depois de entrar
  let pixCarregando = false;
  const chavePix = p => pix && (pix.find(x => x.pessoa === p) || {}).chave;

  async function carregarPix() {
    if (!podeEditar() || pixCarregando) return;
    pixCarregando = true; renderPix();
    try { pix = (await chamar({ acao: 'pix' })).pix || []; }
    catch (e) {
      pix = null;
      if (/senha/i.test(e.message)) { senha = ''; localStorage.removeItem('senha'); }
      toast('Não consegui ler as chaves Pix: ' + e.message);
    }
    pixCarregando = false;
    renderTudo();
  }

  function renderPix() {
    const card = $('#card-pix');
    card.hidden = !API;
    if (!API) return;
    if (pixCarregando) { $('#lista-pix').innerHTML = '<p class="dica">Carregando…</p>'; return; }
    if (!podeEditar() || !pix) {
      $('#lista-pix').innerHTML = '<p class="dica">As chaves ficam protegidas pela senha da família.</p><button class="btn" id="btn-ver-pix">Ver chaves Pix</button>';
      return;
    }
    $('#lista-pix').innerHTML = pix.length
      ? '<ul class="pix-lista">' + pix.map(x => `
          <li class="pix-item ${x.pessoa === eu ? 'meu' : ''}">
            <div><div class="quem">${esc(x.pessoa)}</div><div class="k">${esc(x.chave)}</div></div>
            <button class="btn-pix" data-copiar="${esc(x.chave)}" aria-label="Copiar a chave Pix de ${esc(x.pessoa)}">Copiar</button>
          </li>`).join('') + '</ul>'
      : '<p class="vazio">Nenhuma chave no quadro "Pix" da planilha.</p>';
  }

  document.addEventListener('click', async e => {
    const c = e.target.closest('[data-copiar]');
    if (c) {
      try { await navigator.clipboard.writeText(c.dataset.copiar); toast('Chave Pix copiada.'); }
      catch { toast('Não consegui copiar. Selecione a chave e copie à mão.'); }
      return;
    }
    if (e.target.closest('#btn-ver-pix')) { if (podeEditar()) carregarPix(); else pedirSenha(); }
  });

  // Aplica a mudança na tela na hora e manda para a planilha (em fila, na ordem)
  function salvar(payload, mudarLocal, msg, desfazer) {
    if (mudarLocal) { mudarLocal(); calcular(); renderTudo(); }
    salvando++; renderStatus();
    fila = fila.then(async () => {
      try {
        const r = await chamar(payload);
        lidoEm = new Date();
        definirDados(r.dados);
        if (msg) toast(msg, desfazer ? { texto: 'Desfazer', fn: desfazer } : null);
      } catch (e) {
        if (/senha/i.test(e.message)) { senha = ''; pix = null; localStorage.removeItem('senha'); }
        toast('Não salvou: ' + e.message);
        await carregar();
      } finally {
        salvando--; renderTudo();
      }
    });
    return fila;
  }

  const ref = j => ({ linha: j.linha, nome: j.nome });

  function marcarPagamento(itens, msg, comDesfazer = true) {
    if (!itens.length) return;
    const inverso = itens.map(it => ({ ...it, pago: !it.pago }));
    salvar({ acao: 'pagamento', itens: itens.map(it => ({ ...ref(it.jogo), pessoa: it.pessoa, pago: it.pago })) }, () => {
      for (const it of itens) {
        const j = it.jogo;
        if (j.acertado) { j.acertado = false; j.pagaram = j.participantes.filter(p => p !== j.conta); }
        j.pagaram = j.pagaram.filter(p => p !== it.pessoa);
        if (it.pago) j.pagaram.push(it.pessoa);
        if (j.participantes.every(p => p === j.conta || j.pagaram.includes(p))) { j.acertado = true; j.pagaram = []; }
      }
    }, msg, comDesfazer ? () => marcarPagamento(inverso.map(it => ({ ...it, jogo: acharJogo(it.jogo) })).filter(it => it.jogo), 'Desfeito.', false) : null);
  }

  const acharJogo = j => jogos.find(x => x.nome === j.nome && x.data === j.data && x.conta === j.conta) || jogos.find(x => x.nome === j.nome);

  function acertarJogo(j, acertado) {
    const antes = { acertado: j.acertado, pagaram: [...j.pagaram] };
    salvar({ acao: 'acertar', ...ref(j), acertado }, () => { j.acertado = acertado; j.pagaram = []; },
      acertado ? `"${j.nome}" marcado como pago por todos.` : `"${j.nome}" voltou a ficar em aberto.`,
      () => {
        const jj = acharJogo(j); if (!jj) return;
        if (antes.acertado || !antes.pagaram.length) return acertarJogo(jj, antes.acertado);
        // volta a lista de quem tinha pago
        salvar({ acao: 'editar', ...ref(jj), jogo: { ...paraEnviar(jj), pagaram: antes.pagaram } }, null, 'Desfeito.');
      });
  }

  const paraEnviar = j => ({ nome: j.nome, data: j.data, conta: j.conta, preco: j.preco, participantes: j.participantes, pagaram: j.acertado ? j.participantes.filter(p => p !== j.conta) : j.pagaram, obs: j.obs });

  // ---------- toast ----------
  function toast(msg, acao) {
    const t = $('#toast'), b = $('#toast-acao');
    $('#toast-msg').textContent = msg;
    b.hidden = !acao;
    b.onclick = acao ? () => { t.classList.remove('on'); acao.fn(); } : null;
    if (acao) b.textContent = acao.texto;
    t.classList.add('on');
    clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), acao ? 6000 : 3500);
  }

  // ---------- topo ----------
  const sel = $('#eu');
  function renderSeletores() {
    const val = sel.value || eu;
    sel.innerHTML = '<option value="">Todo mundo</option>' + PESSOAS.map(p => `<option>${esc(p)}</option>`).join('');
    sel.value = PESSOAS.includes(val) ? val : '';
    for (const [id, vazio] of [['#f-pessoa', 'Qualquer participante'], ['#f-conta', 'Qualquer conta']]) {
      const s = $(id), v = s.value;
      s.innerHTML = `<option value="">${vazio}</option>` + PESSOAS.map(p => `<option>${esc(p)}</option>`).join('');
      s.value = v;
    }
  }
  sel.addEventListener('change', () => { eu = sel.value; localStorage.setItem('eu', eu); renderTudo(); });

  function renderStatus() {
    const datas = jogos.map(j => j.data).filter(Boolean).sort();
    $('#sub').textContent = `${jogos.length} jogos · ${mesAno(datas[0])} a ${mesAno(datas[datas.length - 1])}`;
    const st = $('#status');
    if (salvando) { st.className = 'status salvando'; st.textContent = 'Salvando…'; }
    else if (fonte === 'vivo') { st.className = 'status vivo'; st.textContent = 'Ao vivo'; st.title = 'Lido da planilha às ' + lidoEm.toLocaleTimeString('pt-BR'); }
    else { st.className = 'status'; st.textContent = API ? 'Carregando…' : 'Cópia salva'; st.title = ''; }
    const b = $('#btn-editar');
    b.textContent = podeEditar() ? 'Sair da edição' : 'Editar';
    b.classList.toggle('btn-primario', !podeEditar());
    document.body.classList.toggle('editando', podeEditar());
    $('#rodape').innerHTML = fonte === 'vivo'
      ? 'Dados ao vivo da planilha "Familia." O que você muda aqui vai direto para ela.'
      : `Cópia da planilha "Familia." de ${SNAP.geradoEm.split('-').reverse().join('/')}.` + (API ? '' : ' Para editar pelo site, ligue o Apps Script (veja o README).');
  }

  $('#btn-editar').addEventListener('click', () => {
    if (podeEditar()) { senha = ''; pix = null; localStorage.removeItem('senha'); renderTudo(); toast('Você saiu da edição.'); return; }
    pedirSenha();
  });

  function pedirSenha(depois) {
    if (!API) { toast('O site ainda não está ligado à planilha. Veja o README: "Editar pelo site".'); return; }
    if (fonte !== 'vivo') { toast('Ainda carregando a planilha. Tente de novo em instantes.'); carregar(); return; }
    const d = $('#dlg-senha');
    $('#senha-erro').textContent = '';
    d.querySelector('[name=senha]').value = '';
    d._depois = depois;
    d.showModal();
    d.querySelector('[name=senha]').focus();
  }

  $('#form-senha').addEventListener('submit', async e => {
    e.preventDefault();
    const f = e.target, s = f.senha.value;
    const btn = f.querySelector('[type=submit]'); btn.disabled = true;
    try {
      senha = s;
      await chamar({ acao: 'verificar' });
      localStorage.setItem('senha', s);
      $('#dlg-senha').close();
      renderTudo();
      toast('Pronto, você pode editar.');
      carregarPix();
      const depois = $('#dlg-senha')._depois; if (depois) depois();
    } catch (err) {
      senha = '';
      $('#senha-erro').textContent = err.message;
    } finally { btn.disabled = false; }
  });

  $$('[data-fechar]').forEach(b => b.addEventListener('click', () => b.closest('dialog').close()));

  // ---------- abas ----------
  function irPara(aba) {
    $$('.abas button').forEach(b => b.setAttribute('aria-selected', b.dataset.aba === aba));
    $$('.aba').forEach(s => s.classList.toggle('ativa', s.id === aba));
    if (location.hash !== '#' + aba) history.replaceState(null, '', '#' + aba);
  }
  $$('.abas button').forEach(b => b.addEventListener('click', () => irPara(b.dataset.aba)));
  const abrirHash = () => { const h = location.hash.slice(1); if ($$('.aba').some(s => s.id === h)) irPara(h); };
  window.addEventListener('hashchange', abrirHash);
  abrirHash();

  // ---------- resumo ----------
  function renderResumo() {
    const total = jogos.reduce((s, j) => s + j.preco, 0);
    const divididos = jogos.filter(j => j.participantes.length > 1);
    const emAberto = acertosDiretos().reduce((s, a) => s + a.valor, 0);
    const kpis = [
      { rot: 'Jogos', val: jogos.length, det: `${divididos.length} divididos` },
      { rot: 'Total gasto', val: R$(total), det: `média de ${R$(total / (jogos.length || 1))} por jogo` },
      { rot: 'Economia dividindo', val: R$(divididos.reduce((s, j) => s + j.preco * (j.participantes.length - 1), 0)), det: 'o que se pagaria comprando cada um o seu' },
      { rot: 'Em aberto', val: R$(emAberto), det: `${jogos.filter(j => j.aberto).length} jogo(s) com alguém devendo` },
    ];
    if (eu) kpis.splice(1, 0, { rot: `Saldo de ${eu}`, val: `<span class="${sinal(saldo[eu])}">${R$(saldo[eu])}</span>`, det: saldo[eu] > 0.005 ? 'tem a receber' : saldo[eu] < -0.005 ? 'tem a pagar' : 'tudo certo' });
    $('#kpis').innerHTML = kpis.map(k => `<div class="kpi"><div class="rot">${esc(k.rot)}</div><div class="val">${k.val}</div><div class="det">${esc(k.det)}</div></div>`).join('');

    $('#tab-pessoas tbody').innerHTML = PESSOAS.map(p => {
      const meus = jogos.filter(j => j.participantes.includes(p));
      return { p, n: meus.length, div: meus.filter(j => j.participantes.length > 1).length,
        parte: meus.reduce((s, j) => s + j.cota, 0), pagou: jogos.filter(j => j.conta === p).reduce((s, j) => s + j.preco, 0), saldo: saldo[p] };
    }).sort((a, b) => b.parte - a.parte).map(l => `
      <tr class="${l.p === eu ? 'destaque' : ''}">
        <td class="nome-jogo">${esc(l.p)}</td><td class="num">${l.n}</td><td class="num">${l.div}</td>
        <td class="num">${R$(l.parte)}</td><td class="num">${R$(l.pagou)}</td>
        <td class="num ${sinal(l.saldo)}">${l.saldo > 0.005 ? '+' : ''}${R$(l.saldo)}</td>
      </tr>`).join('');

    const porMes = {};
    for (const j of jogos) {
      if (!j.data || (eu && !j.participantes.includes(eu))) continue;
      const k = j.data.slice(0, 7);
      porMes[k] = (porMes[k] || 0) + (eu ? j.cota : j.preco);
    }
    const datas = jogos.map(j => j.data).filter(Boolean).sort();
    if (!datas.length) { $('#grafico').innerHTML = ''; return; }
    const ini = datas[0].slice(0, 7), fim = datas[datas.length - 1].slice(0, 7);
    const meses = [];
    for (let [y, m] = ini.split('-').map(Number); `${y}-${String(m).padStart(2, '0')}` <= fim; m === 12 ? (y++, m = 1) : m++) meses.push(`${y}-${String(m).padStart(2, '0')}`);
    const max = Math.max(...meses.map(k => porMes[k] || 0), 1);
    $('#dica-meses').textContent = eu ? `Parte de ${eu} em cada mês` : 'Preço cheio dos jogos comprados em cada mês';
    $('#grafico').innerHTML = meses.map(k => {
      const v = porMes[k] || 0;
      return `<div class="barra" title="${mesAno(k)}: ${R$(v)}"><span class="v">${v ? Math.round(v) : ''}</span>
        <div class="b" style="height:${(v / max) * 160}px"></div>
        <span class="m">${MESES[+k.slice(5) - 1]}${k.slice(5) === '01' || k === meses[0] ? '<br>' + k.slice(2, 4) : '<br>&nbsp;'}</span></div>`;
    }).join('');
  }

  // ---------- acertos ----------
  $$('.seg button').forEach(b => b.addEventListener('click', () => {
    modo = b.dataset.modo;
    $$('.seg button').forEach(x => x.setAttribute('aria-pressed', x === b));
    renderAcertos();
  }));

  let listaAcertos = [];
  function renderAcertos() {
    listaAcertos = modo === 'direto' ? acertosDiretos() : acertosSimplificados();
    if (eu) listaAcertos = listaAcertos.filter(a => a.de === eu || a.para === eu);
    $('#dica-modo').textContent = modo === 'direto'
      ? 'Cada um paga direto para o dono da conta de cada jogo, com o que um deve ao outro já descontado.' + (podeEditar() ? ' Quando o Pix cair, clique em "Pago" e os jogos são marcados na planilha.' : '')
      : 'Junta todos os saldos e chega no menor número de Pix. Para marcar como pago, use o modo "Por jogo" ou a aba Jogos.';
    if (!listaAcertos.length) {
      $('#lista-acertos').innerHTML = `<p class="vazio">${eu ? `${esc(eu)} não deve nada nem tem nada a receber.` : 'Nada em aberto: todos os jogos estão pagos.'}</p>`;
      return;
    }
    $('#lista-acertos').innerHTML = listaAcertos.map((a, i) => {
      const det = a.jogos ? `
        <details><summary>${a.jogos.length} jogo(s)${a.contra.length ? ` − ${a.contra.length} que ${esc(a.para)} deve` : ''}</summary>
          <ul>
            ${a.jogos.map(j => `<li><span>${esc(j.nome)}</span> · ${mesAno(j.data)} · ${R$(j.cota)}</li>`).join('')}
            ${a.contra.map(j => `<li>− <span>${esc(j.nome)}</span> (na conta de ${esc(a.de)}) · ${mesAno(j.data)} · ${R$(j.cota)}</li>`).join('')}
          </ul>
        </details>` : '';
      const btn = a.jogos && podeEditar() ? `<button class="btn btn-ok" data-acerto="${i}">Pago</button>` : '';
      const ch = chavePix(a.para);
      const btnPix = ch ? `<button class="btn-pix" data-copiar="${esc(ch)}" title="${esc(ch)}">Copiar Pix de ${esc(a.para)}</button>` : '';
      return `<div class="acerto ${eu && (a.de === eu || a.para === eu) ? 'meu' : ''}">
        <div class="acerto-linha">
          <div><span class="quem">${esc(a.de)}</span><span class="seta">paga para</span><span class="quem">${esc(a.para)}</span></div>
          <div class="acerto-linha"><span class="valor">${R$(a.valor)}</span>${btnPix}${btn}</div>
        </div>${det}</div>`;
    }).join('');
  }

  $('#lista-acertos').addEventListener('click', e => {
    const b = e.target.closest('[data-acerto]'); if (!b) return;
    const a = listaAcertos[+b.dataset.acerto];
    const itens = [...a.jogos.map(j => ({ jogo: j, pessoa: a.de, pago: true })), ...a.contra.map(j => ({ jogo: j, pessoa: a.para, pago: true }))];
    marcarPagamento(itens, `${a.de} → ${a.para}: ${R$(a.valor)} marcado como pago em ${itens.length} jogo(s).`);
  });

  // ---------- jogos ----------
  ['#busca', '#f-pessoa', '#f-conta', '#f-status', '#f-tipo'].forEach(s => $(s).addEventListener('input', renderJogos));
  $$('#tab-jogos th[data-ord]').forEach(th => th.addEventListener('click', () => {
    const c = th.dataset.ord;
    ord = { campo: c, dir: ord.campo === c ? -ord.dir : (c === 'nome' || c === 'conta' ? 1 : -1) };
    renderJogos();
  }));

  let visiveis = [];
  function renderJogos() {
    const q = semAcento($('#busca').value.trim());
    const fp = $('#f-pessoa').value, fc = $('#f-conta').value, fs = $('#f-status').value, ft = $('#f-tipo').value;
    visiveis = jogos.filter(j =>
      (!q || semAcento(j.nome).includes(q)) && (!fp || j.participantes.includes(fp)) && (!fc || j.conta === fc) &&
      (!fs || (fs === 'aberto') === !!j.aberto) && (!ft || (ft === 'dividido') === (j.participantes.length > 1)));
    const { campo, dir } = ord;
    visiveis.sort((a, b) => {
      const x = a[campo] ?? '', y = b[campo] ?? '';
      const c = typeof x === 'string' ? x.localeCompare(y, 'pt-BR') : x - y;
      return c * dir || (b.data || '').localeCompare(a.data || '') || a.linha - b.linha;
    });
    $$('#tab-jogos th[data-ord]').forEach(th => {
      th.classList.toggle('ord-asc', th.dataset.ord === campo && dir === 1);
      th.classList.toggle('ord-desc', th.dataset.ord === campo && dir === -1);
    });
    const ed = podeEditar();
    $('#legenda').innerHTML = ed
      ? 'Clique no nome de uma pessoa para marcar se ela já pagou a parte dela. <span class="chip dono">dono</span> <span class="chip pago">✓ pagou</span> <span class="chip deve">deve</span>'
      : '<span class="chip dono">dono da conta</span> <span class="chip pago">✓ pagou</span> <span class="chip deve">deve</span>';
    $('#tab-jogos tbody').innerHTML = visiveis.map((j, i) => {
      const chips = j.participantes.map(p => {
        const cls = p === j.conta ? 'dono' : pagou(j, p) ? 'pago' : 'deve';
        const txt = (cls === 'pago' ? '✓ ' : '') + esc(p);
        const extra = p === eu ? ' eu' : '';
        if (ed && p !== j.conta) return `<button class="chip ${cls}${extra}" data-i="${i}" data-p="${esc(p)}" title="${cls === 'pago' ? 'Marcar que ainda deve' : 'Marcar que já pagou'}">${txt}</button>`;
        return `<span class="chip ${cls}${extra}" title="${p === j.conta ? 'Dono da conta' : cls === 'pago' ? 'Já pagou' : 'Ainda deve'}">${txt}</span>`;
      }).join('');
      const sozinho = j.participantes.length < 2;
      const sit = sozinho ? '<span class="dica">sozinho</span>'
        : ed ? `<button class="tag ${j.aberto ? 'aberto' : 'acertado'}" data-acertar="${i}" title="${j.aberto ? 'Marcar que todos pagaram' : 'Voltar para em aberto'}">${j.aberto ? 'Em aberto' : 'Acertado'}</button>`
        : `<span class="tag ${j.aberto ? 'aberto' : 'acertado'}">${j.aberto ? 'Em aberto' : 'Acertado'}</span>`;
      return `<tr class="${eu && j.participantes.includes(eu) ? 'destaque' : ''}">
        <td class="nome-jogo">${esc(j.nome)}${j.obs ? `<div class="obs">${esc(j.obs)}</div>` : ''}</td>
        <td data-conta="${esc(j.conta)}">${mesAno(j.data)}</td>
        <td>${esc(j.conta)}</td>
        <td><div class="chips">${chips}</div></td>
        <td class="num">${R$(j.preco)}</td>
        <td class="num">${R$(j.cota)}</td>
        <td>${sit}</td>
        <td class="col-acoes">${ed ? `<button class="btn-icone" data-editar="${i}" title="Editar" aria-label="Editar ${esc(j.nome)}">✎</button>` : ''}</td>
      </tr>`;
    }).join('') || '<tr><td colspan="8" class="vazio">Nenhum jogo com esses filtros.</td></tr>';
    const tot = visiveis.reduce((s, j) => s + j.preco, 0);
    $('#rodape-jogos').textContent = `${visiveis.length} jogo(s) · ${R$(tot)} no total` + (fp ? ` · parte de ${fp}: ${R$(visiveis.reduce((s, j) => s + j.cota, 0))}` : '');
  }

  $('#tab-jogos tbody').addEventListener('click', e => {
    const chip = e.target.closest('button.chip');
    if (chip) {
      const j = visiveis[+chip.dataset.i], p = chip.dataset.p, pago = !pagou(j, p);
      marcarPagamento([{ jogo: j, pessoa: p, pago }], `${p} ${pago ? 'pagou' : 'ainda deve'}: ${j.nome}`);
      return;
    }
    const ac = e.target.closest('[data-acertar]');
    if (ac) { const j = visiveis[+ac.dataset.acertar]; acertarJogo(j, !!j.aberto); return; }
    const edt = e.target.closest('[data-editar]');
    if (edt) abrirForm(visiveis[+edt.dataset.editar]);
  });

  // ---------- formulário ----------
  const dlg = $('#dlg-jogo'), form = $('#form-jogo');
  let editandoJogo = null;

  function abrirForm(j) {
    if (!podeEditar()) { pedirSenha(() => abrirForm(j)); return; }
    editandoJogo = j || null;
    $('#form-titulo').textContent = j ? 'Editar jogo' : 'Adicionar jogo';
    $('#btn-excluir').hidden = !j;
    $('#form-erro').textContent = '';
    $('#lista-nomes').innerHTML = [...new Set(jogos.map(x => x.nome))].map(n => `<option value="${esc(n)}">`).join('');
    form.conta.innerHTML = PESSOAS.map(p => `<option>${esc(p)}</option>`).join('');
    form.nome.value = j ? j.nome : '';
    form.data.value = j ? (j.data || hoje()) : hoje();
    form.preco.value = j ? precoTexto(j.preco) : '';
    form.conta.value = j ? j.conta : (eu || PESSOAS[0]);
    form.obs.value = j ? j.obs : '';
    const part = j ? j.participantes : [form.conta.value];
    $('#opt-participantes').innerHTML = PESSOAS.map(p => `<label class="opcao"><input type="checkbox" name="part" value="${esc(p)}" ${part.includes(p) ? 'checked' : ''}><span>${esc(p)}</span></label>`).join('');
    renderPagaram(j ? j.participantes.filter(p => pagou(j, p) && p !== j.conta) : []);
    atualizarForm();
    dlg.showModal();
    form.nome.focus();
  }

  function renderPagaram(marcados) {
    const conta = form.conta.value;
    const part = $$('#opt-participantes input:checked').map(i => i.value).filter(p => p !== conta);
    $('#opt-pagaram').innerHTML = part.length
      ? part.map(p => `<label class="opcao"><input type="checkbox" name="pag" value="${esc(p)}" ${marcados.includes(p) ? 'checked' : ''}><span>${esc(p)}</span></label>`).join('')
      : '<span class="dica">Ninguém além do dono da conta.</span>';
  }

  function atualizarForm() {
    const conta = form.conta.value;
    $$('#opt-participantes input').forEach(i => {
      if (i.value === conta) { i.checked = true; i.disabled = true; i.title = 'O dono da conta sempre entra'; }
      else { i.disabled = false; i.title = ''; }
    });
    const n = $$('#opt-participantes input:checked').length;
    const preco = lerPreco(form.preco.value);
    $('#previa').textContent = preco >= 0 && n ? `${n} pessoa(s) · ${R$(preco / n)} para cada` : '';
  }

  form.conta.addEventListener('change', () => { atualizarForm(); renderPagaram($$('#opt-pagaram input:checked').map(i => i.value)); });
  $('#opt-participantes').addEventListener('change', () => { atualizarForm(); renderPagaram($$('#opt-pagaram input:checked').map(i => i.value)); });
  form.preco.addEventListener('input', atualizarForm);

  form.addEventListener('submit', e => {
    e.preventDefault();
    const nome = form.nome.value.trim();
    const preco = lerPreco(form.preco.value);
    const erro = !nome ? 'Escreva o nome do jogo.' : !form.data.value ? 'Escolha a data.' : !(preco >= 0) ? 'Preço inválido. Use, por exemplo, 59,90.' : '';
    if (erro) { $('#form-erro').textContent = erro; return; }
    const conta = form.conta.value;
    const participantes = PESSOAS.filter(p => p === conta || $$('#opt-participantes input:checked').some(i => i.value === p));
    const pagaram = $$('#opt-pagaram input:checked').map(i => i.value);
    const novo = { nome, data: form.data.value, conta, preco: r2(preco), participantes, pagaram, obs: form.obs.value.trim() };
    const antigo = editandoJogo;
    if (!antigo && jogos.some(x => x.nome.toLowerCase() === nome.toLowerCase() && x.conta === conta) &&
      !confirm(`Já existe "${nome}" na conta de ${conta}. Adicionar mesmo assim?`)) return;
    dlg.close();
    const devem = participantes.filter(p => p !== conta && !pagaram.includes(p));
    const local = { ...novo, acertado: devem.length === 0, pagaram: devem.length === 0 ? [] : pagaram };
    if (antigo) {
      salvar({ acao: 'editar', ...ref(antigo), jogo: novo }, () => Object.assign(antigo, local), `"${nome}" salvo.`);
    } else {
      salvar({ acao: 'adicionar', jogo: novo }, () => { jogos.unshift({ ...local, linha: 0 }); }, `"${nome}" adicionado.`);
      irPara('jogos');
    }
  });

  $('#btn-excluir').addEventListener('click', () => {
    const j = editandoJogo; if (!j) return;
    if (!confirm(`Excluir "${j.nome}" da planilha?`)) return;
    dlg.close();
    const copia = paraEnviar(j);
    salvar({ acao: 'excluir', ...ref(j) }, () => { jogos = jogos.filter(x => x !== j); }, `"${j.nome}" excluído.`,
      () => salvar({ acao: 'adicionar', jogo: copia }, null, `"${copia.nome}" voltou.`));
  });

  $('#btn-novo').addEventListener('click', () => abrirForm(null));
  document.addEventListener('keydown', e => {
    if (e.key.toLowerCase() !== 'n' || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target.closest('input, select, textarea, dialog[open]')) return;
    e.preventDefault(); abrirForm(null);
  });

  // ---------- correções ----------
  function renderCorrecoes() {
    const grupos = [['aviso', 'Avisos da última importação'], ['historico', 'Correções feitas na planilha em 28/11/2026']];
    const notas = jogos.filter(j => j.obs).sort((a, b) => (a.data || '').localeCompare(b.data || ''));
    $('#lista-correcoes').innerHTML = grupos.map(([t, titulo]) => {
      const itens = SNAP.correcoes.filter(c => c.tipo === t);
      return itens.length ? `<div class="grupo"><h3>${esc(titulo)}</h3><ol>${itens.map(c => `<li>${esc(c.texto)}</li>`).join('')}</ol></div>` : '';
    }).join('') + (notas.length ? `<div class="grupo"><h3>Observações dos jogos</h3><ol>${notas.map(j => `<li>${mesAno(j.data)} · ${esc(j.nome)}: ${esc(j.obs)}</li>`).join('')}</ol></div>` : '');
  }

  function renderTudo() { renderSeletores(); renderStatus(); renderResumo(); renderPix(); renderAcertos(); renderJogos(); renderCorrecoes(); }

  // ---------- início ----------
  definirDados(SNAP);
  if (!PESSOAS.includes(eu)) eu = '';
  renderTudo();
  carregar();
  // atualiza sozinho quando a aba volta a ficar visível
  document.addEventListener('visibilitychange', () => { if (!document.hidden && API && !salvando) carregar(); });
})();
