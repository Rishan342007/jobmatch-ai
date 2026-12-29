"""Design system for JobMatch AI: palette, CSS, and the small HTML pieces.

Restraint first: neutral greys, one accent for state and primary action, 1px
borders, no gradients, no glows, no shadows. Numbers are tabular so columns line
up. The dark and light themes are the same layout with a different palette.
"""

from __future__ import annotations

import html

DARK = {
    "bg": "#0b0c0e",
    "bg2": "#0e0f12",
    "surface": "#131417",
    "surface2": "#17191d",
    "border": "#23262b",
    "border2": "#2c3037",
    "text": "#e6e7ea",
    "muted": "#8b8f98",
    "accent": "#4c8dff",
    "accent_fg": "#ffffff",
    "good": "#3fb950",
    "warn": "#d29922",
    "bad": "#f85149",
    "chip": "transparent",
    "elev": "0 1px 2px rgba(0,0,0,.45),0 16px 38px -18px rgba(0,0,0,.7)",
    "elev_soft": "0 1px 2px rgba(0,0,0,.3),0 10px 24px -16px rgba(0,0,0,.55)",
}
LIGHT = {
    "bg": "#ffffff",
    "bg2": "#fafafa",
    "surface": "#ffffff",
    "surface2": "#f6f7f9",
    "border": "#e6e7ea",
    "border2": "#d6d8dd",
    "text": "#111318",
    "muted": "#5c6270",
    "accent": "#2563eb",
    "accent_fg": "#ffffff",
    "good": "#1a7f37",
    "warn": "#9a6700",
    "bad": "#cf222e",
    "chip": "transparent",
    "elev": "0 1px 2px rgba(16,24,40,.07),0 16px 38px -20px rgba(16,24,40,.22)",
    "elev_soft": "0 1px 2px rgba(16,24,40,.05),0 10px 24px -18px rgba(16,24,40,.16)",
}


def _root(mode: str) -> str:
    c = DARK if mode == "dark" else LIGHT
    field = "#101114" if mode == "dark" else "#ffffff"
    decl = "".join(f"--{k}:{v};" for k, v in c.items())
    # Streamlit's own widgets read these variables, so light mode has to set them too
    app_vars = (f"--background-color:{c['bg']};--secondary-background-color:{c['surface2']};"
                f"--text-color:{c['text']};--primary-color:{c['accent']};")
    return f":root{{{decl}--field:{field};}}.stApp{{{app_vars}}}"


