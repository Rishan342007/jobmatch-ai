"""Serve the built React interface inside Streamlit.

The React app is built to one self-contained index.html (Vite single-file), so it needs no
network at runtime. Python injects the payload as JSON and the iframe is stretched to the
viewport with CSS so the app never gets cut off on a projector.
"""
from __future__ import annotations

import json
from pathlib import Path

import streamlit as st
import streamlit.components.v1 as components

ROOT = Path(__file__).resolve().parent.parent
DIST = ROOT / "web" / "index.html"
PAYLOAD = ROOT / "web_payload.json"
MARKER = "window.__JOBMATCH_DATA__ = window.__JOBMATCH_DATA__ || null;"

CHROME_CSS = """
<style>
  header[data-testid="stHeader"], [data-testid="stToolbar"], [data-testid="stDecoration"],
  footer, #MainMenu, [data-testid="stStatusWidget"] {display:none !important;}
  section[data-testid="stSidebar"]{display:none !important;}
  .block-container, [data-testid="stAppViewBlockContainer"]{
    padding:0 !important; max-width:100% !important; margin:0 !important;}
  [data-testid="stAppViewContainer"], [data-testid="stAppViewContainer"] > .main{
    padding:0 !important; overflow:hidden !important;}
  section.main > div{max-width:100% !important;}
  [data-testid="stVerticalBlock"]{gap:0 !important;}
  iframe, iframe[title]{
    position:fixed !important; top:0 !important; left:0 !important; right:0 !important; bottom:0 !important;
    width:100vw !important; height:100vh !important; max-height:100vh !important;
    border:0 !important; display:block !important; z-index:2147483000 !important;}
  [data-testid="stAppViewContainer"]{height:100vh !important;}
  [data-testid="stElementContainer"]:has(iframe){position:static !important;}
</style>
"""


def payload() -> dict:
    return json.loads(PAYLOAD.read_text(encoding="utf-8"))


def render() -> None:
    html = DIST.read_text(encoding="utf-8")
    data = json.dumps(payload(), ensure_ascii=False)
    if MARKER in html:
        html = html.replace(MARKER, f"window.__JOBMATCH_DATA__ = {data};")
    else:  # built file changed shape: inject before the module script
        html = html.replace("</head>", f"<script>window.__JOBMATCH_DATA__ = {data};</script></head>")
    st.markdown(CHROME_CSS, unsafe_allow_html=True)
    components.html(html, height=900, scrolling=False)
