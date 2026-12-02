# 1. Escrever uma máquina a partir do código

Formato: `docs/estados/README.md`. Comece com `$MAQ scaffold caminho/arquivo#Tipo nome-do-elemento` (estados já na tabela).

## Como preencher

1. **Siga o código, não a documentação.** Toda afirmação traz `arquivo#símbolo` conferido. O que não conferiu: "não verificado".
2. **Variáveis de estado:** os campos reais (status, datas, marcas, ids externos). O estado é a combinação relevante. Muitas vezes o "estado" não é um campo: é derivado (ex.: vencido = data no passado). Descreva a condição.
3. **Estados fixos × transitórios:** transitório tem **prazo ou evento de fim declarado**. Transitório sem fim é defeito ("estado sem saída") — anote.
4. **Saída:** o que cada estado **mostra** (tela, texto, botão, relatório, painel do operador) e **de qual variável** o código decide isso. Decidir a saída pela variável errada é o defeito mais comum (ex.: título "Passe ativado" decidido por "pode editar?").
5. **Transições:** uma linha por mudança, com ID estável (`NN#id`), gatilho (U/W/T/E/C), canal (S/A), condição, efeito (o que grava e o que dispara), fonte e teste que cobre (ou "sem teste").
   - Inclua as transições "nada acontece" que importam (evento atrasado ignorado, repetido ignorado): é ali que moram as corridas. No modelo formal elas entram em `ignoredIds`.
   - Transição removida fica marcada "(removida em AAAA-MM-DD)"; nunca reaproveite o número.
6. **Checagens de completude:** estados sem saída, transitórios sem prazo, transições sem teste, combinações impossíveis que o código aceita.
7. **Defeitos encontrados:** tipo (corrida, estado sem saída, saída decodificada errada, evento perdido, transição sem volta, combinação inválida) + fonte + achado. Defeito vira linha em `docs/fluxos/ACHADOS.md`.

## Python

- `estados-do-codigo` aceita `modulo.py#Enum` (conta o **valor** de cada membro; `auto()` conta o nome), `modulo.py#Alias` (`Literal[...]`) e `modulo.py#Classe.campo` (`campo: Literal[...]`).
- Citações: `modulo.py#funcao`, `modulo.py#Classe.metodo`, rotas `app.py#POST /api/x`.

## Porta de saída

`$MAQ check` sem problemas (estado do código faltando na tabela, citação quebrada).
