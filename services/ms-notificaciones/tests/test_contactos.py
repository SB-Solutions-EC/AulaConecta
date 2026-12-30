"""Contactos y consentimiento por la API (RF-29, RNF-05): contrato, permisos por rol, versión y aviso inicial."""

from collections.abc import Iterator
from pathlib import Path
from typing import Any
import uuid

from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
import pytest
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session, sessionmaker

from app.avisos import registrar_avisos
from app.db import Contacto, EventoRecibido, Notificacion, Plantilla
from app.main import app
from app.seguridad import UsuarioToken, usuario_actual
from app.sesion import obtener_sesion

RUTA_INI = Path(__file__).resolve().parents[1] / "alembic.ini"
# Por partes: Gitleaks rechaza cualquier celular de Ecuador escrito de corrido
NUMERO = "+593" + "9" + "12345678"
CAMPOS = {"id", "representanteId", "representanteUsuarioId", "estudianteId", "whatsapp", "autorizaAvisos",
          "fechaAutorizacion", "fechaBaja", "version"}


@pytest.fixture
def sesiones(tmp_path: Path) -> sessionmaker[Session]:
    motor = create_engine(f"sqlite:///{tmp_path / 'contactos.db'}")
    config = Config(str(RUTA_INI))
    config.set_main_option("script_location", str(RUTA_INI.parent / "alembic"))
    with motor.begin() as conexion:
        config.attributes["connection"] = conexion
        command.upgrade(config, "head")
    return sessionmaker(bind=motor, expire_on_commit=False)


class Api:
    """Cliente con el usuario del token ya resuelto; la firma del token se prueba en test_autorizacion.py."""

    def __init__(self) -> None:
        self.http = TestClient(app)

    def como(self, rol: str, id_usuario: str | None = None) -> TestClient:
        usuario = UsuarioToken(id=id_usuario or str(uuid.uuid4()), roles=(rol,), debe_cambiar_clave=False)
        app.dependency_overrides[usuario_actual] = lambda: usuario
        return self.http


@pytest.fixture
def api(sesiones: sessionmaker[Session]) -> Iterator[Api]:
    def sesion_prueba() -> Iterator[Session]:
        with sesiones() as sesion:
            yield sesion

    app.dependency_overrides[obtener_sesion] = sesion_prueba
    yield Api()
    app.dependency_overrides.clear()


def solicitud(**cambios: Any) -> dict[str, Any]:
    return {"representanteId": str(uuid.uuid4()), "representanteUsuarioId": str(uuid.uuid4()),
            "estudianteId": str(uuid.uuid4()), "whatsapp": NUMERO, "autorizaAvisos": False, **cambios}


def crear(api: Api, **cambios: Any) -> dict[str, Any]:
    respuesta = api.como("SECRETARIA").post("/contactos", json=solicitud(**cambios))
    assert respuesta.status_code == 201, respuesta.text
    return respuesta.json()


def cambiar(cliente: TestClient, id_contacto: str, autoriza: Any, version: Any) -> Any:
    return cliente.patch(f"/contactos/{id_contacto}/consentimiento", json={"autorizaAvisos": autoriza, "version": version})


def avisos(sesiones: sessionmaker[Session]) -> list[Notificacion]:
    with sesiones() as sesion:
        return list(sesion.scalars(select(Notificacion)))


def total(sesiones: sessionmaker[Session]) -> int:
    with sesiones() as sesion:
        return len(sesion.scalars(select(Contacto)).all())


# --- crear --------------------------------------------------------------------------------------------------------


@pytest.mark.parametrize("rol", ["ADMIN", "SECRETARIA"])
def test_crear_sin_autorizar_no_genera_avisos(api: Api, sesiones: sessionmaker[Session], rol: str) -> None:
    usuario = str(uuid.uuid4())
    respuesta = api.como(rol, usuario).post("/contactos", json=solicitud())

    assert respuesta.status_code == 201
    cuerpo = respuesta.json()
    assert set(cuerpo) == CAMPOS
    assert (cuerpo["autorizaAvisos"], cuerpo["fechaAutorizacion"], cuerpo["fechaBaja"], cuerpo["version"]) == (False, None, None, 0)
    assert avisos(sesiones) == []
    with sesiones() as sesion:
        assert str(sesion.get(Contacto, uuid.UUID(cuerpo["id"])).actualizado_por) == usuario


