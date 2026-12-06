# Jogos da Família

Site que organiza a planilha **"Familia."** (Google Sheets) dos jogos comprados e divididos entre Bruce, João, Luquinhas, Lukka, Mocorei, Pedro e LéoW.

Site: https://brucebralva.github.io/jogos-familia/

> O repositório é público. Por isso as chaves Pix, as senhas dos editores e a planilha original (`planilha.xlsx`) **não** vão para o GitHub.

**Editores:** só **Bruce, João e Lukka** alteram a planilha pelo site, cada um com a **própria senha**. O site sabe quem está editando pela senha (não pelo "Eu sou"), e é esse nome que vai para o Histórico. Quem não é editor pode ver tudo, pagar com Pix e mandar comprovante.

## O que o site faz

- **Resumo**: total gasto, quanto cada um gastou (a sua parte), quanto pagou na própria conta e o saldo em aberto.
  - **Sua parte = Divididos + Só seus.** *Divididos* é a cota da pessoa nos jogos com mais de uma pessoa (o mesmo valor do "Dinheiro compartilhado" na aba Jogos da planilha); *Só seus* são os jogos que só ela comprou. *Sua parte* é a "Contribuição Total" da planilha.
  - **Créditos** são os pontos da regra 7 (sistema de pontos): cada jogo dividido que ficou na conta de **outra** pessoa vale 1 crédito para quem entrou na divisão (ela abriu mão do jogo). Embaixo aparece quantos jogos divididos estão na conta da própria pessoa. A conta é feita sozinha a partir da aba Jogos; o site não registra o uso de pontos numa disputa.
  - Clicar no nome de uma pessoa abre a aba Jogos filtrada por ela.
  - O gráfico **Gasto por mês** mostra a parte de cada pessoa em cores. Passar o mouse numa barra mostra o detalhe do mês; passar o mouse (ou clicar) num nome da legenda destaca a pessoa e mostra o total dela.
  - O quadro **Em aberto** leva direto para os acertos.
- **Acertos**: quem paga quem e quanto.
  - *Por jogo*: cada um paga o dono da conta, já descontando o que um deve ao outro.
  - **Pagar com Pix** (aberto a todos, sem senha) mostra o QR code e o *Pix copia e cola* com o valor exato e a chave de quem recebe. O código é montado no próprio navegador (`pix.js`, padrão BR Code do Banco Central; o QR vem de `vendor/qrcode.js`, licença MIT). Nenhum banco ou serviço de fora participa, então o site **não fica sabendo sozinho** que o Pix caiu: por isso existe o comprovante.
  - Depois de pagar, a pessoa escolhe o próprio nome em "Eu sou", anexa o **comprovante** (PDF ou imagem; foto grande é reduzida antes de enviar) e clica em **Já paguei**. O acerto fica *Aguardando*.
  - Um **editor** confere se o dinheiro caiu e clica em **Recebi ✓** (aí os jogos são marcados como pagos) ou **Não recebi** (o acerto continua em aberto). O editor que pagou não pode conferir o próprio pagamento. Se quem confere não é quem recebeu, o Histórico registra "Bruce (por Lukka)". Quem mandou pode **Cancelar envio** se anexou o arquivo errado.
  - O quadro **Comprovantes** lista os envios com a situação, e **Ver comprovante** abre o arquivo (só editores).
  - **Force pay** (só editores): marca um acerto como pago **sem comprovante** (ex.: pagou em dinheiro). Exige um motivo, fica registrado como *FORCE PAY* na aba Recibos e no Histórico, e só vale quando **os 3 editores aprovarem** (o pedido já conta como a aprovação de quem pediu). Qualquer outro editor pode **Recusar**, e quem pediu pode **Cancelar pedido**. Não dá para fazer force pay de uma dívida de um editor (ele teria que aprovar a própria dívida): nesse caso, use o Pix com comprovante.
  - *Menos transferências*: junta os saldos e chega no menor número de Pix (sem comprovante: para isso use *Por jogo*).
  - **Copiar mensagem** gera um texto pronto para o WhatsApp (com a chave e o Pix copia e cola).
  - O número na aba mostra quantos acertos estão pendentes.
- **Jogos**: lista com busca, filtros e ordenação. Os botões no topo (Em aberto, Livres, Menos de 1 ano, Divididos) filtram com um clique. Jogos com mais de 1 ano de compra ganham a etiqueta **livre** (regra 3.1). No modo edição:
  - **+ Adicionar jogo** (ou a tecla **N**) abre o formulário.
  - Clicar no **nome de uma pessoa** marca se ela já pagou a parte dela naquele jogo.
  - Clicar em **Em aberto / Acertado** marca o jogo inteiro.
  - **✎** edita qualquer campo ou exclui o jogo.
  - Quase tudo tem **Desfazer** na mensagem que aparece embaixo.
- **Chaves Pix**: ficam no quadro ao lado do gráfico (e no botão "Copiar Pix" de cada acerto), e aparecem para todo mundo que abre o site, para qualquer um conseguir pagar. Elas não ficam no GitHub: são lidas do quadro "Pix" da aba Jogos (coluna P = `Nome:`, coluna Q = chave); para mudar uma chave, mude lá.
- **Regras**: as regras da Família Steam, com um resumo no topo. O texto fica em `index.html` (seção `id="regras"`); para mudar uma regra, edite lá.
- **Histórico**: cada mudança feita pelo site (jogo adicionado, editado, excluído, quem pagou) fica registrada com data, hora e quem fez: o editor que entrou com a senha (ou, no caso de um comprovante mandado sem senha, quem estava em "Eu sou"). O registro também vai para a aba **Histórico** da planilha, criada sozinha na primeira mudança. Embaixo ficam as observações dos jogos e as correções de 28/11/2026.
- **"Eu sou"**, no topo, destaca os seus jogos e mostra só os seus acertos.

