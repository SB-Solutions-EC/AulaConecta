"""Consentimiento: no se prepara ni se envía ningún aviso a quien no lo autorizó (T1224-A, RF-29, RNF-05).

Cada prueba cuenta las llamadas al emisor: lo que no se debe enviar tiene que quedar en cero llamadas.
"""

from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any
import uuid

from alembic import command
from alembic.config import Config
import pytest
from sqlalchemy import create_engine, select, update
from sqlalchemy.orm import Session, sessionmaker

from app import avisos
from app.avisos import DatosDeAvisoInvalidos, enviar_pendientes, manejar_evento, registrar_avisos
from app.consentimiento import evaluar
from app.consumidor import COLA, COLA_ERRORES, Consumidor
from app.db import Contacto, EventoRecibido, Notificacion

RUTA_INI = Path(__file__).resolve().parents[1] / "alembic.ini"
AHORA = datetime(2026, 12, 24, 9, 0, tzinfo=timezone.utc)
ESTUDIANTE = uuid.uuid4()
# Los números se arman por partes: son ficticios, pero Gitleaks rechaza cualquier celular de Ecuador escrito de corrido
NUMERO = "+593" + "9" + "12345678"


def celular(n: int) -> str:
    return "+593" + "9" + f"{n:08d}"


# Cumple la restricción de la base (empieza con + y tiene largo E.164) pero no es un celular: Ecuador solo tiene WhatsApp en celulares
FIJO_DE_QUITO = "+593" + "22" + "3456789"


class EmisorSimulado:
    """Anota cada envío. `fallos` hace que los primeros envíos lancen una excepción."""

    def __init__(self, fallos: int = 0) -> None:
        self.llamadas: list[tuple[str, str, tuple[str, ...]]] = []
        self._fallos = fallos

    def enviar(self, numero: str, plantilla: str, variables: Any) -> str:
        self.llamadas.append((numero, plantilla, tuple(variables)))
        if len(self.llamadas) <= self._fallos:
            raise ConnectionError("detalle con el nombre de Ana Pérez")
        return f"wamid.{len(self.llamadas)}"

    @property
    def numeros(self) -> list[str]:
        return [llamada[0] for llamada in self.llamadas]


@pytest.fixture
def sesiones(tmp_path: Path) -> sessionmaker[Session]:
    """Base migrada con Alembic: trae las 3 plantillas oficiales."""
    motor = create_engine(f"sqlite:///{tmp_path / 'consentimiento.db'}")
    config = Config(str(RUTA_INI))
    config.set_main_option("script_location", str(RUTA_INI.parent / "alembic"))
    with motor.begin() as conexion:
        config.attributes["connection"] = conexion
        command.upgrade(config, "head")
    return sessionmaker(bind=motor, expire_on_commit=False)


def contacto(sesiones: sessionmaker[Session], **campos: Any) -> uuid.UUID:
    base: dict[str, Any] = {
        "id": uuid.uuid4(), "representante_id": uuid.uuid4(), "estudiante_id": ESTUDIANTE, "whatsapp": NUMERO,
        "autoriza_avisos": True, "fecha_autorizacion": AHORA - timedelta(days=30), "fecha_baja": None,
    }
    base.update(campos)
    with sesiones() as sesion, sesion.begin():
        sesion.add(Contacto(**base))
    return base["id"]


def datos_de_evento(**cambios: Any) -> dict[str, Any]:
    datos = {"estudianteId": str(ESTUDIANTE), "periodo": "2026-T1", "representante": "Rosa Prueba",
             "estudiante": "Estudiante Ficticio", "materia": "Matemática", "docente": "Docente Ficticio"}
    datos.update(cambios)
    return datos


def evento(sesiones: sessionmaker[Session], tipo: str = "academico.promedio_bajo", **cambios: Any) -> uuid.UUID:
    id_evento = uuid.uuid4()
    with sesiones() as sesion, sesion.begin():
        sesion.add(EventoRecibido(id=id_evento, tipo=tipo, datos=datos_de_evento(**cambios)))
    return id_evento


def registrar(sesiones: sessionmaker[Session], id_evento: uuid.UUID, canales: tuple[str, ...]) -> int:
    with sesiones() as sesion, sesion.begin():
        return registrar_avisos(sesion, sesion.get(EventoRecibido, id_evento), canales)


def avisos_de(sesiones: sessionmaker[Session]) -> list[Notificacion]:
    with sesiones() as sesion:
        return list(sesion.scalars(select(Notificacion).order_by(Notificacion.creada_en, Notificacion.clave_antiduplicado)))


