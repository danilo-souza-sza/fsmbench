import io
import json
import unittest

from maquinas_driver import Driver


def make_driver():
    d = Driver()
    state = {"carga": "PENDENTE", "linhas": 0}

    @d.on_reset
    def reset():
        state.update(carga="PENDENTE", linhas=0)

    @d.on("job.roda")
    def roda():
        state["carga"] = "RODANDO"

    @d.on_prefix(">fonte.lote.")
    def lote(event):
        state["linhas"] += int(event.rsplit(".", 1)[1])

    @d.on("falha.quebra")
    def quebra():
        raise RuntimeError("disco cheio")

    @d.on_observe
    def observe():
        return {"carga": state["carga"], "linhas": state["linhas"]}

    return d


class DriverTest(unittest.TestCase):
    def run_lines(self, *msgs):
        out = io.StringIO()
        make_driver().serve(io.StringIO("".join(json.dumps(m) + "\n" for m in msgs)), out)
        return [json.loads(line) for line in out.getvalue().splitlines()]

    def test_protocolo_completo(self):
        replies = self.run_lines(
            {"cmd": "reset"},
            {"cmd": "apply", "event": "job.roda"},
            {"cmd": "apply", "event": ">fonte.lote.3"},
            {"cmd": "observe"},
            {"cmd": "quit"},
            {"cmd": "observe"},  # depois do quit nada é respondido
        )
        self.assertEqual(replies[:3], [{"ok": True}] * 3)
        self.assertEqual(replies[3], {"ok": True, "state": {"carga": "RODANDO", "linhas": "3"}})
        self.assertEqual(len(replies), 4)

    def test_evento_sem_tratamento_e_excecao_viram_resposta(self):
        replies = self.run_lines({"cmd": "apply", "event": "desconhecido"}, {"cmd": "apply", "event": "falha.quebra"}, {"cmd": "xyz"})
        self.assertFalse(replies[0]["ok"])
        self.assertIn("sem tratamento", replies[0]["error"])
        self.assertEqual(replies[1]["error"], "RuntimeError: disco cheio")
        self.assertIn("comando desconhecido", replies[2]["error"])


if __name__ == "__main__":
    unittest.main()
