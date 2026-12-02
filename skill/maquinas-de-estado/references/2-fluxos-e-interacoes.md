# 2. Fluxos e interações

## Fluxos (`docs/fluxos/NN-tema.md`)

O fluxo guarda **só o que importa para o negócio e para quem usa**: objetivo, entrada, regra de negócio, o que a pessoa vê em cada situação, o que nunca pode acontecer, teste de ponta a ponta. A mecânica fica na máquina; o fluxo aponta para ela pela linha **Caminho** (`01#1 → 01#3 · variação: 01#2`).

- "O que a pessoa vê": tabela **situação × tela/texto × botão → destino**. Liste as situações de partida que mudam o resultado (sem conta, em teste, assinante, atrasado, cancelado...).
- "Nunca pode acontecer": frases de negócio verificáveis (viram invariantes do modelo).
- Toda transição de máquina precisa estar em alguma linha Caminho ou ser marcada interna (`<!-- transicoes-internas: id -->`). O `$MAQ check` acusa.

## Interações (`docs/estados/INTERACOES.md`)

Para **cada canal assíncrono**, as quatro ordens **e mais uma situação**:

| A antes de B | B antes de A | B nunca chega | B chega duas vezes | B sem A (ninguém pediu) |
|---|---|---|---|---|

"B sem A" é a mensagem que chega sem o pedido correspondente: webhook forjado, ação feita direto no painel do sistema externo, reentrega de outro dia. "Impossível" quase nunca é verdade do ponto de vista do código: a guarda precisa existir e ser testada (fase 5, `unsolicited`).

Perguntas que acham defeito:
- a confirmação chega **depois** do cancelamento? (pedido cancelado e cobrado)
- o job roda **duas vezes ao mesmo tempo**? (aviso registrado sem envio, contador inflado)
- o dado da **tentativa anterior** chega durante a nova? (linha contada duas vezes)
- a mensagem **nunca chega**? (estado preso sem prazo)
- a mensagem chega **sem ninguém ter pedido**? (confirmação de reembolso que o sistema não pediu)

Cada ⚠ vira defeito na máquina e linha em ACHADOS. Escreva a **invariante** que não pode ser quebrada (ex.: "cada linha da fonte é contada exatamente uma vez").

## Porta de saída

`$MAQ check` sem referência quebrada nem transição sem jornada; as 4 ordens + "B sem A" preenchidas para cada canal A novo.
