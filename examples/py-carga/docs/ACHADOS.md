# Achados do exemplo

| # | Achado | Como foi achado |
|---|---|---|
| 1 | Lote contado duas vezes: entrega repetida da fonte **ou** lote atrasado da tentativa anterior que chega durante a nova tentativa. Defeito deixado de propósito (falta deduplicar por lote). | conformidade: o roteiro aleatório com falha e nova tentativa achou a segunda causa sozinho |
| 2 | Lote perdido deixa a partição presa em "carregando" (I2): falta prazo com nova tentativa automática. | verificação de modelo com perda |
| 3 | Partição que falha no meio fica com linhas parciais e o operador só vê "falhou". | redução: "tela igual com verdade diferente" |