CSS = """
*{box-sizing:border-box}
html,body,.stApp,[class*="css"]{
  font-family:"Inter","SF Pro Text","Segoe UI",system-ui,-apple-system,"Noto Sans",sans-serif;
  -webkit-font-smoothing:antialiased;font-size:13px;
}
.stApp{background:var(--bg);color:var(--text)}
.block-container{padding-top:1.6rem;padding-bottom:3rem;max-width:1180px}
header[data-testid="stHeader"]{background:transparent}
section[data-testid="stSidebar"]{background:var(--bg2);border-right:1px solid var(--border)}
section[data-testid="stSidebar"] *{color:var(--text)}
h1,h2,h3,h4,h5,h6,p,span,label,li,div{color:var(--text)}
h1,h2,h3,h4{letter-spacing:-.01em;font-weight:600}
a{color:var(--accent)!important;text-decoration:none}
a:hover{text-decoration:underline}
hr{border:0;border-top:1px solid var(--border);margin:16px 0}
.block-container > div{animation:pageIn .2s cubic-bezier(.2,.7,.3,1) both}
@keyframes pageIn{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
@keyframes jmShim{from{background-position:150% 0}to{background-position:-150% 0}}

/* ---------- form controls ---------- */
.stTextInput input,.stNumberInput input,.stTextArea textarea,div[data-baseweb="input"]>div{
  background:var(--field)!important;color:var(--text)!important;
  border:1px solid var(--border)!important;border-radius:6px!important;font-size:13px!important;
}
.stTextInput input:focus,.stTextArea textarea:focus{border-color:var(--accent)!important;
  box-shadow:0 0 0 2px rgba(76,141,255,.18)!important}
[data-testid="stSelectbox"] > div > div,[data-testid="stMultiSelect"] > div > div{
  background:var(--field)!important;border:1px solid var(--border)!important;border-radius:6px!important}
[data-testid="stSelectbox"] div[role="combobox"],[data-testid="stMultiSelect"] div[role="combobox"]{
  background:var(--field)!important;color:var(--text)!important}
[data-testid="stSelectbox"] div[role="combobox"] *,[data-testid="stMultiSelect"] div[role="combobox"] *{
  color:var(--text)!important}
[data-testid="stSelectbox"] *,[data-testid="stMultiSelect"] *{color:var(--text)!important}
[data-testid="stSelectbox"] svg,[data-testid="stMultiSelect"] svg{fill:var(--muted)!important}
[data-testid="stSelectbox"] div[data-baseweb="select"] div[role="button"]{background:var(--field)!important}
div[data-baseweb="select"]{background:var(--field)!important;border-radius:6px!important}
div[data-baseweb="select"] *{background-color:transparent!important}
div[data-baseweb="select"] input{color:var(--text)!important}
div[data-baseweb="popover"] ul,[data-baseweb="popover"] li{background:var(--surface)!important;
  color:var(--text)!important}
div[data-baseweb="popover"] li:hover{background:var(--surface2)!important}
div[data-baseweb="select"]>div,div[data-baseweb="select"] div[role="button"]{
  background:var(--field)!important;border:1px solid var(--border)!important;
  border-radius:6px!important;color:var(--text)!important;font-size:13px!important;
}
div[data-baseweb="select"] span,div[data-baseweb="select"] svg{color:var(--text)!important;fill:var(--text)!important}
.stSlider [data-baseweb="slider"] [role="slider"]{background:var(--accent)!important;
  box-shadow:none!important;border:0!important}
[data-testid="stFileUploaderDropzone"]{background:transparent!important;
  border:1px dashed var(--border)!important;border-radius:6px!important}
[data-testid="stFileUploaderDropzone"] *{color:var(--muted)!important;font-size:12px!important}
.stTextInput input::placeholder,.stTextArea textarea::placeholder{color:var(--muted)!important}

.stButton>button,.stDownloadButton>button,.stLinkButton>a{
  background:var(--surface2)!important;color:var(--text)!important;
  border:1px solid var(--border)!important;border-radius:6px!important;
  font-weight:500!important;font-size:12.5px!important;padding:.32rem .7rem!important;
  box-shadow:none!important;transition:background .12s ease,border-color .12s ease;
}
.stButton>button:hover,.stDownloadButton>button:hover,.stLinkButton>a:hover{
  background:var(--surface)!important;border-color:var(--border2)!important;text-decoration:none}
.stButton>button[kind="primary"],.stLinkButton>a[kind="primary"]{
  background:var(--accent)!important;border-color:var(--accent)!important;color:var(--accent_fg)!important}
.stTabs [data-baseweb="tab-list"]{gap:16px;border-bottom:1px solid var(--border)}
.stTabs [data-baseweb="tab"]{color:var(--muted);font-weight:500;padding:6px 0;font-size:13px}
.stTabs [aria-selected="true"]{color:var(--text)!important}
.stTabs [data-baseweb="tab-highlight"]{background:var(--accent)!important;height:2px}

/* ---------- sidebar: plain list, 2px accent bar on the active row ---------- */
section[data-testid="stSidebar"] div[role="radiogroup"]{gap:0}
section[data-testid="stSidebar"] div[role="radiogroup"] label{
  padding:6px 10px;border-radius:4px;border-left:2px solid transparent;
  transition:background .12s ease;cursor:pointer}
section[data-testid="stSidebar"] div[role="radiogroup"] label:hover{background:var(--surface)}
section[data-testid="stSidebar"] div[role="radiogroup"] label:has(input:checked){
  background:var(--surface);border-left-color:var(--accent)}
section[data-testid="stSidebar"] div[role="radiogroup"] label > div > div:first-child,
section[data-testid="stSidebar"] div[role="radiogroup"] input[type="radio"]{display:none!important}
section[data-testid="stSidebar"] div[role="radiogroup"] label > div{gap:0!important}
section[data-testid="stSidebar"] div[role="radiogroup"] label p{font-weight:500;font-size:13px}
div[role="radiogroup"][aria-label="seg"] label{border-left:0!important}
[data-testid="stButtonGroup"] div[role="radiogroup"]{display:flex;gap:2px;flex-wrap:wrap;
  background:transparent!important;padding:0;border-radius:6px;border:0}
[data-testid="stButtonGroup"] button{background:transparent!important;border:1px solid transparent!important;
  border-radius:4px!important;padding:3px 8px!important;color:var(--muted)!important;
  font-weight:500!important;font-size:12px!important;min-height:0!important;box-shadow:none!important}
[data-testid="stButtonGroup"] button:hover{color:var(--text)!important;background:var(--surface)!important}
[data-testid="stButtonGroup"] button[aria-checked="true"]{background:var(--surface2)!important;
  border-color:var(--border)!important;color:var(--text)!important}
[data-testid="stButtonGroup"] button p{color:inherit!important;font-size:12px!important;font-weight:500!important}

/* ---------- structure ---------- */
.jm-head{display:flex;align-items:flex-end;justify-content:space-between;gap:16px;
  padding-bottom:12px;margin-bottom:16px;border-bottom:1px solid var(--border)}
.jm-head .lbl{font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:var(--muted);font-weight:600}
.jm-head h1{font-size:22px;line-height:1.2;margin:4px 0 4px;font-weight:600;letter-spacing:-.02em}
.jm-head p{margin:0;color:var(--muted);font-size:13px;max-width:70ch}
.jm-head .meta{font-size:11px;color:var(--muted);white-space:nowrap;text-align:right;line-height:1.5}
.jm-label{font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:var(--muted);
  font-weight:600;margin:14px 0 6px}
.jm-section{font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:var(--muted);
  font-weight:600;margin:14px 0 6px}

/* metrics: flat cells, tabular numbers */
.jm-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));
  border:1px solid var(--border);border-radius:8px;overflow:hidden;background:var(--surface)}
.jm-stat{padding:10px 14px;border-right:1px solid var(--border)}
.jm-stat:last-child{border-right:0}
.jm-stat .k{font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:var(--muted);font-weight:600}
.jm-stat .v{font-size:22px;font-weight:600;margin-top:2px;font-variant-numeric:tabular-nums;
  letter-spacing:-.01em;line-height:1.2}
.jm-stat .n{font-size:11.5px;color:var(--muted);margin-top:1px}

/* ---------- depth: layered surfaces and pointer tilt, no colour change ---------- */
.jm-head{background:var(--surface);border:1px solid var(--border);border-radius:10px;
  padding:12px 14px;margin:0 -14px 16px;box-shadow:var(--elev_soft)}
.jm-stat{transition:transform .15s ease,background-color .15s ease}
.jm-stat:hover{transform:perspective(700px) rotateX(2.2deg) rotateY(-2.4deg) translateY(-1px);
  background:var(--surface2)}
.jm-tilt{perspective:1300px}
.jm-tilt table{transition:transform .15s ease;transform-origin:50% 0}
.jm-tilt:has(thead:hover) table{transform:rotateX(2.2deg)}
div[data-baseweb="popover"] > div,[data-testid="stPopoverBody"]{
  box-shadow:var(--elev)!important;border:1px solid var(--border)!important;border-radius:10px!important}
.jm-skel{height:9px;border-radius:3px;margin:7px 0;background-size:300% 100%;
  background-image:linear-gradient(90deg,var(--border) 25%,var(--surface2) 50%,var(--border) 75%);
  animation:jmShim 1.1s linear infinite}
.jm-skel.w60{width:62%}

/* ---------- type scale, hierarchy, table detail ---------- */
h1{font-size:26px;line-height:1.15;letter-spacing:-.025em;font-weight:650}
h2{font-size:19px;line-height:1.2;letter-spacing:-.018em}
h3{font-size:15.5px;line-height:1.25;letter-spacing:-.01em}
p,li{line-height:1.55}
.jm-head h1{font-size:25px;margin:6px 0 6px;font-weight:650}
.jm-head .lbl{font-size:10.5px;letter-spacing:.11em}
.jm-head p{font-size:13.5px;line-height:1.5;color:var(--muted)}
.jm-stats{grid-template-columns:1.55fr 1fr 1fr 1fr}
.jm-stat{background:var(--surface)}
.jm-stat:first-child{background:var(--surface2)}
.jm-stat .v{font-size:17px;letter-spacing:-.01em}
.jm-stat:first-child .v{font-size:29px;letter-spacing:-.03em;line-height:1.1}
.jm-stat .k{font-size:10.5px;letter-spacing:.11em}
.jm-stat .n{font-size:11px;line-height:1.4}
table.jm-list thead th{position:sticky;top:0;z-index:3;background:var(--surface2);
  font-size:10.5px;letter-spacing:.1em;border-bottom:1px solid var(--border2)}
table.jm-list tbody tr{transition:background-color .12s ease}
table.jm-list tbody tr:hover td{background:var(--surface2)}
table.jm-list tbody tr:hover td.role a{color:var(--accent)}
table.jm-list td,table.jm-list th{font-variant-numeric:tabular-nums}
a:focus-visible,button:focus-visible,[role="button"]:focus-visible,input:focus-visible,
textarea:focus-visible,select:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
button:disabled,[aria-disabled="true"]{opacity:.45;cursor:not-allowed}

/* ---------- motion: fast, staggered, never blocking ---------- */
@keyframes jmRowIn{from{opacity:0;transform:translateY(4px)}to{opacity:1;transform:none}}
@keyframes jmBarIn{from{transform:scaleX(0)}to{transform:scaleX(1)}}
@keyframes jmRise{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
@keyframes jmPop{from{opacity:0;transform:translateY(-6px) scale(.985)}to{opacity:1;transform:none}}
table.jm-list tbody tr{animation:jmRowIn .26s cubic-bezier(.2,.7,.3,1) both}
table.jm-list tbody tr:nth-child(1){animation-delay:.01s}
table.jm-list tbody tr:nth-child(2){animation-delay:.03s}
table.jm-list tbody tr:nth-child(3){animation-delay:.05s}
table.jm-list tbody tr:nth-child(4){animation-delay:.07s}
table.jm-list tbody tr:nth-child(5){animation-delay:.09s}
table.jm-list tbody tr:nth-child(6){animation-delay:.11s}
table.jm-list tbody tr:nth-child(7){animation-delay:.13s}
table.jm-list tbody tr:nth-child(8){animation-delay:.15s}
table.jm-list tbody tr:nth-child(n+9){animation-delay:.17s}
.jm-score span.bar i,.jm-score i,.jm-bar2>span{transform-origin:left center;
  animation:jmBarIn .5s cubic-bezier(.2,.7,.3,1) both}
.jm-stats,.jm-head{animation:jmRise .24s cubic-bezier(.2,.7,.3,1) both}
div[data-baseweb="popover"] > div,[data-testid="stPopoverBody"]{
  animation:jmPop .18s cubic-bezier(.2,.9,.3,1.05) both}
.jm-stat .v{animation:jmRise .3s cubic-bezier(.2,.7,.3,1) both}
@media (prefers-reduced-motion: reduce){
  *,*::before,*::after{animation:none!important;transition:none!important}
}
.jm-skel.w40{width:41%}

/* dense job list: one table, aligned columns, thin score bar */
table.jm-list{width:100%;border-collapse:collapse;font-size:13px;
  border:1px solid var(--border);border-radius:8px;overflow:hidden}
table.jm-list thead th{font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:var(--muted);
  font-weight:600;text-align:left;padding:7px 10px;background:var(--surface2);
  border-bottom:1px solid var(--border);white-space:nowrap}
table.jm-list td{padding:8px 10px;border-bottom:1px solid var(--border);vertical-align:middle;color:var(--text)}
table.jm-list tbody tr:last-child td{border-bottom:0}
table.jm-list tbody tr:hover td{background:var(--surface)}
table.jm-list td.role a{color:var(--text)!important;font-weight:500}
table.jm-list td.role a:hover{color:var(--accent)!important;text-decoration:none}
table.jm-list td.num,table.jm-list td.mono{font-variant-numeric:tabular-nums;
  font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px}
table.jm-list td.dim{color:var(--muted)}
.jm-score{display:flex;align-items:center;gap:8px;min-width:96px}
.jm-score b{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px;font-weight:600;
  font-variant-numeric:tabular-nums;min-width:34px}
.jm-score .bar{height:3px;border-radius:2px;background:var(--border);flex:1;min-width:34px}
.jm-score .bar>span{display:block;height:3px;border-radius:2px;background:var(--accent)}
.jm-score.good .bar>span{background:var(--good)}
.jm-score.warn .bar>span{background:var(--warn)}
.jm-score.bad .bar>span{background:var(--bad)}
.jm-score.good b{color:var(--good)}
.jm-score.warn b{color:var(--warn)}
.jm-score.bad b{color:var(--bad)}

/* chips: 1px border, no fill */
.jm-chipline{display:flex;flex-wrap:wrap;gap:4px}
.jm-chip{display:inline-flex;align-items:center;padding:1px 7px;border-radius:4px;font-size:11.5px;
  border:1px solid var(--border);background:transparent;color:var(--text);line-height:1.7}
.jm-chip.good{border-color:rgba(63,185,80,.5);color:var(--good)}
.jm-chip.bad{border-color:rgba(210,153,34,.5);color:var(--warn)}
.jm-chip.accent{border-color:rgba(76,141,255,.5);color:var(--accent)}

/* detail rows: label/value pairs and thin bars */
.jm-rows{border:1px solid var(--border);border-radius:8px;overflow:hidden}
.jm-row2{display:flex;justify-content:space-between;gap:16px;padding:7px 12px;
  border-bottom:1px solid var(--border);font-size:13px}
.jm-row2:last-child{border-bottom:0}
.jm-row2 .k{color:var(--muted);font-size:12px}
.jm-row2 .v{font-variant-numeric:tabular-nums;text-align:right}
.jm-bar2{height:3px;border-radius:2px;background:var(--border);margin-top:6px;overflow:hidden}
.jm-bar2>span{display:block;height:3px;background:var(--accent)}
.jm-comp{padding:7px 0;border-bottom:1px solid var(--border)}
.jm-comp:last-child{border-bottom:0}
.jm-comp-head{display:flex;justify-content:space-between;font-size:12.5px;color:var(--muted)}
.jm-comp-head b{color:var(--text);font-variant-numeric:tabular-nums;font-weight:600}
.jm-note{font-size:11.5px;color:var(--muted);margin-top:3px}
table.jm-table{width:100%;border-collapse:collapse;font-size:13px;
  border:1px solid var(--border);border-radius:8px;overflow:hidden}
table.jm-table th{text-align:left;padding:7px 10px;font-size:11px;letter-spacing:.08em;
  text-transform:uppercase;color:var(--muted);background:var(--surface2);font-weight:600;
  border-bottom:1px solid var(--border)}
table.jm-table td{padding:8px 10px;border-top:1px solid var(--border);color:var(--text)}
table.jm-table tr:hover td{background:var(--surface)}
table.jm-table td.num{font-variant-numeric:tabular-nums}
[data-baseweb="tag"]{background:transparent!important;border:1px solid var(--border)!important;
  color:var(--text)!important;border-radius:4px!important;font-size:11.5px!important}
[data-baseweb="tag"] span,[data-baseweb="tag"] svg{color:var(--text)!important;fill:var(--muted)!important}
div[data-baseweb="tag"],div[data-baseweb="tag"] div,div[data-baseweb="tag"] span{
  background-color:transparent!important;background-image:none!important}
div[data-baseweb="tag"]{border:1px solid var(--border)!important}
[data-testid="stMultiSelectTagsContainer"] > *{
  background:transparent!important;background-color:transparent!important;
  border:1px solid var(--border)!important;border-radius:4px!important;
  color:var(--text)!important;font-size:11.5px!important}
[data-testid="stMultiSelectTagsContainer"] > * *{
  background:transparent!important;background-color:transparent!important;color:var(--text)!important}
.jm-empty{border:1px dashed var(--border);border-radius:8px;padding:20px;color:var(--muted);
  text-align:center;font-size:13px;background:var(--surface)}
.jm-footer{text-align:center;color:var(--muted);font-size:11.5px;margin-top:28px;
  padding-top:12px;border-top:1px solid var(--border)}
.jm-brand{font-weight:600;font-size:13px;letter-spacing:-.01em}
.jm-credit{font-size:11px;color:var(--muted);line-height:1.4;margin-top:1px}
.jm-eyebrow{font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:var(--muted);font-weight:600}
.jm-user{display:flex;align-items:center;gap:8px;padding:6px 0 8px;border-bottom:1px solid var(--border);
  margin-bottom:8px}
.jm-user .av{width:22px;height:22px;border-radius:4px;display:grid;place-items:center;
  font-weight:600;font-size:10.5px;background:var(--surface2);border:1px solid var(--border);color:var(--text)}
.jm-user .nm{font-weight:500;font-size:12.5px;line-height:1.25}
.jm-user .em{font-size:11px;color:var(--muted);line-height:1.25}
.jm-authcard{border:1px solid var(--border);border-radius:8px;padding:20px 22px;background:var(--surface)}
.jm-authcard h1{font-size:20px;font-weight:600;margin:10px 0 4px;letter-spacing:-.02em}
.jm-authcard p{margin:0;color:var(--muted);font-size:13px;max-width:52ch}
.jm-mark{width:28px;height:28px;border-radius:6px;display:grid;place-items:center;color:var(--text);
  font-weight:600;font-size:12px;background:var(--surface2);border:1px solid var(--border)}
.jm-authnote{font-size:11.5px;color:var(--muted);margin-top:8px;line-height:1.5}
.jm-notif{display:flex;gap:8px;align-items:flex-start;padding:8px 0;border-bottom:1px solid var(--border);
  font-size:12.5px}
.jm-notif:last-child{border-bottom:0}
.jm-notif .t{color:var(--muted);font-size:11px;margin-top:1px}
.jm-notif .ic{width:16px;height:16px;display:grid;place-items:center;flex:0 0 16px;font-size:11px;
  color:var(--warn);font-weight:600}
.jm-notif .ic.info{color:var(--accent)}
[data-testid="stChatMessage"]{background:var(--surface);border:1px solid var(--border);
  border-radius:8px;padding:10px 12px;margin-bottom:6px}
[data-testid="stChatMessage"] p{font-size:13px}
[data-testid="stExpander"]{border:1px solid var(--border)!important;border-radius:8px!important;
  background:var(--surface)!important;overflow:hidden}
[data-testid="stExpander"] summary{font-weight:500;font-size:13px}
[data-testid="stExpander"] details > div{animation:pageIn .12s ease both}
div[data-testid="stAlert"],div[data-testid="stAlertContainer"]{border-radius:8px!important;
  border:1px solid var(--border)!important;background:var(--surface)!important}
div[data-testid="stAlert"] p,div[data-testid="stAlertContainer"] p{color:var(--text)!important;font-size:12.5px}
.stProgress > div > div > div{background:var(--accent)!important}
[data-testid="stPopover"]{margin-top:2px;position:relative;z-index:1000002}
[data-testid="stPopover"] button{background:var(--surface2)!important;border:1px solid var(--border)!important;
  border-radius:6px!important;color:var(--text)!important;box-shadow:none!important;
  font-weight:500!important;padding:.26rem .6rem!important;min-height:0!important}
[data-testid="stPopover"] button:hover{border-color:var(--border2)!important}
[data-testid="stPopover"] button p{font-size:12px!important;font-weight:500!important}
.jm-topline{display:flex;align-items:center;gap:6px;font-size:11.5px;color:var(--muted);padding-top:6px}
.jm-dot{width:6px;height:6px;border-radius:50%;background:var(--good);flex:0 0 6px}
.jm-dot.guest{background:var(--warn)}
/* ---------- posting header block (flat, 1px border) ---------- */
.jm-card{border:1px solid var(--border);border-radius:8px;padding:14px 16px;background:var(--surface)}
.jm-job{display:flex;gap:16px;align-items:center}
.jm-job-main{flex:1;min-width:0}
.jm-title{font-size:15px;font-weight:600;margin:0;letter-spacing:-.01em}
.jm-sub{color:var(--muted);font-size:12px;margin-top:2px}
.jm-sub b{color:var(--text);font-weight:500}
.jm-row{display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-top:8px}
.jm-pill{display:inline-flex;align-items:center;gap:4px;padding:1px 7px;border-radius:4px;font-size:11.5px;
  border:1px solid var(--border);background:transparent;color:var(--text);line-height:1.7}
.jm-pill.accent{border-color:rgba(76,141,255,.5);color:var(--accent)}
.jm-pill.good{border-color:rgba(63,185,80,.5);color:var(--good)}
.jm-pill.bad{border-color:rgba(210,153,34,.5);color:var(--warn)}
.jm-pill.warn{border-color:rgba(210,153,34,.5);color:var(--warn)}
.jm-job .jm-score{flex:0 0 120px;min-width:120px}
.jm-bar{display:none}

"""


