# 6. Mudança do dia a dia (o ciclo numa correção ou funcionalidade comum)

1. `$MAQ impact <base>` (ou, antes de mudar, ache a máquina e o fluxo do elemento). Leia o Caminho, "o que a pessoa vê" e "nunca pode acontecer".
2. **Regra de negócio** (o que deve acontecer) bate com fluxo e código? Se não: ACHADOS + pergunte.
3. **Projete na máquina:** transições novas ou alteradas (ID novo, nunca reaproveitado), canal, condição, efeito, saída. Canal A novo → 4 ordens.
4. **Reduza** (fase 4) e registre o veredito.
5. **Domínio formalizado:** ajuste o modelo e a tradução; rode explorador e conformidade.
6. **Codifique a partir da máquina reduzida**, com um teste por transição nova e um teste da combinação situação × ação que falhava (o teste precisa falhar no código antigo — confira).
7. **Atualize no mesmo commit:** máquina (mecânica), fluxo (o que a pessoa vê; reescreva o texto), ACHADOS (✅ com data e teste), regras de negócio se mudaram. Procure o texto antigo em toda a documentação e corrija cada ocorrência.
8. `$MAQ impact <base>` sem citação velha, `$MAQ check` sem problemas, testes do projeto verdes.

## Proporcionalidade

Texto, tradução, estilo ou layout que **não muda** estado, transição, regra nem destino: basta conferir com `impact` que nenhum fluxo descreve o texto alterado. Na dúvida se muda comportamento, trate como se mudasse.

## Antes de ir para produção (mudança grande ou de dinheiro)

Revisão cética por outro agente, sem as suas conclusões (`prompts/revisao-cetica.md`), e o modo completo dos testes formais do domínio.