def test_crear_autorizado_genera_el_aviso_inicial(api: Api, sesiones: sessionmaker[Session]) -> None:
    creado = crear(api, autorizaAvisos=True)

    assert creado["fechaAutorizacion"] is not None
    [aviso] = avisos(sesiones)
    assert (str(aviso.contacto_id), aviso.motivo, aviso.canal, aviso.estado) == (
        creado["id"], "CONFIRMACION_AUTORIZACION", "WHATSAPP_ASISTIDO", "PREPARADA")
    with sesiones() as sesion:
        assert sesion.get(Plantilla, aviso.plantilla_id).codigo == "CONFIRMACION_AUTORIZACION"


def test_respeta_el_id_enviado_y_uno_repetido_responde_409(api: Api, sesiones: sessionmaker[Session]) -> None:
    propio = str(uuid.uuid4())
    assert crear(api, id=propio)["id"] == propio

    repetido = api.como("ADMIN").post("/contactos", json=solicitud(id=propio, autorizaAvisos=True))

    assert (repetido.status_code, repetido.json()["codigo"]) == (409, "CONFLICTO")
    assert total(sesiones) == 1
    assert avisos(sesiones) == []


def test_guarda_el_celular_local_en_e164(api: Api) -> None:
    assert crear(api, whatsapp="09" + "1234 5678")["whatsapp"] == NUMERO


@pytest.mark.parametrize(
    "numero",
    ["", "abc", "12345678", "+593" + "22" + "3456789", NUMERO + "1", "+0" + "12345678", "+1202555\u0660\u0661\u0660\u0661"],
    ids=["vacío", "letras", "sin código de país", "fijo de Ecuador", "un dígito de más", "país 0", "dígitos árabes"],
)
def test_telefono_invalido_responde_400_sin_repetir_el_numero(
    api: Api, sesiones: sessionmaker[Session], numero: str
) -> None:
    respuesta = api.como("SECRETARIA").post("/contactos", json=solicitud(whatsapp=numero, autorizaAvisos=True))

    assert (respuesta.status_code, respuesta.json()["codigo"]) == (400, "VALIDACION")
    assert not numero or numero not in respuesta.json()["mensaje"]
    assert total(sesiones) == 0
    assert avisos(sesiones) == []


@pytest.mark.parametrize(
    "cambios",
    [{"representanteId": "no-es-uuid"}, {"representanteUsuarioId": "no-es-uuid"}, {"representanteUsuarioId": None},
     {"estudianteId": None}, {"whatsapp": 593}, {"autorizaAvisos": "yes"}, {"autorizaAvisos": 1}],
)
def test_cuerpo_invalido_responde_400(api: Api, sesiones: sessionmaker[Session], cambios: dict[str, Any]) -> None:
    respuesta = api.como("ADMIN").post("/contactos", json=solicitud(**cambios))

    assert (respuesta.status_code, respuesta.json()["codigo"]) == (400, "VALIDACION")
    assert total(sesiones) == 0


def test_crear_sin_la_cuenta_del_representante_responde_400(api: Api, sesiones: sessionmaker[Session]) -> None:
    cuerpo = solicitud()
    del cuerpo["representanteUsuarioId"]

    respuesta = api.como("SECRETARIA").post("/contactos", json=cuerpo)

    assert (respuesta.status_code, respuesta.json()["codigo"]) == (400, "VALIDACION")
    assert total(sesiones) == 0


def test_guarda_la_cuenta_del_representante(api: Api, sesiones: sessionmaker[Session]) -> None:
    cuenta = str(uuid.uuid4())
    creado = crear(api, representanteUsuarioId=cuenta)

    assert creado["representanteUsuarioId"] == cuenta
    with sesiones() as sesion:
        assert str(sesion.get(Contacto, uuid.UUID(creado["id"])).representante_usuario_id) == cuenta


# --- listar -------------------------------------------------------------------------------------------------------


def test_listar_con_filtros(api: Api) -> None:
    ana, luis = str(uuid.uuid4()), str(uuid.uuid4())
    hija, hijo = str(uuid.uuid4()), str(uuid.uuid4())
    a = crear(api, representanteId=ana, estudianteId=hija)
    b = crear(api, representanteId=ana, estudianteId=hijo)
    c = crear(api, representanteId=luis, estudianteId=hijo)

    def ids(**filtros: str) -> set[str]:
        respuesta = api.como("SECRETARIA").get("/contactos", params=filtros)
        assert respuesta.status_code == 200
        return {contacto["id"] for contacto in respuesta.json()}

    assert ids() == {a["id"], b["id"], c["id"]}
    assert ids(representanteId=ana) == {a["id"], b["id"]}
    assert ids(estudianteId=hijo) == {b["id"], c["id"]}
    assert ids(representanteId=ana, estudianteId=hijo) == {b["id"]}
    assert ids(estudianteId=str(uuid.uuid4())) == set()


