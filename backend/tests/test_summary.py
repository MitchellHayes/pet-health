from urllib.parse import quote

import pypdfium2
import pytest
from test_care_items import add_item
from test_proof import add_event
from test_today import add_pet, day


def pages(api, pet) -> list[str]:
    """The text of each page, with every run of spaces and line ends as one space."""
    response = api.get(f"/api/pets/{pet['id']}/vaccine-summary.pdf")
    assert response.status_code == 200, response.text
    assert response.headers["content-type"] == "application/pdf"
    pdf = pypdfium2.PdfDocument(response.content)
    try:
        assert all(page.get_size() == (612, 792) for page in pdf)
        return [" ".join(page.get_textpage().get_text_range().split()) for page in pdf]
    finally:
        pdf.close()


def test_facts(api, pet):
    rabies = add_item(api, pet, name="Rabies", is_rabies=True)
    private = dict.fromkeys(("clinic", "notes", "lot_number", "product"), "SECRET")
    due = {"next_due_as_printed": day(1000)}
    add_event(api, rabies, day(-5), tag_number="T-1", **due, **private)
    add_event(api, rabies, day(-5), tag_number="T-2")
    lepto = add_item(api, pet, name="Lepto")
    add_event(api, lepto, day(-400), next_due_as_printed=day(-1), tag_number="HIDDEN")
    add_event(api, add_item(api, pet, name="Lyme"), day(-1), next_due_as_printed=day(0))
    add_event(api, add_item(api, pet, name="Bordetella"), day(-1))
    add_item(api, pet, name="Influenza", initial_next_due=day(60))
    add_item(api, pet, name="Heartworm", kind="med")
    add_item(api, pet, name="Stopped", active=False)

    [text] = pages(api, pet)
    assert text.startswith("Owner's record Made on Mar 10, 2027 Vaccines for Rex Mixed, male")
    assert "Status as of Mar 10, 2027" in text
    assert "This is not a veterinary certificate." in text
    expected = [
        "Rabies Until Dec 4, 2029",
        "Given Mar 5, 2027, next due Dec 4, 2029, tag T-1",
        "Given Mar 5, 2027, tag T-2",
        "Bordetella Date needed Given Mar 9, 2027",
        "Influenza No record Due May 9, 2027",
        "Lepto Expired Mar 9, 2027 Given Feb 3, 2026, next due Mar 9, 2027",
        "Lyme Due today Given Mar 9, 2027, next due Mar 10, 2027",
    ]
    places = [text.index(each) for each in expected]
    assert places == sorted(places)
    for private in ("SECRET", "HIDDEN", "Heartworm", "Stopped", "example.com"):
        assert private not in text


@pytest.mark.parametrize("total, expected_pages", [(1, 1), (20, 1), (30, 2)])
def test_nothing_is_dropped(api, pet, total, expected_pages):
    names = [f"No. {n:02} canine distemper, parvovirus and leptospirosis" for n in range(total)]
    for name in names:
        add_event(api, add_item(api, pet, name=name), day(-5), next_due_as_printed=day(300))
    found = pages(api, pet)
    assert len(found) == expected_pages
    for name in names:
        # On one page, together with its dates.
        [page] = [text for text in found if name in text]
        assert "next due" in page.split(name)[1].split("No. ")[0]


def test_no_vaccines(api, pet):
    [text] = pages(api, pet)
    assert "No vaccines are tracked." in text


@pytest.mark.parametrize("name", ["Zoë/Łatka", "犬 🐶", "**A** {nb} \"b\"/c", "W" * 100])
def test_any_name(api, name):
    """A letter that the font lacks shows as a box."""
    pet = add_pet(api, name)
    add_item(api, pet, name=name)
    [text] = pages(api, pet)
    assert "Vaccines for" in text
    header = api.get(f"/api/pets/{pet['id']}/vaccine-summary.pdf").headers["content-disposition"]
    file_name = quote(f"{name} vaccine summary 2027-03-10.pdf", safe="")
    assert header == f"attachment; filename*=UTF-8''{file_name}"


def test_letters_with_accents(api):
    [text] = pages(api, add_pet(api, "Zoë Łatka"))
    assert "Vaccines for Zoë Łatka" in text


def test_unknown_pet(api):
    assert api.get("/api/pets/99/vaccine-summary.pdf").status_code == 404


def test_a_pet_without_a_breed_says_what_it_is(api):
    cat = {"name": "Bo", "species": "cat", "sex": "female"}
    [text] = pages(api, api.post("/api/pets", json=cat).json())
    assert "Vaccines for Bo Cat, female" in text
