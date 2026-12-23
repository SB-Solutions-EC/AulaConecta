"""Configuración de WhatsApp Cloud API (nivel 3 de avisos, T1221-A).

El nivel 3 es opcional y de pago: sin variables, queda apagado y los avisos siguen por Web Push y WhatsApp
asistido (docs/arquitectura/plantillas_whatsapp.md). Los secretos llegan por variables de entorno desde el
environment "pruebas" de GitHub o desde infra/.env, nunca del código. Si solo hay una parte, el servicio no
arranca: es mejor enterarse al desplegar que cuando falle el primer aviso.

Los mensajes de error nombran las variables, nunca sus valores.
"""

import re
from collections.abc import Mapping
from dataclasses import dataclass, field

TOKEN = "WHATSAPP_ACCESS_TOKEN"
NUMERO_ID = "WHATSAPP_PHONE_NUMBER_ID"
CUENTA_ID = "WHATSAPP_BUSINESS_ACCOUNT_ID"
SECRETO_APP = "WHATSAPP_APP_SECRET"
TOKEN_VERIFICACION = "WHATSAPP_WEBHOOK_VERIFY_TOKEN"
VERSION_API = "WHATSAPP_API_VERSION"

VARIABLES_OBLIGATORIAS = (TOKEN, NUMERO_ID, CUENTA_ID, SECRETO_APP, TOKEN_VERIFICACION)
VERSION_API_POR_DEFECTO = "v23.0"

_IDENTIFICADOR = re.compile(r"\d{8,20}")
_VERSION = re.compile(r"v\d{1,3}\.\d{1,2}")
_LONGITUD_MINIMA_SECRETO = 16
_LONGITUD_MINIMA_TOKEN = 32


class ConfiguracionWhatsAppInvalida(RuntimeError):
    """La configuración de WhatsApp está incompleta o mal escrita."""


@dataclass(frozen=True)
class ConfiguracionWhatsApp:
    """Datos para hablar con la Cloud API. Los secretos no aparecen en repr() ni en los logs."""

    numero_id: str
    cuenta_id: str
    version_api: str
    token: str = field(repr=False)
    secreto_app: str = field(repr=False)
    token_verificacion: str = field(repr=False)

    def resumen(self) -> str:
        """Texto seguro para el log de arranque: solo el final del identificador del número."""
        return f"número …{self.numero_id[-4:]}, API {self.version_api}"


def _secreto_valido(valor: str, minimo: int) -> bool:
    return len(valor) >= minimo and not any(c.isspace() for c in valor)


def cargar_configuracion_whatsapp(entorno: Mapping[str, str]) -> ConfiguracionWhatsApp | None:
    """Devuelve la configuración, `None` si el nivel 3 está apagado o lanza ConfiguracionWhatsAppInvalida."""
    valores = {nombre: entorno.get(nombre, "").strip() for nombre in (*VARIABLES_OBLIGATORIAS, VERSION_API)}
    if not any(valores[nombre] for nombre in VARIABLES_OBLIGATORIAS):
        return None

    faltan = [nombre for nombre in VARIABLES_OBLIGATORIAS if not valores[nombre]]
    if faltan:
        raise ConfiguracionWhatsAppInvalida(f"WhatsApp Cloud API está a medias. Faltan: {', '.join(faltan)}.")

    version = valores[VERSION_API] or VERSION_API_POR_DEFECTO
    mal_escritas = [
        nombre
        for nombre, correcto in (
            (NUMERO_ID, _IDENTIFICADOR.fullmatch(valores[NUMERO_ID])),
            (CUENTA_ID, _IDENTIFICADOR.fullmatch(valores[CUENTA_ID])),
            (VERSION_API, _VERSION.fullmatch(version)),
            (TOKEN, _secreto_valido(valores[TOKEN], _LONGITUD_MINIMA_TOKEN)),
            (SECRETO_APP, _secreto_valido(valores[SECRETO_APP], _LONGITUD_MINIMA_SECRETO)),
            (TOKEN_VERIFICACION, _secreto_valido(valores[TOKEN_VERIFICACION], _LONGITUD_MINIMA_SECRETO)),
        )
        if not correcto
    ]
    if mal_escritas:
        raise ConfiguracionWhatsAppInvalida(f"WhatsApp Cloud API: formato inválido en {', '.join(mal_escritas)}.")

    return ConfiguracionWhatsApp(
        numero_id=valores[NUMERO_ID],
        cuenta_id=valores[CUENTA_ID],
        version_api=version,
        token=valores[TOKEN],
        secreto_app=valores[SECRETO_APP],
        token_verificacion=valores[TOKEN_VERIFICACION],
    )
