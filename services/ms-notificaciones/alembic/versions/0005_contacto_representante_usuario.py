"""Cuenta del representante en el contacto, para que vea y cambie los suyos (RF-29).

- representante_usuario_id: id de la cuenta de ms-identidad (el `sub` del token). `representante_id` sigue siendo la
  PERSONA de ms-academico, que puede tener otro id.
- Admite nulos: los contactos anteriores no la tienen y no se deduce. Hasta completarla solo los ve el personal.

Revision ID: 0005_contacto_repr_usuario
Revises: 0004_estado_enviando
Create Date: 2026-12-27 09:00:00
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0005_contacto_repr_usuario"
down_revision: Union[str, None] = "0004_estado_enviando"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

INDICE = "ix_contacto_representante_usuario_id"


def upgrade() -> None:
    op.add_column("contacto", sa.Column("representante_usuario_id", sa.Uuid(as_uuid=True), nullable=True))
    op.create_index(INDICE, "contacto", ["representante_usuario_id"])


def downgrade() -> None:
    op.drop_index(INDICE, table_name="contacto")
    op.drop_column("contacto", "representante_usuario_id")
