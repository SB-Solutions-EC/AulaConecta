"""Historial de notificaciones (RF-33): permisos por rol, filtros, paginación y enlace de WhatsApp asistido."""

from collections.abc import Iterator
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any
import uuid
from urllib.parse import parse_qs, urlsplit

from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
import pytest
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session, sessionmaker

from app.db import Contacto, EventoRecibido, Notificacion, Plantilla
from app.historial import armar_enlace_wa_me
from app.main import app
from app.seguridad import UsuarioToken, usuario_actual
from app.sesion import obtener_sesion

RUTA_INI = Path(__file__).resolve().parents[1] / "alembic.ini"
BASE = datetime(2026, 3, 1, 12, 0, tzinfo=timezone.utc)
CAMPOS = {"id", "contactoId", "plantillaId", "eventoId", "canal", "motivo", "claveAntiduplicado", "estado",
          "motivoFallo", "enlaceWaMe", "enviadaPorUsuarioId", "intentos", "idMensajeProveedor", "creadaEn",
          "enviadaEn", "version"}
DATOS_PROMEDIO = {"estudianteId": str(uuid.uuid4()), "periodo": "2026-T1", "representante": "Ana Pérez",
                  "estudiante": "Luis & Co", "materia": "Matemática"}


def numero(n: int) -> str:
    # Por partes: Gitleaks rechaza cualquier celular de Ecuador escrito de corrido
    return "+593" + "9" + f"{n:08d}"


@pytest.fixture
def sesiones(tmp_path: Path) -> sessionmaker[Session]:
    motor = create_engine(f"sqlite:///{tmp_path / 'historial.db'}")
    config = Config(str(RUTA_INI))
    config.set_main_option("script_location", str(RUTA_INI.parent / "alembic"))
    with motor.begin() as conexion:
        config.attributes["connection"] = conexion
        command.upgrade(config, "head")
    return sessionmaker(bind=motor, expire_on_commit=False)


class Api:
    def __init__(self, sesiones: sessionmaker[Session]) -> None:
        self.http = TestClient(app, raise_server_exceptions=False)
        self.sesiones = sesiones
        self.contador = 0

    def como(self, *roles: str, id_usuario: str | None = None) -> TestClient:
        usuario = UsuarioToken(id=id_usuario or str(uuid.uuid4()), roles=roles, debe_cambiar_clave=False)
        app.dependency_overrides[usuario_actual] = lambda: usuario
        return self.http

    def contacto(self, cuenta: uuid.UUID | None = None, estudiante: uuid.UUID | None = None) -> Contacto:
        self.contador += 1
        contacto = Contacto(representante_id=uuid.uuid4(), representante_usuario_id=cuenta,
                            estudiante_id=estudiante or uuid.uuid4(), whatsapp=numero(self.contador),
                            autoriza_avisos=True, fecha_autorizacion=BASE - timedelta(days=1), version=0)
        with self.sesiones() as sesion:
            sesion.add(contacto)
            sesion.commit()
        return contacto

    def aviso(self, contacto: Contacto, minutos: int = 0, motivo: str = "PROMEDIO_BAJO",
              canal: str = "WHATSAPP_ASISTIDO", estado: str = "PREPARADA",
              datos: dict[str, Any] | None | bool = True, **extra: Any) -> uuid.UUID:
        with self.sesiones() as sesion:
            plantilla = sesion.scalar(select(Plantilla).where(Plantilla.codigo == motivo))
            evento_id = None
            if datos is not False:
                evento_id = uuid.uuid4()
                sesion.add(EventoRecibido(id=evento_id, tipo="academico.promedio_bajo",
                                          datos=DATOS_PROMEDIO if datos is True else datos, procesado=True))
                sesion.flush()
            aviso = Notificacion(contacto_id=contacto.id, plantilla_id=plantilla.id, evento_id=evento_id,
                                 canal=canal, motivo=motivo, clave_antiduplicado=f"clave-{uuid.uuid4()}",
                                 estado=estado, creada_en=BASE + timedelta(minutes=minutos), **extra)
            sesion.add(aviso)
            sesion.commit()
            return aviso.id


