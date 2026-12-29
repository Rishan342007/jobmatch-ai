"""Generate the demo resume PDF used by the "Load demo resume" button.

    python scripts/make_sample_resume.py
"""

from __future__ import annotations

from pathlib import Path

from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer

OUT = Path(__file__).resolve().parent.parent / "samples" / "sample_resume.pdf"

base = getSampleStyleSheet()
H1 = ParagraphStyle("H1", parent=base["Title"], fontName="Helvetica-Bold", fontSize=18, leading=21,
                    alignment=0, spaceAfter=2)
CONTACT = ParagraphStyle("C", parent=base["Normal"], fontName="Helvetica", fontSize=8.6, leading=11,
                         alignment=0, spaceAfter=6)
H2 = ParagraphStyle("H2", parent=base["Heading2"], fontName="Helvetica-Bold", fontSize=9.6, leading=12,
                    spaceBefore=8, spaceAfter=2, textColor="#333333")
BODY = ParagraphStyle("B", parent=base["Normal"], fontName="Helvetica", fontSize=9, leading=12.4)
BULLET = ParagraphStyle("BL", parent=BODY, leftIndent=10, bulletIndent=1)

SECTIONS: list[tuple[str, list[str]]] = [
    ("PROFILE", [
        "Third-year Electronics and Communication Engineering student (CGPA 8.2/10) with hands-on "
        "PCB design and embedded firmware experience. Comfortable taking a board from schematic to "
        "bench validation, and writing the C code that runs on it."
    ]),
    ("EDUCATION", [
        "B.E. Electronics and Communication Engineering - Northgate Institute of Technology, Coimbatore - "
        "CGPA 8.2/10 through 4 semesters, expected 2028",
        "Higher Secondary (Class 12), State Board - Mathematics 100/100 - 2023",
        "Secondary (Class 10), State Board - 2021",
    ]),
    ("EXPERIENCE", [
        "Embedded Systems Intern - Larkspur Devices, Coimbatore - Nov 2026 to Jan 2027",
        "- Designed and reviewed 2-layer PCB layouts in KiCad for prototype boards",
        "- Prepared schematics, bill of materials and assembly notes for the fabrication vendor",
        "- Bench-tested assembled boards with a multimeter and oscilloscope and logged every fault",
    ]),
    ("PROJECTS", [
        "Soil probe - team project: sensor input, a microcontroller and a companion web view; owned the "
        "circuit and firmware side and the integration with the web page",
        "AI-powered autonomous object detection and navigation robot - team of 3: camera-based object "
        "detection on a microcontroller, motor driver control and obstacle avoidance",
        "Voice-controlled smart light automation - ESP32 with a relay board and a voice command pipeline "
        "that switches loads and reports state",
    ]),
    ("TECHNICAL SKILLS", [
        "Programming: C, Embedded C, Python, JavaScript, HTML/CSS",
        "Electronics: PCB Design, KiCad, Circuit Design, Analog Electronics, Digital Electronics, LTspice, "
        "Soldering, Hardware Testing",
        "Embedded: Arduino, ESP32, Microcontrollers, UART, I2C, IoT",
        "Tools: Git, MATLAB, Linux, Excel",
        "Soft skills: Problem Solving, Documentation, Communication, Teamwork",
    ]),
    ("ACHIEVEMENTS", [
        "Mathematics centum (100/100) in Class 12, State Board",
        "Completed a 6-week PCB design internship with a fabricated deliverable",
        "Active on SkillRack programming tracks on the college leaderboard",
    ]),
]


def build() -> Path:
    OUT.parent.mkdir(parents=True, exist_ok=True)
    doc = SimpleDocTemplate(str(OUT), pagesize=A4, leftMargin=17 * mm, rightMargin=17 * mm,
                            topMargin=15 * mm, bottomMargin=13 * mm, title="Asha V. Menon - Resume")
    story = [
        Paragraph("ASHA V. MENON", H1),
        Paragraph("Coimbatore, Tamil Nadu &nbsp;|&nbsp; +91 90000 00000 &nbsp;|&nbsp; asha.menon@example.com "
                  "&nbsp;|&nbsp; linkedin.com/in/asha-menon-demo", CONTACT),
    ]
    for title, lines in SECTIONS:
        story.append(Paragraph(title, H2))
        for line in lines:
            if line.startswith("- "):
                story.append(Paragraph(line[2:], BULLET, bulletText="•"))
            else:
                story.append(Paragraph(line, BODY))
        story.append(Spacer(1, 2))
    doc.build(story)
    return OUT


if __name__ == "__main__":
    print("wrote", build())
