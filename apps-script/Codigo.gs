/**
 * API da planilha "Familia." para o site Jogos da Família.
 *
 * Como instalar: veja o README do repositório (seção "Editar pelo site").
 *
 * GET  ?acao=listar               -> lista os jogos (não precisa de senha)
 * GET  ?acao=mudou                -> só o "sinal" de mudança (o site pergunta a cada 5 s)
 * POST {senha, acao, ...}         -> altera a planilha
 *   A senha é a do EDITOR (Bruce, João ou Lukka; cada um tem a sua, nas Propriedades do script).
 *   Sem senha só dá para: "pix", "recibo" e "cancelar" (o próprio comprovante).
 *   acao = "verificar"            -> confere a senha e diz de qual editor ela é
 *   acao = "pix"                  -> chaves Pix do quadro "Pix" da aba Jogos (aberto)
 *   acao = "adicionar"            -> {jogo}
 *   acao = "editar"               -> {linha, nome, jogo}
 *   acao = "excluir"              -> {linha, nome}
 *   acao = "pagamento"            -> {itens: [{linha, nome, pessoa, pago}]}
 *   acao = "acertar"              -> {linha, nome, acertado}
 *   acao = "recibo"               -> {de, para, valor, itens, txid, arquivo: {nome, tipo, base64}}  (aberto)
 *   acao = "confirmar"            -> {id}  (editor, que não seja quem pagou)
 *   acao = "recusar"              -> {id, motivo}  (editor)
 *   acao = "cancelar"             -> {id}  (quem pagou / editor; force pay: só quem pediu)
 *   acao = "forcar"               -> {de, para, valor, itens, motivo}  FORCE PAY sem comprovante (editor)
 *   acao = "aprovar"              -> {id}  aprova um force pay (precisa dos 3 editores)
 *   acao = "comprovante"          -> {id}  devolve o arquivo do comprovante (editor)
 *
 * Toda resposta de escrita devolve a lista atualizada.
 */

// Editores: só eles alteram a planilha pelo site, cada um com a própria senha.
// As senhas NÃO ficam aqui no código: ficam em Configurações do projeto > Propriedades do script,
// com estes nomes (o valor de cada uma é a senha da pessoa).
const EDITORES = { 'Bruce': 'SENHA_BRUCE', 'João': 'SENHA_JOAO', 'Lukka': 'SENHA_LUKKA' };
// o que qualquer um pode fazer sem senha
const ABERTAS = ['pix', 'recibo', 'cancelar'];

// Se o script foi criado fora da planilha, coloque aqui o ID dela
// (o trecho entre /d/ e /edit no endereço da planilha).
const PLANILHA_ID = '';

const ABA = 'Jogos';
const COL = { nome: 1, data: 2, conta: 3, acertado: 4, primeiraPessoa: 5, preco: 12, dividido: 13, obs: 14, pagaram: 15 };
const NUM_COLS = 15; // A..O
const COL_PIX = 16;  // P (quadro "Pix")
const COMPROU = 'Comprou';
const NAO_COMPROU = 'Não comprou';

// ---------- entrada ----------
function doGet(e) {
  return responder_(() => {
    const acao = (e && e.parameter && e.parameter.acao) || 'listar';
    if (acao === 'mudou') return { versao: versao_() };
    if (acao !== 'listar') throw new Error('Ação inválida');
    return { dados: listar_() };
  });
}

// "Sinal" que muda sempre que a planilha muda: pelo site (marca no cache)
// ou direto no Google Sheets (data de modificação do arquivo no Drive).
// O site pergunta isso a cada poucos segundos e só baixa tudo de novo quando muda.
function versao_() {
  const site = CacheService.getScriptCache().get('mudou') || '0';
  let arquivo = '';
  try { arquivo = String(DriveApp.getFileById(PLANILHA_ID || planilha_().getId()).getLastUpdated().getTime()); }
  catch (err) { /* sem acesso ao Drive: fica só com as mudanças feitas pelo site */ }
  return site + '-' + arquivo;
}

function marcarMudanca_() {
  CacheService.getScriptCache().put('mudou', String(Date.now()), 21600);
}

function doPost(e) {
  return responder_(() => {
    const req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    const editor = editor_(req.senha);
    if (!editor && ABERTAS.indexOf(req.acao) < 0) throw new Error('Isso precisa da senha de editor.');
    // quem tem a senha é quem está mexendo, não importa o "Eu sou"
    req.editor = editor;
    if (editor) req.autor = editor;
    if (req.acao === 'verificar') return { editor };
    if (req.acao === 'pix') return { pix: lerPix_() };
    if (req.acao === 'comprovante') return { arquivo: lerComprovante_(req.id) };

    const lock = LockService.getScriptLock();
    lock.waitLock(20000);
    try {
      const aba = aba_();
      let feito;
      switch (req.acao) {
        case 'adicionar': feito = adicionar_(aba, req.jogo); break;
        case 'editar': feito = editar_(aba, req.linha, req.nome, req.jogo); break;
        case 'excluir': feito = excluir_(aba, req.linha, req.nome); break;
        case 'pagamento': feito = resumoPagamentos_((req.itens || []).map(it => pagamento_(aba, it))); break;
        case 'acertar': feito = acertar_(aba, req.linha, req.nome, !!req.acertado); break;
        case 'recibo': feito = novoRecibo_(req, pessoas_(aba)); break;
        case 'forcar': feito = novoForce_(req, pessoas_(aba)); break;
        case 'confirmar': case 'aprovar': case 'recusar': case 'cancelar': feito = responderRecibo_(aba, req, pessoas_(aba)); break;
        default: throw new Error('Ação inválida');
      }
      registrar_(feito, req.autor, pessoas_(aba));
      SpreadsheetApp.flush();
      marcarMudanca_();
      return { dados: listar_() };
    } finally {
      lock.releaseLock();
    }
  });
}

