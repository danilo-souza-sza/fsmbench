---
name: maquinas-de-estado
description: Documentar e verificar elementos, estados, máquinas de estado e fluxos de uma aplicação ou fluxo de dados (TypeScript ou Python), e provar com métodos formais (verificação de modelo, redução por bissimulação, conformidade) que o código faz o que as máquinas dizem. Use ao adotar o método num projeto, ao criar ou alterar comportamento que toque uma jornada (compra, cadastro, envio, job, carga de dados, webhook, fila), ao corrigir defeito de corrida/ordem/duplicação, ou quando pedirem "máquina de estado", "fluxo", "redução", "bissimulação", "conformidade", "model checking".
---

# Máquinas de estado, fluxos e métodos formais

O método tem duas partes. **Você (IA)** escreve e interpreta: máquinas, fluxos, modelo formal, vereditos, correções.
**O motor** confere sem opinião: tudo o que você afirmar precisa passar num comando determinístico desta skill.
Nunca declare uma fase pronta sem a porta de saída dela passando.

## O motor (scripts desta skill, sem dependências, Node 22+)

```bash
MAQ="node <pasta-desta-skill>/scripts/maquinas.mjs"   # ex.: ~/.claude/skills/maquinas-de-estado ou .agents/skills/maquinas-de-estado
$MAQ init                         # cria docs/estados e docs/fluxos, ou completa o que faltar (nunca sobrescreve)
$MAQ scaffold arquivo#Tipo nome   # esqueleto de máquina com os estados do tipo TS ou do Enum/Literal Python
$MAQ check                        # estados do código nas máquinas, fluxos × transições, citações arquivo#símbolo
$MAQ impact <base>                # o que a mudança toca e o que deixou velho
$MAQ reduce [domínio]             # redução por bissimulação dos domínios em `reduceModule`
$MAQ install-skill [--projeto]    # copia a skill para ~/.claude/skills (e .agents/skills do projeto)
$MAQ version
```
`check` e `impact` saem com código 1 quando acham problema (servem de porta automática).

API para modelos e conformidade: `scripts/lib/index.mjs` (tipos em `index.d.mts`). Driver Python: `scripts/python/maquinas_driver` (só biblioteca padrão; ponha a pasta `scripts/python` no `PYTHONPATH`).
Configuração do projeto: `maquinas.config.json` na raiz (`docs`, `machines`, `flows`, `flowFilePattern`, `skipDocs`, `reduceModule`).

## Fases (leia o roteiro da fase quando ela começar)

| Fase | Quando | Roteiro | Porta de saída |
|---|---|---|---|
| 0. Adoção | projeto ainda sem máquinas (se já tem, só rode `$MAQ init` para completar os arquivos de apoio) | `references/0-adocao.md` | inventário de elementos e domínios aprovado pela pessoa (sem ninguém para aprovar: inventário como pergunta aberta em ACHADOS, ver regra 3); `$MAQ init` |
| 1. Máquinas | elemento novo ou sem máquina | `references/1-maquinas.md` | `$MAQ check` sem estado faltando nem citação quebrada ("transição sem jornada" só zera na fase 2) |
| 2. Fluxos e interações | jornada nova ou canal assíncrono | `references/2-fluxos-e-interacoes.md` | `$MAQ check` sem transição sem jornada; 4 ordens + "B sem A" escritas para cada canal A |
| 3. Modelo formal | domínio com sistema externo assíncrono (ver critério) | `references/3-modelo-formal.md` | `missingModelIds` e `unmodeledMachineIds` vazios e explorador sem erro de modelo |
| 4. Redução | **sempre** que uma máquina for criada ou alterada | `references/4-reducao-veredito.md` | veredito de cada fusão registrado em `docs/estados/formal/REDUCAO-SIMPLIFICACAO.md` |
| 5. Conformidade | domínio formalizado | `references/5-conformidade.md` | conformidade sem divergência nova (conhecidas como `it.fails` ou `known`) |
| 6. Mudança do dia a dia | qualquer mudança de comportamento | `references/6-mudanca-do-dia-a-dia.md` | `$MAQ impact` sem citação velha + `$MAQ check` + testes |
| Orquestração | trabalho grande (vários domínios) | `references/7-orquestracao.md` | relatórios dos agentes conferidos por você no código |

Antes de qualquer fase, leia `references/armadilhas.md` (erros que já custaram caro).

## Regras que não se negociam

1. **Projetar antes de codar; reduzir antes de codar; codar a partir da máquina reduzida.**
2. **Atualizar máquina (mecânica) e fluxo (o que a pessoa vê) no mesmo commit, reescrevendo o texto** — nota "atualizado" no topo não basta.
3. **Fluxo, regra de negócio e código discordam → registrar em `docs/fluxos/ACHADOS.md` e perguntar.** Não escolha sozinho.
   **Se você não pode perguntar** (subagente, execução sem pessoa): registre como **pergunta aberta** em ACHADOS, não invente a regra, deixe o defeito explícito na máquina e abra o seu relatório com as perguntas pendentes. Vale também para as aprovações das fases (ex.: inventário da fase 0): siga com a sua proposta marcada como não aprovada.
4. **Citação por símbolo** (`arquivo#símbolo`), nunca por linha. Na dúvida, escreva "não verificado".
5. **"Tela igual com verdade diferente" é defeito**, não detalhe: a pessoa vê a mesma coisa em duas situações que deveriam aparecer diferentes.
6. **Fusão que parece segura pode ser armadilha:** dado gravado que a tela não mostra pode sustentar outra coisa. Procure quem lê o dado antes de fundir no código.
7. **Mudança de regra de negócio passa pela pessoa antes.**

As regras para colar no AGENTS.md/CLAUDE.md/GEMINI.md do projeto estão em `templates/REGRAS-AGENTE.md`.

## Exemplos executáveis (só `node`, sem instalar nada)

- `exemplos/pedido/` (TypeScript): máquina, fluxo, modelo, redução e conformidade com driver no mesmo processo. `node conformidade.ts`.
- `exemplos/carga-python/` (Python): carga de partição com lotes assíncronos; o método acha lote contado duas vezes, carga presa por lote perdido e linhas parciais escondidas. `node conformidade.ts`.
- Em cada um: `$MAQ check` e `$MAQ reduce` funcionam na própria pasta.
