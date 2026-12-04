# Jogos da Família

Site que organiza a planilha **"Familia."** (Google Sheets) dos jogos comprados e divididos entre Bruce, João, Luquinhas, Lukka, Mocorei, Pedro e LéoW.

Site: https://brucebralva.github.io/jogos-familia/

> O repositório é público. Por isso as chaves Pix, a senha de edição e a planilha original (`planilha.xlsx`) **não** vão para o GitHub.

## O que o site faz

- **Resumo**: total gasto, quanto cada um gastou (a sua parte), quanto pagou na própria conta e o saldo em aberto.
  - Clicar no nome de uma pessoa abre a aba Jogos filtrada por ela.
  - O gráfico **Gasto por mês** mostra a parte de cada pessoa em cores. Passar o mouse numa barra mostra o detalhe do mês; passar o mouse (ou clicar) num nome da legenda destaca a pessoa e mostra o total dela.
  - O quadro **Em aberto** leva direto para os acertos.
- **Acertos**: quem paga quem e quanto.
  - *Por jogo*: cada um paga o dono da conta, já descontando o que um deve ao outro. No modo edição, o botão **Pago** marca de uma vez todos os jogos daquele acerto.
  - *Menos transferências*: junta os saldos e chega no menor número de Pix.
  - **Copiar mensagem** gera um texto pronto para o WhatsApp (com o Pix, se você tiver entrado com a senha).
  - O número na aba mostra quantos acertos estão pendentes.
- **Jogos**: lista com busca, filtros e ordenação. Os botões no topo (Em aberto, Livres, Menos de 1 ano, Divididos) filtram com um clique. Jogos com mais de 1 ano de compra ganham a etiqueta **livre** (regra 3.1). No modo edição:
  - **+ Adicionar jogo** (ou a tecla **N**) abre o formulário.
  - Clicar no **nome de uma pessoa** marca se ela já pagou a parte dela naquele jogo.
  - Clicar em **Em aberto / Acertado** marca o jogo inteiro.
  - **✎** edita qualquer campo ou exclui o jogo.
  - Quase tudo tem **Desfazer** na mensagem que aparece embaixo.
- **Chaves Pix**: ficam no quadro ao lado do gráfico (e no botão "Copiar Pix" de cada acerto), mas só aparecem depois de entrar com a senha da família. Elas são lidas do quadro "Pix" da aba Jogos (coluna P = `Nome:`, coluna Q = chave); para mudar uma chave, mude lá.
- **Regras**: as regras da Família Steam, com um resumo no topo. O texto fica em `index.html` (seção `id="regras"`); para mudar uma regra, edite lá.
- **Histórico**: cada mudança feita pelo site (jogo adicionado, editado, excluído, quem pagou) fica registrada com data, hora e quem estava em "Eu sou". O registro também vai para a aba **Histórico** da planilha, criada sozinha na primeira mudança. Embaixo ficam as observações dos jogos e as correções de 28/11/2026.
- **"Eu sou"**, no topo, destaca os seus jogos e mostra só os seus acertos.

Tudo o que é alterado no site vai direto para a planilha do Google.

## Como o pagamento é guardado na planilha

Na aba **Jogos**:

| Coluna | Significado |
|---|---|
| D — **Acertado?** | `Sim` quando todo mundo já pagou a sua parte. O site atualiza sozinho. |
| E a K — uma por pessoa | `Comprou` (entrou na divisão) ou `Não comprou`. |
| O — **Já pagaram** | Nomes de quem já pagou, separados por vírgula (ex.: `João, Pedro`). Fica vazio quando o jogo está acertado. |

O dono da conta ("Na conta de Quem?") já pagou o jogo inteiro, então nunca deve nada.

As abas **Acertos** e **Saldos** da planilha calculam o mesmo que o site.

## Editar pelo site (instalar uma vez)

O site fica no GitHub Pages, que não grava nada. Quem grava na planilha é um pequeno **Apps Script** dentro dela.

1. Abra a planilha **Familia.** → menu **Extensões → Apps Script**. (Se o script for criado solto, fora da planilha, preencha `PLANILHA_ID` com o ID da planilha.)
2. Apague o que estiver no arquivo `Código.gs` e cole o conteúdo de
   [`apps-script/Codigo.gs`](https://raw.githubusercontent.com/BruceBrAlva/jogos-familia/main/apps-script/Codigo.gs).
3. Na linha `const SENHA = 'troque-esta-senha';`, troque pela senha que a família vai usar. Salve (Ctrl+S).
4. No topo, escolha a função **testar** e clique em **Executar**. O Google vai pedir permissão:
   **Revisar permissões → sua conta → Avançado → Acessar (não seguro) → Permitir**.
   (O aviso aparece porque o script é seu e não foi verificado pelo Google.)
5. **Implantar → Nova implantação** → engrenagem → **App da Web**:
   - Executar como: **Eu**
   - Quem pode acessar: **Qualquer pessoa**
   - **Implantar** e copie o **URL do app da Web** (termina em `/exec`).
6. Coloque esse URL em `data/config.js` (`api: 'https://script.google.com/macros/s/…/exec'`), dê commit e push.

Pronto: no site, clique em **Editar** e use a senha.

**Se mudar o `Codigo.gs` depois:** Implantar → Gerenciar implantações → ✎ → Versão: **Nova versão** → Implantar. Assim o URL continua o mesmo.

**Segurança:** qualquer pessoa pode *ver* os jogos (o site já é público), mas só quem tem a senha consegue *alterar*. Depois de 10 senhas erradas, o script bloqueia novas tentativas por 10 minutos. As chaves Pix nunca vão para o GitHub: o Apps Script só as entrega a quem mandar a senha certa.

## Publicar uma mudança no site

Depois de mudar `styles.css` ou `app.js`, rode `node scripts/versao.js` antes do commit. Ele atualiza o `?v=` dos arquivos no `index.html`, para o navegador de todo mundo baixar os arquivos novos juntos.

## Cópia de segurança dos dados

Se o Apps Script estiver fora do ar, o site mostra a última cópia salva em `data/dados.js` (só leitura). Para atualizar essa cópia:

1. No Google Sheets: **Arquivo → Fazer download → Microsoft Excel (.xlsx)**.
2. Salve como `planilha.xlsx` nesta pasta (ela não vai para o GitHub).
3. Rode `node scripts/importar.js`, depois dê commit e push.

## Arquivos

| Arquivo | O que é |
|---|---|
| `index.html`, `styles.css`, `app.js` | O site |
| `apps-script/Codigo.gs` | API que lê e grava na planilha (vai dentro do Google Sheets) |
| `data/config.js` | Endereço do Apps Script |
| `data/dados.js` | Cópia dos dados para quando a planilha não responde |
| `scripts/importar.js` | Gera `data/dados.js` a partir da planilha baixada |
| `scripts/versao.js` | Atualiza o número de versão dos arquivos antes de publicar |
| `scripts/servir.js` | Servidor local opcional (`node scripts/servir.js` → http://localhost:8080) |