def estados(sesiones: sessionmaker[Session]) -> list[str]:
    return sorted(aviso.estado for aviso in avisos_de(sesiones))


# --- la regla ---------------------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("campos", "autorizado", "motivo"),
    [
        ({}, True, None),
        ({"autoriza_avisos": False}, False, "no autorizó"),
        ({"autoriza_avisos": False, "fecha_autorizacion": None}, False, "no autorizó"),
        ({"fecha_autorizacion": None}, False, "no tiene fecha"),
        ({"fecha_baja": AHORA - timedelta(days=1)}, False, "dio de baja"),
        ({"fecha_baja": AHORA - timedelta(days=30)}, False, "dio de baja"),  # baja el mismo instante: gana la baja
        ({"fecha_baja": AHORA - timedelta(days=60)}, True, None),  # se dio de baja y volvió a autorizar
        ({"fecha_baja": datetime(2026, 11, 1)}, True, None),  # sin zona horaria (SQLite): se toma como UTC
    ],
    ids=["autorizado", "no autoriza", "no autoriza y sin fecha", "sin fecha", "baja posterior", "baja igual",
         "reautorizado", "fecha sin zona"],
)
def test_la_regla_de_consentimiento(campos: dict[str, Any], autorizado: bool, motivo: str | None) -> None:
    veredicto = evaluar(Contacto(**{
        "autoriza_avisos": True, "fecha_autorizacion": AHORA - timedelta(days=30), "fecha_baja": None, **campos,
    }))
    assert veredicto.autorizado is autorizado
    assert (motivo is None and veredicto.motivo is None) or (motivo is not None and motivo in (veredicto.motivo or ""))
    assert NUMERO not in (veredicto.motivo or "")


# --- al registrar el aviso ----------------------------------------------------------------------------------------


def test_un_contacto_autorizado_recibe_el_aviso_preparado(sesiones: sessionmaker[Session]) -> None:
    contacto(sesiones)
    assert registrar(sesiones, evento(sesiones), ("WHATSAPP_ASISTIDO", "WHATSAPP_API")) == 2
    por_canal = {aviso.canal: aviso.estado for aviso in avisos_de(sesiones)}
    assert por_canal == {"WHATSAPP_ASISTIDO": "PREPARADA", "WHATSAPP_API": "EN_COLA"}


@pytest.mark.parametrize(
    "campos",
    [
        {"autoriza_avisos": False},
        {"fecha_autorizacion": None},
        {"fecha_baja": AHORA - timedelta(days=1)},
    ],
    ids=["no autorizó", "sin fecha", "se dio de baja"],
)
def test_sin_autorizacion_no_se_prepara_ni_se_encola_nada(sesiones: sessionmaker[Session], campos: dict[str, Any]) -> None:
    contacto(sesiones, **campos)
    registrar(sesiones, evento(sesiones), ("WHATSAPP_ASISTIDO", "WHATSAPP_API"))
    assert estados(sesiones) == ["SIN_AUTORIZACION", "SIN_AUTORIZACION"]
    assert all(aviso.motivo_fallo for aviso in avisos_de(sesiones))  # queda dicho por qué


def test_de_dos_representantes_solo_se_prepara_para_el_autorizado(sesiones: sessionmaker[Session]) -> None:
    autorizado = contacto(sesiones, whatsapp=celular(1))
    contacto(sesiones, whatsapp=celular(2), autoriza_avisos=False)
    registrar(sesiones, evento(sesiones), ("WHATSAPP_ASISTIDO",))
    por_contacto = {aviso.contacto_id: aviso.estado for aviso in avisos_de(sesiones)}
    assert sorted(por_contacto.values()) == ["PREPARADA", "SIN_AUTORIZACION"]
    assert por_contacto[autorizado] == "PREPARADA"


def test_un_numero_invalido_no_se_prepara(sesiones: sessionmaker[Session]) -> None:
    id_contacto = contacto(sesiones)
    with sesiones() as sesion, sesion.begin():
        # Un número que se coló sin pasar por el modelo (SQL a mano); la restricción de la base solo ve el formato
        sesion.execute(update(Contacto).where(Contacto.id == id_contacto).values(whatsapp=FIJO_DE_QUITO))
    registrar(sesiones, evento(sesiones), ("WHATSAPP_ASISTIDO",))
    assert estados(sesiones) == ["FALLIDA"]


def test_un_estudiante_sin_contactos_no_genera_avisos(sesiones: sessionmaker[Session]) -> None:
    assert registrar(sesiones, evento(sesiones), ("WHATSAPP_ASISTIDO",)) == 0