def inject_css(mode: str = "dark") -> None:
    import streamlit as st

    st.markdown(f"<style>{_root(mode)}{CSS}</style>", unsafe_allow_html=True)


# --------------------------------------------------------------------------
# pieces
# --------------------------------------------------------------------------
def esc(value) -> str:
    return html.escape(str(value if value is not None else ""))


def page_head(title: str, subtitle: str, credit: str = "", label: str = "JobMatch AI") -> None:
    import streamlit as st

    st.markdown(
        f'<div class="jm-head"><div><div class="lbl">{esc(label)}</div>'
        f"<h1>{esc(title)}</h1><p>{esc(subtitle)}</p></div>"
        f'<div class="meta">{esc(credit)}</div></div>',
        unsafe_allow_html=True,
    )


# kept for compatibility with older call sites
def hero(title: str, subtitle: str, credit: str = "") -> None:
    page_head(title, subtitle, credit)


def footer(credit: str) -> None:
    import streamlit as st

    st.markdown(f'<div class="jm-footer">{esc(credit)}</div>', unsafe_allow_html=True)


def empty(text: str) -> None:
    import streamlit as st

    st.markdown(f'<div class="jm-empty">{esc(text)}</div>', unsafe_allow_html=True)


def eyebrow(text: str) -> str:
    return f'<div class="jm-eyebrow">{esc(text)}</div>'


