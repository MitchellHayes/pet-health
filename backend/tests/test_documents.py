import hashlib
import io
import threading

import pypdfium2 as pdfium
import pytest
from PIL import Image
from pillow_heif.as_plugin import HeifImageFile

from pet_health import documents
from pet_health.db import prepare_data_dir
from pet_health.documents import BadFile, remove, store

WRONG_TYPE = "Use a PDF, JPEG, PNG or HEIC file"
LOCKED = "This PDF is locked. Save a copy without a password and try again."
TOO_LARGE = "This picture is too large. Try a smaller one."

ORIENTATION = 0x0112
GPS = 0x8825


@pytest.fixture
def data_dir(tmp_path):
    data_dir = tmp_path / "data"
    prepare_data_dir(data_dir)
    return data_dir


@pytest.fixture
def keep(tmp_path, data_dir):
    """Stores these bytes, as if they had just been uploaded."""

    def keep(content: bytes, name: str = "upload"):
        source = tmp_path / name
        source.write_bytes(content)
        return store(source, data_dir)

    return keep


def picture(format: str, size=(80, 40), mode="RGB", color="red", **options) -> bytes:
    file = io.BytesIO()
    Image.new(mode, size, color).save(file, format, **options)
    return file.getvalue()


def noise(format: str) -> bytes:
    """A picture that doesn't compress to almost nothing, so that it can be cut off."""
    file = io.BytesIO()
    Image.effect_noise((400, 200), 50).convert("RGB").save(file, format)
    return file.getvalue()


def pdf(pages: int = 1, size=(612, 792)) -> bytes:
    file = io.BytesIO()
    document = pdfium.PdfDocument.new()
    for _ in range(pages):
        document.new_page(*size)
    document.save(file)
    document.close()
    return file.getvalue()


def raw_pdf(*objects: str, trailer: str = "") -> bytes:
    """A PDF written by hand, for what pypdfium2 can't make. Object 1 is the catalog."""
    content = "%PDF-1.7\n"
    offsets = []
    for number, each in enumerate(objects, 1):
        offsets.append(len(content))
        content += f"{number} 0 obj\n{each}\nendobj\n"
    start = len(content)
    content += f"xref\n0 {len(objects) + 1}\n0000000000 65535 f \n"
    content += "".join(f"{offset:010} 00000 n \n" for offset in offsets)
    content += f"trailer\n<</Size {len(objects) + 1} /Root 1 0 R {trailer}>>\n"
    return f"{content}startxref\n{start}\n%%EOF\n".encode()


def folder_of(data_dir, stored):
    return data_dir / "uploads" / stored.stored_name


def page_image(data_dir, stored, number: int = 1) -> Image.Image:
    with Image.open(folder_of(data_dir, stored) / f"{number}.jpg") as image:
        image.load()
    assert image.format == "JPEG"
    return image


def is_color(pixel, expected) -> bool:
    """JPEG changes colors slightly."""
    return all(abs(got - want) < 30 for got, want in zip(pixel, expected, strict=True))


@pytest.mark.parametrize(
    ("content", "mime_type"),
    [
        pytest.param(pdf(), "application/pdf", id="pdf"),
        pytest.param(picture("JPEG"), "image/jpeg", id="jpeg"),
        pytest.param(picture("PNG"), "image/png", id="png"),
        pytest.param(picture("HEIF"), "image/heic", id="heic"),
    ],
)
def test_each_type_is_stored_untouched(keep, data_dir, content, mime_type):
    # The name is wrong on purpose: only the contents count.
    stored = keep(content, "page.html")

    folder = folder_of(data_dir, stored)
    assert (folder / "original").read_bytes() == content
    assert stored.sha256 == hashlib.sha256(content).hexdigest()
    assert stored.size == len(content)
    assert stored.mime_type == mime_type
    assert (stored.pages, stored.images) == (1, 1)
    assert sorted(path.name for path in folder.iterdir()) == ["1.jpg", "original"]
    assert [path.name for path in (data_dir / "uploads").iterdir()] == [stored.stored_name]
    page_image(data_dir, stored)


def test_the_same_file_twice_is_stored_twice(keep):
    assert keep(picture("PNG")).stored_name != keep(picture("PNG")).stored_name


def test_the_source_is_left_alone(keep, tmp_path):
    keep(picture("PNG"), "mine.png")

    assert (tmp_path / "mine.png").read_bytes() == picture("PNG")


def test_multi_picture_jpeg_is_a_jpeg(keep):
    """Some phones save two pictures in one JPEG, which Pillow calls another format."""
    second = Image.new("RGB", (80, 40), "blue")
    content = picture("MPO", save_all=True, append_images=[second])

    stored = keep(content)

    assert (stored.mime_type, stored.pages) == ("image/jpeg", 1)


