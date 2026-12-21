"""Interview question generator.

Deterministic templates keyed to the job's required skills and role family, so
every job gets specific, relevant questions with no API key. If an LLM key is
configured the agent layer can rewrite these in the candidate's own words.
"""

from __future__ import annotations

FAMILY_RULES = [
    ("embedded", {"Embedded C", "Microcontrollers", "UART", "I2C", "SPI", "RTOS", "CAN", "STM32", "ESP32", "IoT"}),
    ("vlsi", {"VLSI", "Verilog", "VHDL", "FPGA", "Digital Electronics"}),
    ("hardware", {"PCB Design", "Circuit Design", "Analog Electronics", "Hardware Testing", "LTspice", "Altium", "Power Electronics"}),
    ("data", {"Machine Learning", "Pandas", "scikit-learn", "PyTorch", "TensorFlow", "NLP", "Data Visualization"}),
    ("software", {"Python", "Java", "C++", "JavaScript", "React", "SQL", "REST API", "Git", "Data Structures"}),
    ("process", {"Testing", "Agile", "Documentation", "Communication", "Problem Solving"}),
]

FAMILY_QUESTIONS = {
    "embedded": [
        ("Walk me through what happens from reset to your first line of code on a microcontroller.",
         "They want the boot sequence: vector table, startup code, clock init, then main(). Say it in that order."),
        ("How would you debug a board that powers on but never prints anything on UART?",
         "Answer as a checklist: power rails, clock, reset pin, TX/RX crossover, baud rate, then scope the line."),
        ("Explain the difference between polling, interrupt and DMA for reading a sensor.",
         "Give one sentence each, then say which you would pick for a 1 kHz sensor and why."),
        ("What is a race condition in firmware and how do you prevent one?",
         "Mention shared variables between an ISR and main, volatile, critical sections, and a queue instead of a flag."),
    ],
    "vlsi": [
        ("Explain setup time and hold time with a simple flop-to-flop path.",
         "Draw it verbally: launch clock, combinational delay, capture clock. Say what violation each one causes."),
        ("What is the difference between blocking and non-blocking assignment in Verilog?",
         "Blocking is sequential in a always block, non-blocking models flops. Say why mixing them breaks a design."),
        ("How would you verify a simple FIFO?",
         "Talk about directed tests, corner cases (full, empty, simultaneous read/write) and coverage."),
    ],
    "hardware": [
        ("Take me through how you designed and got a PCB fabricated.",
         "Name the tool, layer count, the checks you ran (DRC, ERC) and one mistake you fixed after the first article."),
        ("A regulator output is noisy at 200 kHz. How do you find the cause?",
         "Probe with a short ground lead, check the layout loop, the inductor, the feedback trace and the load step."),
        ("How do you decide trace width and copper thickness for a power rail?",
         "Current, temperature rise, IPC table, then a margin. Mention the return path."),
    ],
    "data": [
        ("Your model has 92% accuracy but the client says it is useless. What do you check?",
         "Class imbalance, the metric that matters, the confusion matrix, and whether the split leaked."),
        ("How do you handle missing values in a dataset?",
         "Say how much is missing, whether it is random, then drop/impute/flag - and why you chose one."),
        ("Explain overfitting to a non-technical manager.",
         "Use the memorising-the-answers analogy, then say how you detect and reduce it."),
    ],
    "software": [
        ("You are given a bug report with no reproduction steps. What do you do first?",
         "Reproduce, read logs, form a hypothesis, then add a failing test before the fix."),
        ("How would you design the database schema for a job application tracker?",
         "Tables, keys, one index, and what you would normalise versus denormalise."),
        ("Explain a project where you had to change your approach halfway.",
         "Situation, what broke, what you changed, the result with a number."),
    ],
    "process": [
        ("How do you decide what to test first when the deadline is close?",
         "Risk-based: what breaks the customer, what changed, what is hard to fix later."),
        ("Describe a time you found a defect others missed.",
         "Situation, how you spotted it, what you did, and what changed afterwards."),
    ],
}

GENERIC = [
    ("Tell me about yourself in two minutes.",
     "Past (course + one project), present (what you are doing now), future (why this role). Keep it under 2 minutes."),
    ("Why do you want to work at {company}?",
     "One specific thing about their product or plant, plus how it connects to something you built."),
    ("Tell me about a project you are proud of.",
     "Problem, your exact contribution, one technical decision, the measurable result."),
    ("Where do you see yourself in three years?",
     "A skill you want to be strong in and a responsibility you want to hold - not a job title ladder."),
    ("What is a weakness you are working on?",
     "A real one plus the system you built to fix it. No 'I work too hard'."),
    ("Do you have any questions for us?",
     "Ask about the team's current project, how a fresher is mentored, and what success looks like in 6 months."),
]


def role_family(job: dict) -> str:
    skills = set(job.get("required_skills", []))
    best, best_hits = "software", 0
    for family, keys in FAMILY_RULES:
        hits = len(skills & keys)
        if hits > best_hits:
            best, best_hits = family, hits
    return best


def generate_questions(job: dict, profile: dict | None = None, limit: int = 9) -> list[dict]:
    family = role_family(job)
    pool = list(FAMILY_QUESTIONS.get(family, []))
    skills = job.get("required_skills", [])
    for skill in skills[:3]:
        pool.append((
            f"You listed {skill} on your resume. Describe exactly what you did with it.",
            f"Pick one project, say what YOU built, one number (size, speed, accuracy) and one bug you fixed.",
        ))
    projects = (profile or {}).get("projects") or []
    if projects:
        pool.append((
            f"Your resume mentions '{projects[0][:70]}...'. What was the hardest part?",
            "Name the constraint (time, hardware, data), what you tried, and what you would do differently.",
        ))
    for q, tip in GENERIC:
        pool.append((q.format(company=job.get("company", "the company")), tip))

    out, seen = [], set()
    for q, tip in pool:
        if q in seen:
            continue
        seen.add(q)
        out.append({"question": q, "tip": tip, "family": family})
    return out[:limit]


def answer_skeleton(job: dict) -> dict:
    """A STAR skeleton the student can fill in before the interview."""
    return {
        "Situation": "One line: the course, team and problem.",
        "Task": "One line: what you owned.",
        "Action": f"Three lines: the {job.get('required_skills', ['technical'])[0]} work you actually did.",
        "Result": "One line with a number: marks, accuracy, time saved, boards shipped.",
    }
