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
  const dataBR = iso => iso ? iso.split('-').reverse().join('/') : '';
  // cor fixa de cada pessoa (pela ordem das colunas da planilha), igual no gráfico e na tabela
  const cor = p => `var(--p${(Math.max(PESSOAS.indexOf(p), 0) % 7) + 1})`;
  // regra 3.1: com mais de 1 ano de compra o jogo fica livre para todos
  const corteLivre = () => { const d = new Date(); d.setFullYear(d.getFullYear() - 1); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
  const livre = j => !!j.data && j.data < corteLivre();

  // ---------- estado ----------
  let PESSOAS = SNAP.pessoas.map(p => p.nome);
  let jogos = [];
  let historico = null;          // mudanças registradas pela planilha (null = sem planilha ao vivo)
  let recibos = null;            // comprovantes de pagamento (null = sem planilha ao vivo)
  let fonte = 'copia';          // 'copia' (data/dados.js) ou 'vivo' (planilha)
  let lidoEm = null;
  let senha = localStorage.getItem('senha') || '';
  let editor = localStorage.getItem('editor') || '';   // de quem é a senha (Bruce, João ou Lukka)
  // senha antiga da família (de antes dos editores): esquece
  if (senha && !editor) { senha = ''; localStorage.removeItem('senha'); }
  let EDITORES = ['Bruce', 'João', 'Lukka'];          // a lista certa vem da planilha
  let eu = localStorage.getItem('eu') || '';
  let modo = 'direto';
  let ord = { campo: 'data', dir: -1 };
  let salvando = 0;
  let versao = null;             // "sinal" de mudança da planilha (ver vigiar())
  let escritas = 0;              // quantas vezes este navegador gravou na planilha

  const podeEditar = () => !!API && !!senha && !!editor && fonte === 'vivo';
  function esquecerSenha() { senha = ''; editor = ''; localStorage.removeItem('senha'); localStorage.removeItem('editor'); }
  const juntar = (l, e = 'e') => l.length > 1 ? l.slice(0, -1).join(', ') + ' ' + e + ' ' + l[l.length - 1] : (l[0] || '');

  function definirDados(d) {
    PESSOAS = (d.pessoas || []).map(p => typeof p === 'string' ? p : p.nome);
    jogos = d.jogos.map(j => ({ ...j, pagaram: j.pagaram || [], obs: j.obs || '' }));
    historico = Array.isArray(d.historico) ? d.historico : null;
    recibos = Array.isArray(d.recibos) ? d.recibos : null;
    if (Array.isArray(d.editores) && d.editores.length) EDITORES = d.editores;
    document.querySelectorAll('.nomes-editores').forEach(el => { el.textContent = juntar(EDITORES); });
    if (d.versao) versao = d.versao;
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
    escritas++;
    const r = await fetch(API, { method: 'POST', body: JSON.stringify({ autor: eu, ...payload, senha }) });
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
    if (fonte === 'vivo' && !pix) carregarPix();
  }

  // ---------- chaves Pix (abertas: qualquer um pode pagar pelo site) ----------
  let pix = null;               // [{pessoa, chave}] depois de entrar
  let pixCarregando = false;
  const chavePix = p => pix && (pix.find(x => x.pessoa === p) || {}).chave;

  async function carregarPix() {
    if (!API || pixCarregando) return;
    pixCarregando = true; renderPix();
    try { pix = (await chamar({ acao: 'pix' })).pix || []; }
    catch (e) {
      pix = null;
      if (/senha/i.test(e.message)) esquecerSenha();
      toast('Não consegui ler as chaves Pix: ' + e.message);
    }
    pixCarregando = false;
    renderTudo();
  }

  function renderPix() {
    const card = $('#card-pix');
    card.hidden = !API;
    if (!API) return;
    card.classList.toggle('trancado', !pix);
    if (pixCarregando) { $('#lista-pix').innerHTML = '<p class="dica">Carregando…</p>'; return; }
    if (!pix) {
      $('#lista-pix').innerHTML = '<p class="dica">Não consegui ler as chaves agora.</p><button class="btn" id="btn-ver-pix">Tentar de novo</button>';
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

  async function copiar(texto, ok) {
    try { await navigator.clipboard.writeText(texto); toast(ok); }
    catch { toast('Não consegui copiar. Selecione o texto e copie à mão.'); }
  }

  document.addEventListener('click', e => {
    const c = e.target.closest('[data-copiar]');
    if (c) { copiar(c.dataset.copiar, 'Chave Pix copiada.'); return; }
    if (e.target.closest('#btn-ver-pix')) carregarPix();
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
        if (/senha/i.test(e.message)) esquecerSenha();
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
    for (const [id, vazio] of [['#f-pessoa', 'Participante'], ['#f-conta', 'Conta']]) {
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
    b.textContent = podeEditar() ? `Sair (${editor})` : 'Editar';
    b.title = podeEditar() ? `Editando como ${editor}` : 'Entrar com a senha de editor';
    b.classList.toggle('btn-primario', !podeEditar());
    document.body.classList.toggle('editando', podeEditar());
    $('#rodape').innerHTML = fonte === 'vivo'
      ? 'Dados ao vivo da planilha "Familia." O que você muda aqui vai direto para ela.'
      : `Cópia da planilha "Familia." de ${SNAP.geradoEm.split('-').reverse().join('/')}.` + (API ? '' : ' Para editar pelo site, ligue o Apps Script (veja o README).');
  }

  $('#btn-editar').addEventListener('click', () => {
    if (podeEditar()) { esquecerSenha(); renderTudo(); toast('Você saiu da edição.'); return; }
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
      const r = await chamar({ acao: 'verificar' });
      if (!r.editor) throw new Error('Senha errada.');
      editor = r.editor;
      localStorage.setItem('senha', s); localStorage.setItem('editor', editor);
      $('#dlg-senha').close();
      renderTudo();
      toast(`Pronto, ${editor}: você pode editar.`);
      const depois = $('#dlg-senha')._depois; if (depois) depois();
    } catch (err) {
      esquecerSenha();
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
  const abrirHash = () => {
    let h = location.hash.slice(1);
    if (h === 'correcoes') h = 'historico'; // endereço antigo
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
      { rot: 'Total gasto', val: R$(total), det: `média de ${R$(total / (jogos.length || 1))} por jogo` },
      { rot: 'Economia dividindo', val: R$(divididos.reduce((s, j) => s + j.preco * (j.participantes.length - 1), 0)), det: 'o que se pagaria comprando cada um o seu' },
      { rot: 'Em aberto', val: R$(emAberto), det: `${jogos.filter(j => j.aberto).length} jogo(s) com alguém devendo · ver acertos →`, ir: 'acertos' },
    ];
    if (eu) kpis.splice(1, 0, { rot: `Saldo de ${eu}`, val: `<span class="${sinal(saldo[eu])}">${R$(saldo[eu])}</span>`, det: saldo[eu] > 0.005 ? 'tem a receber' : saldo[eu] < -0.005 ? 'tem a pagar' : 'tudo certo', ir: 'acertos' });
    $('#kpis').innerHTML = kpis.map(k => {
      const dentro = `<div class="rot">${esc(k.rot)}</div><div class="val">${k.val}</div><div class="det">${esc(k.det)}</div>`;
      return k.ir ? `<a class="kpi kpi-link" href="#${k.ir}">${dentro}</a>` : `<div class="kpi">${dentro}</div>`;
    }).join('');

    const linhas = PESSOAS.map(p => {
      const meus = jogos.filter(j => j.participantes.includes(p));
      // divididos = jogos com mais de uma pessoa (o "Dinheiro compartilhado" da planilha); só seus = o resto
      const div = meus.filter(j => j.participantes.length > 1), so = meus.filter(j => j.participantes.length === 1);
      const soma = l => l.reduce((s, j) => s + j.cota, 0);
      // créditos (regra 7): cada jogo dividido que ficou na conta de outra pessoa = abriu mão = 1 crédito
      const cred = div.filter(j => j.conta !== p).length;
      return { p, n: meus.length, nDiv: div.length, vDiv: soma(div), nSo: so.length, vSo: soma(so), cred, naConta: div.length - cred,
        parte: soma(meus), pagou: jogos.filter(j => j.conta === p).reduce((s, j) => s + j.preco, 0), saldo: saldo[p] };
    }).sort((a, b) => b.parte - a.parte);
    const maxParte = Math.max(...linhas.map(l => l.parte), 1);
    $('#tab-pessoas tbody').innerHTML = linhas.map(l => `
      <tr class="${l.p === eu ? 'destaque' : ''}" data-p="${esc(l.p)}">
        <td class="nome-jogo"><button class="link-pessoa" data-ver="${esc(l.p)}" title="Ver os jogos de ${esc(l.p)}"><span class="ponto" style="--c:${cor(l.p)}"></span>${esc(l.p)}</button></td>
        <td class="num">${l.n}</td>
        <td class="num">${R$(l.vDiv)}<span class="qtd-jogos">${l.nDiv} jogo${l.nDiv === 1 ? '' : 's'}</span></td>
        <td class="num">${R$(l.vSo)}<span class="qtd-jogos">${l.nSo} jogo${l.nSo === 1 ? '' : 's'}</span></td>
        <td class="num"><div class="com-barra"><span>${R$(l.parte)}</span><span class="mini" style="--w:${(l.parte / maxParte * 100).toFixed(1)}%;--c:${cor(l.p)}"></span></div></td>
        <td class="num">${R$(l.pagou)}</td>
        <td class="num"><strong class="creditos">${l.cred}</strong><span class="qtd-jogos">${l.naConta} na sua conta</span></td>
        <td class="num ${sinal(l.saldo)}">${l.saldo > 0.005 ? '+' : ''}${R$(l.saldo)}</td>
      </tr>`).join('');

    renderGrafico();
  }

  // clicar numa pessoa da tabela abre a aba Jogos filtrada por ela; passar o mouse destaca no gráfico
  $('#tab-pessoas').addEventListener('click', e => {
    const b = e.target.closest('[data-ver]'); if (!b) return;
    limparFiltros();
    $('#f-pessoa').value = b.dataset.ver;
    renderJogos();
    irPara('jogos');
    window.scrollTo({ top: 0 });
  });
  $('#tab-pessoas').addEventListener('mouseover', e => { const tr = e.target.closest('tr[data-p]'); if (tr) destacar(tr.dataset.p); });
  $('#tab-pessoas').addEventListener('mouseleave', () => destacar(null));

  // ---------- gráfico: parte de cada um por mês (barras empilhadas) ----------
  let dadosMes = {}, mesesGrafico = [], totaisGrafico = {};
  let focoFixo = null;     // pessoa fixada com clique na legenda
  let focoAtual = null;
  let mexeuGrafico = false;

  function renderGrafico() {
    const g = $('#grafico');
    const datas = jogos.map(j => j.data).filter(Boolean).sort();
    if (!datas.length) { g.innerHTML = ''; $('#leg-grafico').innerHTML = ''; return; }
    const ini = datas[0].slice(0, 7), fim = datas[datas.length - 1].slice(0, 7);
    const meses = [];
    for (let [y, m] = ini.split('-').map(Number); `${y}-${String(m).padStart(2, '0')}` <= fim; m === 12 ? (y++, m = 1) : m++) meses.push(`${y}-${String(m).padStart(2, '0')}`);
    mesesGrafico = meses;
    dadosMes = {};
    for (const k of meses) dadosMes[k] = { total: 0, por: {}, jogos: [] };
    for (const j of jogos) {
      const d = j.data && dadosMes[j.data.slice(0, 7)];
      if (!d) continue;
      const quem = eu ? j.participantes.filter(p => p === eu) : j.participantes;
      if (!quem.length) continue;
      d.jogos.push(j);
      for (const p of quem) { d.por[p] = (d.por[p] || 0) + j.cota; d.total += j.cota; }
    }
    totaisGrafico = {};
    for (const p of PESSOAS) totaisGrafico[p] = meses.reduce((s, k) => s + (dadosMes[k].por[p] || 0), 0);

    const ordem = eu ? [eu] : PESSOAS;
    const max = Math.max(...meses.map(k => dadosMes[k].total), 1);
    const H = 160;
    const ultimo = meses[meses.length - 1];
    const maior = meses.reduce((a, k) => dadosMes[k].total > dadosMes[a].total ? k : a, meses[0]);
    g.innerHTML = meses.map(k => {
      const d = dadosMes[k], mm = k.slice(5);
      const marco = ['01', '04', '07', '10'].includes(mm) || k === meses[0] || k === ultimo;
      const segs = ordem.filter(p => d.por[p] > 0.004)
        .map(p => `<span class="seg-p" data-p="${esc(p)}" style="height:${(d.por[p] / max * H).toFixed(1)}px;background:${cor(p)}"></span>`).join('');
      // rótulo só no mês mais alto e no último, o resto aparece ao passar o mouse
      const rotulo = (k === maior || k === ultimo) && d.total ? 'R$ ' + Math.round(d.total) : '';
      return `<div class="barra${marco ? ' marco' : ''}" data-k="${k}" tabindex="0" aria-label="${mesAno(k)}: ${R$(d.total)}">
        <span class="v">${rotulo}</span>
        <div class="pilha">${segs}</div>
        <span class="m">${MESES[+mm - 1]}${mm === '01' || k === meses[0] ? '<br>' + k.slice(0, 4) : '<br>&nbsp;'}</span></div>`;
    }).join('');

    if (focoFixo && (eu || !PESSOAS.includes(focoFixo))) focoFixo = null;
    $('#leg-grafico').innerHTML = eu ? '' : PESSOAS.map(p => `
      <button class="leg-item${focoFixo === p ? ' ativo' : ''}" data-p="${esc(p)}" aria-pressed="${focoFixo === p}" title="Clique para fixar o destaque">
        <span class="ponto" style="--c:${cor(p)}"></span>${esc(p)}<span class="leg-val">${R$(totaisGrafico[p])}</span>
      </button>`).join('');
    destacar(null);
    ajustarGrafico();
  }

  // cabe na tela quando dá; se não couber, rola e abre no mês mais recente
  function ajustarGrafico() {
    const g = $('#grafico');
    if (!g.clientWidth) return;
    const n = g.children.length || 1;
    g.classList.toggle('compacto', g.clientWidth / n < 34);
    if (!mexeuGrafico) g.scrollLeft = g.scrollWidth;
  }
  new ResizeObserver(ajustarGrafico).observe($('#grafico'));
  // depois que a pessoa rola o gráfico na mão, ele para de voltar sozinho para o fim
  ['wheel', 'touchstart', 'pointerdown', 'keydown'].forEach(ev => $('#grafico').addEventListener(ev, () => { mexeuGrafico = true; }, { passive: true }));

  function destacar(p) {
    focoAtual = p || focoFixo || null;
    $$('#grafico .seg-p').forEach(s => s.classList.toggle('apagado', !!focoAtual && s.dataset.p !== focoAtual));
    $$('#leg-grafico .leg-item').forEach(b => {
      b.classList.toggle('apagado', !!focoAtual && b.dataset.p !== focoAtual);
      b.classList.toggle('ativo', b.dataset.p === focoFixo);
      b.classList.toggle('foco', b.dataset.p === focoAtual);
      b.setAttribute('aria-pressed', b.dataset.p === focoFixo);
    });
    $('#dica-meses').textContent = eu ? `Parte de ${eu} em cada mês`
      : focoAtual ? `${focoAtual}: ${R$(totaisGrafico[focoAtual] || 0)} no período, somando a parte de cada jogo`
      : 'Parte de cada um nos jogos de cada mês';
  }

  const leg = $('#leg-grafico');
  leg.addEventListener('mouseover', e => { const b = e.target.closest('.leg-item'); if (b) destacar(b.dataset.p); });
  leg.addEventListener('focusin', e => { const b = e.target.closest('.leg-item'); if (b) destacar(b.dataset.p); });
  leg.addEventListener('mouseleave', () => destacar(null));
  leg.addEventListener('focusout', () => destacar(null));
  leg.addEventListener('click', e => {
    const b = e.target.closest('.leg-item'); if (!b) return;
    focoFixo = focoFixo === b.dataset.p ? null : b.dataset.p;
    destacar(b.dataset.p);
  });

  function mostrarDica(barra, pSeg) {
    const k = barra.dataset.k, d = dadosMes[k], t = $('#dica-grafico');
    if (!d) return;
    const pessoas = Object.entries(d.por).sort((a, b) => b[1] - a[1]);
    const nomes = d.jogos.map(j => j.nome);
    const realce = pSeg || focoAtual;
    t.innerHTML = `<div class="dg-topo"><strong>${mesAno(k)}</strong><span>${R$(d.total)}</span></div>` + (d.total
      ? (eu ? '' : `<ul>${pessoas.map(([p, v]) => `<li class="${realce && realce !== p ? 'apagado' : ''}${realce === p ? ' aqui' : ''}"><span class="ponto" style="--c:${cor(p)}"></span><span>${esc(p)}</span><span>${R$(v)}</span></li>`).join('')}</ul>`)
        + `<div class="dg-jogos">${nomes.slice(0, 4).map(esc).join(' · ')}${nomes.length > 4 ? ` e mais ${nomes.length - 4}` : ''}</div>`
      : '<div class="dg-jogos">Nenhum jogo neste mês</div>');
    t.hidden = false;
    const wrap = barra.closest('.grafico-wrap').getBoundingClientRect(), b = barra.getBoundingClientRect();
    const meio = b.left + b.width / 2 - wrap.left;
    let x = meio < wrap.width / 2 ? b.right - wrap.left + 8 : b.left - wrap.left - t.offsetWidth - 8;
    t.style.left = Math.max(0, Math.min(x, wrap.width - t.offsetWidth)) + 'px';
  }
  const esconderDica = () => { $('#dica-grafico').hidden = true; };
  const graf = $('#grafico');
  graf.addEventListener('mouseover', e => { const b = e.target.closest('.barra'); if (b) mostrarDica(b, e.target.closest('.seg-p')?.dataset.p); });
  graf.addEventListener('focusin', e => { const b = e.target.closest('.barra'); if (b) mostrarDica(b); });
  graf.addEventListener('mouseleave', esconderDica);
  graf.addEventListener('focusout', esconderDica);
  graf.addEventListener('scroll', esconderDica);

  // ---------- acertos ----------
  $$('.seg button').forEach(b => b.addEventListener('click', () => {
    modo = b.dataset.modo;
    $$('.seg button').forEach(x => x.setAttribute('aria-pressed', x === b));
    renderAcertos();
  }));

  let listaAcertos = [];
  // comprovante aguardando quem recebeu, ou force pay aguardando aprovação
  const pendente = (de, para) => recibos && recibos.find(r => r.situacao.startsWith('Aguardando') && r.de === de && r.para === para);
  // FORCE PAY: pago sem comprovante; só vale quando TODOS os editores aprovam (quem pede já conta)
  const ehForce = r => r.tipo === 'FORCE PAY';
  const aprovacoesDe = r => { const l = [...(r.aprovacoes || [])]; if (EDITORES.includes(r.pedido) && !l.includes(r.pedido)) l.unshift(r.pedido); return l; };
  const faltamForce = r => EDITORES.filter(p => !aprovacoesDe(r).includes(p));
  const aprovou = r => !!editor && aprovacoesDe(r).includes(editor);
  const podeAprovar = r => podeEditar() && editor !== r.de && !aprovou(r);
  const quandoBR = iso => { const d = new Date(iso); return `${dataBR(diaLocal(d)).slice(0, 5)} às ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`; };

  function renderAcertos() {
    listaAcertos = modo === 'direto' ? acertosDiretos() : acertosSimplificados();
    if (eu) listaAcertos = listaAcertos.filter(a => a.de === eu || a.para === eu);
    // contador na aba: quantos acertos estão pendentes (de quem você escolheu em "Eu sou", ou de todos)
    const pend = acertosDiretos().filter(a => !eu || a.de === eu || a.para === eu).length;
    const badge = $('#badge-acertos');
    badge.hidden = !pend; badge.textContent = pend;
    badge.title = `${pend} acerto(s) pendente(s)`;
    $('#dica-modo').textContent = modo === 'direto'
      ? 'Cada um paga direto para o dono da conta de cada jogo, com o que um deve ao outro já descontado. Em "Pagar com Pix" sai o QR code com o valor certo; depois de pagar, anexe o comprovante e um editor confere e confirma.'
      : 'Junta todos os saldos e chega no menor número de Pix. Para pagar com comprovante, use o modo "Por jogo".';
    // quem escolheu "Eu sou" vê no topo o que tem para confirmar
    // editor vê no topo o que tem para conferir (comprovantes que não são dele e force pays sem a sua aprovação)
    const meus = podeEditar() && recibos ? recibos.filter(r => r.situacao === 'Aguardando' && r.de !== editor) : [];
    const aprovar = podeEditar() && recibos ? recibos.filter(r => ehForce(r) && r.situacao === 'Aguardando aprovação' && podeAprovar(r)) : [];
    $('#aviso-confirmar').innerHTML = (meus.length ? `<div class="aviso-conf">
        <strong>${meus.length === 1 ? 'Tem 1 comprovante para conferir' : `Tem ${meus.length} comprovantes para conferir`}</strong>
        <span>Veja se o dinheiro caiu na conta de quem recebeu e clique em <em>Recebi</em>. Os jogos só ficam pagos depois disso.</span>
      </div>` : '') + (aprovar.length ? `<div class="aviso-conf aviso-force">
        <strong>${aprovar.length === 1 ? 'Tem 1 force pay esperando a sua aprovação' : `Tem ${aprovar.length} force pays esperando a sua aprovação`}</strong>
        <span>Alguém pediu para marcar um acerto como pago sem comprovante. Só aprove se você sabe que o pagamento aconteceu.</span>
      </div>` : '');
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
      const rec = a.jogos && pendente(a.de, a.para);
      const btn = a.jogos && API && !rec ? `<button class="btn btn-primario btn-pagar" data-pagar="${i}">Pagar com Pix</button>` : '';
      const ch = chavePix(a.para);
      const btnPix = ch ? `<button class="btn-pix" data-copiar="${esc(ch)}" title="${esc(ch)}">Copiar chave de ${esc(a.para)}</button>` : '';
      const btnMsg = `<button class="btn-pix" data-msg="${i}" title="Texto pronto para mandar no WhatsApp">Copiar mensagem</button>`;
      // opção de admin: só aparece no modo edição
      const btnForce = a.jogos && podeEditar() && !rec && !EDITORES.includes(a.de) ? `<button class="btn-pix btn-force" data-forcar="${i}" title="Marcar como pago sem comprovante (precisa da aprovação de ${juntar(EDITORES)})">Force pay</button>` : '';
      return `<div class="acerto ${eu && (a.de === eu || a.para === eu) ? 'meu' : ''}">
        <div class="acerto-linha">
          <div><span class="quem">${esc(a.de)}</span><span class="seta">paga para</span><span class="quem">${esc(a.para)}</span></div>
          <div class="acerto-linha"><span class="valor">${R$(a.valor)}</span>${btnMsg}${btnPix}${btnForce}${btn}</div>
        </div>${rec ? reciboStatus(rec) : ''}${det}</div>`;
    }).join('');
  }

  // faixa "comprovante enviado, aguardando confirmação" (no acerto e na lista de comprovantes)
  function acoesRecibo(r) {
    if (ehForce(r)) {
      if (!podeEditar()) return '';
      const a = [];
      if (podeAprovar(r)) a.push(`<button class="btn btn-ok" data-responder="aprovar" data-id="${esc(r.id)}">Aprovar</button>`);
      if (editor !== r.pedido && !aprovou(r)) a.push(`<button class="btn btn-perigo btn-peq" data-responder="recusar" data-id="${esc(r.id)}">Recusar</button>`);
      if (editor === r.pedido) a.push(`<button class="btn-pix" data-responder="cancelar" data-id="${esc(r.id)}">Cancelar pedido</button>`);
      return a.join('');
    }
    // comprovante: qualquer editor confere (menos quem pagou); quem pagou pode cancelar o envio
    const acoes = [`<button class="btn-pix" data-comprovante="${esc(r.id)}">Ver comprovante</button>`];
    if (podeEditar() && editor !== r.de) acoes.push(`<button class="btn btn-ok" data-responder="confirmar" data-id="${esc(r.id)}">Recebi ✓</button>`,
      `<button class="btn btn-perigo btn-peq" data-responder="recusar" data-id="${esc(r.id)}">Não recebi</button>`);
    else if (podeEditar() ? editor === r.de : eu === r.de) acoes.push(`<button class="btn-pix" data-responder="cancelar" data-id="${esc(r.id)}">Cancelar envio</button>`);
    return acoes.join('');
  }

  function reciboStatus(r) {
    if (ehForce(r)) {
      const aprov = aprovacoesDe(r), n = aprov.length, falta = faltamForce(r);
      const sua = !podeEditar() ? ` Só os editores (${esc(juntar(EDITORES))}) aprovam.` : aprovou(r) ? ' Você já aprovou.' : '';
      return `<div class="rec-status">
        <span class="sit sit-force">FORCE PAY · ${n} de ${EDITORES.length}</span>
        <span class="rec-txt">${esc(r.pedido)} pediu para marcar como pago <strong>sem comprovante</strong>: “${esc(r.motivo)}”.
          ${n ? `Aprovado por ${esc(juntar(aprov))}.` : ''} ${falta.length ? `Falta: ${esc(juntar(falta))}.` : ''}${sua}</span>
        <span class="rec-acoes">${acoesRecibo(r)}</span>
      </div>`;
    }
    const falta = podeEditar() && editor === r.para ? 'Falta você confirmar.'
      : podeEditar() && editor !== r.de ? `Confira se caiu na conta de ${esc(r.para)} e confirme.`
      : `Falta um editor (${esc(juntar(EDITORES, 'ou'))}) conferir e confirmar.`;
    return `<div class="rec-status">
      <span class="sit sit-aguardando">Aguardando ${esc(r.para)}</span>
      <span class="rec-txt">${esc(r.de)} mandou o comprovante de ${R$(r.valor)} em ${quandoBR(r.criado)}. ${falta}</span>
      <span class="rec-acoes">${acoesRecibo(r)}</span>
    </div>`;
  }

  function mensagem(a) {
    const linhas = [`Oi, ${a.de}! Deu ${R$(a.valor)} para ${a.para}.`];
    if (a.jogos) {
      for (const j of a.jogos) linhas.push(`• ${j.nome} (${mesAno(j.data)}): ${R$(j.cota)}`);
      for (const j of a.contra) linhas.push(`• menos ${j.nome} (${mesAno(j.data)}), que ${a.para} te deve: -${R$(j.cota)}`);
    } else linhas.push('(acerto geral, juntando todos os saldos)');
    const ch = chavePix(a.para);
    if (ch) {
      linhas.push(`Pix de ${a.para}: ${ch}`);
      const cc = copiaECola(a);
      if (cc) linhas.push('', 'Pix copia e cola (o valor já vem preenchido):', cc);
    }
    if (a.jogos) linhas.push('', 'Depois de pagar, mande o comprovante pelo site (Acertos → Pagar com Pix).');
    return linhas.join('\n');
  }

  function copiaECola(a) {
    const ch = chavePix(a.para);
    if (!ch || !window.PixBR) return '';
    try {
      const { chave } = PixBR.normalizarChave(ch);
      return PixBR.copiaECola({ chave, nome: a.para, valor: r2(a.valor), txid: PixBR.codigo(a.de, a.para), info: 'Jogos da Familia' });
    } catch { return ''; }
  }

  // ações que precisam da senha: pede a senha antes, se for o caso
  const comSenha = fn => { if (podeEditar()) fn(); else pedirSenha(fn); };

  $('#lista-acertos').addEventListener('click', e => {
    const m = e.target.closest('[data-msg]');
    if (m) {
      const a = listaAcertos[+m.dataset.msg];
      copiar(mensagem(a), chavePix(a.para) ? 'Mensagem copiada, com o Pix.' : 'Mensagem copiada.');
      return;
    }
    const f = e.target.closest('[data-forcar]');
    if (f) { const a = listaAcertos[+f.dataset.forcar]; comSenha(() => abrirForce(a)); return; }
    const b = e.target.closest('[data-pagar]'); if (!b) return;
    const a = listaAcertos[+b.dataset.pagar];
    abrirPagar(a);   // pagar é aberto a todos
  });

  // ---------- force pay (sem comprovante, com a aprovação de todos os editores) ----------
  const dlgForce = $('#dlg-force');
  function abrirForce(a) {
    dlgForce._a = a;
    $('#force-titulo').textContent = `Force pay: ${a.de} → ${a.para}, ${R$(a.valor)}`;
    $('#force-jogos').textContent = a.jogos.map(j => j.nome).join(', ');
    $('#force-motivo').value = '';
    $('#force-erro').textContent = '';
    $('#force-quem').textContent = `Pedido por ${editor} (já conta como a sua aprovação). Depois falta a aprovação de ${juntar(EDITORES.filter(p => p !== editor))}.`;
    dlgForce.showModal();
    $('#force-motivo').focus();
  }
  $('#form-force').addEventListener('submit', async e => {
    e.preventDefault();
    const a = dlgForce._a, motivo = $('#force-motivo').value.trim(), btn = $('#btn-force-ok');
    if (motivo.length < 5) { $('#force-erro').textContent = 'Escreva o motivo (ex.: "pagou em dinheiro").'; return; }
    btn.disabled = true;
    try {
      const itens = [...a.jogos.map(j => ({ ...ref(j), pessoa: a.de })), ...a.contra.map(j => ({ ...ref(j), pessoa: a.para }))];
      await enviar({ acao: 'forcar', de: a.de, para: a.para, valor: r2(a.valor), itens, motivo });
      dlgForce.close();
      toast(`Force pay pedido. Falta a aprovação de ${juntar(EDITORES.filter(p => p !== editor))}.`);
    } catch (err) {
      $('#force-erro').textContent = 'Não registrou: ' + err.message;
    } finally { btn.disabled = false; }
  });

  // ---------- pagar com Pix + comprovante ----------
  const TIPOS_ARQ = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'];
  const MAX_ARQ = 10 * 1024 * 1024;
  const tamanho = b => b > 1e6 ? (b / 1048576).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB';
  const dlgPagar = $('#dlg-pagar');

  async function abrirPagar(a) {
    if (!pix) await carregarPix();
    const d = dlgPagar;
    d._a = a; d._txid = PixBR.codigo(a.de, a.para); d._arq = null;
    $('#pagar-titulo').textContent = `${a.de} paga ${R$(a.valor)} para ${a.para}`;
    $('#pagar-jogos').textContent = a.jogos.map(j => j.nome).join(', ') + (a.contra.length ? ` (já descontado o que ${a.para} deve: ${a.contra.map(j => j.nome).join(', ')})` : '');
    const ch = chavePix(a.para), cc = copiaECola(a);
    $('#pagar-pix').hidden = !cc;
    $('#pagar-sem-pix').hidden = !!cc;
    if (cc) {
      $('#pix-qr').innerHTML = PixBR.qrSVG(cc);
      $('#pix-cc').value = cc;
      const { tipo } = PixBR.normalizarChave(ch);
      $('#pix-tipo').innerHTML = `Vai para a chave de <strong>${esc(a.para)}</strong> (${esc(tipo)}: ${esc(ch)}). Antes de confirmar no banco, veja se o nome que aparece é o de ${esc(a.para)}.`;
    } else {
      $('#pagar-sem-pix').textContent = `${a.para} não tem chave Pix no quadro "Pix" da planilha. Pague como vocês combinarem e anexe o comprovante.`;
    }
    const quem = podeEditar() ? editor : eu;
    $('#pagar-quem').textContent = !quem || quem === a.de ? '' : `Você está como ${quem}${podeEditar() ? ' (editor)' : ' em "Eu sou"'}. O comprovante fica registrado como enviado por ${quem}.`;
    mostrarArquivo(null);
    $('#pagar-erro').textContent = '';
    d.showModal();
  }

  $('#btn-copiar-cc').addEventListener('click', () => copiar($('#pix-cc').value, 'Pix copia e cola copiado. Cole no app do banco.'));

  function mostrarArquivo(arq) {
    dlgPagar._arq = arq;
    const p = $('#arq-previa');
    if (p._url) URL.revokeObjectURL(p._url);
    p._url = null;
    p.hidden = !arq;
    $('#drop').classList.toggle('tem', !!arq);
    $('#drop-texto').innerHTML = arq ? 'Trocar o comprovante' : 'Escolha, arraste ou cole (Ctrl+V) o comprovante do banco: <strong>PDF ou imagem</strong>';
    if (!arq) { p.innerHTML = ''; return; }
    const img = arq.tipo.startsWith('image/') && !/hei[cf]/.test(arq.tipo);
    if (img) p._url = URL.createObjectURL(arq.blob);
    p.innerHTML = `${img ? `<img src="${p._url}" alt="">` : '<span class="arq-icone">PDF</span>'}<span><strong>${esc(arq.nome)}</strong><br><span class="dica">${tamanho(arq.blob.size)}</span></span>`;
  }

  // imagem grande vira JPEG menor (comprovante é texto: 2000 px sobra)
  async function reduzir(f) {
    const img = await createImageBitmap(f);
    const esc2 = Math.min(1, 2000 / Math.max(img.width, img.height));
    if (esc2 === 1 && f.size < 1.5e6) return null;
    const c = document.createElement('canvas');
    c.width = Math.round(img.width * esc2); c.height = Math.round(img.height * esc2);
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
    return await new Promise(ok => c.toBlob(ok, 'image/jpeg', 0.85));
  }

  async function escolherArquivo(f) {
    $('#pagar-erro').textContent = '';
    if (!f) return;
    let tipo = (f.type || '').toLowerCase();
    if (!tipo && /\.pdf$/i.test(f.name)) tipo = 'application/pdf';
    if (!tipo && /\.hei[cf]$/i.test(f.name)) tipo = 'image/heic';
    if (tipo === 'image/jpg') tipo = 'image/jpeg';
    if (!TIPOS_ARQ.includes(tipo)) { $('#pagar-erro').textContent = 'Use PDF ou imagem (JPG, PNG).'; return; }
    let blob = f;
    if (tipo.startsWith('image/')) {
      try { const menor = await reduzir(f); if (menor) { blob = menor; tipo = 'image/jpeg'; } } catch { /* o navegador não abre esse formato: manda como veio */ }
    }
    if (blob.size > MAX_ARQ) { $('#pagar-erro').textContent = `O arquivo tem ${tamanho(blob.size)}; o máximo é 10 MB.`; return; }
    const nome = (f.name && f.name !== 'image.png' ? f.name : 'comprovante') .replace(/\.[^.]+$/, '') + (tipo === 'application/pdf' ? '.pdf' : tipo === 'image/jpeg' ? '.jpg' : '.' + tipo.split('/')[1]);
    mostrarArquivo({ nome, tipo, blob });
  }

  $('#arq-comprovante').addEventListener('change', e => { escolherArquivo(e.target.files[0]); e.target.value = ''; });
  const drop = $('#drop');
  ['dragenter', 'dragover'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('sobre'); }));
  ['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, () => drop.classList.remove('sobre')));
  drop.addEventListener('drop', e => { e.preventDefault(); escolherArquivo(e.dataTransfer.files[0]); });
  document.addEventListener('paste', e => {
    if (!dlgPagar.open) return;
    const f = [...(e.clipboardData && e.clipboardData.files || [])][0];
    if (f) { e.preventDefault(); escolherArquivo(f); }
  });

  const paraBase64 = blob => new Promise((ok, erro) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result).split(',')[1] || '');
    r.onerror = () => erro(r.error || new Error('Não consegui ler o arquivo'));
    r.readAsDataURL(blob);
  });

  // manda direto (fora do "salvar") para mostrar o erro dentro da janela
  async function enviar(payload) {
    salvando++; renderStatus();
    const p = fila.then(() => chamar(payload));
    fila = p.catch(() => {});
    try {
      const r = await p;
      lidoEm = new Date(); definirDados(r.dados);
      return r;
    } catch (e) {
      if (/senha/i.test(e.message)) esquecerSenha();
      throw e;
    } finally { salvando--; renderTudo(); }
  }

  $('#form-pagar').addEventListener('submit', async e => {
    e.preventDefault();
    const d = dlgPagar, a = d._a, arq = d._arq, btn = $('#btn-paguei');
    if (!arq) { $('#pagar-erro').textContent = 'Anexe o comprovante do banco (PDF ou imagem) para registrar o pagamento.'; return; }
    if (!eu && !podeEditar()) { $('#pagar-erro').textContent = 'Escolha quem você é em "Eu sou", no topo do site.'; return; }
    btn.disabled = true; btn.textContent = 'Enviando…';
    try {
      const itens = [...a.jogos.map(j => ({ ...ref(j), pessoa: a.de })), ...a.contra.map(j => ({ ...ref(j), pessoa: a.para }))];
      const base64 = await paraBase64(arq.blob);
      await enviar({ acao: 'recibo', de: a.de, para: a.para, valor: r2(a.valor), itens, txid: d._txid, arquivo: { nome: arq.nome, tipo: arq.tipo, base64 } });
      d.close(); mostrarArquivo(null);
      toast(`Comprovante enviado. Agora um editor (${juntar(EDITORES, 'ou')}) confere e confirma.`);
    } catch (err) {
      $('#pagar-erro').textContent = 'Não enviou: ' + err.message;
    } finally { btn.disabled = false; btn.textContent = 'Já paguei'; }
  });

  // ---------- comprovantes ----------
  const SIT_CLASSE = {
    'Aguardando': 'aguardando', 'Confirmado': 'confirmado', 'Não recebido': 'recusado', 'Cancelado': 'cancelado',
    'Aguardando aprovação': 'aguardando', 'Force pay aprovado': 'confirmado', 'Force pay recusado': 'recusado',
  };
  const rotuloSit = r => r.situacao === 'Aguardando' ? `Aguardando ${r.para}`
    : r.situacao === 'Aguardando aprovação' ? `Aguardando aprovação (${aprovacoesDe(r).length}/${EDITORES.length})` : r.situacao;
  let recTodos = false;

  function renderRecibos() {
    const el = $('#lista-recibos');
    if (!recibos) { el.innerHTML = `<p class="vazio">${API ? 'Carregando…' : 'Os comprovantes aparecem quando o site está ligado à planilha.'}</p>`; return; }
    // force pay em aberto aparece para todo mundo, porque qualquer um pode aprovar
    let lista = eu ? recibos.filter(r => r.de === eu || r.para === eu || r.pedido === eu || (ehForce(r) && r.situacao.startsWith('Aguardando'))) : recibos;
    if (!lista.length) { el.innerHTML = `<p class="vazio">Nenhum comprovante ${eu ? `de ou para ${esc(eu)} ` : ''}ainda. Eles aparecem aqui quando alguém usa "Pagar com Pix" num acerto.</p>`; return; }
    const LIMITE = 10, total = lista.length;
    if (!recTodos) lista = lista.slice(0, LIMITE);
    el.innerHTML = '<ul class="rec-lista">' + lista.map(r => {
      const force = ehForce(r), aberto = r.situacao.startsWith('Aguardando');
      const resp = r.respondido ? ` · ${/Confirmado|aprovado/.test(r.situacao) ? (force ? 'aprovado' : 'confirmado') : r.situacao === 'Cancelado' ? 'cancelado' : 'respondido'} ${quandoBR(r.respondido)}` : '';
      const info = force
        ? `${esc(r.jogos)}<br>pedido por ${esc(r.pedido)} ${quandoBR(r.criado)}${resp}${aprovacoesDe(r).length ? ` · aprovado por ${esc(juntar(aprovacoesDe(r)))}` : ''}<br>motivo: “${esc(r.motivo)}”`
        : `${esc(r.jogos)}<br>enviado ${quandoBR(r.criado)}${resp}${r.motivo ? ` · “${esc(r.motivo)}”` : ''}`;
      const acoes = aberto ? acoesRecibo(r) : force ? '' : `<button class="btn-pix" data-comprovante="${esc(r.id)}">Ver comprovante</button>`;
      return `<li class="${eu && (r.de === eu || r.para === eu) ? 'meu' : ''} ${force ? 'force' : ''}">
        <div class="rec-topo">
          <span><span class="ponto" style="--c:${cor(r.de)}"></span><strong>${esc(r.de)}</strong> <span class="seta">→</span> <span class="ponto" style="--c:${cor(r.para)}"></span><strong>${esc(r.para)}</strong>${force ? ' <span class="tag-force">FORCE PAY</span>' : ''}</span>
          <span class="valor">${R$(r.valor)}</span>
          <span class="sit sit-${SIT_CLASSE[r.situacao] || 'cancelado'}">${esc(rotuloSit(r))}</span>
        </div>
        <div class="rec-info">${info}</div>
        <div class="rec-acoes">${acoes}</div>
      </li>`;
    }).join('') + '</ul>'
      + (total > LIMITE ? `<button class="btn" id="btn-rec-mais">${recTodos ? 'Mostrar menos' : `Mostrar todos (${total})`}</button>` : '');
  }

  document.addEventListener('click', e => {
    if (e.target.closest('#btn-rec-mais')) { recTodos = !recTodos; renderRecibos(); return; }
    const v = e.target.closest('[data-comprovante]');
    if (v) { comSenha(() => verComprovante(v.dataset.comprovante)); return; }
    const b = e.target.closest('[data-responder]');
    // cancelar o próprio envio não precisa de senha; o resto é de editor
    if (b) (b.dataset.responder === 'cancelar' && !podeEditar() ? responder : (acao, id) => comSenha(() => responder(acao, id)))(b.dataset.responder, b.dataset.id);
  });

  async function verComprovante(id) {
    const r = recibos && recibos.find(x => x.id === id);
    const d = $('#dlg-comprovante'), corpo = $('#comp-corpo');
    $('#comp-titulo').textContent = r ? `${r.de} → ${r.para}: ${R$(r.valor)}` : 'Comprovante';
    if (corpo._url) URL.revokeObjectURL(corpo._url);
    corpo.innerHTML = '<p class="dica">Buscando o comprovante…</p>';
    d.showModal();
    try {
      const { arquivo } = await chamar({ acao: 'comprovante', id });
      const bytes = Uint8Array.from(atob(arquivo.base64), c => c.charCodeAt(0));
      const url = corpo._url = URL.createObjectURL(new Blob([bytes], { type: arquivo.tipo }));
      const img = arquivo.tipo.startsWith('image/') && !/hei[cf]/.test(arquivo.tipo);
      corpo.innerHTML = (img ? `<img src="${url}" alt="Comprovante">`
        : arquivo.tipo === 'application/pdf' ? `<iframe src="${url}" title="Comprovante"></iframe>`
          : '<p class="dica">Este navegador não mostra esse tipo de imagem. Baixe para ver.</p>')
        + `<div class="dlg-acoes"><span class="dica">${esc(arquivo.nome)}</span><span class="esp"></span><a class="btn" href="${url}" download="${esc(arquivo.nome)}">Baixar</a></div>`;
    } catch (err) {
      corpo.innerHTML = `<p class="erro">Não consegui abrir: ${esc(err.message)}</p>`;
    }
  }

  function responder(acao, id) {
    const r = recibos && recibos.find(x => x.id === id);
    if (!r) return;
    const force = ehForce(r), qual = `${r.de} → ${r.para} (${R$(r.valor)})`;
    const falta = faltamForce(r).filter(p => p !== editor);   // quem ainda falta depois de você
    const porOutro = !force && editor && editor !== r.para;    // editor confirmando por quem recebeu
    const t = force ? {
      aprovar: [`Aprovar o force pay?`, `${qual}, sem comprovante. Motivo: “${r.motivo}”. ${!falta.length ? `Com a sua aprovação, ${r.de} fica como pago em: ${r.jogos}.` : `Depois da sua ainda falta: ${juntar(falta)}.`} Só aprove se você sabe que o pagamento aconteceu.`, 'Aprovar'],
      recusar: ['Recusar o force pay?', `O pedido de ${r.pedido} (${qual}) é encerrado e o acerto continua em aberto.`, 'Recusar'],
      cancelar: ['Cancelar o pedido?', `O force pay de ${qual} sai da espera e o acerto continua em aberto.`, 'Cancelar pedido'],
    }[acao] : {
      confirmar: [porOutro ? `${r.para} recebeu ${R$(r.valor)} de ${r.de}?` : `Recebeu ${R$(r.valor)} de ${r.de}?`,
        `${porOutro ? `Confira com ${r.para} se o dinheiro caiu (fica registrado que ${editor} confirmou por ${r.para}).` : 'Confira no extrato do banco.'} Ao confirmar, ${r.de} fica como pago em: ${r.jogos}.`, porOutro ? 'Sim, recebeu' : 'Sim, recebi'],
      recusar: ['O dinheiro não caiu?', `${r.de} vai ver no site que ${porOutro ? r.para + ' não recebeu' : 'você não recebeu'}, e o acerto continua em aberto.`, 'Não recebi'],
      cancelar: ['Cancelar o envio?', `O comprovante de ${R$(r.valor)} para ${r.para} sai da espera e o acerto continua em aberto. Use se mandou o arquivo errado.`, 'Cancelar envio'],
    }[acao];
    if (!t) return;
    const d = $('#dlg-pergunta');
    $('#perg-titulo').textContent = t[0];
    $('#perg-texto').textContent = t[1];
    $('#perg-ok').textContent = t[2];
    $('#perg-ok').className = 'btn ' + (acao === 'confirmar' || acao === 'aprovar' ? 'btn-primario' : 'btn-perigo');
    $('#perg-campo').hidden = acao !== 'recusar';
    $('#perg-motivo').placeholder = force ? 'Ex.: não foi pago em dinheiro' : 'Ex.: não caiu na conta, valor errado';
    $('#perg-motivo').value = '';
    d._fn = () => {
      const extra = acao === 'recusar' ? { motivo: $('#perg-motivo').value.trim() } : {};
      const fechou = acao === 'aprovar' && !falta.length;
      const msg = force
        ? { aprovar: fechou ? `Force pay aprovado: ${r.de} ficou como pago.` : `Aprovado. Falta: ${juntar(falta)}.`, recusar: 'Force pay recusado.', cancelar: 'Pedido cancelado.' }[acao]
        : { confirmar: `Confirmado. ${r.de} ficou como pago nos jogos.`, recusar: `Registrado: ${r.de} vai ver que não caiu.`, cancelar: 'Envio cancelado.' }[acao];
      salvar({ acao, id, ...extra }, () => {
        if (acao === 'aprovar') { r.aprovacoes = [...aprovacoesDe(r), editor]; if (!fechou) return; }
        r.situacao = { confirmar: 'Confirmado', aprovar: 'Force pay aprovado', recusar: force ? 'Force pay recusado' : 'Não recebido', cancelar: 'Cancelado' }[acao];
        r.respondido = new Date().toISOString();
      }, msg);
    };
    d.showModal();
  }
  $('#form-pergunta').addEventListener('submit', e => {
    e.preventDefault();
    const d = $('#dlg-pergunta'); d.close();
    if (d._fn) d._fn();
  });

  // ---------- jogos ----------
  const FILTROS = ['#busca', '#f-pessoa', '#f-conta', '#f-status', '#f-tipo', '#f-idade'];
  FILTROS.forEach(s => $(s).addEventListener('input', renderJogos));
  function limparFiltros() { FILTROS.forEach(s => { $(s).value = ''; }); }

  // atalhos: botões que ligam/desligam um valor dos filtros
  const ATALHOS = [
    ['#f-status', 'aberto', 'Em aberto', j => !!j.aberto],
    ['#f-idade', 'livre', 'Livres', livre],
    ['#f-idade', 'novo', 'Menos de 1 ano', j => !livre(j)],
    ['#f-tipo', 'dividido', 'Divididos', j => j.participantes.length > 1],
  ];
  function renderAtalhos() {
    const algum = FILTROS.some(s => $(s).value);
    $('#atalhos').innerHTML = ATALHOS.map(([s, v, txt, f], i) =>
      `<button class="atalho" data-at="${i}" aria-pressed="${$(s).value === v}">${txt} <span class="qtd">${jogos.filter(f).length}</span></button>`).join('')
      + (algum ? '<button class="atalho limpar" data-limpar>Limpar filtros</button>' : '');
  }
  $('#atalhos').addEventListener('click', e => {
    if (e.target.closest('[data-limpar]')) { limparFiltros(); renderJogos(); return; }
    const b = e.target.closest('[data-at]'); if (!b) return;
    const [s, v] = ATALHOS[+b.dataset.at];
    $(s).value = $(s).value === v ? '' : v;
    renderJogos();
  });
  $$('#tab-jogos th[data-ord]').forEach(th => th.addEventListener('click', () => {
    const c = th.dataset.ord;
    ord = { campo: c, dir: ord.campo === c ? -ord.dir : (c === 'nome' || c === 'conta' ? 1 : -1) };
    renderJogos();
  }));

  let visiveis = [];
  function renderJogos() {
    const q = semAcento($('#busca').value.trim());
    const fp = $('#f-pessoa').value, fc = $('#f-conta').value, fs = $('#f-status').value, ft = $('#f-tipo').value, fi = $('#f-idade').value;
    visiveis = jogos.filter(j =>
      (!q || semAcento(j.nome).includes(q)) && (!fp || j.participantes.includes(fp)) && (!fc || j.conta === fc) &&
      (!fs || (fs === 'aberto') === !!j.aberto) && (!ft || (ft === 'dividido') === (j.participantes.length > 1)) &&
      (!fi || (fi === 'livre') === livre(j)));
    renderAtalhos();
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
        <td class="nome-jogo">${esc(j.nome)}${livre(j) ? ' <span class="tag livre" title="Mais de 1 ano de compra: livre para todos (regra 3.1). Jogos em Beta contam do lançamento oficial.">livre</span>' : ''}${j.obs ? `<div class="obs">${esc(j.obs)}</div>` : ''}</td>
        <td data-conta="${esc(j.conta)}" title="Comprado em ${dataBR(j.data)}">${mesAno(j.data)}</td>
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

  // ---------- histórico ----------
  const DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
  const diaLocal = d => new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
  let histTodos = false;

  function rotuloDia(iso) {
    const hojeIso = hoje();
    const ontem = new Date(); ontem.setDate(ontem.getDate() - 1);
    if (iso === hojeIso) return 'Hoje';
    if (iso === diaLocal(ontem)) return 'Ontem';
    const d = new Date(iso + 'T12:00:00');
    return `${DIAS[d.getDay()]}, ${+iso.slice(8)} de ${MESES[+iso.slice(5, 7) - 1]}.` + (iso.slice(0, 4) !== hojeIso.slice(0, 4) ? ' ' + iso.slice(0, 4) : '');
  }

  function renderHistorico() {
    const el = $('#lista-historico');
    if (!historico) {
      el.innerHTML = `<p class="vazio">${API ? 'Carregando o histórico da planilha…' : 'O histórico aparece quando o site está ligado à planilha.'}</p>`;
      return;
    }
    if (!historico.length) {
      el.innerHTML = '<p class="vazio">Nenhuma mudança registrada ainda. A partir de agora, tudo o que for alterado pelo site aparece aqui.</p>';
      return;
    }
    const LIMITE = 30;
    const itens = histTodos ? historico : historico.slice(0, LIMITE);
    const dias = [];
    for (const h of itens) {
      const d = h.quando ? new Date(h.quando) : null;
      const dia = d ? diaLocal(d) : '';
      if (!dias.length || dias[dias.length - 1].dia !== dia) dias.push({ dia, itens: [] });
      dias[dias.length - 1].itens.push({ ...h, hora: d ? d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '' });
    }
    el.innerHTML = dias.map(g => `
      <div class="hist-dia">
        <h3>${g.dia ? rotuloDia(g.dia) : 'Sem data'}</h3>
        <ol class="hist-lista">${g.itens.map(h => `
          <li class="${eu && h.quem === eu ? 'meu' : ''}">
            <time>${h.hora}</time>
            <span class="hist-txt">${esc(h.texto)}</span>
            ${h.quem ? `<span class="hist-quem"><span class="ponto" style="--c:${cor(h.quem)}"></span>${esc(h.quem)}</span>` : ''}
          </li>`).join('')}
        </ol>
      </div>`).join('')
      + (historico.length > LIMITE ? `<button class="btn" id="btn-hist-mais">${histTodos ? 'Mostrar menos' : `Mostrar todas (${historico.length})`}</button>` : '');
  }
  $('#lista-historico').addEventListener('click', e => {
    if (!e.target.closest('#btn-hist-mais')) return;
    histTodos = !histTodos; renderHistorico();
  });

  // ---------- correções e observações ----------
  function renderCorrecoes() {
    const corr = SNAP.correcoes.filter(c => c.tipo === 'historico');
    const avisos = SNAP.correcoes.filter(c => c.tipo === 'aviso');
    const notas = jogos.filter(j => j.obs).sort((a, b) => (b.data || '').localeCompare(a.data || ''));
    $('#lista-correcoes').innerHTML =
      (notas.length ? `<div class="grupo"><h3>Observações dos jogos</h3><ol>${notas.map(j => `<li>${mesAno(j.data)} · <strong>${esc(j.nome)}</strong>: ${esc(j.obs)}</li>`).join('')}</ol></div>` : '')
      + (avisos.length ? `<div class="grupo"><h3>Avisos da última importação</h3><ol>${avisos.map(c => `<li>${esc(c.texto)}</li>`).join('')}</ol></div>` : '')
      + (corr.length ? `<details class="grupo"><summary>Correções feitas na planilha em 28/11/2026 (${corr.length})</summary><ol>${corr.map(c => `<li>${esc(c.texto)}</li>`).join('')}</ol></details>` : '');
  }

  function renderTudo() { renderSeletores(); renderStatus(); renderResumo(); renderPix(); renderAcertos(); renderJogos(); renderRecibos(); renderHistorico(); renderCorrecoes(); }

  // ---------- início ----------
  definirDados(SNAP);
  if (!PESSOAS.includes(eu)) eu = '';
  renderTudo();
  carregar();

  // Atualiza sozinho: a cada 5 s pergunta à planilha só se algo mudou (resposta pequena)
  // e baixa tudo de novo quando muda, seja pelo site de outra pessoa ou direto no Google Sheets.
  // Não pergunta com a aba escondida, nem no meio de um salvamento ou com uma janela aberta.
  const INTERVALO = 5000;
  let vigiando = false;
  async function vigiar() {
    if (!API || fonte !== 'vivo' || vigiando || salvando || document.hidden) return;
    if (document.querySelector('dialog[open]')) return;
    vigiando = true;
    try {
      const j = await (await fetch(API + '?acao=mudou')).json();
      if (!j.ok || !j.versao) return;
      if (!versao) { versao = j.versao; return; }
      if (j.versao === versao || salvando || document.querySelector('dialog[open]')) return;
      const antes = escritas;
      const r = await (await fetch(API + '?acao=listar')).json();
      // falhou, ou você salvou algo enquanto baixava (a leitura pode estar velha): tenta na próxima
      if (!r.ok || salvando || escritas !== antes) return;
      lidoEm = new Date();
      definirDados(r.dados);
      renderTudo();
    } catch (e) { /* sem internet agora: tenta de novo na próxima */ }
    finally { vigiando = false; }
  }
  setInterval(vigiar, INTERVALO);
  document.addEventListener('visibilitychange', vigiar);
  window.addEventListener('focus', vigiar);
})();
