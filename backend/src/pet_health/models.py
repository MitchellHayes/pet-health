"""The database tables. Migrations must be kept in step with these."""

from datetime import date, datetime, timezone

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    MetaData,
    TypeDecorator,
    false,
    func,
    select,
    text,
    true,
)
from sqlalchemy.orm import DeclarativeBase, Mapped, column_property, mapped_column, relationship
from sqlalchemy.sql.elements import conv

NAMING_CONVENTION = {
    "ix": "ix_%(table_name)s_%(column_0_N_name)s",
    "uq": "uq_%(table_name)s_%(column_0_name)s",
    "ck": "ck_%(table_name)s_%(constraint_name)s",
    "fk": "fk_%(table_name)s_%(column_0_name)s_%(referred_table_name)s",
    "pk": "pk_%(table_name)s",
}


class UtcDateTime(TypeDecorator):
    """A moment in time, stored as UTC. SQLite itself keeps no time zone."""

    impl = DateTime
    cache_ok = True

    def process_bind_param(self, value: datetime | None, dialect) -> datetime | None:
        if value is None:
            return None
        if value.utcoffset() is None:
            raise ValueError("datetime must have a time zone")
        return value.astimezone(timezone.utc).replace(tzinfo=None)

    def process_result_value(self, value: datetime | None, dialect) -> datetime | None:
        return None if value is None else value.replace(tzinfo=timezone.utc)


class Base(DeclarativeBase):
    metadata = MetaData(naming_convention=NAMING_CONVENTION)


# Record tables never hand out a deleted row's id again, so an old link can't come to
# mean another record. An Alembic batch rebuild of one of them silently drops this,
# unless it is given table_kwargs={"sqlite_autoincrement": True}. Even then the
# rebuilt table counts on from its highest remaining id, so ids deleted from the top
# come back unless the revision also carries the table's sqlite_sequence value over.
NEVER_REUSE_IDS = {"sqlite_autoincrement": True}


def _pet_id() -> Mapped[int]:
    return mapped_column(ForeignKey("pets.id", ondelete="RESTRICT"))


def _document_id() -> Mapped[int | None]:
    return mapped_column(ForeignKey("documents.id", ondelete="SET NULL"))


class Pet(Base):
    __tablename__ = "pets"
    __table_args__ = (
        # Named when these were all dogs. SQLite can't rename it without rebuilding the table.
        CheckConstraint("sex IN ('female', 'male')", name=conv("ck_dogs_sex")),
        CheckConstraint("species IN ('dog', 'cat')", name="species"),
        NEVER_REUSE_IDS,
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str]
    sex: Mapped[str]
    breed: Mapped[str]
    birth_date: Mapped[date | None]
    birth_date_is_estimate: Mapped[bool] = mapped_column(server_default=false())
    # pets and documents refer to each other; use_alter lets SQLAlchemy order the tables.
    photo_document_id: Mapped[int | None] = mapped_column(
        ForeignKey("documents.id", ondelete="SET NULL", use_alter=True)
    )
    # Out of sight with everything it has, until it is restored or deleted.
    archived: Mapped[bool] = mapped_column(server_default=false())
    # Not `kind`, which is what a care item has: vaccine or med.
    species: Mapped[str] = mapped_column(server_default="dog")
    # The name of a color. The app knows what it looks like.
    color: Mapped[str] = mapped_column(server_default="gray")


class CareItem(Base):
    __tablename__ = "care_items"
    __table_args__ = (
        CheckConstraint("kind IN ('shot', 'med')", name="kind"),
        CheckConstraint("repeat_unit IN ('day', 'week', 'month', 'year')", name="repeat_unit"),
        CheckConstraint("(repeat_every IS NULL) = (repeat_unit IS NULL)", name="repeat_pair"),
        CheckConstraint("kind = 'med' OR repeat_every IS NULL", name="repeat_meds_only"),
        CheckConstraint("repeat_every > 0", name="repeat_every_positive"),
        CheckConstraint("kind = 'shot' OR NOT is_rabies", name="rabies_shots_only"),
        NEVER_REUSE_IDS,
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    pet_id: Mapped[int] = _pet_id()
    kind: Mapped[str]
    name: Mapped[str]
    initial_next_due: Mapped[date | None]
    next_due: Mapped[date | None]
    repeat_every: Mapped[int | None]
    repeat_unit: Mapped[str | None]
    is_rabies: Mapped[bool] = mapped_column(server_default=false())
    active: Mapped[bool] = mapped_column(server_default=true())


class CareEvent(Base):
    __tablename__ = "care_events"
    __table_args__ = (Index(None, "care_item_id", "given_on"), NEVER_REUSE_IDS)

    id: Mapped[int] = mapped_column(primary_key=True)
    care_item_id: Mapped[int] = mapped_column(ForeignKey("care_items.id", ondelete="RESTRICT"))
    given_on: Mapped[date]
    next_due_as_printed: Mapped[date | None]
    product: Mapped[str | None]
    lot_number: Mapped[str | None]
    tag_number: Mapped[str | None]
    duration_label: Mapped[str | None]
    clinic: Mapped[str | None]
    notes: Mapped[str | None]
    document_id: Mapped[int | None] = _document_id()
    document: Mapped["Document | None"] = relationship()
    created_by: Mapped[str]
    created_at: Mapped[datetime] = mapped_column(UtcDateTime)


class Visit(Base):
    __tablename__ = "visits"
    __table_args__ = NEVER_REUSE_IDS

    id: Mapped[int] = mapped_column(primary_key=True)
    pet_id: Mapped[int] = _pet_id()
    visited_on: Mapped[date]
    clinic: Mapped[str | None]
    reason: Mapped[str | None]
    notes: Mapped[str | None]
    document_id: Mapped[int | None] = _document_id()
    document: Mapped["Document | None"] = relationship()


class Weight(Base):
    __tablename__ = "weights"
    __table_args__ = (CheckConstraint("weight_lb > 0", name="weight_lb_positive"), NEVER_REUSE_IDS)

    id: Mapped[int] = mapped_column(primary_key=True)
    pet_id: Mapped[int] = _pet_id()
    weighed_on: Mapped[date]
    weight_lb: Mapped[float]


class Document(Base):
    __tablename__ = "documents"
    __table_args__ = NEVER_REUSE_IDS

    id: Mapped[int] = mapped_column(primary_key=True)
    pet_id: Mapped[int] = _pet_id()
    original_name: Mapped[str]
    stored_name: Mapped[str] = mapped_column(unique=True)
    mime_type: Mapped[str]
    size: Mapped[int]
    sha256: Mapped[str]
    # Its real number of pages, and how many of the first ones have a JPEG.
    pages: Mapped[int] = mapped_column(server_default=text("0"))
    images: Mapped[int] = mapped_column(server_default=text("0"))
    # Whether the owner kept it after deleting its record.
    kept: Mapped[bool] = mapped_column(server_default=false())
    created_at: Mapped[datetime] = mapped_column(UtcDateTime)


def _count_using(model: type[Base], column):
    query = select(func.count(model.id)).where(column == Document.id)
    return query.correlate(Document.__table__).scalar_subquery()


# How many records have this document. Worked out by each query that loads one.
Document.uses = column_property(
    _count_using(CareEvent, CareEvent.document_id)
    + _count_using(Visit, Visit.document_id)
    + _count_using(Pet, Pet.photo_document_id)
)


class CalendarFeed(Base):
    __tablename__ = "calendar_feed"
    __table_args__ = (CheckConstraint("id = 1", name="single_row"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    secret: Mapped[str]
    created_at: Mapped[datetime] = mapped_column(UtcDateTime)
