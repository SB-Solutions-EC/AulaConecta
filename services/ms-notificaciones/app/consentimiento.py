"""Quién puede recibir avisos (T1224-A, RF-29, RNF-05).

Una sola regla, usada al preparar el aviso y otra vez justo antes de enviarlo: el representante pudo darse de baja
entre una cosa y la otra. Ante la duda no se envía: todo lo que no sea una autorización completa deniega.
"""

from datetime import datetime, timezone
from typing import NamedTuple

from app.db import Contacto


class Veredicto(NamedTuple):
    autorizado: bool
    # Por qué se denegó; para el historial (motivo_fallo), nunca con el número
    motivo: str | None = None


def en_utc(momento: datetime) -> datetime:
    return momento if momento.tzinfo else momento.replace(tzinfo=timezone.utc)


def evaluar(contacto: Contacto) -> Veredicto:
    """Autorizado solo con autorización registrada y sin una baja posterior a ella."""
    if not contacto.autoriza_avisos:
        return Veredicto(False, "El representante no autorizó los avisos")
    if contacto.fecha_autorizacion is None:
        return Veredicto(False, "La autorización no tiene fecha de registro")
    baja = contacto.fecha_baja
    if baja is not None and en_utc(baja) >= en_utc(contacto.fecha_autorizacion):
        return Veredicto(False, "El representante se dio de baja")
    return Veredicto(True)