function responder_(fn) {
  let saida;
  try { saida = Object.assign({ ok: true }, fn()); }
  catch (err) { saida = { ok: false, erro: String(err && err.message || err) }; }
  return ContentService.createTextOutput(JSON.stringify(saida)).setMimeType(ContentService.MimeType.JSON);
}

// ---------- senhas dos editores (com limite de tentativas) ----------
// sem senha: devolve '' (visitante). Senha certa: o nome do editor. Senha errada: erro.
function editor_(senha) {
  senha = String(senha || '');
  if (!senha) return '';
  const props = PropertiesService.getScriptProperties();
  const cadastradas = Object.keys(EDITORES).filter(n => props.getProperty(EDITORES[n]));
  if (!cadastradas.length) throw new Error('As senhas dos editores ainda não foram cadastradas no Apps Script.');
  const cache = CacheService.getScriptCache();
  const erros = Number(cache.get('erros') || 0);
  if (erros >= 10) throw new Error('Muitas tentativas erradas. Espere 10 minutos.');
  const dono = cadastradas.filter(n => props.getProperty(EDITORES[n]) === senha)[0];
  if (!dono) {
    cache.put('erros', String(erros + 1), 600);
    throw new Error('Senha errada.');
  }
  return dono;
}
const ehEditor_ = nome => Object.prototype.hasOwnProperty.call(EDITORES, nome);
const nomesEditores_ = () => Object.keys(EDITORES);

// ---------- leitura ----------
function planilha_() {
  const p = SpreadsheetApp.getActive() || (PLANILHA_ID && SpreadsheetApp.openById(PLANILHA_ID));
  if (!p) throw new Error('Planilha não encontrada: preencha PLANILHA_ID no Apps Script.');
  return p;
}

function aba_() {
  const aba = planilha_().getSheetByName(ABA);
  if (!aba) throw new Error('Aba "' + ABA + '" não encontrada');
  return aba;
}

function pessoas_(aba) {
  return aba.getRange(1, COL.primeiraPessoa, 1, 7).getValues()[0].map(v => String(v).trim());
}

function listar_() {
  const versao = versao_(); // lido antes dos dados: se algo mudar no meio, o site percebe na próxima pergunta
  const aba = aba_();
  const pessoas = pessoas_(aba);
  const ultima = aba.getLastRow();
  const jogos = [];
  if (ultima >= 2) {
    const valores = aba.getRange(2, 1, ultima - 1, NUM_COLS).getValues();
    valores.forEach((v, i) => {
      const nome = String(v[COL.nome - 1]).trim();
      if (!nome) return;
      const participantes = pessoas.filter((p, k) => String(v[COL.primeiraPessoa - 1 + k]).trim() === COMPROU);
      const d = v[COL.data - 1];
      jogos.push({
        linha: i + 2,
        nome,
        data: Object.prototype.toString.call(d) === '[object Date]' ? dataISO_(d) : null,
        conta: String(v[COL.conta - 1]).trim(),
        acertado: String(v[COL.acertado - 1]).trim().toLowerCase() === 'sim',
        participantes,
        preco: Math.round(Number(v[COL.preco - 1]) * 100) / 100 || 0,
        obs: String(v[COL.obs - 1] || '').trim(),
        pagaram: lista_(v[COL.pagaram - 1]),
      });
    });
  }
  return { pessoas, jogos, historico: lerHistorico_(), recibos: listarRecibos_(), editores: nomesEditores_(), versao, lidoEm: new Date().toISOString() };
}

