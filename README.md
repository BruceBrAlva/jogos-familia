# Jogos da Família

Site que organiza a planilha **"Familia."** (Google Sheets) dos jogos comprados e divididos entre Bruce, João, Luquinhas, Lukka, Mocorei, Pedro e LéoW.

Site: https://brucebralva.github.io/jogos-familia/

> O repositório é público. Por isso as chaves Pix e a planilha original (`planilha.xlsx`) **não** vão para o GitHub: o `.gitignore` deixa a planilha de fora e o script não exporta o Pix.

## O que o site mostra

- **Resumo**: total gasto, quanto cada um gastou (a sua parte), quanto pagou na própria conta e o saldo em aberto.
- **Acertos**: quem paga quem e quanto. Tem dois modos:
  - *Por jogo*: cada um paga o dono da conta, já descontando o que um deve ao outro.
  - *Menos transferências*: junta os saldos e chega no menor número de Pix.
- **Jogos**: lista com busca, filtros (participante, conta, situação, sozinho/dividido) e ordenação.
- **Correções**: o que foi corrigido na planilha e avisos da última importação.

Todos os jogos até 28/11/2026 estão marcados como acertados, então hoje ninguém deve nada. Jogos novos com **"Acertado?" = Não** voltam a entrar na conta.

No topo, **"Eu sou"** destaca os seus jogos e mostra só os seus acertos.

Só os jogos com **"Acertado?" = Não** (coluna D da planilha) entram na conta de quem deve para quem.

## Como abrir

Pelo link acima, ou abrindo o `index.html` no navegador (dois cliques).

Se preferir um servidor local:

```bash
node scripts/servir.js
# abre em http://localhost:8080
```

## Como atualizar os dados

1. No Google Sheets: **Arquivo → Fazer download → Microsoft Excel (.xlsx)**.
2. Salve como `planilha.xlsx` nesta pasta (ela não vai para o GitHub).
3. Rode:

```bash
node scripts/importar.js
```

Isso gera de novo o `data/dados.js`. Depois é só dar commit e push; o GitHub Pages atualiza sozinho em cerca de um minuto.

As correções automáticas ficam no topo de `scripts/importar.js`:
`APELIDOS` (ex.: "Lucas" → Mocorei) e `RENOMEAR` (nomes de jogos). Linhas repetidas são ignoradas e aparecem como aviso na aba Correções.

## Arquivos

| Arquivo | O que é |
|---|---|
| `index.html`, `styles.css`, `app.js` | O site |
| `data/dados.js` | Dados já corrigidos (gerado pelo script) |
| `scripts/importar.js` | Lê a planilha, corrige e gera `data/dados.js` |
| `scripts/servir.js` | Servidor local opcional |
