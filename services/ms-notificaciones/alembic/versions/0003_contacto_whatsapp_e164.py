"""El número de WhatsApp del contacto debe ir con código de país (T1222-A, RF-29).

- ck_contacto_whatsapp: empieza con `+` y tiene entre 9 y 16 caracteres (E.164 es `+` y de 8 a 15 dígitos).
  La validación completa (celular de Ecuador, sin letras) la hace app/telefono.py antes de guardar;
  la restricción es la última barrera, escrita con operadores que entienden PostgreSQL y SQLite.
- Si hay contactos con números sin código de país, la migración falla y hay que corregirlos antes:
  no se inventa el país de un número.

Revision ID: 0003_contacto_whatsapp_e164
Revises: 0002_estados_taller2
Create Date: 2026-12-22 09:00:00
"""

from typing import Sequence, Union

from alembic import op

revision: str = "0003_contacto_whatsapp_e164"
down_revision: Union[str, None] = "0002_estados_taller2"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

RESTRICCION = "ck_contacto_whatsapp"
CONDICION = "whatsapp LIKE '+%' AND length(whatsapp) BETWEEN 9 AND 16"


def upgrade() -> None:
    # batch_alter_table recrea la tabla en SQLite (las pruebas) y usa ALTER TABLE en PostgreSQL
    with op.batch_alter_table("contacto") as lote:
        lote.create_check_constraint(RESTRICCION, CONDICION)


def downgrade() -> None:
    with op.batch_alter_table("contacto") as lote:
        lote.drop_constraint(RESTRICCION, type_="check")
