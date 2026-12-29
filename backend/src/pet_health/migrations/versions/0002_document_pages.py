"""How many pages a document has, and whether it was kept without its record.

Revision ID: 0002
Revises: 0001
"""

import sqlalchemy as sa
from alembic import op

revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Added in place: rebuilding the table would let deleted ids be used again.
    # SQLite needs a default to add a column that can't be null.
    for name in ("pages", "images"):
        column = sa.Column(name, sa.Integer(), server_default=sa.text("0"), nullable=False)
        op.add_column("documents", column)
    op.add_column(
        "documents", sa.Column("kept", sa.Boolean(), server_default=sa.false(), nullable=False)
    )


def downgrade() -> None:
    raise NotImplementedError("Restore a backup to go back.")
