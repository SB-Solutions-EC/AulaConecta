"""Clave de idempotencia y antiduplicados de avisos (T1229-C, RF-32, RF-34).

Genera una clave determinista por (estudiante, materia, motivo, día) — y opcionalmente
por contacto y canal de entrega — garantizando que la misma novedad académica no se
notifique dos veces aunque el evento se reentregue o llegue con distinta capitalización,
tildes o formato de fecha.
"""

from datetime import date, datetime, timezone
import hashlib
import re
import unicodedata
import uuid

LONGITUD_MAXIMA_CLAVE = 200
_SEPARADORES_NO_ALFANUMERICOS = re.compile(r"[^a-z0-9]+")
_FECHA_DMY = re.compile(r"^(\d{2})/(\d{2})/(\d{4})$")
_FECHA_ISO = re.compile(r"^(\d{4})-(\d{2})-(\d{2})$")


def normalizar_segmento(valor: str) -> str:
    """Elimina tildes, pasa a minúsculas y colapsa separadores en guiones."""
    sin_tildes = (
        unicodedata.normalize("NFKD", valor.strip())
        .encode("ascii", "ignore")
        .decode("ascii")
        .lower()
    )
    limpio = _SEPARADORES_NO_ALFANUMERICOS.sub("-", sin_tildes).strip("-")
    if not limpio:
        raise ValueError("El segmento de la clave de idempotencia no puede estar vacío")
    return limpio


def normalizar_dia(fecha: date | datetime | str) -> str:
    """Convierte una fecha a `YYYY-MM-DD` (en UTC si incluye hora y zona)."""
    if isinstance(fecha, datetime):
        momento = fecha.astimezone(timezone.utc) if fecha.tzinfo else fecha.replace(tzinfo=timezone.utc)
        return momento.date().isoformat()
    if isinstance(fecha, date):
        return fecha.isoformat()

    texto = str(fecha).strip()
    coincidencia_iso = _FECHA_ISO.match(texto)
    if coincidencia_iso:
        anio, mes, dia = (int(grupo) for grupo in coincidencia_iso.groups())
        return date(anio, mes, dia).isoformat()

    coincidencia_dmy = _FECHA_DMY.match(texto)
    if coincidencia_dmy:
        dia, mes, anio = (int(grupo) for grupo in coincidencia_dmy.groups())
        return date(anio, mes, dia).isoformat()

    try:
        momento = datetime.fromisoformat(texto.replace("Z", "+00:00"))
    except ValueError as error:
        raise ValueError(f"Fecha inválida para clave de idempotencia: {texto!r}") from error
    momento_utc = momento.astimezone(timezone.utc) if momento.tzinfo else momento.replace(tzinfo=timezone.utc)
    return momento_utc.date().isoformat()


def _ajustar_longitud(partes_prefijo: list[str], materia_norm: str, partes_sufijo: list[str]) -> str:
    clave = ":".join([*partes_prefijo, materia_norm, *partes_sufijo])
    if len(clave) <= LONGITUD_MAXIMA_CLAVE:
        return clave
    huella = hashlib.sha256(materia_norm.encode("utf-8")).hexdigest()[:12]
    fijo = len(":".join(partes_prefijo)) + len(":".join(partes_sufijo)) + 2 + len(huella) + 1
    disponible = max(1, LONGITUD_MAXIMA_CLAVE - fijo)
    materia_recortada = f"{materia_norm[:disponible].rstrip('-')}-{huella}"
    return ":".join([*partes_prefijo, materia_recortada, *partes_sufijo])


def clave_idempotencia_diaria(
    estudiante_id: uuid.UUID | str,
    materia: str,
    motivo: str,
    dia: date | datetime | str,
    *,
    contacto_id: uuid.UUID | str | None = None,
    canal: str | None = None,
) -> str:
    """Construye la clave única por `(estudiante, materia, motivo, día)` (y contacto/canal opcionales)."""
    est_uuid = str(uuid.UUID(str(estudiante_id)))
    materia_norm = normalizar_segmento(materia)
    motivo_norm = normalizar_segmento(motivo)
    dia_iso = normalizar_dia(dia)

    prefijo: list[str] = []
    if contacto_id is not None:
        prefijo.append(str(uuid.UUID(str(contacto_id))))
    if canal is not None:
        prefijo.append(normalizar_segmento(canal))
    prefijo.append(est_uuid)

    return _ajustar_longitud(prefijo, materia_norm, [motivo_norm, dia_iso])


def clave_antiduplicado_aviso(
    contacto_id: uuid.UUID | str,
    canal: str,
    motivo: str,
    *,
    estudiante_id: uuid.UUID | str,
    materia: str,
    periodo: str,
    dia: date | datetime | str | None = None,
) -> str:
    """Clave antiduplicado usada por `registrar_avisos`: diaria si hay `fecha`/`dia`, o por `periodo`."""
    if dia is not None and str(dia).strip() != "":
        return clave_idempotencia_diaria(
            estudiante_id,
            materia,
            motivo,
            dia,
            contacto_id=contacto_id,
            canal=canal,
        )

    contacto_uuid = str(uuid.UUID(str(contacto_id)))
    canal_norm = normalizar_segmento(canal)
    est_uuid = str(uuid.UUID(str(estudiante_id)))
    materia_norm = normalizar_segmento(materia)
    motivo_norm = normalizar_segmento(motivo)
    periodo_norm = normalizar_segmento(periodo)
    return _ajustar_longitud(
        [contacto_uuid, canal_norm, est_uuid],
        materia_norm,
        [motivo_norm, periodo_norm],
    )
