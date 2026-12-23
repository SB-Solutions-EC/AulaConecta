"""Estado ENVIANDO del aviso: reservado por una instancia, a la espera de la respuesta del proveedor (T1224-A).

Sin él, dos instancias podían reservar el mismo aviso y enviarlo dos veces. Un aviso que se queda en ENVIANDO
(el proceso murió entre enviar y registrar) no se reenvía solo: es mejor no avisar que avisar dos veces, y queda
visible para revisarlo (RF-35).

Revision ID: 0004_estado_enviando
Revises: 0003_contacto_whatsapp_e164
Create Date: 2026-12-24 09:00:00
"""

from typing import Sequence, Union

from alembic import op

revision: str = "0004_estado_enviando"
down_revision: Union[str, None] = "0003_contacto_whatsapp_e164"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

RESTRICCION = "ck_notificacion_estado"
ESTADOS_NUEVOS = (
    "estado IN ('EN_COLA', 'PREPARADA', 'ENVIANDO', 'ENVIADA', 'ENTREGADA', 'FALLIDA', "
    "'POR_REVISAR', 'SIN_AUTORIZACION')"
)
ESTADOS_ANTERIORES = (
    "estado IN ('EN_COLA', 'PREPARADA', 'ENVIADA', 'ENTREGADA', 'FALLIDA', 'POR_REVISAR', 'SIN_AUTORIZACION')"
)


def upgrade() -> None:
    with op.batch_alter_table("notificacion") as lote:
        lote.drop_constraint(RESTRICCION, type_="check")
        lote.create_check_constraint(RESTRICCION, ESTADOS_NUEVOS)


def downgrade() -> None:
    op.execute("UPDATE notificacion SET estado = 'POR_REVISAR' WHERE estado = 'ENVIANDO'")
    with op.batch_alter_table("notificacion") as lote:
        lote.drop_constraint(RESTRICCION, type_="check")
        lote.create_check_constraint(RESTRICCION, ESTADOS_ANTERIORES)
