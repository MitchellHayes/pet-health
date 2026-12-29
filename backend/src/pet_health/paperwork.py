"""The rules for documents: which record may have one, and when one is deleted.

A document may belong to several records. It goes once nothing uses it, unless the owner
chose to keep it.
"""

import logging
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import datetime, timedelta
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.orm import Session, sessionmaker

from pet_health.db import writing
from pet_health.documents import remove
from pet_health.models import Document

# Longer than the day for which a half-filled form is kept.
LEFTOVER_AFTER = timedelta(days=2)

logger = logging.getLogger(__name__)


@contextmanager
def writing_files(sessions: sessionmaker[Session], data_dir: Path) -> Iterator[Session]:
    """Like `writing`, for changes that may delete documents.

    Their files go only once the change is saved, so a failure can leave a stray file
    but never a document without one.
    """
    names: list[str] = []
    with writing(sessions) as session:
        session.info["deleted_files"] = names
        yield session
    for name in names:
        try:
            remove(data_dir, name)
        except OSError:
            # The change itself is saved. A later upload tries again.
            logger.exception("Could not delete the files of a document")


def delete_document(session: Session, document: Document) -> None:
    """Deletes it, and its files after that. Records that had it have none."""
    session.info["deleted_files"].append(document.stored_name)
    session.delete(document)
    session.flush()


def let_go(session: Session, document_id: int | None) -> None:
    """After a record was given another document, or none."""
    document = _if_unused(session, document_id)
    if document is not None and not document.kept:
        delete_document(session, document)


def record_deleted(session: Session, document_id: int | None, *, keep: bool) -> None:
    """After a record that had this document was deleted."""
    document = _if_unused(session, document_id)
    if document is None:
        return
    if keep:
        document.kept = True
    else:
        delete_document(session, document)


def _if_unused(session: Session, document_id: int | None) -> Document | None:
    if document_id is None:
        return None
    session.flush()
    query = select(Document).where(Document.id == document_id, Document.uses == 0)
    return session.scalar(query)


def delete_leftovers_of_dog(session: Session, dog_id: int) -> None:
    """Deletes what was uploaded for a dog but never saved with a record."""
    for document in session.scalars(_leftovers().where(Document.dog_id == dog_id)).all():
        delete_document(session, document)


def delete_old_leftovers(session: Session, data_dir: Path, now: datetime) -> None:
    """Deletes uploads that never made it into a record, and folders that have no document."""
    cutoff = now - LEFTOVER_AFTER
    for document in session.scalars(_leftovers().where(Document.created_at < cutoff)).all():
        delete_document(session, document)

    known = set(session.scalars(select(Document.stored_name)))
    names = session.info["deleted_files"]
    for path in (data_dir / "uploads").iterdir():
        is_stray = path.is_dir() and path.name not in known and path.name not in names
        if is_stray and path.stat().st_mtime < cutoff.timestamp():
            names.append(path.name)


def _leftovers():
    return select(Document).where(Document.uses == 0, ~Document.kept)
