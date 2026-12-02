# 01 — Pedido
<!-- estados-do-codigo: pedido.ts#StatusPedido -->

**Onde vive:** `pedido.ts#Pedido`. **Interage com:** o gateway, que confirma a cobrança de forma **assíncrona** (webhook).

## Estados

| Estado | Fixo/Transitório | Definição | Fim | O que a pessoa vê |
|---|---|---|---|---|
| `aberto` | Fixo | Pedido criado | pagar, cancelar | "aguardando pagamento" |
| `pagando` | Transitório | Cobrança pedida, confirmação a caminho | confirmação, cancelar | "processando pagamento" |
| `pago` | Fixo | Cobrança confirmada | — | "pago" |
| `cancelado` | Transitório | Cancelado; se a cobrança já tinha sido pedida, a confirmação ainda pode chegar | confirmação | "cancelado" |
| `estornado` | Fixo | A confirmação chegou depois do cancelamento e foi devolvida | — | "cancelado — valor devolvido" |

## Transições

| # | De → Para | Gatilho | Canal | Condição | Efeito | Fonte | Teste |
|---|---|---|---|---|---|---|---|
| 1 | `aberto` → `pagando` | pessoa paga | S | — | pede a cobrança ao gateway (A) | `pedido.ts#Pedido.pagar` | `conformidade.ts` |
| 2 | `aberto`/`pagando` → `cancelado` | pessoa cancela | S | — | — | `pedido.ts#Pedido.cancelar` | `conformidade.ts` |
| 3 | `pagando` → `pago` | confirmação | A | — | cobrado | `pedido.ts#Pedido.confirmacao` | `conformidade.ts` |
| 4 | `cancelado` → `estornado` | confirmação depois do cancelamento | A | — | devolve a cobrança | `pedido.ts#Pedido.confirmacao` | `conformidade.ts` |

## Invariantes

- **I1:** pedido cancelado ou estornado não fica cobrado.
