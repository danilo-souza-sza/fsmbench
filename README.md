# maquinas-de-estado

Kit para manter **elementos, estados, máquinas e fluxos** de uma aplicação (ou de um fluxo de dados) **verificáveis**, e
para provar com métodos formais que o código faz o que as máquinas dizem. Extraído do Family Vault, onde achou defeitos
reais em cobrança (Stripe), lixeira, e-mails e salvamento que a revisão por leitura não tinha visto.

Motor em **TypeScript**; o código sob teste pode ser **TypeScript ou Python**.

## O que tem

| Peça | O que faz | Onde |
|---|---|---|
| Formato da documentação | máquinas (`NN-elemento.md`), interações (4 ordens + "B sem A" de cada canal assíncrono), fluxos que apontam para transições `NN#id`, achados e registro da redução | `templates/docs/` (`maquinas init` copia) |
| Verificadores | estados do código (união TS, `Enum`/`Literal` Python) presentes na máquina; fluxo → transição existente; transição → alguma jornada; citações `arquivo#símbolo` (TS e Python) | `src/checks/`, `maquinas check` |
| Impacto | o que uma mudança toca (máquinas, fluxos) e o que deixou velho (símbolo ou teste citado que sumiu) | `maquinas impact <base>` |
| Modelo formal | Statechart com regiões ortogonais e hierárquicas, canais S/A, invariantes | `src/formal/types.ts`, `build.ts` |
| Verificação de modelo | busca em largura com entregas fora de ordem, repetidas e perdidas; contraexemplo mais curto por invariante | `src/formal/explore.ts` |
| Redução por bissimulação | estados que a pessoa nunca distingue (fusões), regiões irrelevantes, "tela igual com verdade diferente" | `src/formal/bisim.ts`, `reduce.ts`, `maquinas reduce` |
| Conformidade | o mesmo roteiro aplicado ao modelo e ao código real, comparando o estado a cada passo; roteiros aleatórios com fila fora de ordem, duplicação e perda | `src/conformance/driver.ts` |
| Driver Python | o código Python é acionado por JSON linha a linha (`reset`, `apply`, `observe`); sem dependências | `python/maquinas_driver/` |
| Regras para IA | o ciclo projetar → reduzir → codar a partir da máquina → atualizar no mesmo commit | `templates/REGRAS-AGENTE.md` |

## Como usar num projeto

1. `maquinas.config.json` na raiz (caminhos da documentação e, opcional, `reduceModule`).
2. `npx tsx <kit>/src/cli.ts init` cria `docs/estados` e `docs/fluxos` a partir dos modelos.
3. Uma máquina por elemento com `<!-- estados-do-codigo: arquivo#Tipo -->`; fluxos com **Caminho** em `NN#id`.
4. `maquinas check` no teste e no hook de commit; `maquinas impact origin/main` antes de abrir PR.
5. Copie `templates/REGRAS-AGENTE.md` para as instruções do agente.
6. Nos domínios que valem a pena (abaixo), escreva o modelo (`src/formal/build.ts` ajuda), exporte `domains` no `reduceModule` e escreva a conformidade (driver em processo para TS; `maquinas_driver` para Python).

## Quando formalizar

- **Vale muito:** sistema externo com eventos assíncronos fora de ordem (pagamentos, webhooks, filas, fontes de dados que reentregam, jobs com nova tentativa). Foi onde o método achou defeitos que a leitura não achou.
- **Vale como rede de regressão:** lógica local ou transações curtas; o método confirma o que se sabe e impede que volte.
- **Não vale:** telas sem estado relevante, textos, layout.

## Limites conhecidos

- A redução trabalha em pontos **sem mensagem em trânsito** e trata pendentes como conjunto (supõe consumidor que deduplica). Para ver estados "no meio" (falha entre lotes), a fatia transforma as entregas em eventos externos (ver `examples/py-carga`). Duplicação e perda são cobertas pelo explorador e pela conformidade.
- O modelo inteiro raramente cabe na redução: trabalhe por fatias.
- A conformidade é tão boa quanto a função que traduz o código para o modelo.

## Exemplos

- `examples/py-carga`: carga diária de partição em **Python**, lotes assíncronos, falha e nova tentativa. O método acha três coisas: lote contado duas vezes (conformidade; inclusive pelo lote atrasado da tentativa anterior), carga presa quando um lote se perde (verificação de modelo) e partição com linhas parciais que só mostra "falhou" (redução).
- `examples/ts-pedido`: pedido com confirmação de pagamento assíncrona em **TypeScript**, driver no mesmo processo.

## Testes

`npm run test:all` = tipos + testes TS (inclui o **teste de ouro**: o motor dá os mesmos números do Family Vault em dois modelos copiados) + testes Python do driver.
