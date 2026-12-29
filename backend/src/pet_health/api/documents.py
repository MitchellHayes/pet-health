"""The documents: uploaded photos and PDFs, and the pictures of their pages."""

import tempfile
from datetime import datetime
from pathlib import Path
from typing import Annotated, Literal

from fastapi import APIRouter, HTTPException, Query, Request
from fastapi.responses import FileResponse
from sqlalchemy import or_, select
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool
from starlette.requests import ClientDisconnect

from pet_health.api.common import (
    MAX_ID,
    DataDir,
    FileName,
    FilterId,
    Output,
    PathId,
    Sessions,
    find,
    find_pet,
    invalid,
)
from pet_health.db import reading
from pet_health.documents import BadFile, remove, store
from pet_health.models import Document
from pet_health.paperwork import delete_document, delete_old_leftovers, writing_files

router = APIRouter(prefix="/api/documents")

MAX_SIZE = 25 * 1024 * 1024

# What to do with a record's document when the record is deleted.
Paperwork = Annotated[Literal["keep", "delete"], Query()]


class DocumentOut(Output):
    id: int
    pet_id: int
    original_name: str
    mime_type: str
    size: int
    sha256: str
    pages: int
    images: int
    kept: bool
    # How many records have it.
    uses: int
    created_at: datetime


def check_document(session: Session, document_id: int | None, pet_id: int) -> None:
    """For the document that a request gives to a record of this pet."""
    if document_id is None:
        return
    owner = session.scalar(select(Document.pet_id).where(Document.id == document_id))
    if owner is None:
        raise invalid("document_id", "That file no longer exists")
    if owner != pet_id:
        raise invalid("document_id", "That file belongs to another pet")


@router.get("")
def list_documents(sessions: Sessions, pet_id: FilterId = None) -> list[DocumentOut]:
    """Newest first. An upload that isn't part of any record yet is left out."""
    query = select(Document).where(or_(Document.uses > 0, Document.kept))
    if pet_id is not None:
        query = query.where(Document.pet_id == pet_id)
    with reading(sessions) as session:
        rows = session.scalars(query.order_by(Document.id.desc()))
        return [DocumentOut.model_validate(row) for row in rows]


@router.post("", status_code=201)
async def upload(
    request: Request,
    pet_id: Annotated[int, Query(ge=1, le=MAX_ID)],
    name: Annotated[FileName, Query()],
    data_dir: DataDir,
) -> DocumentOut:
    """Takes the file itself as the body, so its size can be checked as it arrives."""
    # Beside the stored files, because the system's own folder may be held in memory.
    with tempfile.TemporaryDirectory(prefix="incoming-", dir=data_dir / "uploads") as folder:
        source = Path(folder) / "upload"
        await _receive(request, source)
        return await run_in_threadpool(_add, request, source, pet_id, name, data_dir)


async def _receive(request: Request, target: Path) -> None:
    too_big = HTTPException(413, "Files can be up to 25 MB")
    length = request.headers.get("content-length", "")
    if length.isdecimal() and int(length) > MAX_SIZE:
        raise too_big
    size = 0
    try:
        with target.open("wb") as file:
            async for chunk in request.stream():
                size += len(chunk)
                if size > MAX_SIZE:
                    raise too_big
                file.write(chunk)
    except ClientDisconnect:
        # Someone cancelled, which is no fault. Nobody is there to read this.
        raise HTTPException(400, "The upload was interrupted") from None


def _add(request: Request, source: Path, pet_id: int, name: str, data_dir: Path) -> DocumentOut:
    state = request.app.state
    with reading(state.sessions) as session:
        find_pet(session, pet_id)
    try:
        stored = store(source, data_dir)
    except BadFile as error:
        raise HTTPException(415, str(error)) from None
    try:
        with writing_files(state.sessions, data_dir) as session:
            find_pet(session, pet_id)
            now = state.now()
            document = Document(
                pet_id=pet_id,
                original_name=name,
                stored_name=stored.stored_name,
                mime_type=stored.mime_type,
                size=stored.size,
                sha256=stored.sha256,
                pages=stored.pages,
                images=stored.images,
                kept=False,
                created_at=now,
            )
            session.add(document)
            session.flush()
            delete_old_leftovers(session, data_dir, now)
            return DocumentOut.model_validate(document)
    except BaseException:
        remove(data_dir, stored.stored_name)
        raise


@router.get("/{id}")
def read_document(id: PathId, sessions: Sessions) -> DocumentOut:
    with reading(sessions) as session:
        return DocumentOut.model_validate(find(session, Document, id, "file"))


@router.get("/{id}/file", response_class=FileResponse)
def read_original(id: PathId, sessions: Sessions, data_dir: DataDir) -> FileResponse:
    with reading(sessions) as session:
        document = find(session, Document, id, "file")
        path = data_dir / "uploads" / document.stored_name / "original"
        return _file(path, document.mime_type, document.original_name)


@router.get("/{id}/pages/{page}", response_class=FileResponse)
def read_page(id: PathId, page: int, sessions: Sessions, data_dir: DataDir) -> FileResponse:
    with reading(sessions) as session:
        document = find(session, Document, id, "file")
        if not 1 <= page <= document.images:
            raise HTTPException(404, "There is no picture of that page")
        path = data_dir / "uploads" / document.stored_name / f"{page}.jpg"
        return _file(path, "image/jpeg")


def _file(path: Path, mime_type: str, name: str | None = None) -> FileResponse:
    if not path.is_file():
        raise HTTPException(404, "That file is missing from the server")
    # The type was worked out from the contents, so browsers mustn't guess another.
    headers = {"X-Content-Type-Options": "nosniff"}
    return FileResponse(path, media_type=mime_type, filename=name, headers=headers)


@router.delete("/{id}", status_code=204)
def remove_document(id: PathId, sessions: Sessions, data_dir: DataDir) -> None:
    with writing_files(sessions, data_dir) as session:
        delete_document(session, find(session, Document, id, "file"))
