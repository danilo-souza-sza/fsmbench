# Máquinas de estado

> **Por que existe.** Os fluxos (`../fluxos/INDEX.md`) descrevem **caminhos**. Para provar que nenhum caminho ficou de fora, descreve-se a **máquina**: cada elemento com estado, todos os seus estados (fixos e transitórios), todas as transições e como os elementos conversam entre si.
> O sistema costuma ser **GALS** (globalmente assíncrono, localmente síncrono): dentro de uma requisição ou transação tudo é síncrono; entre elementos, os eventos chegam sem relógio comum e sem ordem garantida (webhook, fila, job, dado atrasado, outra aba, nova tentativa).

## Vocabulário

- **Elemento:** algo com estado próprio (persistente ou de sessão): um pedido, uma partição, uma assinatura, uma sessão.
- **Variáveis de estado:** os campos reais que formam o estado. O estado é a combinação relevante deles.
- **Estado fixo:** só sai por um evento. **Estado transitório:** em andamento ou com prazo; **sempre tem prazo ou evento de fim declarado**.
- **Gatilho:** `U` ação de pessoa · `W` webhook / mensagem externa · `T` tempo, job, expiração · `E:<elemento>` outro elemento · `C` carga ou recarga.
- **Canal:** **S** síncrono (mesma requisição ou transação, ordem garantida) · **A** assíncrono (ordem não garantida, pode não chegar e pode chegar duas vezes).
- **Saída (decodificação):** o que cada estado **mostra** (tela, texto, relatório, painel do operador). Saída decodificada da variável errada é um defeito clássico.

## Formato de cada máquina (`NN-<elemento>.md`)

```
# NN — <Elemento>
<!-- estados-do-codigo: caminho/arquivo.ts#Tipo, caminho/modulo.py#EnumOuLiteral, caminho/modulo.py#Classe.campo -->

**Onde vive:** tabela, documento, memória, fila · **Dono da verdade:** quem decide em caso de divergência
**Variáveis de estado:** campo | tipo | significado | arquivo#símbolo

## Estados
| Estado | Fixo/Transitório | Definição (condição nas variáveis) | Prazo ou evento de fim | Saída |

## Transições
| # | De → Para | Gatilho | Canal | Condição | Efeito (o que grava e o que dispara) | Fonte arquivo#símbolo | Teste que cobre |

## Checagens de completude
- Estados sem saída (exceto finais declarados) · transitórios sem prazo · transições sem teste · combinações impossíveis que o código aceita

## Defeitos encontrados
| Tipo (corrida · estado sem saída · saída decodificada errada · evento perdido · transição sem volta · combinação inválida) | Descrição | Fonte | Achado |
```

## Regras

0. **IDs de transição estáveis:** a primeira coluna é o ID, citado nos fluxos como `NN#id`. Nunca renumerar nem reaproveitar; transição que deixa de existir fica na tabela marcada "(removida em AAAA-MM-DD)" e sai dos fluxos. Transição sem jornada (limpeza interna) vai em `<!-- transicoes-internas: id, id -->`.
1. **Citações por símbolo, nunca por linha:** `arquivo#símbolo`; teste: `arquivo.test.ts › título` ou `test_x.py › nome`. O `check` confere (exemplos abaixo ficam em bloco de código para não serem conferidos):
   ```
   src/pedido.ts#Pedido.pagar     jobs/carga.py#Carga.receber_lote     server.ts#POST /api/x     vários: arquivo#a,b
   ```
2. **Estados do código na máquina:** todo valor listado em `estados-do-codigo` aparece na coluna Estado. TypeScript: união de literais ou campo de interface. Python: `Enum`/`StrEnum` (pelo **valor**; `auto()` pelo nome), `Literal[...]` ou `Classe.campo: Literal[...]`.
3. **Mudou o comportamento → atualizar a máquina no mesmo commit**, e rodar a redução antes de codar (ver `formal/REDUCAO-SIMPLIFICACAO.md`).