@pytest.mark.parametrize(
    "content",
    [
        pytest.param(b"", id="empty"),
        pytest.param(b"<!doctype html><script>alert(1)</script>", id="html"),
        pytest.param(b"<html>%PDF-1.7</html>", id="html-naming-pdf"),
        pytest.param(b'<svg xmlns="http://www.w3.org/2000/svg"/>', id="svg"),
        pytest.param(picture("GIF"), id="gif"),
        pytest.param(b"\x00\x00\x00\x18ftypmp42\x00\x00\x00\x00mp42isom", id="video"),
        pytest.param(b"%PDF-1.7\nnot really", id="broken-pdf"),
        pytest.param(
            raw_pdf("<</Type /Catalog /Pages 2 0 R>>", "<</Type /Pages /Kids [] /Count 0>>"),
            id="pdf-without-pages",
        ),
        *(
            pytest.param(noise(format)[: len(noise(format)) // 2], id=f"cut-off-{format}")
            for format in ("JPEG", "PNG", "HEIF")
        ),
    ],
)
def test_other_contents_are_refused(keep, data_dir, content):
    with pytest.raises(BadFile) as error:
        keep(content, "rabies.pdf")

    assert str(error.value) == WRONG_TYPE
    assert list((data_dir / "uploads").iterdir()) == []


def test_locked_pdf_is_refused(keep, data_dir):
    nothing = "00" * 32  # no password fits this
    content = raw_pdf(
        "<</Type /Catalog /Pages 2 0 R>>",
        "<</Type /Pages /Kids [3 0 R] /Count 1>>",
        "<</Type /Page /Parent 2 0 R /MediaBox [0 0 200 100]>>",
        f"<</Filter /Standard /V 1 /R 2 /P -4 /O <{nothing}> /U <{nothing}>>>",
        trailer=f"/Encrypt 4 0 R /ID [<{nothing}> <{nothing}>]",
    )

    with pytest.raises(BadFile) as error:
        keep(content)

    assert str(error.value) == LOCKED
    assert list((data_dir / "uploads").iterdir()) == []


@pytest.mark.parametrize("size", [(10_000, 6_001), (20_000, 10_000)])
def test_huge_picture_is_refused_before_decoding(keep, data_dir, monkeypatch, size):
    content = picture("PNG", size, "1", 0)

    def load(self):
        raise AssertionError("decoded")

    monkeypatch.setattr("PIL.PngImagePlugin.PngImageFile.load", load)

    with pytest.raises(BadFile) as error:
        keep(content)

    assert str(error.value) == TOO_LARGE
    assert list((data_dir / "uploads").iterdir()) == []


def test_sixty_megapixels_is_accepted(keep, data_dir):
    stored = keep(picture("PNG", (10_000, 6_000), "1", 0))

    assert page_image(data_dir, stored).size == (2000, 1200)


def test_a_long_pdf_gets_ten_images(keep, data_dir):
    stored = keep(pdf(pages=14))

    assert (stored.pages, stored.images) == (14, 10)
    names = {path.name for path in folder_of(data_dir, stored).iterdir()}
    assert names == {"original", *(f"{number}.jpg" for number in range(1, 11))}


@pytest.mark.parametrize("size", [(612, 792), (792, 612), (595.28, 841.89), (5000, 7000)])
def test_pdf_pages_are_2000_pixels_on_the_long_side(keep, data_dir, size):
    image = page_image(data_dir, keep(pdf(size=size)))

    assert max(image.size) == 2000
    assert image.width / image.height == pytest.approx(size[0] / size[1], rel=0.01)
    assert is_color(image.getpixel((5, 5)), (255, 255, 255))


def test_filled_in_pdf_form_shows_its_values(keep, data_dir):
    stream = "1 0 0 rg 0 0 200 100 re f"
    content = raw_pdf(
        "<</Type /Catalog /Pages 2 0 R /AcroForm <</Fields [4 0 R]>>>>",
        "<</Type /Pages /Kids [3 0 R] /Count 1>>",
        "<</Type /Page /Parent 2 0 R /MediaBox [0 0 200 100] /Annots [4 0 R]>>",
        "<</Type /Annot /Subtype /Widget /FT /Tx /T (tag) /V (123) /F 4 /P 3 0 R"
        " /Rect [0 0 200 100] /AP <</N 5 0 R>>>>",
        "<</Type /XObject /Subtype /Form /BBox [0 0 200 100]"
        f" /Length {len(stream)}>>\nstream\n{stream}\nendstream",
    )

    image = page_image(data_dir, keep(content))

    red, green, blue = image.getpixel((1000, 500))
    assert red > green + 50 and red > blue + 50


@pytest.mark.parametrize("format", ["JPEG", "PNG", "HEIF"])
def test_large_picture_is_scaled_down(keep, data_dir, format):
    stored = keep(picture(format, (3000, 1500)))

    assert page_image(data_dir, stored).size == (2000, 1000)


def test_heic_is_decoded_in_full_even_with_a_preview_inside(keep, monkeypatch):
    # Pillow only considers a preview this large on both sides.
    content = picture("HEIF", (4400, 4400), thumbnails=[4100])
    decoded = []
    load = HeifImageFile.load

    def spy(self):
        result = load(self)
        decoded.append(self.size)
        return result

    monkeypatch.setattr(HeifImageFile, "load", spy)
    keep(content)

    assert decoded[0] == (4400, 4400)


def test_small_picture_keeps_its_size(keep, data_dir):
    assert page_image(data_dir, keep(picture("JPEG"))).size == (80, 40)


@pytest.mark.parametrize("format", ["JPEG", "PNG", "HEIF"])
def test_sideways_photo_is_upright_and_has_no_metadata(keep, data_dir, format):
    photo = Image.new("RGB", (80, 40), "blue")
    photo.paste("red", (0, 0, 40, 40))
    exif = Image.Exif()
    exif[ORIENTATION] = 6  # turn a quarter clockwise to view
    exif.get_ifd(GPS)[1] = "N"
    file = io.BytesIO()
    options = {"comment": "at home"} if format == "JPEG" else {}
    # As bytes, because only then does a HEIC file get the rotation that phones write.
    photo.save(file, format, exif=exif.tobytes(), **options)
    with Image.open(io.BytesIO(file.getvalue())) as check:
        assert check.getexif().get_ifd(GPS)

    image = page_image(data_dir, keep(file.getvalue()))

    assert image.size == (40, 80)
    # What was on the left is now at the top.
    assert is_color(image.getpixel((20, 10)), (255, 0, 0))
    assert is_color(image.getpixel((20, 70)), (0, 0, 255))
    assert not image.getexif()
    assert {"exif", "comment", "icc_profile", "xmp"}.isdisjoint(image.info)


def test_photo_with_broken_metadata_is_stored(keep):
    assert keep(picture("JPEG", exif=b"Exif\x00\x00not metadata")).images == 1


@pytest.mark.parametrize(
    ("mode", "color", "expected"),
    [
        ("RGBA", (255, 0, 0, 0), (255, 255, 255)),
        ("LA", (0, 0), (255, 255, 255)),
        ("P", 0, (0, 0, 0)),
        ("1", 1, (255, 255, 255)),
        ("L", 128, (128, 128, 128)),
        ("I;16", 128 * 256, (128, 128, 128)),
    ],
)
def test_every_kind_of_png_looks_right(keep, data_dir, mode, color, expected):
    """See-through parts become white, as they would on paper."""
    image = page_image(data_dir, keep(picture("PNG", mode=mode, color=color)))

    assert is_color(image.convert("RGB").getpixel((20, 20)), expected)


def test_cmyk_jpeg_looks_right(keep, data_dir):
    image = page_image(data_dir, keep(picture("JPEG", mode="CMYK", color=(0, 255, 255, 0))))

    assert is_color(image.getpixel((20, 20)), (255, 0, 0))


def test_failing_to_save_leaves_nothing_and_does_not_blame_the_file(keep, data_dir, monkeypatch):
    def save(*args, **kwargs):
        raise OSError("No space left on device")

    content = picture("PNG")
    monkeypatch.setattr(Image.Image, "save", save)

    with pytest.raises(OSError, match="No space left"):
        keep(content)

    assert list((data_dir / "uploads").iterdir()) == []


def test_one_file_at_a_time(tmp_path, data_dir):
    source = tmp_path / "upload"
    source.write_bytes(picture("PNG"))
    thread = threading.Thread(target=store, args=(source, data_dir))

    with documents._one_at_a_time:
        thread.start()
        thread.join(0.2)
        assert thread.is_alive()
        assert list((data_dir / "uploads").iterdir()) == []
    thread.join(10)

    assert len(list((data_dir / "uploads").iterdir())) == 1


def test_remove(keep, data_dir):
    gone, stays = keep(pdf()), keep(pdf())

    remove(data_dir, gone.stored_name)
    remove(data_dir, gone.stored_name)  # a missing file is fine

    assert [path.name for path in (data_dir / "uploads").iterdir()] == [stays.stored_name]
