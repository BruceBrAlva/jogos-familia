#!/usr/bin/env node
// Lê a planilha exportada do Google Sheets (.xlsx), corrige os erros conhecidos
// e gera data/dados.js, que o site usa.
//
// Uso:  node scripts/importar.js [planilha.xlsx]
//
// Sem dependências: só Node.js (lê o .xlsx com zlib).

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const ARQUIVO = process.argv[2] || path.join(__dirname, '..', 'planilha.xlsx');
const SAIDA = path.join(__dirname, '..', 'data', 'dados.js');

// Ordem das colunas E..K da aba "Jogos".
const PESSOAS = ['Bruce', 'João', 'Luquinhas', 'Lukka', 'Mocorei', 'Pedro', 'LéoW'];

// Apelidos que aparecem na planilha para a mesma pessoa.
const APELIDOS = { Lucas: 'Mocorei', Mongoreio: 'Mocorei', Lukinhas: 'Luquinhas' };

// Nomes de jogos com erro de digitação ou capitalização.
const RENOMEAR = {
  'Resident evil 9': 'Resident Evil 9',
  'Silent hill F': 'Silent Hill f',
  'Slime rancher 2': 'Slime Rancher 2',
  'Children of the sun': 'Children of the Sun',
  'Deep rock galactic': 'Deep Rock Galactic',
  'Hollow knight silksong': 'Hollow Knight: Silksong',
  'Dying Light the Beast': 'Dying Light: The Beast',
  'The king is watching': 'The King Is Watching',
  'Get over it': 'Get Over It',
  'House flipper': 'House Flipper',
  'This war of mine': 'This War of Mine',
  'Death stranding DC': "Death Stranding Director's Cut",
  'FF16': 'Final Fantasy XVI',
  'Stellar blade': 'Stellar Blade',
  '9kings': '9 Kings',
  'Black mesa': 'Black Mesa',
  '5 coraçoes 1 teto': '5 Corações 1 Teto',
  'Devil may cry collection': 'Devil May Cry Collection',
  'Skull girls': 'Skullgirls',
  'Slay the spire': 'Slay the Spire',
  'Tail of iron': 'Tails of Iron',
  'Subnautica below zero': 'Subnautica: Below Zero',
  'Animal well': 'Animal Well',
  'Dark sector': 'Dark Sector',
  'Hades 2': 'Hades II',
  'Sun heaven': 'Sun Haven',
  'Black myth wukong': 'Black Myth: Wukong',
  'Bore blasters': 'Bore Blasters',
  'Buckshot Roulete': 'Buckshot Roulette',
  'Steamworld dig 1 e 2': 'SteamWorld Dig 1 e 2',
  'Cyberpunk Phantom liberty': 'Cyberpunk 2077: Phantom Liberty',
  'Elden Ring Shadow Of The Erdtree': 'Elden Ring: Shadow of the Erdtree',
  'Outward DE': 'Outward: Definitive Edition',
  'Party animals': 'Party Animals',
  'Metaphor': 'Metaphor: ReFantazio',
  'FINAL FANTASY VII REMAKE INTERGRADE': 'Final Fantasy VII Remake Intergrade',
  'FINAL FANTASY VII REBIRTH': 'Final Fantasy VII Rebirth',
  'FINAL FANTASY XVI': 'Final Fantasy XVI',
  'IRON NEST: Simulador de Artilharia Pesada': 'Iron Nest: Simulador de Artilharia Pesada',
};

