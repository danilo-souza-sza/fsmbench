# 01 — Partição da carga diária
<!-- estados-do-codigo: carga.py#EstadoParticao -->

**Onde vive:** `carga.py#Carga` (estado em memória do job). **Dono da verdade:** a tabela de destino.
**Interage com:** a fonte, que entrega os lotes de forma **assíncrona** (fora de ordem, repetidos, atrasados ou perdidos).

## Estados

| Estado | Fixo/Transitório | Definição | Fim | O que o operador vê |
|---|---|---|---|---|
| `pending` | Fixo | Partição ainda não carregada no dia | `job.inicia` | "pendente" |
| `loading` | Transitório | Job rodando, esperando os lotes 1 e 2 | último lote, falha | "carregando" |
| `loaded` | Fixo | Os dois lotes chegaram; 20 linhas | — | "carregada" |
| `failed` | Fixo | O job falhou; espera nova tentativa | `job.inicia` | "falhou" |

## Transições

| # | De → Para | Gatilho | Canal | Condição | Efeito | Fonte | Teste |
|---|---|---|---|---|---|---|---|
| 1 | `pending` → `loading` | `job.inicia` | S | — | zera as linhas; pede os lotes 1 e 2 à fonte (A) | `carga.py#Carga.iniciar` | `conformidade.ts` |
| 2 | `failed` → `loading` | `job.inicia` (nova tentativa) | S | — | sobrescreve do zero e pede os lotes de novo | `carga.py#Carga.iniciar` | `conformidade.ts` |
| 3 | `loading` → `failed` | `job.falha` | S | — | as linhas já gravadas ficam (ver ACHADOS) | `carga.py#Carga.falhar` | `conformidade.ts` |
| 4 | `loading` → `loading` | entrega `>fonte.lote.N` | A | lote N ainda não recebido | +10 linhas | `carga.py#Carga.receber_lote` | `conformidade.ts` |
| 5 | `loading` → `loaded` | entrega do último lote | A | o outro lote já chegou | completa: 20 linhas | `carga.py#Carga.receber_lote` | `conformidade.ts` |
| 6 | `pending`/`loaded`/`failed` → mesmo | lote atrasado | A | fora de `loading` | ignorado | `carga.py#Carga.receber_lote` | `conformidade.ts` |
| 7 | `loading` → `loading` | lote repetido | A | lote N já recebido | **ignorado** (deduplicação) — o código não faz (ACHADOS #1) | `carga.py#Carga.receber_lote` | `conformidade.ts` |

## Invariantes

- **I1:** partição `loaded` tem exatamente 20 linhas (cada linha contada uma vez).
- **I2:** sem nada a caminho, a partição não fica `loading` (lote perdido não pode prender a carga).
