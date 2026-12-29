"""The vaccine summary: the facts of the proof screen as a PDF to share or print."""

from __future__ import annotations

from collections.abc import Iterable
from datetime import date, datetime
from pathlib import Path
from typing import TYPE_CHECKING

from fpdf import FPDF
from fpdf.enums import XPos, YPos

from pet_health.rules import Status

if TYPE_CHECKING:
    # The endpoint imports this module, so importing it back for real would go in a circle.
    from pet_health.api.proof import ProofPetOut, ProofEventOut, ProofOut, VaccineOut

FONTS = Path(__file__).with_name("fonts")
# In points, on US Letter.
MARGIN = 40
STATUS_WIDTH = 170
# Text sizes to try, largest first. The smallest still fits 20 vaccines on a page.
SIZES = (12, 11, 10, 9)
INK, MUTED, RULE = 20, 90, 205


class _Page(FPDF):
    def __init__(self) -> None:
        super().__init__(unit="pt", format="letter")
        self.set_margins(MARGIN, MARGIN)
        self.set_auto_page_break(True, margin=MARGIN + 24)
        self.add_font("Figtree", "", FONTS / "Figtree-Regular.ttf")
        self.add_font("Figtree", "B", FONTS / "Figtree-Bold.ttf")
        self.set_draw_color(RULE)

    def write_line(self, text: str, size: float, *, bold: bool = False, gray: int = INK) -> None:
        self.set_font("Figtree", "B" if bold else "", size)
        self.set_text_color(gray)
        self.multi_cell(
            0, size * 1.3, _one_line(text), align="L", new_x=XPos.LMARGIN, new_y=YPos.NEXT
        )

    def close_fonts(self) -> None:
        """The library reads the font files bit by bit, and never closes them itself."""
        for font in self.fonts.values():
            font.ttfont.close()

    def footer(self) -> None:
        self.set_y(-MARGIN - 8)
        self.set_font("Figtree", "", 9)
        self.set_text_color(MUTED)
        self.cell(self.epw / 2, 12, "This is not a veterinary certificate.")
        self.cell(self.epw / 2, 12, f"Page {self.page_no()} of {{nb}}", align="R")


def summary_pdf(proof: ProofOut, made_at: datetime) -> bytes:
    """One page if it can be. Whatever doesn't fit goes on another: nothing is left out."""
    for size in SIZES:
        page = _draw(proof, made_at, size)
        try:
            if page.pages_count == 1 or size == SIZES[-1]:
                return bytes(page.output())
        finally:
            page.close_fonts()


def _draw(proof: ProofOut, made_at: datetime, size: float) -> _Page:
    page = _Page()
    page.set_title(f"Owner's record of vaccines for {_one_line(proof.pet.name)}")
    page.set_lang("en-US")
    page.set_creation_date(made_at)
    page.add_page()
    page.write_line("Owner's record", 22, bold=True)
    page.write_line(f"Made on {_day(proof.today)}", 10, gray=MUTED)
    page.ln(10)
    page.write_line(f"Vaccines for {proof.pet.name}", 15, bold=True)
    page.write_line(_about(proof.pet), 10, gray=MUTED)
    page.ln(8)

    page.set_font("Figtree", "", 9)
    page.set_text_color(MUTED)
    page.cell(page.epw - STATUS_WIDTH, 14, "Vaccine")
    page.cell(STATUS_WIDTH, 14, f"Status as of {_day(proof.today)}")
    page.ln(14)
    if not proof.vaccines:
        page.write_line("No vaccines are tracked.", size)
    for vaccine in proof.vaccines:
        _draw_vaccine(page, vaccine, proof.today, size)
    return page


def _draw_vaccine(page: _Page, vaccine: VaccineOut, today: date, size: float) -> None:
    line, gap, names = size * 1.2, size * 0.3, page.epw - STATUS_WIDTH
    name, status = _one_line(vaccine.name), _status(vaccine, today)
    facts, fact_size = [_one_line(each) for each in _facts(vaccine)], size * 0.92

    def height(text: str, width: float, line: float) -> float:
        return page.multi_cell(width, line, text, align="L", dry_run=True, output="HEIGHT")

    page.set_font("Figtree", "B", size)
    top_height = max(height(name, names - 10, line), height(status, STATUS_WIDTH, line))
    page.set_font("Figtree", "", fact_size)
    facts_height = sum(height(each, page.epw, fact_size * 1.3) for each in facts)
    # Kept together, so that a page never ends between a name and its dates.
    if page.will_page_break(gap + top_height + facts_height):
        page.add_page()

    page.line(MARGIN, page.get_y(), page.w - MARGIN, page.get_y())
    top = page.get_y() + gap
    page.set_font("Figtree", "B", size)
    page.set_text_color(INK)
    page.set_xy(MARGIN, top)
    page.multi_cell(names - 10, line, name, align="L")
    page.set_xy(MARGIN + names, top)
    page.multi_cell(STATUS_WIDTH, line, status, align="L")
    page.set_xy(MARGIN, top + top_height)
    for text in facts:
        page.write_line(text, fact_size, gray=MUTED)
    page.ln(gap)


def _facts(vaccine: VaccineOut) -> Iterable[str]:
    if not vaccine.events:
        yield f"Due {_day(vaccine.next_due)}" if vaccine.next_due else "Not given yet"
    for event in vaccine.events:
        yield _event(event)


def _event(event: ProofEventOut) -> str:
    facts = [f"Given {_day(event.given_on)}"]
    if event.next_due_as_printed:
        facts.append(f"next due {_day(event.next_due_as_printed)}")
    if event.tag_number:
        facts.append(f"tag {event.tag_number}")
    return ", ".join(facts)


def _status(vaccine: VaccineOut, today: date) -> str:
    """The same words as on the proof screen."""
    if not vaccine.events:
        return "No record"
    if vaccine.next_due is None:
        return "Date needed"
    if vaccine.status == Status.OVERDUE:
        return f"Expired {_day(vaccine.next_due)}"
    if vaccine.next_due == today:
        return "Due today"
    return f"Until {_day(vaccine.next_due)}"


def _about(pet: ProofPetOut) -> str:
    facts = [pet.breed or pet.species.capitalize(), pet.sex]
    if pet.birth_date:
        about = "about " if pet.birth_date_is_estimate else ""
        facts.append(f"born {about}{_day(pet.birth_date)}")
    return ", ".join(facts)


def _day(day: date) -> str:
    return f"{day:%b} {day.day}, {day.year}"


def _one_line(text: str) -> str:
    return " ".join(text.split())