// ---------- leitura do .xlsx (zip) ----------
function lerZip(buf) {
  let eocd = buf.length - 22;
  while (eocd >= 0 && buf.readUInt32LE(eocd) !== 0x06054b50) eocd--;
  if (eocd < 0) throw new Error('Arquivo não é um .xlsx válido');
  const total = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const arquivos = {};
  for (let i = 0; i < total; i++) {
    const metodo = buf.readUInt16LE(p + 10);
    const tam = buf.readUInt32LE(p + 20);
    const nLen = buf.readUInt16LE(p + 28), xLen = buf.readUInt16LE(p + 30), cLen = buf.readUInt16LE(p + 32);
    const off = buf.readUInt32LE(p + 42);
    const nome = buf.slice(p + 46, p + 46 + nLen).toString('utf8');
    const ini = off + 30 + buf.readUInt16LE(off + 26) + buf.readUInt16LE(off + 28);
    const dados = buf.slice(ini, ini + tam);
    arquivos[nome] = (metodo === 8 ? zlib.inflateRawSync(dados) : dados).toString('utf8');
    p += 46 + nLen + xLen + cLen;
  }
  return arquivos;
}

const dec = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

function lerPlanilha(arquivo) {
  const z = lerZip(fs.readFileSync(arquivo));
  const ss = [...(z['xl/sharedStrings.xml'] || '').matchAll(/<si>([\s\S]*?)<\/si>/g)]
    .map(m => dec([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map(x => x[1]).join('')));
  const wb = z['xl/workbook.xml'], rels = z['xl/_rels/workbook.xml.rels'];
  const abas = {};
  for (const m of wb.matchAll(/<sheet [^>]*name="([^"]+)"[^>]*r:id="([^"]+)"/g)) {
    const rel = [...rels.matchAll(/<Relationship [^>]*>/g)].map(x => x[0]).find(x => x.includes(`Id="${m[2]}"`));
    const alvo = rel.match(/Target="([^"]+)"/)[1].replace(/^\/?xl\//, '');
    const xml = z['xl/' + alvo];
    const celulas = {};
    for (const c of xml.matchAll(/<c r="([A-Z]+\d+)"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const t = (c[2].match(/t="(\w+)"/) || [])[1];
      const dentro = c[3] || '';
      let v = (dentro.match(/<v>([\s\S]*?)<\/v>/) || [])[1];
      if (t === 'inlineStr') v = [...dentro.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map(x => x[1]).join('');
      if (v == null) continue;
      celulas[c[1]] = t === 's' ? ss[+v] : dec(v);
    }
    abas[dec(m[1])] = celulas;
  }
  return abas;
}

// ---------- utilidades ----------
const serialParaData = n => new Date(Date.UTC(1899, 11, 30) + Math.round(+n) * 864e5).toISOString().slice(0, 10);
const limpar = s => String(s ?? '').replace(/\s+/g, ' ').trim();
const pessoa = s => { const n = limpar(s).replace(/:$/, '').trim(); return APELIDOS[n] || n; };

// ---------- conversão ----------
const abas = lerPlanilha(ARQUIVO);
const J = abas['Jogos'];
if (!J) throw new Error('Aba "Jogos" não encontrada');

const correcoes = [];
const anotar = (tipo, texto) => correcoes.push({ tipo, texto });

const COLS = ['E', 'F', 'G', 'H', 'I', 'J', 'K'];
const jogos = [];
const notas = [];
const vistos = new Map();
const renomeados = [];
const contas = {};

for (let r = 2; r <= 5000; r++) {
  const nomeOrig = J['A' + r];
  if (nomeOrig == null || limpar(nomeOrig) === '') { if (r > 200) break; continue; }
  let nome = limpar(nomeOrig);
  if (RENOMEAR[nome]) { renomeados.push(`${nome} → ${RENOMEAR[nome]}`); nome = RENOMEAR[nome]; }

  const contaOrig = limpar(J['C' + r]);
  const conta = pessoa(contaOrig);
  if (conta !== contaOrig) (contas[contaOrig] = contas[contaOrig] || []).push(nome);

  const participantes = PESSOAS.filter((_, i) => limpar(J[COLS[i] + r]) === 'Comprou');
  const preco = Math.round(Number(J['L' + r]) * 100) / 100;
  const data = /^\d+(\.\d+)?$/.test(J['B' + r] || '') ? serialParaData(J['B' + r]) : null;
  const acertado = limpar(J['D' + r]).toLowerCase() === 'sim';

  const chave = [nome, data, conta, preco, participantes.join(',')].join('|');
  if (vistos.has(chave)) {
    anotar('aviso', `"${nome}" aparece duas vezes (linhas ${vistos.get(chave)} e ${r}, mesma data, conta, preço e participantes). O site ignora a cópia da linha ${r}.`);
    continue;
  }
  vistos.set(chave, r);

  if (!participantes.length) anotar('aviso', `"${nome}" (linha ${r}) não tem ninguém marcado como "Comprou".`);
  if (!participantes.includes(conta)) anotar('aviso', `"${nome}" (linha ${r}) está na conta de ${conta}, mas ${conta} não está marcado como participante.`);

  const nota = limpar(J['N' + r]);
  if (nota && data) notas.push({ data, texto: nota.replace(/Lukinhas/g, 'Luquinhas').replace(/Entrou/g, 'entrou') });

  jogos.push({ linha: r, nome, data, conta, acertado, participantes, preco });
}

for (const [de, lista] of Object.entries(contas))
  anotar('aviso', `Na coluna "Na conta de Quem?", ${lista.length} jogo(s) estão como "${de}", que é apelido de ${pessoa(de)}: ${lista.join(', ')}.`);
if (renomeados.length)
  anotar('aviso', `Nomes de jogos padronizados no site: ${renomeados.join('; ')}.`);

// As chaves Pix da planilha NÃO são exportadas: o site é público.

// Histórico: o que foi corrigido na planilha em 28/11/2026.
const HISTORICO = [
  'Todos os jogos até 28/11/2026 foram marcados como acertados (coluna "Acertado?" = Sim). Ninguém deve nada a ninguém a partir daqui; jogos novos com "Não" voltam a entrar na conta.',
  'A coluna D da aba "Jogos" tinha o cabeçalho "Não". Agora se chama "Acertado?".',
  '5 jogos estavam "na conta de Lucas", que não é ninguém da lista. Pela lista de Pix da planilha, Lucas é o Mocorei; os jogos foram passados para Mocorei. O rótulo "Mongoreio" da lista de Pix também virou "Mocorei".',
  'O Biped estava duas vezes (mesma data, conta, preço e participantes). A linha repetida foi apagada.',
  'Cerca de 40 nomes de jogos foram padronizados: espaços sobrando, letras minúsculas e erros de digitação (por exemplo "Buckshot Roulete" → "Buckshot Roulette", "Tail of iron" → "Tails of Iron").',
  'A fórmula de "Preço dividido" das linhas 149 em diante contava só até a coluna do Pedro e deixava o LéoW de fora. Agora a mesma fórmula vale para a coluna inteira.',
  'As chaves Pix numéricas estavam gravadas como número (podiam aparecer como 1,5E+10 ou perder zeros). Agora são texto.',
  'A aba "Acertos" começava no 8º jogo, tinha uma linha com #REF! que desalinhava tudo dali para baixo, comparava com "Compreu" em vez de "Comprou", procurava jogos pelo nome (o que quebrava com nomes repetidos) e deixava o LéoW de fora do total. Ela foi refeita: cada linha acompanha a mesma linha da aba "Jogos", as colunas "Saldo" mostram quanto cada um recebe (+) ou deve (−) e só contam jogos com "Acertado?" = Não.',
  'A aba "Página2" mostrava #REF! para todo mundo e não tinha o LéoW. Ela virou a aba "Saldos", com o saldo em aberto de cada pessoa.',
];
for (const t of HISTORICO) anotar('historico', t);

const dados = {
  geradoEm: new Date().toISOString().slice(0, 10),
  pessoas: PESSOAS.map(nome => ({ nome })),
  jogos,
  notas,
  correcoes,
};

fs.mkdirSync(path.dirname(SAIDA), { recursive: true });
fs.writeFileSync(SAIDA, '// Gerado por scripts/importar.js. Não edite à mão: rode o script de novo.\nwindow.DADOS = ' + JSON.stringify(dados, null, 2) + ';\n');
console.log(`${jogos.length} jogos, ${correcoes.length} correções → ${path.relative(process.cwd(), SAIDA)}`);
