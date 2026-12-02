# Armadilhas (erros que já custaram caro)

1. **Nota no topo em vez de reescrever.** Mudou o comportamento e só acrescentou "Atualizado em…" acima de um fluxo que continua descrevendo o antigo. Reescreva o nó inteiro e procure o texto antigo em toda a documentação.
2. **Citar por número de linha.** Envelhece a cada edição; uma vez obrigou a reajustar centenas de citações. Sempre `arquivo#símbolo`.
3. **Fundir no código o que a tela não distingue, sem ver quem lê o dado.** Data de um passe vencido sustentava a janela de exportação grátis; registro "cancelado" sustentava o encaminhamento de webhooks atrasados. Fusão assim é armadilha.
4. **Concluir "não há estado intermediário" pela redução.** Ela não vê pontos com mensagem em trânsito. Faça a fatia com as entregas como eventos externos.
5. **Tomar timeout de teste por defeito (ou o contrário).** Testes exaustivos ficam lentos com tudo em paralelo; isole antes de concluir.
6. **Achar que "sem repetição" basta.** Numa nova tentativa, a mensagem atrasada da tentativa anterior chega junto com a nova: é uma duplicação disfarçada. A conformidade com falha + nova tentativa acha isso sozinha.
7. **Corrigir criando outro problema.** Ex.: guarda que envia a imagem para o armazenamento mas guarda só o link — a lixeira não acha o arquivo e o espaço cobrado nunca volta. Depois de corrigir, pergunte: quem lê o que eu gravei (exclusão, cota, exportação, PDF)?
8. **`git add -A` levando arquivo de outro trabalho em andamento** (outro agente na mesma pasta). Adicione caminhos explícitos.
9. **Teste que passa pelo motivo errado.** Teste novo precisa falhar no código antigo: confira trocando temporariamente o arquivo.
10. **Pergunta mal formulada para a pessoa.** "Admin conta como assinante?" misturava acesso e cobrança, dois conceitos diferentes. Separe os conceitos antes de perguntar.
11. **Fixture de teste com detalhe que o código real não tem** (ex.: link sem assinatura, formato de URL local) faz o teste passar ou falhar à toa. Use o formato de produção.
12. **Testar só o que o modelo emite.** Roteiros aleatórios nunca entregam mensagem que ninguém pediu; a guarda para webhook forjado ou ação feita no painel externo ficou sem teste. Use `unsolicited` e um roteiro fixo.
13. **Tela = nome do estado.** Com `observe` devolvendo o nome do estado como tela, a redução não tem como fundir nada e "nenhuma fusão" não significa nada. A tela é o texto que a pessoa vê.
14. **"B antes de A: impossível".** Do ponto de vista do código quase nunca é: a mensagem pode chegar sem pedido. Use a quinta coluna (B sem A).
15. **Modelo copiado do código.** Com o defeito dentro do modelo, a conformidade passa e o defeito some. O modelo é a regra; a conformidade mostra onde o código difere.
16. **Alfabeto velho depois de mudar o modelo.** Evento externo novo fora dos cenários = explorador e conformidade verdes sem visitar o estado novo. Atualize o alfabeto junto.
17. **"Nenhuma fusão" com menos classes que configurações.** Leia "pares na mesma classe" do `reduce` antes de registrar o veredito.
