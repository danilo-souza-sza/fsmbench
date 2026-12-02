"""Driver de conformidade para código Python (sem dependências).

O teste de conformidade (TypeScript) dirige o código Python real por um processo, trocando JSON linha a linha:

    {"cmd": "reset"}                    -> {"ok": true}
    {"cmd": "apply", "event": "x"}      -> {"ok": true}  ou  {"ok": false, "error": "..."}
    {"cmd": "observe"}                  -> {"ok": true, "state": {"regiao": "ESTADO", ...}}
    {"cmd": "quit"}                     -> (encerra)

Eventos com ">" na frente são entregas de mensagens assíncronas (ex.: ">fonte.lote.1"); quem decide a ordem,
a repetição e a perda é o lado TypeScript. O driver só executa o que recebe e devolve o estado abstrato.

Uso:

    from maquinas_driver import Driver

    d = Driver()

    @d.on_reset
    def reset(): ...

    @d.on("usuario.pagar")
    def pagar(): ...

    @d.on_observe
    def observe() -> dict[str, str]: ...

    if __name__ == "__main__":
        d.serve()
"""
from __future__ import annotations

import json
import sys
import traceback
from typing import Callable, Dict, IO, Optional

__all__ = ["Driver"]


class Driver:
    def __init__(self) -> None:
        self._handlers: Dict[str, Callable[[], None]] = {}
        self._prefix_handlers: Dict[str, Callable[[str], None]] = {}
        self._reset: Optional[Callable[[], None]] = None
        self._observe: Optional[Callable[[], Dict[str, str]]] = None

    def on(self, event: str) -> Callable[[Callable[[], None]], Callable[[], None]]:
        """Registra o tratamento de um evento exato."""
        def deco(fn: Callable[[], None]) -> Callable[[], None]:
            self._handlers[event] = fn
            return fn
        return deco

    def on_prefix(self, prefix: str) -> Callable[[Callable[[str], None]], Callable[[str], None]]:
        """Registra o tratamento de uma família de eventos (recebe o nome completo), ex. on_prefix(">fonte.lote.")."""
        def deco(fn: Callable[[str], None]) -> Callable[[str], None]:
            self._prefix_handlers[prefix] = fn
            return fn
        return deco

    def on_reset(self, fn: Callable[[], None]) -> Callable[[], None]:
        self._reset = fn
        return fn

    def on_observe(self, fn: Callable[[], Dict[str, str]]) -> Callable[[], Dict[str, str]]:
        self._observe = fn
        return fn

    def handle(self, msg: dict) -> Optional[dict]:
        cmd = msg.get("cmd")
        try:
            if cmd == "reset":
                if self._reset:
                    self._reset()
                return {"ok": True}
            if cmd == "apply":
                event = str(msg.get("event", ""))
                if event in self._handlers:
                    self._handlers[event]()
                    return {"ok": True}
                for prefix in sorted(self._prefix_handlers, key=len, reverse=True):
                    if event.startswith(prefix):
                        self._prefix_handlers[prefix](event)
                        return {"ok": True}
                return {"ok": False, "error": f"evento sem tratamento no driver: {event}"}
            if cmd == "observe":
                if not self._observe:
                    return {"ok": False, "error": "driver sem on_observe"}
                state = self._observe()
                return {"ok": True, "state": {str(k): str(v) for k, v in state.items()}}
            if cmd == "quit":
                return None
            return {"ok": False, "error": f"comando desconhecido: {cmd}"}
        except Exception as exc:  # o erro do código sob teste vira resposta, não derruba o driver
            return {"ok": False, "error": f"{type(exc).__name__}: {exc}", "trace": traceback.format_exc(limit=5)}

    def serve(self, stdin: IO[str] = sys.stdin, stdout: IO[str] = sys.stdout) -> None:
        for line in stdin:
            line = line.strip()
            if not line:
                continue
            try:
                msg = json.loads(line)
            except json.JSONDecodeError as exc:
                stdout.write(json.dumps({"ok": False, "error": f"JSON inválido: {exc}"}) + "\n")
                stdout.flush()
                continue
            reply = self.handle(msg)
            if reply is None:
                return
            stdout.write(json.dumps(reply, ensure_ascii=False) + "\n")
            stdout.flush()
