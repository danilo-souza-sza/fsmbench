# 5. Conformidade código × modelo

O mesmo roteiro de eventos roda no modelo e no **código real**, comparando o estado a cada passo. Foi a técnica que mais achou defeitos novos (os outros só confirmam o que já se sabe).

## Peças

- `randomScripts(model, alfabeto, { runs, depth, seed, duplicate, lose, unsolicited })`: roteiros válidos segundo o modelo; entregas aparecem como `>evento`, fora de ordem; com `duplicate`/`lose`, repetidas e perdidas; com `unsolicited: { events, probability }`, mensagens que **ninguém pediu** (webhook forjado, ação no painel externo). Semente fixa = reproduzível.
- `conform(model, driver, roteiros, traduzirModelo, campos)`: primeira divergência ou `null`. `formatDivergence` mostra o roteiro até o passo.
- **Driver TypeScript (mesmo processo):** objeto com `reset`, `apply(evento)`, `observe()` chamando o código direto (ver `exemplos/pedido/conformidade.ts` desta skill).
- **Driver Python:** `ProcessDriver('python3', ['driver.py'], { cwd, env: { PYTHONPATH: '<skill>/scripts/python' } })` e, no Python:

```python
from maquinas_driver import Driver
d = Driver()
@d.on_reset
def reset(): ...
@d.on("job.inicia")
def inicia(): ...
@d.on_prefix(">fonte.lote.")
def lote(evento): ...          # recebe o nome completo
@d.on_observe
def observe() -> dict: return {"estado": ..., "linhas": ...}
if __name__ == "__main__": d.serve()
```

Exemplo completo com Python: `exemplos/carga-python/` (`node conformidade.ts` mostra a conformidade achando o lote contado duas vezes, com o roteiro mínimo).

## Como escrever bem

1. **Falsos dos sistemas externos** (gateway, fonte, banco) **controlados pelo roteiro**: a entrega `>x` é o momento em que o falso responde. Sem rede real.
2. **A tradução** (código → campos do modelo) é a parte mais delicada: compare só o que a pessoa vê e tem. Se a tradução estiver errada, a conformidade mente.
3. **Comece sem falhas** (só ordem), depois `duplicate`, depois `lose`, depois `unsolicited`. Cada nível acha uma classe de defeito.
   Sem `unsolicited`, os roteiros só entregam o que o modelo emitiu: uma guarda do código para mensagem inesperada pode estar faltando e os testes aleatórios passam (aconteceu na validação da skill).
4. **Roteiros fixos** para as transições novas e para as bordas (mensagem não pedida, repetida depois do fim): curtos, legíveis, um por caso.
5. **Teste o teste:** troque temporariamente o código por uma versão com a guarda removida (mutante) e confirme que a conformidade acusa.
6. **Divergência:** decida se o erro é do **modelo** (corrija o modelo e a máquina) ou do **código** (defeito → ACHADOS). Defeito conhecido não corrigido agora vira `it.fails` com a sequência mínima; ao corrigir, o `it.fails` passa a falhar — vire teste normal.
7. Roteiros pesados: modo leve no teste padrão (poucos roteiros), modo completo sob variável de ambiente, com tempo-limite generoso.

## Porta de saída

Conformidade sem divergência nova; conhecidas como `it.fails` com referência ao achado.
