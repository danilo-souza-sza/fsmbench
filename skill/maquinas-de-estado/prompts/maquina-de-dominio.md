# Brief: escrever as máquinas de um domínio (fase 1)

Repositório: <caminho>. Formato obrigatório: `docs/estados/README.md`. Comece cada máquina com `$MAQ scaffold arquivo#Tipo nome`.
Elementos deste domínio (do levantamento aprovado): <lista>. Numeração reservada: <NN–MM>.

Para cada elemento escreva `docs/estados/NN-elemento.md` com estados (fixo/transitório com fim), transições com ID estável, gatilho, canal, condição, efeito, **saída** (o que a pessoa vê e de qual variável o código decide isso), fonte `arquivo#símbolo` e teste que cobre (ou "sem teste"). Inclua as transições "nada acontece" que importam (evento atrasado ou repetido). Liste defeitos encontrados por tipo (corrida, estado sem saída, saída decodificada errada, evento perdido, transição sem volta, combinação inválida).

Não edite ACHADOS nem índices (quem coordena junta). Rode `$MAQ check` e entregue: arquivos escritos, saída do check, lista de defeitos com `arquivo#símbolo`.
