# Brief: revisão cética antes de produção

Repositório: <caminho>. SOMENTE LEITURA. Revise os commits <lista> (`git show <commit>`), que mexem em <tema>.

Procure, com prova concreta (arquivo e linha, ou um teste que você rode), em ordem: bug que muda o que a pessoa vê ou o dinheiro; regressão não pretendida (compare com `git show <commit>~1:<arquivo>`); combinação de situação × ação não coberta (liste as situações de partida relevantes); texto na tela; testes que passam pelo motivo errado.
Para cada suspeita, tente derrubá-la você mesmo antes de reportar: só reporte o que sobreviver. Não proponha refatoração cosmética.
Entregue: achados (gravidade, cenário, arquivo:linha, por que é real) e uma linha de veredito: "pode ir para produção" ou "não vai até corrigir X".