def band(score: float) -> str:
    if score >= 78:
        return "good"
    if score >= 60:
        return ""
    if score >= 45:
        return "warn"
    return "bad"


def score_colour(score: float) -> str:
    return band(score) or "accent"


def score_cell(score: float) -> str:
    cls = band(score)
    width = max(3, min(100, int(round(score))))
    return (f'<div class="jm-score {cls}"><b>{score:.0f}</b>'
            f'<div class="bar"><span style="width:{width}%"></span></div></div>')


def pills(items: list[str], kind: str = "") -> str:
    cls = f" {kind}" if kind else ""
    return "".join(f'<span class="jm-chip{cls}">{esc(i)}</span>' for i in items)


def chip_line(items: list[str], kind: str = "") -> str:
    return f'<div class="jm-chipline">{pills(items, kind)}</div>'


def ring(score: float, cap: str = "match") -> str:
    return score_cell(score)


def stat_card(label: str, value: str, note: str = "") -> str:
    return (f'<div class="jm-stat"><div class="k">{esc(label)}</div>'
            f'<div class="v">{esc(value)}</div><div class="n">{esc(note)}</div></div>')


def stats_row(cards: list[str]) -> str:
    return f'<div class="jm-stats">{"".join(cards)}</div>'


def _deadline_cell(job: dict) -> str:
    days = job.get("days_left")
    if not isinstance(days, int):
        return f'<td class="dim">{esc(job.get("deadline", ""))}</td>'
    cls = ' style="color:var(--bad)"' if days < 0 else (' style="color:var(--warn)"' if days <= 7 else "")
    text = f"{days} d" if days >= 0 else "closed"
    return f'<td class="num"{cls}>{text}</td>'


