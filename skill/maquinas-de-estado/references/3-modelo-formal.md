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
- Evento sem transição habilitada é ignorado (é assim que se modela "mensagem atrasada não faz nada"). As linhas "nada acontece" da máquina vão em `ignoredIds` do modelo (modeladas por ausência), para a conferência de IDs nos dois sentidos.
- `ids` de cada transição = as linhas `NN#id` da máquina que ela implementa (rastreio; um teste confere que existem).

## Boas práticas

1. **Pequeno:** 1 ou 2 instâncias de cada coisa (um pedido, dois lotes). O espaço de estados explode rápido.
2. **`observe` = o que a pessoa vê e tem**, em valores finitos, separando **tela** (o que aparece) de **verdade** (o que ela tem, paga, perdeu). É dessa separação que sai "tela igual com verdade diferente".
   A **tela** é o **texto/indicador que a pessoa vê** ("processando pagamento", "cancelado — valor devolvido"), não o nome do estado. Com o nome do estado como tela, nenhuma fusão é possível e a redução não diz nada.
3. **Invariantes** = os "nunca pode acontecer" do fluxo. `checkAt: 'quiescente'` para "sem nada a caminho, não fica preso".
   - Isso é segurança, não vivacidade: com um prazo (timer) modelado, o estado "fila vazia e ainda esperando" continua alcançável antes do prazo disparar. Modele o prazo como evento externo (`tempo.expira`) e escreva a invariante como "sem nada a caminho, **e sem o prazo ainda poder disparar**, não fica preso":
     ```ts
     import { enabledEvents } from '<skill>/scripts/lib/index.mjs';
     { id: 'I2', checkAt: 'quiescente', fidelity: 'exata', description: 'aguardando só enquanto o prazo pode vencer',
       holds: c => c.reserva !== 'aguardando' || enabledEvents(model, c, ['tempo.expira']).length > 0 }
     ```
   - `historyEvents` funde repetições seguidas do mesmo evento: para contar "aconteceu no máximo uma vez", use uma região contadora no modelo, não o histórico.
4. **Variável fantasma** (só para medir uma invariante, ex.: "a pessoa pediu para apagar") é permitida — declare no cabeçalho do modelo.
5. **O modelo é a regra** (o comportamento certo, como a máquina e o fluxo dizem), não uma cópia do código. A diferença entre os dois é exatamente o que a conformidade acha: modelo copiado do código, defeito incluído, faz a conformidade passar e esconde o defeito. Defeito conhecido entra no modelo só como **opção** (ex.: `{ defeito1: true }`), para o explorador mostrar a consequência dele numa invariante — o modelo padrão continua sendo a regra.
6. Simplificações do modelo ficam escritas no cabeçalho (o que ele **não** cobre).

## Sistema externo que responde X **ou** Y

Cobrança aprovada ou recusada, envio entregue ou devolvido: `A('confirma', 'recusa')` emitiria **as duas** respostas. Modele a escolha como uma região fantasma decidida por um evento externo, e uma única entrega:

```ts
// região fantasma `cartao`: ['aprova', 'recusa'], começa em 'aprova'; declare-a no cabeçalho do modelo
t([], 'cartao', 'aprova', 'recusa', 'cenario.cartao_recusado');   // sem ID: não existe na máquina nem no código
t(['01#1'], 'reserva', 'livre', 'aguardando', 'pessoa.reserva', undefined, A('gateway.responde'));
t(['01#2'], 'reserva', 'aguardando', 'confirmada', 'gateway.responde', is('cartao', 'aprova'));
t(['01#3'], 'reserva', 'aguardando', 'livre', 'gateway.responde', is('cartao', 'recusa'));
```
Na conformidade, ponha o evento fantasma em `onlyWhenEnabled` e faça o driver configurar o falso do gateway quando o recebe.

## Verificação de modelo

```ts
import { explore } from '<skill>/scripts/lib/index.mjs';
explore(model, { name, description, alphabet, maxExternal: 4 }, { maxDepth: 12, maxQueue: 4, maxStates: 100_000, historyEvents: new Set(),
  faults: { name: 'perde-e-duplica', canDuplicate: () => true, canDrop: () => true } });
```
Cenários pequenos (alfabeto de 3–8 eventos). `violations` traz o caminho mais curto até cada invariante quebrada. Contraexemplo de defeito conhecido vira teste de regressão; quando corrigido, o teste inverte.

## IDs e defeitos conhecidos sem executor de testes

- `missingModelIds(model, [{ nn: '01', text: <conteúdo do .md> }])` (ou os `machineDocs` de `loadMachinesAndFlows`) devolve os `NN#id` do modelo que não existem na máquina; `unmodeledMachineIds(model, docs, fora)` devolve o inverso, transições da máquina que o modelo não cobre (`fora` = as deixadas de fora de propósito, com motivo no cabeçalho do modelo). Os dois precisam dar `[]`.
- Sem vitest/pytest, represente o `it.fails` como **violações esperadas por cenário** e falhe se aparecer uma a mais **ou** se uma esperada sumir (defeito corrigido → atualizar a lista): ver `exemplos/carga-python/conformidade.ts` (`ESPERADAS` no explorador, `known` na conformidade).

## Porta de saída

Modelo sem erro (determinístico), `missingModelIds` e `unmodeledMachineIds` vazios, cenários rodando no teste do projeto.
