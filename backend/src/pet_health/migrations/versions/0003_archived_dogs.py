"""Whether a dog is archived.

Revision ID: 0003
Revises: 0002
"""

import sqlalchemy as sa
from alembic import op

revision = "0003"
down_revision = "0002"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Added in place: rebuilding the table would let deleted ids be used again.
    op.add_column(
        "dogs", sa.Column("archived", sa.Boolean(), server_default=sa.false(), nullable=False)
    )


def downgrade() -> None:
    raise NotImplementedError("Restore a backup to go back.")
