"""Número de WhatsApp en formato E.164 (T1222-A, RF-29, RNF-05).

WhatsApp Cloud API solo entrega a números completos con código de país. Un número mal
escrito es un mensaje a una persona equivocada, así que se valida antes de guardar o enviar.
"""

import re

PREFIJO_ECUADOR = "+593"

_SEPARADORES = re.compile(r"[ \-().]")
_E164 = re.compile(r"^\+[1-9]\d{7,14}$")
# Celular ecuatoriano escrito en local: 09 + 8 dígitos
_CELULAR_ECUADOR_LOCAL = re.compile(r"^09\d{8}$")
# En Ecuador solo los celulares (9 + 8 dígitos) tienen WhatsApp
_CELULAR_ECUADOR_E164 = re.compile(r"^\+5939\d{8}$")


class NumeroInvalido(ValueError):
    """El número no se puede usar para WhatsApp. El mensaje nunca incluye el número."""


def normalizar_whatsapp(numero: str) -> str:
    """Devuelve el número en E.164 (`+593 9XXXXXXXX`, sin espacios) o lanza NumeroInvalido.

    Acepta separadores (espacios, guiones, paréntesis, puntos), el prefijo `00` en lugar de `+`
    y el celular ecuatoriano en local (`09XXXXXXXX`). No adivina el país de otros números.
    """
    limpio = _SEPARADORES.sub("", numero.strip())
    if _CELULAR_ECUADOR_LOCAL.match(limpio):
        limpio = PREFIJO_ECUADOR + limpio[1:]
    elif limpio.startswith("00"):
        limpio = "+" + limpio[2:]
    if not _E164.match(limpio):
        raise NumeroInvalido("El número debe tener código de país, por ejemplo +593 9XXXXXXXX")
    if limpio.startswith(PREFIJO_ECUADOR) and not _CELULAR_ECUADOR_E164.match(limpio):
        raise NumeroInvalido("Un número de Ecuador debe ser celular: +593 9 y ocho dígitos")
    return limpio


def enmascarar(numero: str) -> str:
    """Solo los últimos 4 dígitos, para logs y mensajes de error (…4567)."""
    return f"…{numero[-4:]}"
