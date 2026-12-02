# 0. Adoção num projeto novo

Objetivo: sair com a lista de **elementos**, agrupados em **domínios**, e a decisão de **quais domínios formalizar** — aprovada pela pessoa antes de escrever as máquinas.

## Passos

1. **Configuração:** crie `maquinas.config.json` (padrão: `docs/`, `docs/estados`, `docs/fluxos`). Rode `$MAQ init`.
2. **Inventário de elementos** (algo com estado próprio, persistente ou de sessão). Procure, nesta ordem:
   - tipos de estado no código: uniões de literais (`'pendente' | 'pago'`), `enum`, `Enum`/`StrEnum`/`Literal` em Python, colunas `status`/`state`/`fase`;
   - tabelas e coleções com campo de situação, datas de fim (`expires_at`, `ends_at`) e marcas (`processed_at`, `claimed`);
   - filas, webhooks, jobs agendados, e-mails agendados, caches no navegador;
   - em dados: tabelas de controle de carga, partições, arquivos de entrada, execuções do orquestrador.
3. **Canais:** para cada par de elementos que conversam, anote se é **S** (mesma requisição ou transação) ou **A** (webhook, fila, job, outro processo, outro aparelho, dado que chega atrasado).
4. **Domínios:** agrupe elementos que mudam juntos (dinheiro, cadastro, envio, carga diária...). Numere as máquinas por domínio (01–08 dinheiro, 09–12 acesso...), deixando folga.
5. **O que formalizar** (fase 3), pelo critério:
   - **vale muito:** sistema externo com eventos assíncronos fora de ordem — pagamento, webhook, fila, fonte de dados que reentrega, job com nova tentativa;
   - **vale como rede de regressão:** lógica local ou transações curtas;
   - **não vale:** telas sem estado relevante, textos.
6. **Apresente à pessoa:** elementos × domínio × canais A × proposta de formalização. Peça aprovação antes da fase 1.

## Escala

Projeto grande: um agente por domínio (fase 1 em paralelo), com o brief de `prompts/maquina-de-dominio.md`. Ver `7-orquestracao.md`.
