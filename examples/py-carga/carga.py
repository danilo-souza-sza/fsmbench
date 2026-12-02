"""Carga diária de uma partição a partir de uma fonte que entrega os lotes de forma assíncrona.

Exemplo do kit: código real (Python) sob teste. Tem UM defeito deixado de propósito para mostrar que o método pega:
a entrega repetida do mesmo lote é contada duas vezes (falta deduplicar pelo número do lote).
"""
from __future__ import annotations

from enum import Enum

LINHAS_POR_LOTE = 10
LOTES = (1, 2)


class EstadoParticao(str, Enum):
    PENDENTE = "pending"
    CARREGANDO = "loading"
    CARREGADA = "loaded"
    FALHOU = "failed"


# O que o operador vê no painel para cada estado
TELA = {
    EstadoParticao.PENDENTE: "pendente",
    EstadoParticao.CARREGANDO: "carregando",
    EstadoParticao.CARREGADA: "carregada",
    EstadoParticao.FALHOU: "falhou",
}


class Carga:
    def __init__(self) -> None:
        self.estado = EstadoParticao.PENDENTE
        self.linhas = 0
        self.recebidos: set[int] = set()

    def iniciar(self) -> None:
        """Começa (ou recomeça depois de falha): a partição é sobrescrita do zero e a fonte vai mandar os lotes."""
        if self.estado in (EstadoParticao.PENDENTE, EstadoParticao.FALHOU):
            self.estado = EstadoParticao.CARREGANDO
            self.linhas = 0
            self.recebidos = set()

    def falhar(self) -> None:
        if self.estado is EstadoParticao.CARREGANDO:
            self.estado = EstadoParticao.FALHOU

    def receber_lote(self, numero: int) -> None:
        """Lote que chega fora da carga (atrasado, depois de falha) é ignorado."""
        if self.estado is not EstadoParticao.CARREGANDO:
            return
        # DEFEITO DE PROPÓSITO: deveria ignorar `numero in self.recebidos` (entrega repetida conta duas vezes)
        self.linhas += LINHAS_POR_LOTE
        self.recebidos.add(numero)
        if self.recebidos == set(LOTES):
            self.estado = EstadoParticao.CARREGADA
