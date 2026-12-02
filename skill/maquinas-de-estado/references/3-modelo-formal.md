# 3. Da máquina ao modelo formal

O modelo é um Statechart pequeno, escrito em TypeScript (mesmo em projeto Python), que o motor explora exaustivamente.
Importe de `scripts/lib/index.mjs` (Node 22 roda `.ts` direto; use extensões explícitas: `./model.ts`).

## Esqueleto

```ts
import { A, and, is, region, transitions, type Model } from '<skill>/scripts/lib/index.mjs';
const { list, t } = transitions();
t(['01#1'], 'pedido', 'aberto', 'pagando', 'pessoa.paga', undefined, A('gateway.confirma'));   // emissão assíncrona
t(['01#3'], 'pedido', 'pagando', 'pago', 'gateway.confirma');
export const model: Model<{ status: string; cobrado: string }> = {
  regions: [region('pedido', '01', ['aberto', 'pagando', 'pago', 'cancelado'], 'aberto')],
  transitions: list,
  externalEvents: ['pessoa.paga', 'pessoa.cancela'],
  initial: () => ({ pedido: 'aberto' }),
  observe: c => ({ status: c.pedido, cobrado: String(c.pedido === 'pago') }),
  invariants: [{ id: 'I1', description: '...', checkAt: 'sempre', fidelity: 'exata', holds: c => true }]
};
```

## Semântica (o contrato do motor)

- **Uma região por variável de estado** que importa; regiões ortogonais reagem ao mesmo evento no mesmo passo.
- Em cada região dispara **no máximo uma** transição por evento; duas habilitadas = erro de modelo (o motor lança). Guardas leem o estado **de antes** do evento.
- Emissão **S** é processada na hora; emissão **A** fica pendente — o explorador a entrega fora de ordem, duplica ou perde.
- Evento sem transição habilitada é ignorado (é assim que se modela "mensagem atrasada não faz nada").
- `ids` de cada transição = as linhas `NN#id` da máquina que ela implementa (rastreio; um teste confere que existem).

## Boas práticas

1. **Pequeno:** 1 ou 2 instâncias de cada coisa (um pedido, dois lotes). O espaço de estados explode rápido.
2. **`observe` = o que a pessoa vê e tem**, em valores finitos, separando **tela** (o que aparece) de **verdade** (o que ela tem, paga, perdeu). É dessa separação que sai "tela igual com verdade diferente".
   A **tela** é o **texto/indicador que a pessoa vê** ("processando pagamento", "cancelado — valor devolvido"), não o nome do estado. Com o nome do estado como tela, nenhuma fusão é possível e a redução não diz nada.
3. **Invariantes** = os "nunca pode acontecer" do fluxo. `checkAt: 'quiescente'` para "sem nada a caminho, não fica preso".
   - Isso é segurança, não vivacidade: com um prazo (timer) modelado, o estado "fila vazia e ainda esperando" continua alcançável antes do prazo disparar. Modele o prazo como evento externo (`tempo.prazo`) e escreva a invariante como "sem nada a caminho **e com o prazo vencido**, não fica preso".
   - `historyEvents` funde repetições seguidas do mesmo evento: para contar "aconteceu no máximo uma vez", use uma região contadora no modelo, não o histórico.
4. **Variável fantasma** (só para medir uma invariante, ex.: "a pessoa pediu para apagar") é permitida — declare no cabeçalho do modelo.
5. **Modele o código como ele é**, inclusive defeitos conhecidos (com opção para a versão corrigida). O modelo que descreve o desejado e o código que faz outra coisa é exatamente o que a conformidade acha.
6. Simplificações do modelo ficam escritas no cabeçalho (o que ele **não** cobre).

## Verificação de modelo

```ts
import { explore } from '<skill>/scripts/lib/index.mjs';
explore(model, { name, description, alphabet, maxExternal: 4 }, { maxDepth: 12, maxQueue: 4, maxStates: 100_000, historyEvents: new Set(),
  faults: { name: 'perde-e-duplica', canDuplicate: () => true, canDrop: () => true } });
```
Cenários pequenos (alfabeto de 3–8 eventos). `violations` traz o caminho mais curto até cada invariante quebrada. Contraexemplo de defeito conhecido vira teste de regressão; quando corrigido, o teste inverte.

## IDs e defeitos conhecidos sem executor de testes

- `missingModelIds(model, [{ nn: '01', text: <conteúdo do .md> }])` (ou os `machineDocs` de `loadMachinesAndFlows`) devolve os `NN#id` do modelo que não existem na máquina (precisa dar `[]`).
- Sem vitest/pytest, represente o `it.fails` como **violações esperadas por cenário** e falhe se aparecer uma a mais **ou** se uma esperada sumir (defeito corrigido → atualizar a lista): ver `exemplos/carga-python/conformidade.ts` (`ESPERADAS`).

## Porta de saída

Modelo sem erro (determinístico), `missingModelIds` vazio, cenários rodando no teste do projeto.
