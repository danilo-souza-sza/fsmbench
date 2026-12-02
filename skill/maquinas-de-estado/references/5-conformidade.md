# 5. Conformidade código × modelo

O mesmo roteiro de eventos roda no modelo e no **código real**, comparando o estado a cada passo. Foi a técnica que mais achou defeitos novos (os outros só confirmam o que já se sabe).

## Peças

- `randomScripts(model, alfabeto, { runs, depth, seed, duplicate, lose, unsolicited, onlyWhenEnabled })`: roteiros aleatórios; entregas aparecem como `>evento`, fora de ordem; com `duplicate`/`lose`, repetidas e perdidas; com `unsolicited: { events, probability }`, mensagens que **ninguém pediu** (webhook forjado, ação no painel externo). Semente fixa = reproduzível.
  - Eventos do alfabeto são sorteados **em qualquer estado**: o modelo ignora o que não está habilitado e o código tem de ignorar também (pessoa cancela o que já acabou — isso é teste). Evento que só faz sentido quando o modelo aceita (ex.: evento fantasma que escolhe o cenário) vai em `onlyWhenEnabled`.
  - Evento fora de `model.externalEvents` é erro, e evento de `unsolicited` que o modelo nunca emite também. O `explore` devolve `outsideAlphabet`: eventos externos que o cenário não visita — confira. Ao acrescentar evento externo ao modelo, acrescente-o também ao alfabeto dos cenários — senão a conformidade passa sem visitar o estado novo.
- `conform(model, driver, roteiros, traduzirModelo, campos, { known, onKnown, shrink })`: primeira divergência **nova** ou `null`, com o roteiro já **reduzido ao mínimo** com o mesmo sintoma (campo e valores); `shrink: false` desliga (roteiro fixo escrito à mão). Campo que não existe nem no modelo nem no código é erro. `formatDivergence` mostra o roteiro até o passo.
  - `known(d)` = defeito conhecido (ACHADOS): o roteiro (já reduzido) é anotado em `onKnown` e a conformidade segue para o próximo — o defeito conhecido não esconde os outros. Case pelo sintoma exato (campo **e** valores), não só pelo campo.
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

Exemplo completo com Python: `exemplos/carga-python/` (`node conformidade.ts`: o lote contado duas vezes é defeito conhecido via `known`; o script falha se aparecer divergência nova ou se o defeito sumir onde era esperado).

## Como escrever bem

1. **Falsos dos sistemas externos** (gateway, fonte, banco) **controlados pelo roteiro**: a entrega `>x` é o momento em que o falso responde. Sem rede real.
2. **A tradução** (código → campos do modelo) é a parte mais delicada: compare só o que a pessoa vê e tem. Se a tradução estiver errada, a conformidade mente.
3. **Comece sem falhas** (só ordem), depois `duplicate`, depois `lose`, depois `unsolicited`. Cada nível acha uma classe de defeito.
   Sem `unsolicited`, os roteiros só entregam o que o modelo emitiu: uma guarda do código para mensagem inesperada pode estar faltando e os testes aleatórios passam (aconteceu na validação da skill).
4. **Roteiros fixos** para as transições novas e para as bordas (mensagem não pedida, repetida depois do fim): curtos, legíveis, um por caso.
5. **Teste o teste:** troque temporariamente o código por uma versão com a guarda removida (mutante) e confirme que a conformidade acusa.
6. **Divergência:** decida se o erro é do **modelo** (corrija o modelo e a máquina) ou do **código** (defeito → ACHADOS). Defeito conhecido não corrigido agora:
   - com executor de testes: `it.fails` com o roteiro mínimo (ao corrigir, o `it.fails` passa a falhar — vire teste normal);
   - nos cenários aleatórios: `known` pelo sintoma exato, e falhe se o defeito **sumir** onde era esperado (foi corrigido: atualize ACHADOS e a lista).
7. Roteiros pesados: modo leve no teste padrão (poucos roteiros), modo completo sob variável de ambiente, com tempo-limite generoso.

## Porta de saída

Conformidade sem divergência nova; conhecidas como `it.fails` ou `known`, com referência ao achado.