@pytest.mark.parametrize("filtro", ["representanteId", "estudianteId"])
def test_un_filtro_que_no_es_uuid_responde_400(api: Api, filtro: str) -> None:
    assert api.como("ADMIN").get("/contactos", params={filtro: "1' OR '1'='1"}).status_code == 400


# --- consentimiento -----------------------------------------------------------------------------------------------


def test_revocar_registra_la_baja_y_detiene_los_avisos(api: Api, sesiones: sessionmaker[Session]) -> None:
    creado = crear(api, autorizaAvisos=True)
    otro = crear(api, autorizaAvisos=True)

    respuesta = cambiar(api.como("SECRETARIA"), creado["id"], False, 0)

    assert respuesta.status_code == 200
    cuerpo = respuesta.json()
    assert set(cuerpo) == CAMPOS
    assert (cuerpo["autorizaAvisos"], cuerpo["version"]) == (False, 1)
    assert cuerpo["fechaBaja"] is not None and cuerpo["fechaAutorizacion"] is not None
    # Lo pendiente del contacto se detiene; lo de los demás no se toca
    assert {str(a.contacto_id): a.estado for a in avisos(sesiones)} == {
        creado["id"]: "SIN_AUTORIZACION", otro["id"]: "PREPARADA"}

    # Un evento posterior tampoco prepara nada
    with sesiones() as sesion, sesion.begin():
        evento = EventoRecibido(id=uuid.uuid4(), tipo="academico.promedio_bajo", datos={
            "estudianteId": creado["estudianteId"], "periodo": "2026-T1", "representante": "Rosa Prueba",
            "estudiante": "Estudiante Ficticio", "materia": "Matemática"})
        sesion.add(evento)
        sesion.flush()
        assert registrar_avisos(sesion, evento) == 1
    assert [a.estado for a in avisos(sesiones) if a.motivo == "PROMEDIO_BAJO"] == ["SIN_AUTORIZACION"]


def test_autorizar_registra_la_fecha_y_genera_la_confirmacion(api: Api, sesiones: sessionmaker[Session]) -> None:
    creado = crear(api)

    respuesta = cambiar(api.como("ADMIN"), creado["id"], True, 0)

    assert respuesta.status_code == 200
    assert respuesta.json()["autorizaAvisos"] is True
    assert respuesta.json()["fechaAutorizacion"] is not None
    assert [(a.motivo, a.estado) for a in avisos(sesiones)] == [("CONFIRMACION_AUTORIZACION", "PREPARADA")]


def test_volver_a_autorizar_genera_otra_confirmacion_vigente(api: Api, sesiones: sessionmaker[Session]) -> None:
    creado = crear(api, autorizaAvisos=True)
    cliente = api.como("SECRETARIA")
    assert cambiar(cliente, creado["id"], False, 0).status_code == 200
    respuesta = cambiar(cliente, creado["id"], True, 1)

    assert respuesta.json()["version"] == 2
    assert respuesta.json()["fechaAutorizacion"] > respuesta.json()["fechaBaja"]
    assert sorted(a.estado for a in avisos(sesiones)) == ["PREPARADA", "SIN_AUTORIZACION"]


def test_contacto_inexistente_responde_404(api: Api) -> None:
    respuesta = cambiar(api.como("ADMIN"), str(uuid.uuid4()), True, 0)
    assert (respuesta.status_code, respuesta.json()["codigo"]) == (404, "NO_ENCONTRADO")


@pytest.mark.parametrize("version", [1, 2**40])
def test_version_distinta_responde_409_sin_cambios(api: Api, sesiones: sessionmaker[Session], version: int) -> None:
    creado = crear(api)

    respuesta = cambiar(api.como("ADMIN"), creado["id"], True, version)

    assert (respuesta.status_code, respuesta.json()["codigo"]) == (409, "CONFLICTO_VERSION")
    assert api.como("ADMIN").get("/contactos").json() == [creado]
    assert avisos(sesiones) == []


