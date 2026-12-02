# 4. Redução e veredito (simplificar antes de codar)

**Obrigatória sempre que uma máquina for criada ou alterada, antes do código.**

- Domínio com modelo: declare no `reduceModule` e rode `$MAQ reduce <domínio>`.
- Domínio sem modelo: à mão — dois estados com **a mesma saída para a pessoa** e **as mesmas transições de saída** são um só.

```ts
// maquinas.reduce.ts (reduceModule)
import { model } from './model.ts';
export const domains = { pedido: { model, slices: { compra: { setup: [], events: ['pessoa.paga', 'pessoa.cancela'] } },
  options: { business: ['pedido'], screen: ['status'], truth: ['cobrado'] } } };
```

## O que o motor devolve e o que fazer

| Saída | Significa | Veredito possível |
|---|---|---|
| **fusões** `região A~B` | a pessoa nunca distingue os dois estados | ver tabela abaixo |
| **pares na mesma classe** | duas configurações que a pessoa não distingue mas o negócio sim (só naquele contexto: não é fusão do estado inteiro); vêm com a configuração e o caminho | mesmo veredito de fusão, para aquele contexto; nunca registre "nenhuma fusão" sem ler esta linha |
| **regiões irrelevantes** | a região inteira não muda nada que a pessoa veja | artefato da fatia, variável fantasma, ou estado sobrando no código |
| **tela igual com verdade diferente** | a mesma tela em duas situações com verdade diferente | **defeito** → ACHADOS |

Para cada fusão, procure no código **quem lê** a distinção, e escolha:

1. **Simplificar** — a distinção existe no código e ninguém lê (campo, ramo de `if`, estado React, reserva). A máquina fica com o estado fundido e o código segue a máquina. Exemplos reais: aviso "15 dias" que nenhuma tela mostrava; reserva de e-mail redundante com outra; mesma regra escrita em três lugares.
2. **Só modelo/doc** — a distinção não existe no código (já fundida) ou só no modelo. Ajuste a máquina, não o código.
3. **Lacuna do modelo** — o `observe` não vê algo que a pessoa vê (e-mail recebido, lista do dono, exportação). Acrescente ao `observe` e reduza de novo.
4. **Armadilha** — a tela é igual, mas **um dado gravado sustenta outra coisa** (janela de exportação grátis presa à data de fim de um passe vencido; registro cancelado que ainda encaminha webhooks atrasados). **Nunca fundir no código.** Registre por que, para ninguém "simplificar" depois.
5. **Artefato da fatia** — a fusão some numa fatia maior (o contador só vai até 2 na fatia; o evento que distingue ficou fora do alfabeto). Confirme ampliando a fatia antes de concluir.
6. **Sem fusão** — o motor não achou nada. Registre "nenhuma fusão" com os números. Se você testou uma tela hipotética (ex.: dois estados com o mesmo texto), registre como **experimento**, com o veredito que *seria* (geralmente armadilha ou simplificar), sem misturar com as classes acima: "só modelo/doc" significa que a distinção **não existe no código**, o que é outra coisa.

## Limites (leia antes de concluir "não há nada")

- A redução olha só pontos **sem mensagem em trânsito**: estados "no meio" (pagando, reembolsando, falha entre dois lotes) não aparecem. Para vê-los, use `withExternalDeliveries(model)` num domínio separado e ponha as entregas no alfabeto da fatia:

```ts
import { withExternalDeliveries } from '<skill>/scripts/lib/index.mjs';
export const domains = {
  pedido: { model, slices: { compra: { events: ['pessoa.paga', 'pessoa.cancela'] } }, options },
  'pedido-entregas': { model: withExternalDeliveries(model), slices: { tudo: { events: ['pessoa.paga', 'pessoa.cancela', 'gateway.confirma'] } }, options }
};
```
- Pendentes são tratados como conjunto (supõe consumidor que deduplica): duplicação e perda são cobertas pelo explorador e pela conformidade, não aqui.
- O modelo inteiro raramente cabe: trabalhe por fatias.
- "Prova de equivalência" de uma refatoração: antes e depois, mesma fatia, **mesmo número de classes** (as configurações podem cair).

## Registro (porta de saída)

Uma linha em `docs/estados/formal/REDUCAO-SIMPLIFICACAO.md` por mudança: data, máquina, comando, números (configurações → classes), cada fusão com veredito. Só então codifique.