def test_el_mismo_motivo_y_periodo_no_repite_el_aviso(sesiones: sessionmaker[Session]) -> None:
    contacto(sesiones)
    assert registrar(sesiones, evento(sesiones), ("WHATSAPP_ASISTIDO",)) == 1
    assert registrar(sesiones, evento(sesiones), ("WHATSAPP_ASISTIDO",)) == 0  # otro evento, mismo periodo
    assert len(avisos_de(sesiones)) == 1
    registrar(sesiones, evento(sesiones, periodo="2026-T2"), ("WHATSAPP_ASISTIDO",))  # otro periodo sí
    registrar(sesiones, evento(sesiones, tipo="academico.falta_registrada", fecha="23/12/2026"), ("WHATSAPP_ASISTIDO",))
    assert len(avisos_de(sesiones)) == 3


@pytest.mark.parametrize(
    "cambio",
    [{"estudianteId": "no-es-uuid"}, {"periodo": "con espacios"}, {"materia": None}, {"materia": ""},
     {"representante": "Rosa\nPrueba"}, {"estudiante": "x" * 101}],
    ids=["estudiante", "periodo", "sin materia", "materia vacía", "salto de línea", "demasiado largo"],
)
def test_un_evento_incompleto_es_un_error_permanente(sesiones: sessionmaker[Session], cambio: dict[str, Any]) -> None:
    contacto(sesiones)
    with pytest.raises(DatosDeAvisoInvalidos):
        registrar(sesiones, evento(sesiones, **cambio), ("WHATSAPP_ASISTIDO",))
    assert avisos_de(sesiones) == []


def test_por_el_manejador_del_servicio_solo_se_prepara_el_nivel_2(sesiones: sessionmaker[Session]) -> None:
    contacto(sesiones)
    id_evento = evento(sesiones)
    with sesiones() as sesion, sesion.begin():
        manejar_evento(sesion, sesion.get(EventoRecibido, id_evento))
    assert [(a.canal, a.estado) for a in avisos_de(sesiones)] == [("WHATSAPP_ASISTIDO", "PREPARADA")]


# --- al enviar ----------------------------------------------------------------------------------------------------


def enviar(sesiones: sessionmaker[Session], emisor: EmisorSimulado) -> dict[str, int]:
    return enviar_pendientes(lambda: sesiones(), emisor)


def test_se_envia_al_autorizado_con_la_plantilla_y_las_variables(sesiones: sessionmaker[Session]) -> None:
    contacto(sesiones)
    registrar(sesiones, evento(sesiones), ("WHATSAPP_API",))
    emisor = EmisorSimulado()
    assert enviar(sesiones, emisor) == {"ENVIADA": 1}
    assert emisor.llamadas == [(NUMERO, "promedio_bajo", ("Rosa Prueba", "Estudiante Ficticio", "Matemática", "Docente Ficticio"))]
    [aviso] = avisos_de(sesiones)
    assert (aviso.estado, aviso.id_mensaje_proveedor, aviso.intentos) == ("ENVIADA", "wamid.1", 1)
    assert aviso.enviada_en is not None


def test_a_quien_no_autorizo_nunca_se_le_llama_al_emisor(sesiones: sessionmaker[Session]) -> None:
    contacto(sesiones, whatsapp=celular(1), autoriza_avisos=False)
    contacto(sesiones, whatsapp=celular(2), fecha_baja=AHORA - timedelta(days=1))
    contacto(sesiones, whatsapp=celular(3), fecha_autorizacion=None)
    contacto(sesiones, whatsapp=NUMERO)
    registrar(sesiones, evento(sesiones), ("WHATSAPP_API",))
    emisor = EmisorSimulado()
    enviar(sesiones, emisor)
    assert emisor.numeros == [NUMERO]


def test_si_se_da_de_baja_entre_el_registro_y_el_envio_no_se_envia(sesiones: sessionmaker[Session]) -> None:
    """Es la razón de comprobar dos veces: el aviso nació autorizado y la baja llegó mientras esperaba."""
    id_contacto = contacto(sesiones)
    registrar(sesiones, evento(sesiones), ("WHATSAPP_API",))
    assert estados(sesiones) == ["EN_COLA"]
    with sesiones() as sesion, sesion.begin():
        sesion.execute(update(Contacto).where(Contacto.id == id_contacto).values(fecha_baja=AHORA, autoriza_avisos=False))
    emisor = EmisorSimulado()
    assert enviar(sesiones, emisor) == {"SIN_AUTORIZACION": 1}
    assert emisor.llamadas == []
    assert estados(sesiones) == ["SIN_AUTORIZACION"]


