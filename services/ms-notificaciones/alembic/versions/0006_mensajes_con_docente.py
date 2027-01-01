"""Los avisos nombran al docente de la materia y se agrega el de nota baja en una tarea (RF-30, RF-31).

Revision ID: 0006_mensajes_con_docente
Revises: 0005_contacto_repr_usuario
Create Date: 2027-01-01 09:00:00
"""

from typing import Sequence, Union
import uuid

from alembic import op
import sqlalchemy as sa

revision: str = "0006_mensajes_con_docente"
down_revision: Union[str, None] = "0005_contacto_repr_usuario"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

CABECERA = '🏫 U.E. "Andoas" · AulaConecta\n\n'
TEXTOS = {
    "PROMEDIO_BAJO": CABECERA
    + "Hola {{1}}, le informamos que {{2}} tiene un promedio menor a 7 en *{{3}}*.\n\n"
    "Le invitamos a acercarse a conversar con {{4}}, a cargo de la materia. Puede revisar el detalle en AulaConecta.",
    "FALTA_SIN_JUSTIFICAR": CABECERA
    + "Hola {{1}}, le informamos que {{2}} registra una *falta sin justificar* el {{3}} en {{4}}.\n\n"
    "Si tiene justificación, puede registrarla en AulaConecta o acercarse a conversar con {{5}}, a cargo de la materia.",
}
TEXTO_TAREA = (
    CABECERA
    + "Hola {{1}}, le informamos que {{2}} obtuvo una nota menor a 7 en la tarea *{{3}}* de *{{4}}*.\n\n"
    "Le invitamos a acercarse a conversar con {{5}}, a cargo de la materia. Puede revisar el detalle en AulaConecta."
)
ANTERIORES = "'CONFIRMACION_AUTORIZACION', 'PROMEDIO_BAJO', 'FALTA_SIN_JUSTIFICAR'"
NUEVOS = ANTERIORES + ", 'TAREA_BAJA'"
ID_TAREA = uuid.UUID("11111111-1111-4111-8111-111111111104")

plantilla = sa.table(
    "plantilla",
    sa.column("id", sa.Uuid(as_uuid=True)),
    sa.column("codigo", sa.String),
    sa.column("texto", sa.Text),
    sa.column("nombre_meta", sa.String),
    sa.column("activa", sa.Boolean),
    sa.column("version", sa.Integer),
)


def _restricciones(codigos: str) -> None:
    with op.batch_alter_table("plantilla") as lote:
        lote.drop_constraint("ck_plantilla_codigo", type_="check")
        lote.create_check_constraint("ck_plantilla_codigo", f"codigo IN ({codigos})")
    with op.batch_alter_table("notificacion") as lote:
        lote.drop_constraint("ck_notificacion_motivo", type_="check")
        lote.create_check_constraint("ck_notificacion_motivo", f"motivo IN ({codigos})")


def upgrade() -> None:
    _restricciones(NUEVOS)
    for codigo, texto in TEXTOS.items():
        op.execute(
            plantilla.update().where(plantilla.c.codigo == codigo).values(texto=texto, version=plantilla.c.version + 1)
        )
    op.bulk_insert(
        plantilla,
        [{"id": ID_TAREA, "codigo": "TAREA_BAJA", "texto": TEXTO_TAREA, "nombre_meta": "tarea_baja",
          "activa": True, "version": 0}],
    )


def downgrade() -> None:
    # Los textos anteriores no se restauran: solo se retira lo que las restricciones viejas no admiten
    op.execute("DELETE FROM notificacion WHERE motivo = 'TAREA_BAJA'")
    op.execute("DELETE FROM plantilla WHERE codigo = 'TAREA_BAJA'")
    _restricciones(ANTERIORES)
