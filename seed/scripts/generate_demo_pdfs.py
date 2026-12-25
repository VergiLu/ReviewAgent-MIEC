"""Generate the two text-based demo PDFs from seed/fixtures.json.

Each fixture course carries an exact `material.pages` array, so the generated PDFs
have deterministic 1-based page numbers that line up with topic/card/quiz
`sourcePage` values (verified later by the pdfjs-dist extraction tests).

Usage (from the repository root):
    python seed/scripts/generate_demo_pdfs.py
"""

from __future__ import annotations

import json
from pathlib import Path
from xml.sax.saxutils import escape

from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.platypus import PageBreak, Paragraph, SimpleDocTemplate, Spacer

REPO_ROOT = Path(__file__).resolve().parents[2]
FIXTURES_PATH = REPO_ROOT / "seed" / "fixtures.json"
SEED_DIR = REPO_ROOT / "seed"


def build_pdf(title: str, pages: list[str], output_path: Path) -> None:
    doc = SimpleDocTemplate(
        str(output_path),
        pagesize=A4,
        leftMargin=22 * mm,
        rightMargin=22 * mm,
        topMargin=20 * mm,
        bottomMargin=20 * mm,
        title=title,
        author="ReviewAgent-MIEC demo seed",
    )
    title_style = ParagraphStyle(
        "Title", fontName="Helvetica-Bold", fontSize=15, leading=20, spaceAfter=6
    )
    body_style = ParagraphStyle(
        "Body", fontName="Helvetica", fontSize=10.5, leading=15.5, spaceAfter=7
    )

    story = []
    for page_index, page_text in enumerate(pages, start=1):
        story.append(Paragraph(escape(title), title_style))
        story.append(Paragraph(f"Page {page_index} of {len(pages)}", body_style))
        story.append(Spacer(1, 4))

        for paragraph in page_text.split("\n\n"):
            text = paragraph.strip()
            if not text:
                continue
            # Preserve line breaks inside a paragraph while escaping XML markup.
            html = escape(text).replace("\n", "<br/>")
            story.append(Paragraph(html, body_style))

        if page_index < len(pages):
            story.append(PageBreak())

    doc.build(story)


def main() -> None:
    fixtures = json.loads(FIXTURES_PATH.read_text(encoding="utf-8"))

    for course in fixtures["courses"]:
        material = course["material"]
        output_path = SEED_DIR / material["fileName"]
        build_pdf(material["title"], material["pages"], output_path)
        print(
            f"[seed:pdf] wrote {output_path.relative_to(REPO_ROOT)} "
            f"({material['pageCount']} pages)"
        )


if __name__ == "__main__":
    main()
