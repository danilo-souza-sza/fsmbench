# Regras para agentes de IA (copiar para AGENTS.md, CLAUDE.md ou GEMINI.md do projeto)

## Elementos, estados, máquinas e fluxos — ciclo obrigatório em toda mudança de comportamento

`$MAQ` = `node <pasta da skill maquinas-de-estado>/scripts/maquinas.mjs` (ex.: `.agents/skills/maquinas-de-estado` ou `~/.claude/skills/maquinas-de-estado`).

1. **Projeto antes do código:** identifique os elementos afetados nas máquinas (`docs/estados/`), ou crie a máquina de um elemento novo no formato de `docs/estados/README.md`. Desenhe estados e transições novos ou alterados (ID novo `NN#id`, gatilho, canal **S** ou **A**, condição, efeito, o que a pessoa vê). Com canal **A**, faça a análise das 4 ordens e da mensagem sem pedido em `INTERACOES.md` (A antes de B, B antes de A, B nunca chega, B chega duas vezes, B sem A) e escreva a invariante que não pode ser quebrada. Ajuste o **Caminho** do fluxo.
2. **Simplificar antes de codar:** criou ou alterou máquina → rode a redução (`$MAQ reduce <domínio>` com modelo formal; à mão nos outros) e registre o veredito de cada fusão em `docs/estados/formal/REDUCAO-SIMPLIFICACAO.md` (simplificar / só modelo-doc / lacuna do modelo / armadilha). "Tela igual com verdade diferente" é defeito → `docs/fluxos/ACHADOS.md`.
3. **Só então codifique, a partir da máquina reduzida e do fluxo**, com um teste por transição nova e um teste da combinação situação × ação que importa.
4. **Atualize no mesmo commit, por inteiro:** mecânica → máquina; o que a pessoa vê, regra ou sequência → fluxo. Reescreva o texto (uma nota "atualizado" não basta). Rode `$MAQ impact <base>` e `$MAQ check` até zerar.
5. **Divergência entre fluxo, regra de negócio e código:** não escolha sozinho — registre em `ACHADOS.md` e pergunte.
6. **Domínio com modelo formal mudou:** atualize o modelo e a função que traduz o código para ele, e rode a conformidade. Divergência nova: decidir se o erro é do modelo ou do código; defeito conhecido não corrigido vira `it.fails` ou `known` (que falha quando o defeito some — então vira teste normal).
7. **Proporcionalidade:** ajuste de texto, estilo ou layout que não muda estado, transição, regra nem destino dispensa o ciclo completo — só confira com `impact` que nenhum fluxo descreve o texto alterado.