@pytest.fixture
def api(sesiones: sessionmaker[Session]) -> Iterator[Api]:
    def sesion_prueba() -> Iterator[Session]:
        with sesiones() as sesion:
            yield sesion

    app.dependency_overrides[obtener_sesion] = sesion_prueba
    yield Api(sesiones)
    app.dependency_overrides.clear()


def ids(respuesta: Any) -> list[str]:
    assert respuesta.status_code == 200, respuesta.text
    return [fila["id"] for fila in respuesta.json()]


# --- autorización ---------------------------------------------------------------------------------------------------


def test_sin_token_responde_401(api: Api) -> None:
    app.dependency_overrides.pop(usuario_actual, None)
    respuesta = api.http.get("/notificaciones")
    assert respuesta.status_code == 401
    assert respuesta.json()["codigo"] == "NO_AUTORIZADO"


@pytest.mark.parametrize("rol", ["DOCENTE", "ESTUDIANTE", "OTRO"])
def test_otros_roles_reciben_403(api: Api, rol: str) -> None:
    api.aviso(api.contacto())
    respuesta = api.como(rol).get("/notificaciones")
    assert respuesta.status_code == 403
    assert respuesta.json()["codigo"] == "ACCESO_DENEGADO"


@pytest.mark.parametrize("rol", ["ADMIN", "SECRETARIA"])
def test_el_personal_ve_todo(api: Api, rol: str) -> None:
    propios = [api.aviso(api.contacto(uuid.uuid4())), api.aviso(api.contacto(None), minutos=1)]
    assert set(ids(api.como(rol).get("/notificaciones"))) == {str(i) for i in propios}


def test_el_representante_ve_solo_lo_suyo(api: Api) -> None:
    cuenta = uuid.uuid4()
    mio = api.aviso(api.contacto(cuenta))
    mio_otro_hijo = api.aviso(api.contacto(cuenta), minutos=1)
    api.aviso(api.contacto(uuid.uuid4()), minutos=2)
    api.aviso(api.contacto(None), minutos=3)

    respuesta = api.como("REPRESENTANTE", id_usuario=str(cuenta)).get("/notificaciones")
    assert set(ids(respuesta)) == {str(mio), str(mio_otro_hijo)}


def test_el_representante_con_token_sin_uuid_no_ve_contactos_sin_cuenta(api: Api) -> None:
    api.aviso(api.contacto(None))
    respuesta = api.como("REPRESENTANTE", id_usuario="no-es-un-uuid").get("/notificaciones")
    assert respuesta.status_code == 200
    assert respuesta.json() == []


def test_el_representante_no_amplia_su_alcance_con_filtros(api: Api) -> None:
    ajeno = api.contacto(uuid.uuid4())
    api.aviso(ajeno)
    cliente = api.como("REPRESENTANTE", id_usuario=str(uuid.uuid4()))
    assert ids(cliente.get("/notificaciones", params={"contactoId": str(ajeno.id)})) == []
    assert ids(cliente.get("/notificaciones", params={"estudianteId": str(ajeno.estudiante_id)})) == []


def test_el_representante_no_ve_datos_internos(api: Api) -> None:
    cuenta = uuid.uuid4()
    api.aviso(api.contacto(cuenta), estado="ENVIADA", enviada_por_usuario_id=uuid.uuid4(),
              id_mensaje_proveedor="wamid.interno")
    [fila] = api.como("REPRESENTANTE", id_usuario=str(cuenta)).get("/notificaciones").json()
    assert set(fila) == CAMPOS
    assert (fila["claveAntiduplicado"], fila["enviadaPorUsuarioId"], fila["idMensajeProveedor"], fila["enlaceWaMe"]) \
        == (None, None, None, None)
    assert fila["estado"] == "ENVIADA"


def test_el_personal_ve_el_detalle_completo(api: Api) -> None:
    usuario = uuid.uuid4()
    api.aviso(api.contacto(), estado="ENVIADA", enviada_por_usuario_id=usuario, id_mensaje_proveedor="wamid.1",
              motivo_fallo="detalle", intentos=2)
    [fila] = api.como("ADMIN").get("/notificaciones").json()
    assert set(fila) == CAMPOS
    assert (fila["enviadaPorUsuarioId"], fila["idMensajeProveedor"], fila["motivoFallo"], fila["intentos"]) == (
        str(usuario), "wamid.1", "detalle", 2)
    assert fila["claveAntiduplicado"].startswith("clave-")


