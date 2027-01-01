"""Envío asistido: estados ENVIADA_MANUAL y DESCARTADA, y números de la institución (RF-33, CR-01).

Hay un número de secretaría y, opcional, uno de vicerrectorado. Se guardan como historial: cada cambio es una
fila nueva (sin número si se quitó), así queda quién lo cambió y cuándo.

Revision ID: 0007_envio_asistido
Revises: 0006_mensajes_con_docente
Create Date: 2027-01-01 12:00:00
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0007_envio_asistido"
down_revision: Union[str, None] = "0006_mensajes_con_docente"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

RESTRICCION = "ck_notificacion_estado"
ANTERIORES = (
    "'EN_COLA', 'PREPARADA', 'ENVIANDO', 'ENVIADA', 'ENTREGADA', 'FALLIDA', 'POR_REVISAR', 'SIN_AUTORIZACION'"
)
NUEVOS = ANTERIORES + ", 'ENVIADA_MANUAL', 'DESCARTADA'"
# Auditoría de quién atendió el aviso (amenaza R-02)
AUDITORIA = (
    ("atendida_por_puesto", sa.String(length=20)),
    ("atendida_en", sa.DateTime(timezone=True)),
    ("numero_origen", sa.String(length=20)),
    ("mensaje_final", sa.Text()),
)


def _estados(estados: str) -> None:
    with op.batch_alter_table("notificacion") as lote:
        lote.drop_constraint(RESTRICCION, type_="check")
        lote.create_check_constraint(RESTRICCION, f"estado IN ({estados})")


def upgrade() -> None:
    _estados(NUEVOS)
    for nombre, tipo in AUDITORIA:
        op.add_column("notificacion", sa.Column(nombre, tipo, nullable=True))
    op.create_table(
        "numero_institucional",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("puesto", sa.String(length=20), nullable=False),
        sa.Column("numero", sa.String(length=20), nullable=True),
        sa.Column("cambiado_por", sa.Uuid(as_uuid=True), nullable=True),
        sa.Column("cambiado_en", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.CheckConstraint("puesto IN ('SECRETARIA', 'VICERRECTORADO')", name="ck_numero_institucional_puesto"),
    )


def downgrade() -> None:
    op.drop_table("numero_institucional")
    op.execute("UPDATE notificacion SET estado = 'ENVIADA' WHERE estado = 'ENVIADA_MANUAL'")
    op.execute("UPDATE notificacion SET estado = 'POR_REVISAR' WHERE estado = 'DESCARTADA'")
    _estados(ANTERIORES)
    with op.batch_alter_table("notificacion") as lote:
        for nombre, _ in AUDITORIA:
            lote.drop_column(nombre)
