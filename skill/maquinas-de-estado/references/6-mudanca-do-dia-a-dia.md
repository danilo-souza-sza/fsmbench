# 6. Mudança do dia a dia (o ciclo numa correção ou funcionalidade comum)

1. `$MAQ impact <base>` (ou, antes de mudar, ache a máquina e o fluxo do elemento). Leia o Caminho, "o que a pessoa vê" e "nunca pode acontecer".
2. **Regra de negócio** (o que deve acontecer) bate com fluxo e código? Se não: ACHADOS + pergunte.
3. **Projete na máquina:** transições novas ou alteradas (ID novo, nunca reaproveitado), canal, condição, efeito, saída. Canal A novo → 4 ordens + "B sem A".
4. **Reduza** (fase 4) e registre o veredito.
5. **Domínio formalizado:** ajuste o modelo e a tradução; rode explorador e conformidade.
6. **Codifique a partir da máquina reduzida**, com um teste por transição nova e um teste da combinação situação × ação que falhava (o teste precisa falhar no código antigo — confira).
7. **Atualize no mesmo commit:** máquina (mecânica), fluxo (o que a pessoa vê; reescreva o texto), ACHADOS (✅ com data e teste), regras de negócio se mudaram. Procure o texto antigo em toda a documentação e corrija cada ocorrência.
8. `$MAQ impact <base>` sem citação velha, `$MAQ check` sem problemas, testes do projeto verdes.

## Commits

- Projeto (máquina, fluxo, interações, redução) e código podem ir em commits separados. No commit de projeto, as colunas Fonte e Teste de transição ainda sem código ficam `(a criar)` — o `check` só confere citações no formato `arquivo#símbolo`. Máquina de elemento **novo**: deixe sem o cabeçalho `estados-do-codigo` (ele aponta para um tipo que ainda não existe e o `check` falha); o cabeçalho entra no commit do código. Máquina existente com estado novo ainda não codificado: o `check` só avisa (⚠ estado documentado que nenhum tipo declara) — esperado até o commit do código, problema depois dele.
- Máquina e fluxo de uma mesma mudança de comportamento ficam no mesmo commit que o código que a implementa, ou antes dele — nunca depois.
- Domínio com modelo formal: o **modelo** vai no commit de projeto (a redução precisa dele); a **conformidade** com o evento novo (alfabeto, driver) vai junto com o código. Entre os dois commits, a conformidade antiga continua verde sem visitar o estado novo — é esperado, não é prova.
- `impact` sai com código 1 quando há citação velha. Trabalha por arquivo: mudar um arquivo lista todas as transições que o citam. Leia a lista e foque nas transições que você tocou.

## Proporcionalidade

Texto, tradução, estilo ou layout que **não muda** estado, transição, regra nem destino: basta conferir com `impact` que nenhum fluxo descreve o texto alterado. Na dúvida se muda comportamento, trate como se mudasse.

## Antes de ir para produção (mudança grande ou de dinheiro)

Revisão cética por outro agente, sem as suas conclusões (`prompts/revisao-cetica.md`), e o modo completo dos testes formais do domínio.