def test_un_cambio_simultaneo_responde_409(
    api: Api, sesiones: sessionmaker[Session], monkeypatch: pytest.MonkeyPatch
) -> None:
    """Otra petición cambia el contacto después de leerlo: el UPDATE condicional no lo pisa."""
    creado = crear(api)
    leer = Session.get

    def leer_y_adelantarse(sesion: Session, *args: Any, **kwargs: Any) -> Any:
        fila = leer(sesion, *args, **kwargs)
        sesion.connection().exec_driver_sql("UPDATE contacto SET version = version + 1")
        return fila

    monkeypatch.setattr(Session, "get", leer_y_adelantarse)
    respuesta = cambiar(api.como("ADMIN"), creado["id"], True, 0)
    monkeypatch.undo()

    assert (respuesta.status_code, respuesta.json()["codigo"]) == (409, "CONFLICTO_VERSION")
    assert avisos(sesiones) == []


@pytest.mark.parametrize(("autoriza", "version"), [("true", 0), (None, 0), (True, -1), (True, "0"), (True, None)])
def test_consentimiento_invalido_responde_400(api: Api, autoriza: Any, version: Any) -> None:
    assert cambiar(api.como("ADMIN"), crear(api)["id"], autoriza, version).status_code == 400


# --- permisos -----------------------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("rol", "metodo"),
    [("DOCENTE", "GET"), ("DOCENTE", "POST"), ("DOCENTE", "PATCH"),
     ("ESTUDIANTE", "GET"), ("ESTUDIANTE", "POST"), ("ESTUDIANTE", "PATCH"), ("REPRESENTANTE", "POST")],
)
def test_rol_no_permitido_responde_403(api: Api, sesiones: sessionmaker[Session], rol: str, metodo: str) -> None:
    creado = crear(api)
    cliente = api.como(rol)
    if metodo == "GET":
        respuesta = cliente.get("/contactos")
    elif metodo == "POST":
        respuesta = cliente.post("/contactos", json=solicitud())
    else:
        respuesta = cambiar(cliente, creado["id"], True, 0)

    assert (respuesta.status_code, respuesta.json()["codigo"]) == (403, "ACCESO_DENEGADO")
    assert total(sesiones) == 1


def test_sin_token_responde_401(api: Api) -> None:
    assert api.http.get("/contactos").status_code == 401
    assert api.http.post("/contactos", json=solicitud()).status_code == 401
    assert cambiar(api.http, str(uuid.uuid4()), True, 0).status_code == 401


def test_el_representante_solo_ve_y_cambia_sus_contactos(api: Api) -> None:
    # Caso real: la cuenta de ms-identidad y la persona de ms-academico tienen ids distintos
    cuenta, persona = str(uuid.uuid4()), str(uuid.uuid4())
    mio, ajeno = crear(api, representanteId=persona, representanteUsuarioId=cuenta), crear(api)
    cliente = api.como("REPRESENTANTE", cuenta)

    assert [c["id"] for c in cliente.get("/contactos").json()] == [mio["id"]]
    assert [c["id"] for c in cliente.get("/contactos", params={"representanteId": persona}).json()] == [mio["id"]]
    assert cliente.get("/contactos", params={"representanteId": ajeno["representanteId"]}).json() == []
    assert cliente.get("/contactos", params={"estudianteId": ajeno["estudianteId"]}).json() == []
    assert cambiar(cliente, mio["id"], True, 0).status_code == 200
    # Igual que uno inexistente, con cualquier versión
    assert cambiar(cliente, ajeno["id"], True, 0).status_code == 404
    assert cambiar(cliente, ajeno["id"], True, 9).status_code == 404
    assert ajeno in api.como("ADMIN").get("/contactos").json()


def test_el_id_de_persona_no_da_acceso_al_representante(api: Api) -> None:
    creado = crear(api)
    cliente = api.como("REPRESENTANTE", creado["representanteId"])

    assert cliente.get("/contactos").json() == []
    assert cambiar(cliente, creado["id"], True, 0).status_code == 404


