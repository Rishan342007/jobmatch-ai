"""Capture screenshots of the running app with the system Chrome.

    python scripts/screenshots.py

Starts Streamlit on port 8501, seeds one demo account (so the profile and recent
activity pages have real content), opens each page, saves PNGs into screenshots/,
then stops the server. Every shot is 1500x1050 at device_scale_factor 1.
"""

from __future__ import annotations

import subprocess
import sys
import time
from pathlib import Path

import requests
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "screenshots"
PORT = 8501
BASE = f"http://localhost:{PORT}"
DEMO_EMAIL = "demo@jobmatch.app"
DEMO_PASSWORD = "demo1234"

sys.path.insert(0, str(ROOT))


def wait_for_server(timeout: int = 90) -> None:
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            if requests.get(f"{BASE}/_stcore/health", timeout=2).text.strip() == "ok":
                return
        except requests.RequestException:
            pass
        time.sleep(1)
    raise SystemExit("streamlit did not start")


def seed_account() -> str:
    """A throwaway account with a profile, tracker rows and recent activity."""
    from jobmatch import auth, store, tracker
    from jobmatch.jobs import find_job, load_jobs
    from jobmatch.resume_parser import parse_resume

    ok, _, uid = auth.signup(DEMO_EMAIL, DEMO_PASSWORD, DEMO_PASSWORD, "Asha V. Menon")
    if not ok:
        uid = auth.login(DEMO_EMAIL, DEMO_PASSWORD)[2]
    if not uid:
        raise SystemExit("could not create the demo account")

    store.set_user(uid)
    sample = ROOT / "samples" / "sample_resume.pdf"
    if sample.exists() and not store.load_profile():
        store.save_profile(parse_resume(sample.read_bytes(), sample.name))

    jobs = load_jobs()
    if not tracker.summary()["total"]:
        for jid, status, applied, note in [
                ("j004", "Applied", "2026-12-18", "Applied through the Sanmina careers page"),
                ("j006", "Interview", "2026-12-16", "First round scheduled"),
                ("j012", "Applied", "2026-12-19", "Resume tailored for automotive firmware"),
                ("j026", "Interested", None, "Needs a PCB portfolio link")]:
            job = find_job(jobs, jid)
            if job:
                tracker.upsert(job, status=status, applied_on=applied, notes=note)

    # one application whose deadline is 4 days out, so the bell has an urgent item
    from datetime import date, timedelta
    urgent = {"id": "demo-urgent", "company": "Zoho", "title": "Embedded Firmware Intern",
              "location": "Chennai", "deadline": (date.today() + timedelta(days=4)).isoformat()}
    if not any(r["job_id"] == "demo-urgent" for r in tracker.rows()):
        tracker.upsert(urgent, status="Applied", applied_on=date.today().isoformat(),
                       notes="Deadline in 4 days - finish the cover letter")

    if not store.load_activity()["jobs"]:
        for jid in ("j004", "j006", "j012"):
            job = find_job(jobs, jid)
            if job:
                store.log_job(job)
        store.log_search("hardware validation")
        store.log_search("embedded chennai")
    return auth.create_session(uid)


def main() -> int:
    OUT.mkdir(exist_ok=True)
    token = seed_account()
    signed_in = f"{BASE}/?s={token}&demo=1"

    server = subprocess.Popen(
        [sys.executable, "-m", "streamlit", "run", "app.py", "--server.port", str(PORT),
         "--server.headless", "true", "--browser.gatherUsageStats", "false"],
        cwd=ROOT, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    try:
        wait_for_server()
        with sync_playwright() as p:
            browser = p.chromium.launch(channel="chrome", args=["--no-sandbox"])
            page = browser.new_page(viewport={"width": 1500, "height": 1050},
                                    device_scale_factor=1)

            def settle(wait_ms: int = 5000) -> None:
                page.wait_for_timeout(wait_ms)
                for _ in range(2):
                    page.evaluate(
                        "() => {const m = document.querySelector('[data-testid=\"stMain\"]');"
                        " if (m) m.scrollTo(0, 0); window.scrollTo(0, 0);}")
                    page.wait_for_timeout(900)
                page.evaluate(
                    "() => {document.querySelectorAll('*').forEach(el => {"
                    " if (el.scrollTop > 0) el.scrollTop = 0; }); window.scrollTo(0, 0);}")
                page.wait_for_timeout(250)

            def shot(url: str, name: str, wait_ms: int = 5500, click_bell: bool = False) -> None:
                page.goto(url, wait_until="domcontentloaded")
                page.wait_for_timeout(wait_ms)
                if click_bell:
                    page.locator('[data-testid="stPopover"] button').first.click()
                    page.wait_for_timeout(1600)
                settle()
                if click_bell:
                    page.wait_for_timeout(600)
                page.screenshot(path=str(OUT / name), full_page=False)
                print("saved", name)

            shot(f"{BASE}/", "01_login.png", 5000)
            shot(f"{signed_in}&page=matches", "02_matches.png", 6500)
            shot(f"{signed_in}&page=job", "03_job_detail.png", 6500)
            shot(f"{signed_in}&page=compare", "04_compare.png", 6000)
            shot(f"{signed_in}&page=chat&ask=which%20company%20suits%20me%20best",
                 "05_chat_agent.png", 7000)
            shot(f"{signed_in}&page=tracker", "06_tracker.png", 6000)
            shot(f"{signed_in}&page=profile", "07_profile.png", 6000)
            shot(f"{signed_in}&page=matches", "08_notifications.png", 6500, click_bell=True)
            shot(f"{signed_in}&page=job&theme=light&lang=ta", "09_tamil_light.png", 6500)
            browser.close()
    finally:
        server.terminate()
        try:
            server.wait(timeout=15)
        except subprocess.TimeoutExpired:
            server.kill()
        log = (server.stdout.read() or "") if server.stdout else ""
        bad = [line for line in log.splitlines() if "Traceback" in line or "Error" in line]
        if bad:
            print("server log warnings:")
            print("\n".join(bad[-12:]))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
