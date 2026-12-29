"""Uploaded files: checking them, storing them and making a picture of each page.

Each file has a folder of its own, `uploads/<random>/`. It holds `original`, never changed,
and `1.jpg`, `2.jpg` and so on, which is what the app shows.
"""

import hashlib
import secrets
import shutil
import threading
from collections.abc import Iterator
from contextlib import closing
from dataclasses import dataclass
from pathlib import Path

import pillow_heif
import pypdfium2 as pdfium
import pypdfium2.raw as pdfium_c
from PIL import Image, ImageOps

PDF = "application/pdf"
# The picture types, and what Pillow calls each one.
PICTURES = {"image/jpeg": "JPEG", "image/png": "PNG", "image/heic": "HEIF"}

MAX_IMAGES = 10
MAX_SIDE = 2000
MAX_PIXELS = 60_000_000
JPEG_QUALITY = 85
ORIENTATION = 0x0112

WRONG_TYPE = "Use a PDF, JPEG, PNG or HEIC file"
LOCKED = "This PDF is locked. Save a copy without a password and try again."
TOO_LARGE = "This picture is too large. Try a smaller one."

pillow_heif.register_heif_opener()
# Pillow's own limit only warns at first. `_picture` checks MAX_PIXELS instead.
Image.MAX_IMAGE_PIXELS = None

# PDFium isn't thread-safe, and the server lacks the memory for two large files at once.
_one_at_a_time = threading.Lock()


class BadFile(Exception):
    """A file that can't be accepted. The message is for whoever picked it."""


@dataclass(frozen=True)
class Stored:
    stored_name: str
    mime_type: str
    size: int
    sha256: str
    # How many pages it has, and how many of them have a picture.
    pages: int
    images: int


def store(source: Path, data_dir: Path) -> Stored:
    """Checks a file and keeps a copy of it, with its page images. `source` is left alone."""
    stored_name = secrets.token_hex(16)
    folder = data_dir / "uploads" / stored_name
    unfinished = folder.with_suffix(".part")
    with _one_at_a_time:
        try:
            unfinished.mkdir(mode=0o700)
            original = unfinished / "original"
            shutil.copyfile(source, original)
            mime_type = _type_of(original)
            make_images = _pdf_images if mime_type == PDF else _picture_image
            pages, images = make_images(original, mime_type)
            with original.open("rb") as file:
                sha256 = hashlib.file_digest(file, "sha256").hexdigest()
            size = original.stat().st_size
            unfinished.rename(folder)
        except BaseException:
            shutil.rmtree(unfinished, ignore_errors=True)
            raise
    return Stored(stored_name, mime_type, size, sha256, pages, images)


def remove(data_dir: Path, stored_name: str) -> None:
    """Deletes a stored file and its page images. It may be gone already."""
    try:
        shutil.rmtree(data_dir / "uploads" / stored_name)
    except FileNotFoundError:
        pass


def _type_of(path: Path) -> str:
    """The type its first bytes claim. Opening the file is what proves it."""
    with path.open("rb") as file:
        head = file.read(1024)
    if head.lstrip().startswith(b"%PDF-"):
        return PDF
    if head.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if head.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    # Videos start like this too, but won't open as a picture.
    if head[4:8] == b"ftyp":
        return "image/heic"
    raise BadFile(WRONG_TYPE)


def _save(image: Image.Image, original: Path, number: int) -> None:
    image.save(original.with_name(f"{number}.jpg"), "JPEG", quality=JPEG_QUALITY)


def _pdf_images(original: Path, mime_type: str) -> tuple[int, int]:
    try:
        # Closing it here, inside the lock, keeps the garbage collector from doing it later.
        with closing(pdfium.PdfDocument(original)) as document:
            pages = len(document)
            if pages == 0:
                raise BadFile(WRONG_TYPE)
            # Without this, what was typed into a fillable form is left out.
            document.init_forms()
            images = min(pages, MAX_IMAGES)
            for number, image in enumerate(_drawn(document, images), 1):
                _save(image, original, number)
    except pdfium.PdfiumError as error:
        locked = error.err_code in (pdfium_c.FPDF_ERR_PASSWORD, pdfium_c.FPDF_ERR_SECURITY)
        raise BadFile(LOCKED if locked else WRONG_TYPE) from error
    return pages, images


def _drawn(document: pdfium.PdfDocument, count: int) -> Iterator[Image.Image]:
    for index in range(count):
        with closing(document[index]) as page:
            # PDFium rounds up, so aim just below the limit to land on it.
            scale = (MAX_SIDE - 0.5) / max(page.get_size())
            with closing(page.render(scale=scale)) as bitmap:
                yield bitmap.to_pil()


def _picture_image(original: Path, mime_type: str) -> tuple[int, int]:
    try:
        image = _picture(original, PICTURES[mime_type])
    except (BadFile, MemoryError):
        raise
    except Exception as error:
        # A damaged file can fail in almost any way inside the decoders.
        raise BadFile(WRONG_TYPE) from error
    _save(image, original, 1)
    return 1, 1


def _picture(path: Path, format: str) -> Image.Image:
    """The picture: scaled down, upright, and with nothing else that was in the file."""
    with Image.open(path, formats=[format]) as image:
        # Only the start of the file has been read so far.
        if image.width * image.height > MAX_PIXELS:
            raise BadFile(TOO_LARGE)
        if format != "JPEG":
            # Scaling a HEIC file could otherwise decode only the small preview inside it.
            # A JPEG is always read to the end, and scaling as it is read saves memory.
            image.load()
        if image.mode == "I;16":
            # Pillow would turn nearly all of a 16-bit gray picture white.
            image = image.point(lambda value: value / 256).convert("L")
            image.info.pop("transparency", None)
        see_through = image.has_transparency_data
        if image.mode not in ("L", "RGB", "RGBA", "CMYK") or "transparency" in image.info:
            # These can't be scaled smoothly as they are.
            image = image.convert("RGBA" if see_through else "RGB")
        image.thumbnail((MAX_SIDE, MAX_SIDE))
        # A small JPEG hasn't been decoded yet.
        image.load()

        # Copying only the pixels leaves location and other metadata behind.
        clean = Image.new("RGB", image.size, "white")
        clean.paste(image.convert("RGB"), mask=image.getchannel("A") if see_through else None)
        return _upright(clean, image)


def _upright(clean: Image.Image, source: Image.Image) -> Image.Image:
    try:
        orientation = source.getexif().get(ORIENTATION, 1)
    except Exception:
        # Broken metadata is no reason to refuse a picture that can be seen.
        return clean
    clean.getexif()[ORIENTATION] = orientation
    return ImageOps.exif_transpose(clean)