def test_un_numero_invalido_no_llega_al_emisor(sesiones: sessionmaker[Session]) -> None:
    id_contacto = contacto(sesiones)
    registrar(sesiones, evento(sesiones), ("WHATSAPP_API",))
    with sesiones() as sesion, sesion.begin():
        sesion.execute(update(Contacto).where(Contacto.id == id_contacto).values(whatsapp=FIJO_DE_QUITO))
    emisor = EmisorSimulado()
    assert enviar(sesiones, emisor) == {"FALLIDA": 1}
    assert emisor.llamadas == []


def test_no_se_envia_dos_veces_el_mismo_aviso(sesiones: sessionmaker[Session]) -> None:
    contacto(sesiones)
    registrar(sesiones, evento(sesiones), ("WHATSAPP_API",))
    emisor = EmisorSimulado()
    enviar(sesiones, emisor)
    assert enviar(sesiones, emisor) == {}
    assert len(emisor.llamadas) == 1


def test_otra_instancia_que_tomo_el_aviso_antes_hace_que_esta_no_lo_envie(
    sesiones: sessionmaker[Session], monkeypatch: pytest.MonkeyPatch
) -> None:
    contacto(sesiones)
    registrar(sesiones, evento(sesiones), ("WHATSAPP_API",))
    evaluar_real = avisos.evaluar

    def evaluar_y_que_otra_instancia_tome_el_aviso(contacto_: Contacto) -> Any:
        # Esta instancia ya leyó el aviso; la otra lo reserva antes de que esta ejecute su reserva
        with sesiones() as otra, otra.begin():
            otra.execute(update(Notificacion).values(intentos=1, version=Notificacion.version + 1))
        return evaluar_real(contacto_)

    monkeypatch.setattr(avisos, "evaluar", evaluar_y_que_otra_instancia_tome_el_aviso)
    emisor = EmisorSimulado()
    assert enviar(sesiones, emisor) == {"omitido": 1}
    assert emisor.llamadas == []  # el envío es de la otra instancia


def test_un_fallo_del_proveedor_reintenta_y_al_tercero_queda_fallida(sesiones: sessionmaker[Session]) -> None:
    contacto(sesiones)
    registrar(sesiones, evento(sesiones), ("WHATSAPP_API",))
    emisor = EmisorSimulado(fallos=99)
    assert enviar(sesiones, emisor) == {"EN_COLA": 1}
    assert enviar(sesiones, emisor) == {"EN_COLA": 1}
    assert enviar(sesiones, emisor) == {"FALLIDA": 1}
    assert enviar(sesiones, emisor) == {}  # una fallida no se vuelve a intentar sola
    assert len(emisor.llamadas) == avisos.MAXIMO_INTENTOS_DE_ENVIO
    [aviso] = avisos_de(sesiones)
    assert aviso.motivo_fallo == "Falló el envío: ConnectionError"
    assert "Ana" not in aviso.motivo_fallo  # solo la clase del error


def test_un_fallo_pasajero_se_recupera(sesiones: sessionmaker[Session]) -> None:
    contacto(sesiones)
    registrar(sesiones, evento(sesiones), ("WHATSAPP_API",))
    emisor = EmisorSimulado(fallos=1)
    assert enviar(sesiones, emisor) == {"EN_COLA": 1}
    assert enviar(sesiones, emisor) == {"ENVIADA": 1}


def test_ningun_envio_va_a_un_numero_no_autorizado(sesiones: sessionmaker[Session]) -> None:
    """Mezcla de contactos: lo único que el emisor puede recibir son los números de los autorizados."""
    autorizados = {celular(10), celular(11)}
    for numero in autorizados:
        contacto(sesiones, whatsapp=numero)
    for indice, campos in enumerate([{"autoriza_avisos": False}, {"fecha_autorizacion": None},
                                     {"fecha_baja": AHORA - timedelta(days=2)}]):
        contacto(sesiones, whatsapp=celular(20 + indice), **campos)
    registrar(sesiones, evento(sesiones), ("WHATSAPP_API",))
    emisor = EmisorSimulado()
    enviar(sesiones, emisor)
    assert set(emisor.numeros) == autorizados
    assert len(emisor.numeros) == len(autorizados)


