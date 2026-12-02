# Redução por bissimulação — registro obrigatório

Toda máquina criada ou alterada passa pela redução **antes do código**: `maquinas reduce <domínio>` nos domínios com modelo formal, ou à mão nos outros (dois estados com a mesma saída e as mesmas transições de saída são um só).

Veredito de cada fusão, região irrelevante ou "tela igual com verdade diferente":
- **simplificar:** a máquina fica com o estado fundido e o código segue a máquina reduzida;
- **só modelo/doc:** a distinção não existe no código;
- **lacuna do modelo:** o modelo não observa algo que a pessoa vê (ajustar `observe`);
- **armadilha:** dado gravado que sustenta outra coisa (nunca fundir no código);
- **artefato da fatia:** a fusão some numa fatia maior (confirme ampliando);
- **sem fusão:** registre os números; tela hipotética testada = **experimento**, com o veredito que seria;
- **tela igual com verdade diferente:** defeito → `../../fluxos/ACHADOS.md`.

Leia também a linha **pares na mesma classe** do `reduce`: configurações que a pessoa não distingue só naquele contexto pedem veredito como uma fusão.

Limite conhecido: a redução trabalha em pontos sem mensagem em trânsito. Para ver estados "no meio" (falha entre dois lotes, carga parcial), a fatia trata as entregas como eventos externos.

## Registro por mudança

| Data | Mudança / máquina | Comando | Fusões e veredito |
|---|---|---|---|
