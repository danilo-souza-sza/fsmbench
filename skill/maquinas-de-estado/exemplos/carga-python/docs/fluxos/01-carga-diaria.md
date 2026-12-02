# 01 — Carga diária

#### CARGA.DIARIA — A partição do dia fica completa, uma vez só
- **Objetivo:** a tabela do dia tem todas as linhas da fonte, sem duplicar nem perder.
- **Regra de negócio:** cada linha da fonte entra exatamente uma vez; falha recomeça do zero.
- **Caminho:** 01#1 → 01#4 → 01#5 · falha e nova tentativa: 01#3 → 01#2 · lote atrasado: 01#6 · lote repetido: 01#7
- **O que o operador vê:** "carregada" só com as 20 linhas; "falhou" com botão de nova tentativa.
- **Nunca pode acontecer:** linha contada duas vezes; carga presa em "carregando" sem nada a caminho.