def job_table(jobs: list[dict], href, headers: list[str], missing_label: str = "") -> str:
    """One dense table of postings. `href(job)` builds the row link."""
    head = "".join(f"<th>{esc(h)}</th>" for h in headers)
    rows = []
    for job in jobs:
        days = job.get("days_left")
        type_txt = job.get("type", "")
        rows.append(
            "<tr>"
            f'<td class="role"><a href="{esc(href(job))}">{esc(job["title"])}</a></td>'
            f'<td class="dim">{esc(job["company"])}</td>'
            f'<td class="dim">{esc(job["city"])}</td>'
            f'<td class="dim">{esc(type_txt)}</td>'
            f'<td class="num">{esc(job.get("pay_text", ""))}</td>'
            f"<td>{score_cell(job['match']['score'])}</td>"
            f"{_deadline_cell(job)}"
            "</tr>"
        )
    return (f'<div class="jm-tilt"><table class="jm-list"><thead><tr>{head}</tr></thead>'
            f'<tbody>{"".join(rows)}</tbody></table></div>')


def job_card(job: dict, *, show_missing: bool = True, distance: str = "") -> str:
    """Single posting summary, used where a card is clearer than a row."""
    m = job["match"]
    bits = [
        f'<div class="jm-rows"><div class="jm-row2"><span class="k">{esc(job["company"])}</span>'
        f'<span class="v">{esc(job["location"])}</span></div>',
        f'<div class="jm-row2"><span class="k">{esc(job.get("type", ""))}</span>'
        f'<span class="v">{esc(job.get("pay_text", ""))}</span></div>',
        f'<div class="jm-row2"><span class="k">{esc(job.get("deadline", ""))}</span>'
        f'<span class="v">{esc(str(job.get("days_left", "")))} d</span></div>',
    ]
    if m["matched_skills"]:
        bits.append('<div class="jm-row2"><span class="k">have</span>'
                    f'<span class="v">{chip_line(m["matched_skills"][:6], "good")}</span></div>')
    if show_missing and m["missing_required"]:
        bits.append('<div class="jm-row2"><span class="k">gap</span>'
                    f'<span class="v">{chip_line(m["missing_required"][:4], "bad")}</span></div>')
    bits.append("</div>")
    return "".join(bits)


