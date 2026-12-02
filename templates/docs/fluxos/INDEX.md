# Fluxos (jornadas)

O fluxo guarda só o que importa para o negócio e para quem usa: objetivo, entrada, regra de negócio, o que a pessoa vê em cada situação, o que nunca pode acontecer e o teste de ponta a ponta. A **mecânica** (estados, transições, canais) fica nas máquinas (`../estados/`), e o fluxo aponta para elas.

## Como usar (IA e pessoas)

0. **Funcionalidade nova ou mudança de comportamento:** projete antes nas máquinas (elementos, estados, transições com canal S/A, invariantes) e no Caminho do fluxo; **criou ou alterou máquina → rode a redução** e registre o veredito; só então codifique, a partir da máquina reduzida.
1. **Antes de codar:** `maquinas impact <base>` lista as máquinas e fluxos tocados; leia o Caminho, o que a pessoa vê e o "nunca pode acontecer".
2. **Fluxo, regra de negócio e código discordam:** registre em `ACHADOS.md` e pergunte antes de escolher.
3. **Depois de mudar:** reescreva máquina (mecânica) e fluxo (o que a pessoa vê) no mesmo commit; `maquinas check` sem problemas.

## Formato de cada fluxo (`NN-<tema>.md`)

```
#### ID.DO.FLUXO — Nome
- **Objetivo:** …
- **Entrada:** …
- **Regras de negócio:** …
- **Caminho:** 01#1 → 01#3 · variação: 01#2
- **O que a pessoa vê:** tabela situação × tela/texto × botão → destino
- **Nunca pode acontecer:** …
- **Teste de ponta a ponta:** …
- **Achados:** …
```