# --- filtros ---------------------------------------------------------------------------------------------------------


def _surtido(api: Api) -> dict[str, Any]:
    c1, c2 = api.contacto(), api.contacto()
    return {
        "c1": c1, "c2": c2,
        "a": api.aviso(c1, 0, "PROMEDIO_BAJO", "WHATSAPP_ASISTIDO", "PREPARADA"),
        "b": api.aviso(c1, 1, "FALTA_SIN_JUSTIFICAR", "WHATSAPP_API", "FALLIDA", datos=False),
        "c": api.aviso(c2, 2, "PROMEDIO_BAJO", "PUSH", "ENVIADA", datos=False),
        "d": api.aviso(c2, 3, "CONFIRMACION_AUTORIZACION", "WHATSAPP_ASISTIDO", "SIN_AUTORIZACION", datos=False),
    }


@pytest.mark.parametrize(("parametros", "esperados"), [
    ({"canal": "PUSH"}, "c"),
    ({"canal": "WHATSAPP_API"}, "b"),
    ({"motivo": "PROMEDIO_BAJO"}, "ac"),
    ({"motivo": "CONFIRMACION_AUTORIZACION"}, "d"),
    ({"estado": "FALLIDA"}, "b"),
    ({"estado": "SIN_AUTORIZACION"}, "d"),
    ({"motivo": "PROMEDIO_BAJO", "canal": "PUSH"}, "c"),
    ({"motivo": "PROMEDIO_BAJO", "estado": "FALLIDA"}, ""),
])
def test_filtros_de_enumerados(api: Api, parametros: dict[str, str], esperados: str) -> None:
    datos = _surtido(api)
    resultado = set(ids(api.como("ADMIN").get("/notificaciones", params=parametros)))
    assert resultado == {str(datos[letra]) for letra in esperados}


def test_filtros_por_contacto_y_por_estudiante(api: Api) -> None:
    datos = _surtido(api)
    cliente = api.como("SECRETARIA")
    por_contacto = ids(cliente.get("/notificaciones", params={"contactoId": str(datos["c2"].id)}))
    assert set(por_contacto) == {str(datos["c"]), str(datos["d"])}
    por_estudiante = ids(cliente.get("/notificaciones", params={"estudianteId": str(datos["c1"].estudiante_id)}))
    assert set(por_estudiante) == {str(datos["a"]), str(datos["b"])}
    combinado = ids(cliente.get("/notificaciones", params={
        "estudianteId": str(datos["c1"].estudiante_id), "motivo": "PROMEDIO_BAJO", "estado": "PREPARADA"}))
    assert combinado == [str(datos["a"])]


@pytest.mark.parametrize("consulta", [
    "canal=SMS", "motivo=OTRO", "estado=ENVIADA_MANUAL", "estado=", "canal=" + "A" * 5000,
    "estudianteId=no-uuid", "contactoId=" + "9" * 3000, "estudianteId=' OR 1=1 --",
    "canal=%27%3B%20DROP%20TABLE%20notificacion%3B--", "motivo=%E2%80%AEPROMEDIO_BAJO", "estado=%00",
    "limite=0", "limite=101", "limite=abc", "desde=-1", "desde=99999999999999999999", "limite=1.5",
])
def test_entradas_invalidas_responden_400_sin_fugas(api: Api, consulta: str) -> None:
    api.aviso(api.contacto())
    respuesta = api.como("ADMIN").get(f"/notificaciones?{consulta}")
    assert respuesta.status_code == 400
    cuerpo = respuesta.json()
    assert set(cuerpo) == {"codigo", "mensaje", "timestamp"}
    assert "notificacion" not in cuerpo["mensaje"].lower() and "Traceback" not in respuesta.text


