# 7. Orquestração com vários agentes

Use quando o trabalho cobre vários domínios (adoção, redução geral, auditoria). Para uma mudança só, não.

## Como dividir

- **Um agente por domínio**, em paralelo, somente leitura quando o objetivo é levantar ou analisar. Escrita em arquivos compartilhados (ACHADOS, INDEX) fica com você, no fim, para não haver conflito.
- Brief completo e autossuficiente (o agente não vê esta conversa): objetivo, arquivos de partida, formato de saída, o que já foi descartado, **"siga o código, não a documentação"**, **"cite arquivo#símbolo em toda afirmação"**, **"seja cético: só marque X se viu o símbolo"**. Modelos em `prompts/`.
- Peça saída estruturada (tabela com classe/veredito/risco) e um veredito curto, para você juntar sem reler tudo.

## Desconfie dos relatórios

- Relatório de agente é afirmação, não prova. Antes de agir em um achado, confira no código (uma leitura ou um teste).
- Agente tende a confirmar a hipótese do brief: não entregue a sua conclusão; entregue o código e a pergunta.
- Afirmação sem `arquivo#símbolo` vale como "não verificado".
- Ao juntar relatórios, procure contradições entre domínios (o mesmo dado visto por dois agentes de jeitos diferentes).

## Custo

Cada agente lê partes grandes do código: um levantamento de 5 domínios custa centenas de milhares de tokens. Prefira fazer você mesmo quando são poucos arquivos. Depois que os modelos existem, perguntas sobre o domínio ficam baratas: o modelo é um resumo verificável.