// ---------- recibos: quem pagou manda o comprovante, quem recebeu confirma ----------
// Cada pagamento vira uma linha na aba "Recibos". O arquivo fica numa pasta do Google Drive
// de quem instalou o script, e só sai com a senha. Os jogos só são marcados como pagos
// quando quem recebeu confirma.
//
// FORCE PAY: marca um acerto como pago SEM comprovante (ex.: pagou em dinheiro).
// Fica registrado como "FORCE PAY", com o motivo, e só vale depois que 2 pessoas aprovarem.
// Não contam: quem pediu e quem deve o dinheiro.
const ABA_REC = 'Recibos';
const PASTA_REC = 'Comprovantes - Jogos da Família';
const MAX_REC = 100;                 // quantos recibos o site mostra
const MAX_ARQ = 10 * 1024 * 1024;    // 10 MB
const APROVACOES_FORCE = Object.keys(EDITORES).length; // force pay: os 3 editores aprovam
const TIPOS_ARQ = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic', 'image/heif': 'heif' };
const REC = { id: 1, criado: 2, de: 3, para: 4, valor: 5, jogos: 6, situacao: 7, respondido: 8, registrou: 9, motivo: 10, comprovante: 11, codigo: 12, arquivo: 13, itens: 14, tipo: 15, aprovacoes: 16 };
const NUM_REC = 16;
const CAB_REC = ['ID', 'Enviado em', 'Quem pagou', 'Para quem', 'Valor', 'Jogos', 'Situação', 'Respondido em', 'Enviado por (pelo "Eu sou")',
  'Motivo', 'Comprovante', 'Código do Pix', 'ID do arquivo', 'Itens (uso do site)', 'Tipo', 'Aprovado por'];
const SIT = {
  aguardando: 'Aguardando', confirmado: 'Confirmado', recusado: 'Não recebido', cancelado: 'Cancelado',
  aprovacao: 'Aguardando aprovação', forcado: 'Force pay aprovado', forceRecusado: 'Force pay recusado',
};
const TIPO = { comprovante: 'Comprovante', force: 'FORCE PAY' };

function abaRecibos_() {
  const p = planilha_();
  let r = p.getSheetByName(ABA_REC);
  if (!r) {
    r = p.insertSheet(ABA_REC);
    r.getRange(1, 1, 1, NUM_REC).setValues([CAB_REC]).setFontWeight('bold');
    r.setFrozenRows(1);
    r.setColumnWidth(6, 320); r.setColumnWidth(11, 260);
    r.hideColumns(REC.arquivo, 2);
  } else if (!String(r.getRange(1, REC.tipo).getValue()).trim()) {
    // aba criada antes do force pay: completa o cabeçalho
    r.getRange(1, REC.tipo, 1, 2).setValues([CAB_REC.slice(REC.tipo - 1)]).setFontWeight('bold');
  }
  return r;
}

function pastaRecibos_() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('pastaRecibos');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) { /* apagaram a pasta: cria outra */ } }
  const pasta = DriveApp.createFolder(PASTA_REC);
  props.setProperty('pastaRecibos', pasta.getId());
  return pasta;
}

const quando_ = d => Object.prototype.toString.call(d) === '[object Date]' ? d.toISOString() : null;

