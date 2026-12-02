"""Driver de conformidade da carga: traduz os eventos do modelo para chamadas ao código real."""
from maquinas_driver import Driver

from carga import TELA, Carga

d = Driver()
carga = Carga()


@d.on_reset
def reset() -> None:
    global carga
    carga = Carga()


@d.on("job.inicia")
def inicia() -> None:
    carga.iniciar()


@d.on("job.falha")
def falha() -> None:
    carga.falhar()


@d.on_prefix(">fonte.lote.")
def lote(event: str) -> None:
    carga.receber_lote(int(event.rsplit(".", 1)[1]))


@d.on_observe
def observe() -> dict[str, str]:
    return {"estado": TELA[carga.estado], "linhas": str(carga.linhas)}


if __name__ == "__main__":
    d.serve()