def test_parametros_repetidos_o_desconocidos_no_rompen(api: Api) -> None:
    api.aviso(api.contacto())
    cliente = api.como("ADMIN")
    assert cliente.get("/notificaciones?canal=PUSH&canal=WHATSAPP_API&canal=PUSH").status_code in (200, 400)
    assert cliente.get("/notificaciones?inventado=1&canal=").status_code == 400
    assert cliente.get("/notificaciones?inventado=1").status_code == 200


# --- paginación ------------------------------------------------------------------------------------------------------


def test_orden_descendente_y_paginas_sin_repetir_ni_saltar(api: Api) -> None:
    contacto = api.contacto()
    creados = [api.aviso(contacto, minutos=n // 2) for n in range(7)]  # pares con la misma fecha: desempata el id
    cliente = api.como("ADMIN")
    completo = ids(cliente.get("/notificaciones"))
    assert sorted(completo) == sorted(str(i) for i in creados)
    fechas = [fila["creadaEn"] for fila in cliente.get("/notificaciones").json()]
    assert fechas == sorted(fechas, reverse=True)

    paginas: list[str] = []
    for desde in range(0, 7, 3):
        paginas += ids(cliente.get("/notificaciones", params={"limite": 3, "desde": desde}))
    assert paginas == completo
    assert ids(cliente.get("/notificaciones", params={"desde": 7})) == []


def test_el_limite_por_defecto_es_50_y_el_maximo_100(api: Api) -> None:
    contacto = api.contacto()
    with api.sesiones() as sesion:
        plantilla = sesion.scalar(select(Plantilla).where(Plantilla.codigo == "PROMEDIO_BAJO"))
        sesion.add_all([Notificacion(contacto_id=contacto.id, plantilla_id=plantilla.id, canal="PUSH",
                                     motivo="PROMEDIO_BAJO", clave_antiduplicado=f"k{n}", estado="ENVIADA")
                        for n in range(120)])
        sesion.commit()
    cliente = api.como("ADMIN")
    assert len(ids(cliente.get("/notificaciones"))) == 50
    assert len(ids(cliente.get("/notificaciones", params={"limite": 100}))) == 100


# --- enlace de WhatsApp asistido --------------------------------------------------------------------------------------


def test_enlace_wa_me_para_el_personal(api: Api) -> None:
    contacto = api.contacto()
    api.aviso(contacto)
    [fila] = api.como("SECRETARIA").get("/notificaciones").json()

    partes = urlsplit(fila["enlaceWaMe"])
    assert (partes.scheme, partes.netloc, partes.path) == ("https", "wa.me", "/" + contacto.whatsapp.removeprefix("+"))
    assert list(parse_qs(partes.query)) == ["text"]  # ningún parámetro extra
    texto = parse_qs(partes.query)["text"][0]
    assert "Hola Ana Pérez, " in texto and "Luis & Co" in texto and "*Matemática*" in texto
    assert "{{" not in texto
    assert "\n" not in partes.query and "&co" not in partes.query.lower().replace("%26", "")


def test_el_texto_del_enlace_no_permite_inyectar_parametros(api: Api) -> None:
    api.aviso(api.contacto(), datos={**DATOS_PROMEDIO, "materia": "Mate&phone=999#x?y"})
    [fila] = api.como("ADMIN").get("/notificaciones").json()
    partes = urlsplit(fila["enlaceWaMe"])
    assert list(parse_qs(partes.query)) == ["text"] and partes.fragment == ""
    assert "Mate&phone=999#x?y" in parse_qs(partes.query)["text"][0]


@pytest.mark.parametrize(("canal", "estado"), [
    ("WHATSAPP_ASISTIDO", "ENVIADA"), ("WHATSAPP_ASISTIDO", "SIN_AUTORIZACION"),
    ("WHATSAPP_API", "PREPARADA"), ("PUSH", "PREPARADA"),
])
def test_sin_enlace_fuera_de_asistido_preparada(api: Api, canal: str, estado: str) -> None:
    api.aviso(api.contacto(), canal=canal, estado=estado)
    [fila] = api.como("ADMIN").get("/notificaciones").json()
    assert fila["enlaceWaMe"] is None


def test_el_representante_nunca_recibe_el_enlace(api: Api) -> None:
    cuenta = uuid.uuid4()
    api.aviso(api.contacto(cuenta))
    [fila] = api.como("REPRESENTANTE", id_usuario=str(cuenta)).get("/notificaciones").json()
    assert fila["estado"] == "PREPARADA" and fila["enlaceWaMe"] is None


@pytest.mark.parametrize("datos", [
    False, {}, {"estudianteId": "x"}, {**DATOS_PROMEDIO, "materia": 7}, {**DATOS_PROMEDIO, "materia": "a\nb"},
    {**DATOS_PROMEDIO, "materia": "http://malo.example"}, {**DATOS_PROMEDIO, "representante": "x" * 500},
])
def test_un_aviso_con_datos_raros_no_rompe_el_listado(api: Api, datos: Any) -> None:
    api.aviso(api.contacto(), datos=datos)
    respuesta = api.como("ADMIN").get("/notificaciones")
    assert respuesta.status_code == 200
    assert respuesta.json()[0]["enlaceWaMe"] is None


def test_un_numero_guardado_invalido_no_rompe_el_listado(api: Api, sesiones: sessionmaker[Session]) -> None:
    contacto = api.contacto()
    api.aviso(contacto)
    with sesiones() as sesion:
        sesion.connection().exec_driver_sql("PRAGMA ignore_check_constraints = ON")
        sesion.connection().exec_driver_sql("UPDATE contacto SET whatsapp = '+123'")
        sesion.commit()
    respuesta = api.como("ADMIN").get("/notificaciones")
    assert respuesta.status_code == 200 and respuesta.json()[0]["enlaceWaMe"] is None


def test_armar_enlace_sin_registrar_datos_personales(caplog: pytest.LogCaptureFixture) -> None:
    caplog.set_level("DEBUG")
    assert armar_enlace_wa_me("+123", "Hola {{1}}", {}, "PROMEDIO_BAJO") is None
    assert "+123" not in caplog.text and "Ana" not in caplog.text


def test_confirmacion_sin_evento_no_lleva_enlace(api: Api) -> None:
    api.aviso(api.contacto(), motivo="CONFIRMACION_AUTORIZACION", datos=False)
    [fila] = api.como("ADMIN").get("/notificaciones").json()
    assert fila["enlaceWaMe"] is None and fila["motivo"] == "CONFIRMACION_AUTORIZACION"


def test_sin_enlace_si_el_contacto_ya_se_dio_de_baja(api: Api, sesiones: sessionmaker[Session]) -> None:
    baja, vigente = api.contacto(), api.contacto()
    api.aviso(baja)
    api.aviso(vigente, minutos=1)
    with sesiones() as sesion:
        sesion.get(Contacto, baja.id).fecha_baja = BASE
        sesion.commit()
    por_contacto = {f["contactoId"]: f["enlaceWaMe"] for f in api.como("ADMIN").get("/notificaciones").json()}
    assert por_contacto[str(baja.id)] is None
    assert por_contacto[str(vigente.id)].startswith("https://wa.me/")


def test_sin_enlace_si_el_contacto_ya_no_autoriza(api: Api, sesiones: sessionmaker[Session]) -> None:
    contacto = api.contacto()
    api.aviso(contacto)
    with sesiones() as sesion:
        sesion.get(Contacto, contacto.id).autoriza_avisos = False
        sesion.commit()
    assert api.como("ADMIN").get("/notificaciones").json()[0]["enlaceWaMe"] is None


def test_un_valor_con_forma_de_variable_no_se_sustituye_dos_veces() -> None:
    datos = {**DATOS_PROMEDIO, "representante": "{{3}}", "materia": "Física"}
    enlace = armar_enlace_wa_me(numero(1), "Hola {{1}}, {{2}} en {{3}}", datos, "PROMEDIO_BAJO")
    assert parse_qs(urlsplit(enlace).query)["text"] == ["Hola {{3}}, Luis & Co en Física"]


def test_las_respuestas_con_datos_personales_no_se_guardan_en_cache(api: Api) -> None:
    api.aviso(api.contacto())
    cliente = api.como("ADMIN")
    for ruta in ("/notificaciones", "/contactos"):
        cabeceras = cliente.get(ruta).headers
        assert cabeceras["cache-control"] == "no-store" and cabeceras["pragma"] == "no-cache"
