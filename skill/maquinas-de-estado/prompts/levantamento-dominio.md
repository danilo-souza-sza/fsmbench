# Brief: levantamento de um domínio (fase 0, um agente por domínio)

Repositório: <caminho>. SOMENTE LEITURA: não edite arquivos nem faça commit. Siga o **código**, não a documentação.

Objetivo: inventariar os **elementos com estado** do domínio <nome> (<pontos de partida: pastas, arquivos, rotas>).

Para cada elemento, entregue uma linha: | elemento | onde vive (tabela/coleção/memória/fila) | variáveis de estado com `arquivo#símbolo` | tipo de estado no código (`arquivo#Tipo`, `Enum`, `Literal`) | estados encontrados | com quem conversa e canal (S síncrono / A assíncrono: webhook, fila, job, outro processo, dado atrasado) |.
Depois: lista dos canais A com uma frase de risco cada (o que acontece se chegar fora de ordem, duas vezes ou nunca), e sua recomendação de formalizar ou não (critério: sistema externo assíncrono = sim).

Cite `arquivo#símbolo` em toda afirmação; o que não conferiu, marque "não verificado". Seja cético.
