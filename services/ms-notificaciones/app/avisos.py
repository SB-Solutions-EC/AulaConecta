"""Qué hace ms-notificaciones con cada evento que le llega de RabbitMQ (T1223-A)."""

import logging

from sqlalchemy.orm import Session

from app.db import EventoRecibido

registro = logging.getLogger("uvicorn.error")


def manejar_evento(_sesion: Session, evento: EventoRecibido) -> None:
    """Punto de enganche del procesamiento de avisos: hoy solo deja el evento registrado.

    La búsqueda del contacto autorizado y la creación del aviso (RF-29, RF-34) se conectan aquí.
    """
    registro.info("Evento %s (%s) registrado", evento.id, evento.tipo)