function lerRecibos_(aba) {
  const ultima = aba.getLastRow();
  if (ultima < 2) return [];
  return aba.getRange(2, 1, ultima - 1, NUM_REC).getValues().map((v, i) => {
    let itens = [];
    try { itens = JSON.parse(v[REC.itens - 1] || '[]'); } catch (e) { /* linha mexida à mão */ }
    return {
      linha: i + 2,
      id: String(v[REC.id - 1]).trim(),
      criado: quando_(v[REC.criado - 1]),
      de: String(v[REC.de - 1]).trim(),
      para: String(v[REC.para - 1]).trim(),
      valor: Math.round(Number(v[REC.valor - 1]) * 100) / 100 || 0,
      jogos: String(v[REC.jogos - 1] || '').replace(/^'/, ''),
      situacao: String(v[REC.situacao - 1]).trim(),
      respondido: quando_(v[REC.respondido - 1]),
      registrou: String(v[REC.registrou - 1] || '').replace(/^'/, '').trim(),
      motivo: String(v[REC.motivo - 1] || '').replace(/^'/, ''),
      codigo: String(v[REC.codigo - 1] || ''),
      arquivo: String(v[REC.arquivo - 1] || ''),
      itens,
      tipo: String(v[REC.tipo - 1] || '').trim() || TIPO.comprovante,
      aprovacoes: lista_(v[REC.aprovacoes - 1]),
    };
  }).filter(r => r.id);
}

// o que o site recebe (sem o arquivo nem o link do Drive)
function listarRecibos_() {
  const aba = planilha_().getSheetByName(ABA_REC);
  if (!aba) return [];
  return lerRecibos_(aba).slice(-MAX_REC).reverse().map(r => ({
    id: r.id, criado: r.criado, de: r.de, para: r.para, valor: r.valor, jogos: r.jogos,
    situacao: r.situacao, respondido: r.respondido, motivo: r.motivo, codigo: r.codigo,
    tipo: r.tipo, pedido: r.registrou, aprovacoes: r.aprovacoes,
  }));
}

// de, para, valor e jogos de um pagamento (comprovante ou force pay)
function dadosPagamento_(req, pessoas) {
  const de = String(req.de || '').trim(), para = String(req.para || '').trim();
  if (pessoas.indexOf(de) < 0 || pessoas.indexOf(para) < 0 || de === para) throw new Error('Pagamento inválido.');
  const valor = Math.round(Number(req.valor) * 100) / 100;
  if (!(valor > 0 && valor <= 100000)) throw new Error('Valor inválido.');
  const itens = (req.itens || []).slice(0, 300).map(it => ({
    linha: Number(it.linha) || 0, nome: String(it.nome || '').trim().slice(0, 150), pessoa: String(it.pessoa || '').trim(),
  })).filter(it => it.nome && (it.pessoa === de || it.pessoa === para));
  if (!itens.some(it => it.pessoa === de)) throw new Error('Nenhum jogo nesse pagamento.');
  const nomes = [];
  itens.forEach(it => { if (it.pessoa === de && nomes.indexOf(it.nome) < 0) nomes.push(it.nome); });
  return { de, para, valor, itens, nomes };
}

// um pedido por vez para cada dupla (comprovante ou force pay)
function semPendente_(aba, de, para) {
  const p = lerRecibos_(aba).filter(r => r.situacao.indexOf('Aguardando') === 0 && r.de === de && r.para === para)[0];
  if (p) throw new Error(p.tipo === TIPO.force
    ? 'Já tem um force pay de ' + de + ' para ' + para + ' esperando aprovação.'
    : 'Já tem um comprovante de ' + de + ' para ' + para + ' esperando ' + para + ' confirmar.');
}

function novoRecibo_(req, pessoas) {
  const { de, para, valor, itens, nomes } = dadosPagamento_(req, pessoas);
  const arq = req.arquivo || {};
  const tipo = String(arq.tipo || '').toLowerCase();
  const ext = TIPOS_ARQ[tipo];
  if (!ext) throw new Error('O comprovante precisa ser PDF ou imagem (JPG, PNG).');
  const bytes = Utilities.base64Decode(String(arq.base64 || ''));
  if (!bytes.length) throw new Error('O comprovante veio vazio.');
  if (bytes.length > MAX_ARQ) throw new Error('O comprovante passou de 10 MB.');

  const aba = abaRecibos_();
  semPendente_(aba, de, para);

  const agora = new Date();
  const id = 'R' + agora.getTime().toString(36).toUpperCase();
  const nomeArq = Utilities.formatDate(agora, Session.getScriptTimeZone(), 'yyyy-MM-dd HH.mm') + ' ' + de + ' para ' + para + ' ' + dinheiro_(valor) + '.' + ext;
  const arquivo = pastaRecibos_().createFile(Utilities.newBlob(bytes, tipo, nomeArq));
  aba.appendRow([id, agora, de, para, valor, texto_(nomes.join(', ')), SIT.aguardando, '', texto_(String(req.autor || '').trim().slice(0, 40)), '',
    arquivo.getUrl(), String(req.txid || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 25), arquivo.getId(), JSON.stringify(itens), TIPO.comprovante, '']);
  return de + ' mandou o comprovante de ' + dinheiro_(valor) + ' para ' + para + ' (' + nomesJuntos_(nomes.map(n => '"' + n + '"')) + '). Falta ' + para + ' confirmar';
}

function novoForce_(req, pessoas) {
  const autor = req.editor;
  if (!autor) throw new Error('Force pay precisa da senha de editor.');
  const { de, para, valor, itens, nomes } = dadosPagamento_(req, pessoas);
  if (ehEditor_(de)) throw new Error(de + ' é editor e é quem deve esse dinheiro: como todos os editores precisam aprovar, não dá para fazer force pay dessa dívida. Use o Pix com comprovante.');
  const motivo = String(req.motivo || '').trim().slice(0, 200);
  if (motivo.length < 5) throw new Error('Escreva o motivo do force pay (ex.: "pagou em dinheiro").');
  const aba = abaRecibos_();
  semPendente_(aba, de, para);
  const agora = new Date();
  const id = 'F' + agora.getTime().toString(36).toUpperCase();
  // quem pediu já conta como a primeira aprovação
  aba.appendRow([id, agora, de, para, valor, texto_(nomes.join(', ')), SIT.aprovacao, '', autor, texto_(motivo),
    '', '', '', JSON.stringify(itens), TIPO.force, autor]);
  const faltam = nomesEditores_().filter(n => n !== autor);
  return 'FORCE PAY pedido por ' + autor + ': ' + de + ' → ' + para + ', ' + dinheiro_(valor) + ' (' + nomesJuntos_(nomes.map(n => '"' + n + '"')) +
    '), sem comprovante. Motivo: "' + motivo + '". Falta aprovação de ' + nomesJuntos_(faltam);
}

function acharRecibo_(id) {
  const aba = planilha_().getSheetByName(ABA_REC);
  const r = aba && lerRecibos_(aba).filter(x => x.id === String(id || '').trim())[0];
  if (!r) throw new Error('Pedido não encontrado. Recarregue o site.');
  return { aba, r };
}

// marca como pagos os jogos do recibo; devolve o texto do que mudou
function aplicarPagamento_(abaJogos, r) {
  const feitos = [], faltou = [];
  r.itens.forEach(it => {
    try { feitos.push(pagamento_(abaJogos, { linha: it.linha, nome: it.nome, pessoa: it.pessoa, pago: true })); }
    catch (e) { faltou.push('"' + it.nome + '"'); }
  });
  const pag = resumoPagamentos_(feitos);
  return (pag ? ': ' + pag : '') + (faltou.length ? ' (não achei ' + nomesJuntos_(faltou) + ' na planilha)' : '');
}

function fecharRecibo_(aba, r, situacao, motivo) {
  aba.getRange(r.linha, REC.situacao, 1, 2).setValues([[situacao, new Date()]]);
  if (motivo) aba.getRange(r.linha, REC.motivo).setValue(texto_(motivo));
}

// comprovante: "confirmar" (marca os jogos como pagos), "recusar" e "cancelar"
// force pay:   "aprovar", "recusar" e "cancelar"
function responderRecibo_(abaJogos, req, pessoas) {
  const { aba, r } = acharRecibo_(req.id);
  if (r.tipo === TIPO.force) return responderForce_(abaJogos, aba, r, req, pessoas);
  if (r.situacao !== SIT.aguardando) throw new Error('Esse comprovante já foi respondido (' + r.situacao.toLowerCase() + ').');
  if (req.acao === 'aprovar') throw new Error('Comprovante não precisa de aprovação: quem recebeu confirma.');
  const ed = req.editor;
  if (req.acao === 'cancelar') {
    const autor = String(req.autor || '').trim();
    if (!ed && autor !== r.de) throw new Error('Só ' + r.de + ' (quem pagou) ou um editor pode cancelar esse envio. Escolha "Eu sou: ' + r.de + '" no topo do site.');
    fecharRecibo_(aba, r, SIT.cancelado);
    return ed && ed !== r.de
      ? ed + ' cancelou o comprovante de ' + dinheiro_(r.valor) + ' de ' + r.de + ' para ' + r.para
      : r.de + ' cancelou o comprovante de ' + dinheiro_(r.valor) + ' para ' + r.para;
  }
  if (!ed) throw new Error('Só um editor pode confirmar ou recusar um comprovante.');
  if (ed === r.de) throw new Error(ed + ' foi quem pagou: outro editor precisa conferir esse comprovante.');
  const quem = ed === r.para ? r.para : ed + ' (por ' + r.para + ')';
  if (req.acao === 'confirmar') {
    const mudou = aplicarPagamento_(abaJogos, r);
    fecharRecibo_(aba, r, SIT.confirmado);
    return quem + ' confirmou que ' + (ed === r.para ? '' : r.para + ' ') + 'recebeu ' + dinheiro_(r.valor) + ' de ' + r.de + mudou;
  }
  const motivo = String(req.motivo || '').trim().slice(0, 200);
  fecharRecibo_(aba, r, SIT.recusado, motivo);
  return quem + ' disse que ' + r.para + ' não recebeu os ' + dinheiro_(r.valor) + ' de ' + r.de + (motivo ? ': "' + motivo + '"' : '');
}

function responderForce_(abaJogos, aba, r, req, pessoas) {
  if (r.situacao !== SIT.aprovacao) throw new Error('Esse force pay já foi resolvido (' + r.situacao.toLowerCase() + ').');
  const autor = req.editor;
  if (!autor) throw new Error('Force pay só é respondido com a senha de editor.');
  const qual = r.de + ' → ' + r.para + ' (' + dinheiro_(r.valor) + ')';

  if (req.acao === 'cancelar') {
    if (autor !== r.registrou) throw new Error('Só ' + r.registrou + ', que pediu o force pay, pode cancelar.');
    fecharRecibo_(aba, r, SIT.cancelado);
    return autor + ' cancelou o pedido de force pay de ' + qual;
  }
  if (autor === r.registrou) throw new Error('Quem pediu o force pay não pode ' + (req.acao === 'aprovar' ? 'aprovar' : 'recusar') + ': precisa ser outra pessoa.' + (req.acao === 'recusar' ? ' Para desistir, use "Cancelar pedido".' : ''));

  if (req.acao === 'aprovar') {
    if (autor === r.de) throw new Error(r.de + ' é quem deve esse dinheiro, então não pode aprovar o próprio force pay.');
    if (r.aprovacoes.indexOf(autor) >= 0) throw new Error('Você já aprovou esse force pay.');
    // pedidos antigos (antes dos editores) não tinham quem pediu como aprovação
    const aprov = r.aprovacoes.concat(r.aprovacoes.indexOf(r.registrou) < 0 && ehEditor_(r.registrou) ? [r.registrou] : []).concat(autor);
    aba.getRange(r.linha, REC.aprovacoes).setValue(aprov.join(', '));
    if (aprov.length < APROVACOES_FORCE) return autor + ' aprovou o force pay de ' + qual + ' (' + aprov.length + ' de ' + APROVACOES_FORCE + ')';
    const mudou = aplicarPagamento_(abaJogos, r);
    fecharRecibo_(aba, r, SIT.forcado);
    return 'FORCE PAY aprovado por ' + nomesJuntos_(aprov) + ' (pedido de ' + r.registrou + '): ' + qual + ' marcado como pago sem comprovante' + mudou;
  }
  if (req.acao === 'recusar') {
    const motivo = String(req.motivo || '').trim().slice(0, 200);
    fecharRecibo_(aba, r, SIT.forceRecusado);
    return autor + ' recusou o force pay de ' + qual + (motivo ? ': "' + motivo + '"' : '');
  }
  throw new Error('Force pay se aprova com "Aprovar", não com "Recebi".');
}

function lerComprovante_(id) {
  const { r } = acharRecibo_(id);
  if (!r.arquivo) throw new Error('Esse pedido não tem comprovante (é um force pay).');
  let blob;
  try { blob = DriveApp.getFileById(r.arquivo).getBlob(); }
  catch (e) { throw new Error('O arquivo do comprovante não está mais no Drive.'); }
  return { nome: blob.getName(), tipo: blob.getContentType(), base64: Utilities.base64Encode(blob.getBytes()) };
}

// ---------- histórico: cada mudança feita pelo site vira uma linha na aba "Histórico" ----------
const ABA_HIST = 'Histórico';
const MAX_HIST = 150; // quantas mudanças o site mostra

function abaHistorico_() {
  const p = planilha_();
  let h = p.getSheetByName(ABA_HIST);
  if (!h) {
    h = p.insertSheet(ABA_HIST);
    h.getRange(1, 1, 1, 3).setValues([['Quando', 'Quem (pelo "Eu sou" do site)', 'O que mudou']]).setFontWeight('bold');
    h.setFrozenRows(1);
    h.setColumnWidth(1, 150); h.setColumnWidth(2, 170); h.setColumnWidth(3, 600);
  }
  return h;
}

function registrar_(texto, autor, pessoas) {
  if (!texto) return;
  autor = String(autor || '').trim();
  if (pessoas.indexOf(autor) < 0) autor = '';
  abaHistorico_().appendRow([new Date(), autor, texto_(String(texto).slice(0, 500))]);
}

function lerHistorico_() {
  const h = planilha_().getSheetByName(ABA_HIST);
  if (!h) return [];
  const ultima = h.getLastRow();
  if (ultima < 2) return [];
  const n = Math.min(MAX_HIST, ultima - 1);
  return h.getRange(ultima - n + 1, 1, n, 3).getValues().reverse()
    .filter(r => r[2])
    .map(r => ({
      quando: Object.prototype.toString.call(r[0]) === '[object Date]' ? r[0].toISOString() : null,
      quem: String(r[1] || '').trim(),
      texto: String(r[2]).trim(),
    }));
}

const dinheiro_ = v => 'R$ ' + Number(v).toFixed(2).replace('.', ',');
const dataBR_ = iso => iso ? iso.split('-').reverse().join('/') : '';

// Um jogo só:  "João e Pedro pagaram "A""
// Vários:      "João pagou "A" e "B"; Lukka pagou "C""
function resumoPagamentos_(itens) {
  itens = itens.filter(Boolean);
  if (!itens.length) return '';
  const umJogo = itens.every(it => it.nome === itens[0].nome);
  const grupos = {};
  itens.forEach(it => {
    const k = (umJogo ? '' : it.pessoa) + '|' + it.pago;
    const g = grupos[k] = grupos[k] || { pago: it.pago, pessoas: [], jogos: [] };
    if (g.pessoas.indexOf(it.pessoa) < 0) g.pessoas.push(it.pessoa);
    if (g.jogos.indexOf(it.nome) < 0) g.jogos.push(it.nome);
  });
  return Object.keys(grupos).map(k => {
    const g = grupos[k];
    return verbo_(g.pessoas, g.pago ? 'pagou' : 'voltou a dever', g.pago ? 'pagaram' : 'voltaram a dever') + ' ' +
      nomesJuntos_(g.jogos.map(n => '"' + n + '"'));
  }).join('; ');
}

// Chaves Pix: o quadro "Pix" da aba Jogos (coluna P = "Nome:", coluna Q = chave).
// Só sai com a senha, porque o site é público.
function lerPix_() {
  const aba = aba_();
  const ultima = aba.getLastRow();
  if (ultima < 1) return [];
  const linhas = aba.getRange(1, COL_PIX, ultima, 2).getDisplayValues();
  const i = linhas.findIndex(r => String(r[0]).trim().toLowerCase() === 'pix');
  if (i < 0) return [];
  const pix = [];
  for (let k = i + 1; k < linhas.length; k++) {
    const pessoa = String(linhas[k][0]).trim().replace(/:$/, '');
    if (!pessoa) break;
    const chave = String(linhas[k][1]).trim();
    if (chave) pix.push({ pessoa, chave });
  }
  return pix;
}

// A data vem como meia-noite no fuso da planilha; arredondar para a meia-noite
// mais próxima em UTC dá o dia certo em qualquer fuso (até ±12h).
const dataISO_ = d => new Date(Math.round(d.getTime() / 864e5) * 864e5).toISOString().slice(0, 10);

const lista_ = s => String(s || '').split(',').map(x => x.trim()).filter(Boolean);

// ---------- escrita ----------
function acharLinha_(aba, linha, nome) {
  nome = String(nome || '').trim();
  const ultima = aba.getLastRow();
  if (linha >= 2 && linha <= ultima && String(aba.getRange(linha, COL.nome).getValue()).trim() === nome) return linha;
  // a linha mudou (alguém adicionou ou apagou um jogo): procura pelo nome
  const nomes = aba.getRange(2, COL.nome, Math.max(ultima - 1, 1), 1).getValues().map(r => String(r[0]).trim());
  const achados = [];
  nomes.forEach((n, i) => { if (n === nome) achados.push(i + 2); });
  if (achados.length === 1) return achados[0];
  throw new Error('Não achei "' + nome + '" na planilha (ou há mais de um com esse nome). Recarregue o site.');
}

function validar_(jogo, pessoas) {
  if (!jogo) throw new Error('Jogo vazio');
  const nome = String(jogo.nome || '').trim();
  if (!nome || nome.length > 150) throw new Error('Nome do jogo inválido');
  const m = String(jogo.data || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) throw new Error('Data inválida');
  const preco = Number(jogo.preco);
  if (!(preco >= 0 && preco <= 100000)) throw new Error('Preço inválido');
  const conta = String(jogo.conta || '').trim();
  if (pessoas.indexOf(conta) < 0) throw new Error('Conta inválida: ' + conta);
  const participantes = (jogo.participantes || []).map(p => String(p).trim()).filter(p => pessoas.indexOf(p) >= 0);
  if (participantes.indexOf(conta) < 0) participantes.push(conta);
  const pagaram = (jogo.pagaram || []).map(p => String(p).trim()).filter(p => participantes.indexOf(p) >= 0 && p !== conta);
  return {
    nome,
    data: m[1] + '-' + m[2] + '-' + m[3], // a planilha converte para data no fuso dela
    conta, preco, participantes, pagaram,
    obs: String(jogo.obs || '').trim().slice(0, 200),
  };
}

// Evita que um texto vire fórmula na planilha
const texto_ = s => /^[=+\-@]/.test(s) ? "'" + s : s;

// Sim quando todo mundo (fora o dono da conta) já pagou
function estadoPagamento_(participantes, conta, pagaram) {
  const devem = participantes.filter(p => p !== conta);
  const todos = devem.every(p => pagaram.indexOf(p) >= 0);
  return todos ? { acertado: 'Sim', pagaram: '' } : { acertado: 'Não', pagaram: devem.filter(p => pagaram.indexOf(p) >= 0).join(', ') };
}

function escreverLinha_(aba, linha, j, pessoas) {
  const est = estadoPagamento_(j.participantes, j.conta, j.pagaram);
  aba.getRange(linha, COL.nome, 1, 4).setValues([[texto_(j.nome), j.data, j.conta, est.acertado]]);
  aba.getRange(linha, COL.primeiraPessoa, 1, 7).setValues([pessoas.map(p => j.participantes.indexOf(p) >= 0 ? COMPROU : NAO_COMPROU)]);
  aba.getRange(linha, COL.preco).setValue(j.preco);
  aba.getRange(linha, COL.obs, 1, 2).setValues([[texto_(j.obs), est.pagaram]]);
}

const nomesJuntos_ = l => l.length > 1 ? l.slice(0, -1).join(', ') + ' e ' + l[l.length - 1] : (l[0] || '');
const verbo_ = (l, um, varios) => nomesJuntos_(l) + ' ' + (l.length > 1 ? varios : um);

function adicionar_(aba, jogo) {
  const pessoas = pessoas_(aba);
  const j = validar_(jogo, pessoas);
  // jogo novo entra no topo, como na planilha
  aba.insertRowBefore(2);
  aba.getRange(3, 1, 1, NUM_COLS).copyTo(aba.getRange(2, 1, 1, NUM_COLS), SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false);
  aba.getRange(3, COL.dividido).copyTo(aba.getRange(2, COL.dividido), SpreadsheetApp.CopyPasteType.PASTE_FORMULA, false);
  escreverLinha_(aba, 2, j, pessoas);
  return 'Adicionou "' + j.nome + '": ' + dinheiro_(j.preco) + ', conta de ' + j.conta + ', ' + dataBR_(j.data) +
    (j.participantes.length > 1 ? ', dividido entre ' + nomesJuntos_(j.participantes) : ', sozinho');
}

function editar_(aba, linha, nome, jogo) {
  const pessoas = pessoas_(aba);
  const j = validar_(jogo, pessoas);
  const l = acharLinha_(aba, linha, nome);
  const a = lerJogo_(aba, l, pessoas);
  escreverLinha_(aba, l, j, pessoas);
  const mud = [];
  if (a.nome !== j.nome) mud.push('nome: "' + a.nome + '" → "' + j.nome + '"');
  if (a.data !== j.data) mud.push('data: ' + dataBR_(a.data) + ' → ' + dataBR_(j.data));
  if (a.conta !== j.conta) mud.push('conta: ' + a.conta + ' → ' + j.conta);
  if (Math.abs(a.preco - j.preco) > 0.004) mud.push('preço: ' + dinheiro_(a.preco) + ' → ' + dinheiro_(j.preco));
  const entrou = j.participantes.filter(p => a.participantes.indexOf(p) < 0);
  const saiu = a.participantes.filter(p => j.participantes.indexOf(p) < 0);
  if (entrou.length) mud.push(verbo_(entrou, 'entrou', 'entraram'));
  if (saiu.length) mud.push(verbo_(saiu, 'saiu', 'saíram'));
  const pagou = j.pagaram.filter(p => a.pagaram.indexOf(p) < 0 && p !== a.conta);
  const voltou = a.pagaram.filter(p => j.pagaram.indexOf(p) < 0 && j.participantes.indexOf(p) >= 0 && p !== j.conta);
  if (pagou.length) mud.push(verbo_(pagou, 'pagou', 'pagaram'));
  if (voltou.length) mud.push(verbo_(voltou, 'voltou a dever', 'voltaram a dever'));
  if (a.obs !== j.obs) mud.push(j.obs ? 'observação: "' + j.obs + '"' : 'tirou a observação');
  return mud.length ? 'Editou "' + j.nome + '": ' + mud.join('; ') : '';
}

function excluir_(aba, linha, nome) {
  const l = acharLinha_(aba, linha, nome);
  const a = lerJogo_(aba, l, pessoas_(aba));
  // apaga só as colunas A..O: os quadros das colunas P em diante ficam no lugar
  aba.getRange(l, 1, 1, NUM_COLS).deleteCells(SpreadsheetApp.Dimension.ROWS);
  return 'Excluiu "' + a.nome + '" (' + dinheiro_(a.preco) + ', conta de ' + a.conta + ')';
}

function lerJogo_(aba, l, pessoas) {
  const v = aba.getRange(l, 1, 1, NUM_COLS).getValues()[0];
  const conta = String(v[COL.conta - 1]).trim();
  const participantes = pessoas.filter((p, k) => String(v[COL.primeiraPessoa - 1 + k]).trim() === COMPROU);
  const acertado = String(v[COL.acertado - 1]).trim().toLowerCase() === 'sim';
  // "Sim" sem lista = todo mundo pagou
  const pagaram = acertado ? participantes.filter(p => p !== conta) : lista_(v[COL.pagaram - 1]);
  const d = v[COL.data - 1];
  return {
    nome: String(v[COL.nome - 1]).trim(), conta, participantes, pagaram, acertado,
    data: Object.prototype.toString.call(d) === '[object Date]' ? dataISO_(d) : null,
    preco: Math.round(Number(v[COL.preco - 1]) * 100) / 100 || 0,
    obs: String(v[COL.obs - 1] || '').trim(),
  };
}

function pagamento_(aba, it) {
  const pessoas = pessoas_(aba);
  const l = acharLinha_(aba, it.linha, it.nome);
  const j = lerJogo_(aba, l, pessoas);
  const pessoa = String(it.pessoa || '').trim();
  if (j.participantes.indexOf(pessoa) < 0) throw new Error(pessoa + ' não participa de "' + it.nome + '"');
  if (pessoa === j.conta) return null; // o dono da conta já pagou o jogo
  if ((j.pagaram.indexOf(pessoa) >= 0) === !!it.pago) return null; // já estava assim
  let pagaram = j.pagaram.filter(p => p !== pessoa);
  if (it.pago) pagaram.push(pessoa);
  const est = estadoPagamento_(j.participantes, j.conta, pagaram);
  aba.getRange(l, COL.acertado).setValue(est.acertado);
  aba.getRange(l, COL.pagaram).setValue(est.pagaram);
  return { pessoa, nome: j.nome, pago: !!it.pago };
}

function acertar_(aba, linha, nome, acertado) {
  const l = acharLinha_(aba, linha, nome);
  const a = lerJogo_(aba, l, pessoas_(aba));
  aba.getRange(l, COL.acertado).setValue(acertado ? 'Sim' : 'Não');
  aba.getRange(l, COL.pagaram).setValue('');
  if (a.acertado === acertado) return '';
  return acertado ? '"' + a.nome + '" marcado como pago por todos' : '"' + a.nome + '" voltou a ficar em aberto';
}

// ---------- teste manual (rode no editor: Executar > testar) ----------
function testar() {
  const d = listar_();
  Logger.log(d.jogos.length + ' jogos; pessoas: ' + d.pessoas.join(', '));
  Logger.log(JSON.stringify(d.jogos[0]));
  // pede a permissão do Google Drive (onde ficam os comprovantes) e cria a pasta
  Logger.log('Pasta dos comprovantes: ' + pastaRecibos_().getUrl());
  // mostra quem já tem senha cadastrada (sem mostrar as senhas)
  const props = PropertiesService.getScriptProperties();
  nomesEditores_().forEach(n => Logger.log(n + ': ' + (props.getProperty(EDITORES[n]) ? 'senha cadastrada' : 'FALTA cadastrar ' + EDITORES[n])));
}
