"""Phase 1 tables.

Revision ID: 0001
Revises:
"""

import sqlalchemy as sa
from alembic import op

revision = "0001"
down_revision = None
branch_labels = None
depends_on = None


def _id(table: str) -> tuple[sa.Column, sa.PrimaryKeyConstraint]:
    return (
        sa.Column("id", sa.Integer(), nullable=False),
        sa.PrimaryKeyConstraint("id", name=op.f(f"pk_{table}")),
    )


def _foreign_key(table: str, column: str, target: str, ondelete: str) -> sa.ForeignKeyConstraint:
    return sa.ForeignKeyConstraint(
        [column],
        [f"{target}.id"],
        name=op.f(f"fk_{table}_{column}_{target}"),
        ondelete=ondelete,
    )


def _check(table: str, name: str, condition: str) -> sa.CheckConstraint:
    return sa.CheckConstraint(condition, name=op.f(f"ck_{table}_{name}"))


def upgrade() -> None:
    op.create_table(
        "dogs",
        *_id("dogs"),
        sa.Column("name", sa.String(), nullable=False),
        sa.Column("sex", sa.String(), nullable=False),
        sa.Column("breed", sa.String(), nullable=False),
        sa.Column("birth_date", sa.Date()),
        sa.Column(
            "birth_date_is_estimate", sa.Boolean(), server_default=sa.false(), nullable=False
        ),
        # documents doesn't exist yet. SQLite allows that, and can't add the key later.
        sa.Column("photo_document_id", sa.Integer()),
        _foreign_key("dogs", "photo_document_id", "documents", "SET NULL"),
        _check("dogs", "sex", "sex IN ('female', 'male')"),
        sqlite_autoincrement=True,
    )
    op.create_table(
        "documents",
        *_id("documents"),
        sa.Column("dog_id", sa.Integer(), nullable=False),
        sa.Column("original_name", sa.String(), nullable=False),
        sa.Column("stored_name", sa.String(), nullable=False),
        sa.Column("mime_type", sa.String(), nullable=False),
        sa.Column("size", sa.Integer(), nullable=False),
        sa.Column("sha256", sa.String(), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        _foreign_key("documents", "dog_id", "dogs", "RESTRICT"),
        sa.UniqueConstraint("stored_name", name=op.f("uq_documents_stored_name")),
        sqlite_autoincrement=True,
    )
    op.create_table(
        "care_items",
        *_id("care_items"),
        sa.Column("dog_id", sa.Integer(), nullable=False),
        sa.Column("kind", sa.String(), nullable=False),
        sa.Column("name", sa.String(), nullable=False),
        sa.Column("initial_next_due", sa.Date()),
        sa.Column("next_due", sa.Date()),
        sa.Column("repeat_every", sa.Integer()),
        sa.Column("repeat_unit", sa.String()),
        sa.Column("is_rabies", sa.Boolean(), server_default=sa.false(), nullable=False),
        sa.Column("active", sa.Boolean(), server_default=sa.true(), nullable=False),
        _foreign_key("care_items", "dog_id", "dogs", "RESTRICT"),
        _check("care_items", "kind", "kind IN ('shot', 'med')"),
        _check("care_items", "repeat_unit", "repeat_unit IN ('day', 'week', 'month', 'year')"),
        _check("care_items", "repeat_pair", "(repeat_every IS NULL) = (repeat_unit IS NULL)"),
        _check("care_items", "repeat_meds_only", "kind = 'med' OR repeat_every IS NULL"),
        _check("care_items", "repeat_every_positive", "repeat_every > 0"),
        _check("care_items", "rabies_shots_only", "kind = 'shot' OR NOT is_rabies"),
        sqlite_autoincrement=True,
    )
    op.create_table(
        "care_events",
        *_id("care_events"),
        sa.Column("care_item_id", sa.Integer(), nullable=False),
        sa.Column("given_on", sa.Date(), nullable=False),
        sa.Column("next_due_as_printed", sa.Date()),
        sa.Column("product", sa.String()),
        sa.Column("lot_number", sa.String()),
        sa.Column("tag_number", sa.String()),
        sa.Column("duration_label", sa.String()),
        sa.Column("clinic", sa.String()),
        sa.Column("notes", sa.String()),
        sa.Column("document_id", sa.Integer()),
        sa.Column("created_by", sa.String(), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        _foreign_key("care_events", "care_item_id", "care_items", "RESTRICT"),
        _foreign_key("care_events", "document_id", "documents", "SET NULL"),
        sqlite_autoincrement=True,
    )
    op.create_index(
        op.f("ix_care_events_care_item_id_given_on"), "care_events", ["care_item_id", "given_on"]
    )
    op.create_table(
        "visits",
        *_id("visits"),
        sa.Column("dog_id", sa.Integer(), nullable=False),
        sa.Column("visited_on", sa.Date(), nullable=False),
        sa.Column("clinic", sa.String()),
        sa.Column("reason", sa.String()),
        sa.Column("notes", sa.String()),
        sa.Column("document_id", sa.Integer()),
        _foreign_key("visits", "dog_id", "dogs", "RESTRICT"),
        _foreign_key("visits", "document_id", "documents", "SET NULL"),
        sqlite_autoincrement=True,
    )
    op.create_table(
        "weights",
        *_id("weights"),
        sa.Column("dog_id", sa.Integer(), nullable=False),
        sa.Column("weighed_on", sa.Date(), nullable=False),
        sa.Column("weight_lb", sa.Double(), nullable=False),
        _foreign_key("weights", "dog_id", "dogs", "RESTRICT"),
        _check("weights", "weight_lb_positive", "weight_lb > 0"),
        sqlite_autoincrement=True,
    )
    op.create_table(
        "calendar_feed",
        *_id("calendar_feed"),
        sa.Column("secret", sa.String(), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        _check("calendar_feed", "single_row", "id = 1"),
    )


def downgrade() -> None:
    raise NotImplementedError("Restore a backup to go back.")