Tudo o que é alterado no site vai direto para a planilha do Google.

O site **se atualiza sozinho**: com a aba aberta, a cada 5 segundos ele pergunta à planilha se algo mudou (uma resposta pequena) e só baixa tudo de novo quando mudou — seja uma mudança de outra pessoa pelo site, seja uma edição feita direto no Google Sheets (essa pode levar alguns segundos a mais, o tempo do Google registrar a edição). Com a aba escondida ele não pergunta, e confere assim que você volta. Se uma janela estiver aberta (pagar, aprovar, editar), espera você fechar.

## Como o pagamento é guardado na planilha

Na aba **Jogos**:

| Coluna | Significado |
|---|---|
| D — **Acertado?** | `Sim` quando todo mundo já pagou a sua parte. O site atualiza sozinho. |
| E a K — uma por pessoa | `Comprou` (entrou na divisão) ou `Não comprou`. |
| O — **Já pagaram** | Nomes de quem já pagou, separados por vírgula (ex.: `João, Pedro`). Fica vazio quando o jogo está acertado. |

O dono da conta ("Na conta de Quem?") já pagou o jogo inteiro, então nunca deve nada.

As abas **Acertos** e **Saldos** da planilha calculam o mesmo que o site.

### Comprovantes

Cada "Já paguei" vira uma linha na aba **Recibos** da planilha (criada sozinha): quem pagou, para quem, valor, jogos, situação (*Aguardando*, *Confirmado*, *Não recebido*, *Cancelado*) e o link do arquivo. Os arquivos ficam na pasta **Comprovantes - Jogos da Família** no Google Drive de quem instalou o Apps Script; o site só os mostra para os editores. As duas últimas colunas (escondidas) são usadas pelo site: não apague.

## Editar pelo site (instalar uma vez)

O site fica no GitHub Pages, que não grava nada. Quem grava na planilha é um pequeno **Apps Script** dentro dela.

1. Abra a planilha **Familia.** → menu **Extensões → Apps Script**. (Se o script for criado solto, fora da planilha, preencha `PLANILHA_ID` com o ID da planilha.)
2. Apague o que estiver no arquivo `Código.gs` e cole o conteúdo de
   [`apps-script/Codigo.gs`](https://raw.githubusercontent.com/BruceBrAlva/jogos-familia/main/apps-script/Codigo.gs).
3. Salve (Ctrl+S). Depois, cadastre a senha de cada editor: no Apps Script, **Configurações do projeto** (engrenagem) → **Propriedades do script** → **Adicionar propriedade do script**, uma para cada editor:
   | Propriedade | Valor |
   |---|---|
   | `SENHA_BRUCE` | a senha do Bruce |
   | `SENHA_JOAO` | a senha do João |
   | `SENHA_LUKKA` | a senha do Lukka |

   Cada senha precisa ser diferente. Para trocar uma senha depois, é só mudar o valor ali (não precisa implantar de novo). Para mudar quem é editor, mude `EDITORES` no começo do `Codigo.gs` e implante.
4. No topo, escolha a função **testar** e clique em **Executar**. O Google vai pedir permissão:
   **Revisar permissões → sua conta → Avançado → Acessar (não seguro) → Permitir**.
   (O aviso aparece porque o script é seu e não foi verificado pelo Google.)
5. **Implantar → Nova implantação** → engrenagem → **App da Web**:
   - Executar como: **Eu**
   - Quem pode acessar: **Qualquer pessoa**
   - **Implantar** e copie o **URL do app da Web** (termina em `/exec`).
6. Coloque esse URL em `data/config.js` (`api: 'https://script.google.com/macros/s/…/exec'`), dê commit e push.

Pronto: no site, clique em **Editar** e use a sua senha de editor. Para conferir quais senhas já foram cadastradas (sem mostrá-las), rode a função **testar**.

**Se mudar o `Codigo.gs` depois:** Implantar → Gerenciar implantações → ✎ → Versão: **Nova versão** → Implantar. Assim o URL continua o mesmo.

**Se o Google pedir uma permissão nova** (por exemplo, a do Google Drive para os comprovantes): antes de implantar, escolha a função **testar**, clique em **Executar** e autorize. Se implantar antes, o site para de ler a planilha até a permissão ser dada.

**Segurança:** qualquer pessoa pode *ver* os jogos (o site já é público), mas só os editores, com a própria senha, conseguem *alterar*. Sem senha só dá para pagar (ver as chaves Pix e mandar comprovante). Depois de 10 senhas erradas, o script bloqueia novas tentativas por 10 minutos. As senhas ficam só nas Propriedades do script, nunca no código nem no GitHub.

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
| `pix.js` | Monta o Pix copia e cola (BR Code) e o QR code |
| `vendor/qrcode.js` | Gerador de QR code (Kazuhiko Arase, licença MIT) |
| `apps-script/Codigo.gs` | API que lê e grava na planilha (vai dentro do Google Sheets) |
| `data/config.js` | Endereço do Apps Script |
| `data/dados.js` | Cópia dos dados para quando a planilha não responde |
| `scripts/importar.js` | Gera `data/dados.js` a partir da planilha baixada |
| `scripts/versao.js` | Atualiza o número de versão dos arquivos antes de publicar |
| `scripts/servir.js` | Servidor local opcional (`node scripts/servir.js` → http://localhost:8080) |