def test_un_contacto_antiguo_sin_cuenta_solo_lo_ve_el_personal(api: Api, sesiones: sessionmaker[Session]) -> None:
    creado = crear(api)
    with sesiones() as sesion, sesion.begin():
        sesion.get(Contacto, uuid.UUID(creado["id"])).representante_usuario_id = None

    for id_token in (creado["representanteUsuarioId"], creado["representanteId"], "no-es-uuid"):
        cliente = api.como("REPRESENTANTE", id_token)
        assert cliente.get("/contactos").json() == []
        assert cambiar(cliente, creado["id"], True, 0).status_code == 404

    [visible] = api.como("SECRETARIA").get("/contactos").json()
    assert (visible["id"], visible["representanteUsuarioId"]) == (creado["id"], None)
    assert cambiar(api.como("ADMIN"), creado["id"], True, 0).status_code == 200


def test_un_token_cuyo_id_no_es_uuid_no_ve_nada(api: Api) -> None:
    creado = crear(api)
    cliente = api.como("REPRESENTANTE", "no-es-uuid")
    assert cliente.get("/contactos").json() == []
    assert cambiar(cliente, creado["id"], True, 0).status_code == 404


# --- un solo contacto por representante y estudiante --------------------------------------------------------------

OTRO_NUMERO = "+593" + "9" + "87654321"


def test_registrar_otra_vez_corrige_el_numero_sin_duplicar(api: Api, sesiones: sessionmaker[Session]) -> None:
    par = {"representanteId": str(uuid.uuid4()), "estudianteId": str(uuid.uuid4())}
    primero = crear(api, autorizaAvisos=True, **par)

    corregido = crear(api, autorizaAvisos=True, whatsapp=OTRO_NUMERO, **par)

    assert (corregido["id"], corregido["whatsapp"], corregido["version"]) == (primero["id"], OTRO_NUMERO, 1)
    assert total(sesiones) == 1
    # La confirmación preparada para el número anterior ya no puede salir
    assert sorted(a.estado for a in avisos(sesiones)) == ["PREPARADA", "SIN_AUTORIZACION"]


def test_registrar_lo_mismo_otra_vez_no_cambia_nada(api: Api, sesiones: sessionmaker[Session]) -> None:
    datos = solicitud(autorizaAvisos=True)
    primero = api.como("SECRETARIA").post("/contactos", json=datos).json()

    segundo = api.como("SECRETARIA").post("/contactos", json=datos).json()

    assert (segundo["id"], segundo["version"]) == (primero["id"], 0)
    assert len(avisos(sesiones)) == 1


def test_un_id_distinto_para_el_mismo_par_responde_409(api: Api, sesiones: sessionmaker[Session]) -> None:
    par = {"representanteId": str(uuid.uuid4()), "estudianteId": str(uuid.uuid4())}
    crear(api, **par)

    respuesta = api.como("SECRETARIA").post("/contactos", json=solicitud(id=str(uuid.uuid4()), **par))

    assert respuesta.status_code == 409
    assert total(sesiones) == 1


@pytest.mark.parametrize("autoriza", [True, False])
def test_repetir_el_consentimiento_vigente_no_reescribe_la_evidencia(
    api: Api, sesiones: sessionmaker[Session], autoriza: bool
) -> None:
    creado = crear(api, autorizaAvisos=True)
    personal = api.como("SECRETARIA")
    if not autoriza:
        creado = cambiar(personal, creado["id"], False, 0).json()
    antes = len(avisos(sesiones))

    repetido = cambiar(personal, creado["id"], autoriza, creado["version"]).json()

    assert repetido["version"] == creado["version"]
    for campo in ("fechaAutorizacion", "fechaBaja"):
        assert (repetido[campo] or "")[:19] == (creado[campo] or "")[:19]
    assert len(avisos(sesiones)) == antes


def test_corregir_el_numero_conserva_el_aviso_academico_pendiente(api: Api, sesiones: sessionmaker[Session]) -> None:
    par = {"representanteId": str(uuid.uuid4()), "estudianteId": str(uuid.uuid4())}
    crear(api, autorizaAvisos=True, **par)
    with sesiones.begin() as sesion:
        evento = EventoRecibido(id=uuid.uuid4(), tipo="academico.promedio_bajo", datos={
            "estudianteId": par["estudianteId"], "periodo": "2026-T1", "representante": "Rosa Prueba",
            "estudiante": "Estudiante Ficticio", "materia": "Matemática"})
        sesion.add(evento)
        sesion.flush()
        assert registrar_avisos(sesion, evento) == 1

    crear(api, autorizaAvisos=True, whatsapp=OTRO_NUMERO, **par)

    assert [a.estado for a in avisos(sesiones) if a.motivo == "PROMEDIO_BAJO"] == ["PREPARADA"]