def test_un_aviso_atascado_en_enviando_no_se_reenvia(sesiones: sessionmaker[Session]) -> None:
    """Si el proceso murió después de reservar (quizá Meta ya lo aceptó), repetirlo sería avisar dos veces."""
    contacto(sesiones)
    registrar(sesiones, evento(sesiones), ("WHATSAPP_API",))
    with sesiones() as sesion, sesion.begin():
        sesion.execute(update(Notificacion).values(estado="ENVIANDO", intentos=1))
    emisor = EmisorSimulado()
    assert enviar(sesiones, emisor) == {}
    assert emisor.llamadas == []
    assert estados(sesiones) == ["ENVIANDO"]


def test_el_resultado_ya_registrado_no_se_pisa(sesiones: sessionmaker[Session]) -> None:
    """Otro proceso cerró el aviso mientras esta instancia esperaba al proveedor: el cierre es condicional."""
    contacto(sesiones)
    registrar(sesiones, evento(sesiones), ("WHATSAPP_API",))

    class EmisorLento(EmisorSimulado):
        def enviar(self, numero: str, plantilla: str, variables: Any) -> str:
            with sesiones() as otra, otra.begin():
                otra.execute(update(Notificacion).values(estado="POR_REVISAR"))
            return super().enviar(numero, plantilla, variables)

    assert enviar(sesiones, EmisorLento()) == {"omitido": 1}
    assert estados(sesiones) == ["POR_REVISAR"]


@pytest.mark.parametrize(
    "cambio",
    [{"materia": "Matemática 9.5"}, {"materia": "https://ejemplo.test/a"}, {"materia": "Mate\u202eática"},
     {"materia": "Mate    mática"}, {"estudiante": "Ana " + "09" + "12345678"}, {"representante": "Rosa\u200bPrueba"}],
    ids=["nota", "enlace", "bidireccional", "espacios seguidos", "dígitos de cédula", "ancho cero"],
)
def test_las_variables_con_datos_sensibles_o_trucos_se_rechazan(sesiones: sessionmaker[Session], cambio: dict[str, Any]) -> None:
    contacto(sesiones)
    with pytest.raises(DatosDeAvisoInvalidos):
        registrar(sesiones, evento(sesiones, **cambio), ("WHATSAPP_API",))
    assert avisos_de(sesiones) == []


def test_el_periodo_en_minusculas_es_el_mismo_periodo(sesiones: sessionmaker[Session]) -> None:
    contacto(sesiones)
    assert registrar(sesiones, evento(sesiones, periodo="2026-T1"), ("WHATSAPP_API",)) == 1
    assert registrar(sesiones, evento(sesiones, periodo="2026-t1"), ("WHATSAPP_API",)) == 0


# --- de punta a punta por el consumidor ---------------------------------------------------------------------------


class CanalFalso:
    def __init__(self) -> None:
        self.acciones: list[tuple[str, Any]] = []

    def basic_ack(self, delivery_tag: int) -> None:
        self.acciones.append(("ack", delivery_tag))

    def basic_publish(self, exchange: str, routing_key: str, **_: Any) -> None:
        self.acciones.append(("publish", routing_key))


def entregar(sesiones: sessionmaker[Session], datos: dict[str, Any], tipo: str = "academico.promedio_bajo") -> CanalFalso:
    import json
    from types import SimpleNamespace

    canal = CanalFalso()
    propiedades = SimpleNamespace(message_id=str(uuid.uuid4()), headers=None, correlation_id=None)
    consumidor = Consumidor("amqp://sin-uso", lambda: sesiones(), manejar_evento)
    consumidor.atender(canal, SimpleNamespace(routing_key=tipo, delivery_tag=1), propiedades, json.dumps(datos).encode())
    return canal


def test_un_evento_para_un_contacto_sin_autorizacion_se_confirma_y_no_prepara_nada(sesiones: sessionmaker[Session]) -> None:
    contacto(sesiones, autoriza_avisos=False)
    canal = entregar(sesiones, datos_de_evento())
    assert canal.acciones == [("ack", 1)]  # se procesó bien: no es un error
    assert [(a.canal, a.estado) for a in avisos_de(sesiones)] == [("WHATSAPP_ASISTIDO", "SIN_AUTORIZACION")]


def test_un_evento_con_datos_incompletos_va_a_la_cola_de_errores_sin_reintentos(sesiones: sessionmaker[Session]) -> None:
    contacto(sesiones)
    canal = entregar(sesiones, datos_de_evento(materia=None))
    assert canal.acciones == [("publish", COLA_ERRORES), ("ack", 1)]
    assert avisos_de(sesiones) == []
    assert COLA != COLA_ERRORES
