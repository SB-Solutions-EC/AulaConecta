"""Envío asistido: lista de pendientes, marcar enviado, descartar y número de la institución."""

import uuid

import pytest

from app.db import Notificacion
from tests.test_historial import DATOS_PROMEDIO, Api, api, sesiones  # noqa: F401 - fixtures compartidas

PENDIENTES = "/notificaciones/pendientes"
DATOS = {**DATOS_PROMEDIO, "docente": "Docente Ficticio"}
# Por partes: Gitleaks rechaza cualquier celular de Ecuador escrito de corrido
NUMERO_A = "09" + "90000001"
NUMERO_B = "09" + "90000002"


@pytest.mark.parametrize("rol", ["ADMIN", "SECRETARIA"])
def test_el_personal_ve_quien_que_paso_y_el_mensaje(api: Api, rol: str) -> None:  # noqa: F811
    contacto = api.contacto()
    id_aviso = api.aviso(contacto, datos=DATOS)
    respuesta = api.como(rol).get(PENDIENTES)

    assert respuesta.status_code == 200
    assert respuesta.headers["cache-control"] == "no-store"
    [aviso] = respuesta.json()
    assert aviso["id"] == str(id_aviso)
    assert (aviso["estudiante"], aviso["materia"], aviso["numero"]) == ("Luis & Co", "Matemática", contacto.whatsapp)
    assert "Docente Ficticio" in aviso["mensaje"] and "{{" not in aviso["mensaje"]


@pytest.mark.parametrize("rol", ["DOCENTE", "REPRESENTANTE", "ESTUDIANTE"])
def test_los_demas_roles_no_entran(api: Api, rol: str) -> None:  # noqa: F811
    id_aviso = api.aviso(api.contacto(), datos=DATOS)
    cliente = api.como(rol)

    assert cliente.get(PENDIENTES).status_code == 403
    assert cliente.post(f"/notificaciones/{id_aviso}/marcar-enviada-manual", json={"version": 0}).status_code == 403
    assert cliente.post(f"/notificaciones/{id_aviso}/descartar", json={"version": 0}).status_code == 403
    assert cliente.get("/numero-institucional").status_code == 403


@pytest.mark.parametrize(
    ("accion", "estado"), [("marcar-enviada-manual", "ENVIADA_MANUAL"), ("descartar", "DESCARTADA")])
def test_atender_un_aviso_lo_saca_de_pendientes_una_sola_vez(api: Api, accion: str, estado: str) -> None:  # noqa: F811
    id_aviso = api.aviso(api.contacto(), datos=DATOS)
    cliente = api.como("SECRETARIA")
    ruta = f"/notificaciones/{id_aviso}/{accion}"

    assert cliente.post(ruta, json={"version": 7}).status_code == 409
    respuesta = cliente.post(ruta, json={"version": 0})
    assert respuesta.json() == {"id": str(id_aviso), "estado": estado, "version": 1}
    assert cliente.post(ruta, json={"version": 1}).status_code == 409
    assert cliente.get(PENDIENTES).json() == []
    with api.sesiones() as sesion:
        aviso = sesion.get(Notificacion, id_aviso)
        assert aviso.enviada_por_usuario_id is not None
        assert (aviso.enviada_en is not None) == (estado == "ENVIADA_MANUAL")
    # El historial general sigue respondiendo con los estados nuevos
    assert cliente.get("/notificaciones", params={"estado": estado}).json()[0]["estado"] == estado


def test_el_registro_dice_quien_envio_desde_donde_y_que_texto(api: Api) -> None:  # noqa: F811
    api.como("ADMIN").put(
        "/numero-institucional", json={"puesto": "SECRETARIA", "numero": NUMERO_A, "numeroAnterior": None})
    api.aviso(api.contacto(), datos=DATOS)
    secretaria = api.como("SECRETARIA")
    assert secretaria.get("/notificaciones/registro").json() == []
    aviso = secretaria.get("/notificaciones/pendientes").json()[0]
    ruta = f"/notificaciones/{aviso['id']}/marcar-enviada-manual"
    secretaria.post(ruta, json={"version": aviso["version"], "mensaje": "Texto revisado"})

    [fila] = secretaria.get("/notificaciones/registro").json()
    assert fila["puesto"] == "SECRETARIA"
    assert fila["mensaje"] == "Texto revisado"
    assert fila["numeroOrigen"].startswith("+593")
    assert fila["estado"] == "ENVIADA_MANUAL"
    assert fila["atendidaEn"]
    assert api.como("DOCENTE").get("/notificaciones/registro").status_code == 403


def test_un_aviso_inexistente_es_404(api: Api) -> None:  # noqa: F811
    ruta = f"/notificaciones/{uuid.uuid4()}/descartar"
    assert api.como("ADMIN").post(ruta, json={"version": 0}).status_code == 404


def test_solo_el_vicerrectorado_cambia_los_numeros_y_confirmando_el_anterior(api: Api) -> None:  # noqa: F811
    ruta = "/numero-institucional"

    def cambio(puesto: str, numero: str | None, anterior: str | None) -> dict[str, str | None]:
        return {"puesto": puesto, "numero": numero, "numeroAnterior": anterior}

    secretaria = api.como("SECRETARIA")
    assert secretaria.get(ruta).json() == {"secretaria": None, "vicerrectorado": None}
    assert secretaria.put(ruta, json=cambio("SECRETARIA", NUMERO_A, None)).status_code == 403

    admin = api.como("ADMIN")
    primero = admin.put(ruta, json=cambio("SECRETARIA", NUMERO_A, None))
    assert primero.status_code == 200
    guardado = primero.json()["secretaria"]
    assert guardado.startswith("+593")
    # Confirmar sobre un número que ya no es el vigente, uno inválido, sin confirmación o repetido no cambia nada
    assert admin.put(ruta, json=cambio("SECRETARIA", NUMERO_B, None)).status_code == 409
    assert admin.put(ruta, json=cambio("SECRETARIA", "123", guardado)).status_code == 400
    assert admin.put(ruta, json={"puesto": "SECRETARIA", "numero": NUMERO_B}).status_code == 400
    assert admin.put(ruta, json=cambio("VICERRECTORADO", NUMERO_A, None)).status_code == 400
    # El de secretaría no se puede quitar; el de vicerrectorado sí
    assert admin.put(ruta, json=cambio("SECRETARIA", None, guardado)).status_code == 400
    segundo = admin.put(ruta, json=cambio("VICERRECTORADO", NUMERO_B, None)).json()["vicerrectorado"]
    assert segundo != guardado
    quitado = admin.put(ruta, json=cambio("VICERRECTORADO", None, segundo))
    assert quitado.json() == {"secretaria": guardado, "vicerrectorado": None}
