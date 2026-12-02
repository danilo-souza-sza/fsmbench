# Brief: formalizar um domínio (fase 3 + 5)

Repositório: <caminho>. Leia a skill: `references/3-modelo-formal.md` e `references/5-conformidade.md`. Máquinas do domínio: <arquivos>.

Entregue, sem tocar no código de produção:
1. `<pasta>/model.ts`: regiões, transições com `ids` das máquinas, `observe` separando tela e verdade, invariantes dos "nunca pode acontecer" dos fluxos; cabeçalho com as simplificações.
2. Cenários pequenos para `explore` com perda e duplicação; contraexemplos mais curtos de cada invariante quebrada.
3. Conformidade: driver (TS no mesmo processo ou Python via `maquinas_driver`), falsos dos sistemas externos controlados pelo roteiro, tradução código → modelo; rodar sem falhas, depois com duplicação, depois com perda.
4. Relatório: números (estados explorados, configurações), violações com o caminho, divergências classificadas (erro do modelo ou do código), defeitos conhecidos como `it.fails` ou `known` com o roteiro mínimo.

Cite `arquivo#símbolo` em toda afirmação. Divergência sem classificação não conta como achado.