def breakdown_html(parts: dict) -> str:
    labels = {"skills": "Skills overlap", "education": "Education fit", "location": "Location fit",
              "salary": "Salary fit", "experience": "Experience fit"}
    out = []
    for key, part in parts.items():
        cls = band(part["score"])
        colour = {"good": "var(--good)", "warn": "var(--warn)", "bad": "var(--bad)"}.get(cls, "var(--accent)")
        out.append(
            f'<div class="jm-comp"><div class="jm-comp-head"><span>{labels.get(key, key)}'
            f' <span style="opacity:.7">· {part["weight"]}%</span></span>'
            f'<span><b>{part["score"]:.0f}</b>/100</span></div>'
            f'<div class="jm-bar2"><span style="width:{max(2, min(100, part["score"])):.0f}%;'
            f'background:{colour}"></span></div>'
            f'<div class="jm-note">{esc(part["note"])}</div></div>'
        )
    return "".join(out)


def table_html(headers: list[str], rows: list[list], numeric: tuple[int, ...] = ()) -> str:
    head = "".join(f"<th>{esc(h)}</th>" for h in headers)
    body = []
    for row in rows:
        cells = []
        for i, cell in enumerate(row):
            cls = ' class="num"' if i in numeric else ""
            cells.append(f"<td{cls}>{esc(cell)}</td>")
        body.append("<tr>" + "".join(cells) + "</tr>")
    return f'<table class="jm-table"><thead><tr>{head}</tr></thead><tbody>{"".join(body)}</tbody></table>'


def chat_bubble(text: str, role: str) -> str:
    return text
