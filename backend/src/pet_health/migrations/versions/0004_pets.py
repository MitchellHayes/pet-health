"""Dogs become pets, which can also be cats, and each has a color.

Revision ID: 0004
Revises: 0003
"""

from alembic import op

revision = "0004"
down_revision = "0003"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # All in place: rebuilding a table would let deleted ids be used again. SQLite changes what
    # refers to the table too, but the constraints keep their names, such as ck_dogs_sex.
    op.rename_table("dogs", "pets")
    for table in ("care_items", "visits", "weights", "documents"):
        op.execute(f"ALTER TABLE {table} RENAME COLUMN dog_id TO pet_id")
    op.execute(
        "ALTER TABLE pets ADD COLUMN species VARCHAR DEFAULT 'dog' NOT NULL"
        " CONSTRAINT ck_pets_species CHECK (species IN ('dog', 'cat'))"
    )
    op.execute("ALTER TABLE pets ADD COLUMN color VARCHAR DEFAULT 'gray' NOT NULL")
    # The colors that the app gave them until now, by name.
    for name, color in (("Takumi", "orange"), ("Enzo", "tan")):
        op.execute(f"UPDATE pets SET color = '{color}' WHERE name = '{name}'")


def downgrade() -> None:
    raise NotImplementedError("Restore a backup to go back.")
