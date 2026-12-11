"""Global CSS for the Streamlit app. All colours come from theme.tokens(); nothing is hard-coded here.

Streamlit renders its own widgets, so selectors target its stable data-testid / BaseWeb attributes and the
`st-key-<key>` class that keyed containers receive. Approve / Modify / Reject buttons get their style from
the container key they sit in (see components.approval_bar).

Glass: cards are translucent surfaces with a backdrop blur over a fixed backdrop of three soft, blurred
palette-colour shapes (CREAM, NAVY_TINT, ORANGE_TINT). Solid shapes blurred by the browser, no gradients.
"""
from __future__ import annotations

import streamlit as st

from src.ui.theme import FONT_STACK, MONO_STACK, tokens

GLASS = "backdrop-filter: blur(18px) saturate(140%); -webkit-backdrop-filter: blur(18px) saturate(140%);"


def css(dark: bool = False) -> str:
    t = tokens(dark)
    return f"""
@import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500&display=swap');
:root {{
  --oc-bg:{t['bg']}; --oc-surface:{t['surface']}; --oc-surface-alt:{t['surface_alt']}; --oc-warm:{t['panel_warm']};
  --oc-glass:{t['glass']}; --oc-glass-strong:{t['glass_strong']}; --oc-glass-border:{t['glass_border']};
  --oc-glass-hi:{t['glass_highlight']}; --oc-glass-shadow:{t['glass_shadow']};
  --oc-border:{t['border']}; --oc-input-border:{t['input_border']};
  --oc-text:{t['text']}; --oc-text-2:{t['text_2']}; --oc-text-muted:{t['text_muted']};
  --oc-ink:{t['ink']}; --oc-ink-hover:{t['ink_hover']}; --oc-ink-pressed:{t['ink_pressed']}; --oc-on-ink:{t['on_ink']};
  --oc-accent:{t['accent']}; --oc-accent-hover:{t['accent_hover']}; --oc-accent-text:{t['accent_text']}; --oc-accent-tint:{t['accent_tint']};
  --oc-ai:{t['ai']}; --oc-ai-tint:{t['ai_tint']}; --oc-ai-line:{t['ai_line']}; --oc-ai-text:{t['ai_text']}; --oc-on-ai:{t['on_ai']}; --oc-ai-glass:{t['ai_glass']};
  --oc-critical:{t['critical']}; --oc-critical-tint:{t['critical_tint']}; --oc-critical-text:{t['critical_text']}; --oc-critical-body:{t['critical_body']};
  --oc-warning:{t['warning']}; --oc-warning-tint:{t['warning_tint']}; --oc-warning-text:{t['warning_text']}; --oc-warning-accent:{t['warning_accent']};
  --oc-success:{t['success']}; --oc-success-tint:{t['success_tint']}; --oc-success-text:{t['success_text']}; --oc-success-accent:{t['success_accent']};
  --oc-info:{t['info']}; --oc-info-tint:{t['info_tint']}; --oc-info-text:{t['info_text']};
  --oc-side:{t['sidebar']}; --oc-side-glass:{t['sidebar_glass']}; --oc-side-hover:{t['sidebar_hover']}; --oc-side-border:{t['sidebar_border']};
  --oc-side-text:{t['sidebar_text']}; --oc-side-text-2:{t['sidebar_text_2']}; --oc-side-accent:{t['sidebar_accent']};
  --oc-featured:{t['featured']}; --oc-featured-value:{t['featured_value']}; --oc-featured-label:{t['featured_label']};
  --oc-blob-1:{t['blob_1']}; --oc-blob-2:{t['blob_2']}; --oc-blob-3:{t['blob_3']};
  --oc-shadow:0 1px 2px var(--oc-glass-shadow), inset 0 1px 0 var(--oc-glass-hi); --oc-white:{t['white']};
  --oc-font:{FONT_STACK}; --oc-mono:{MONO_STACK};
  --primary-color:{t['accent']};
}}

/* ---------- base + glass backdrop ---------- */
html, body, .stApp, [data-testid="stAppViewContainer"] {{ background: var(--oc-bg) !important; color: var(--oc-text); font-family: var(--oc-font); }}
[data-testid="stMain"] {{ background: transparent !important; position: relative; z-index: 1; }}
[data-testid="stAppViewContainer"]::before, [data-testid="stAppViewContainer"]::after, .stApp::after {{
  content: ""; position: fixed; z-index: 0; pointer-events: none; border-radius: 50%; filter: blur(90px); opacity: .9; }}
[data-testid="stAppViewContainer"]::before {{ width: 46vw; height: 46vw; top: -12vw; right: -8vw; background: var(--oc-blob-1); }}
[data-testid="stAppViewContainer"]::after {{ width: 40vw; height: 40vw; bottom: -14vw; left: 14vw; background: var(--oc-blob-2); }}
.stApp::after {{ width: 26vw; height: 26vw; top: 38vh; right: 22vw; background: var(--oc-blob-3); opacity: .7; }}
.stApp *:not(code):not(pre):not([class*="material"]):not([data-testid="stIconMaterial"]) {{ font-family: var(--oc-font); }}
[data-testid="stHeader"] {{ background: transparent !important; }}
.block-container, [data-testid="stMainBlockContainer"] {{ max-width: 1400px; padding-top: 2.2rem; padding-bottom: 3rem; }}
.stApp p, .stApp li, .stApp label, .stApp span {{ color: inherit; }}
.stMarkdown, .stMarkdown p, [data-testid="stMarkdownContainer"] {{ color: var(--oc-text); font-size: 14px; }}
[data-testid="stMain"] [data-testid="stWidgetLabel"] p {{ color: var(--oc-text) !important; }}
h1, h2, h3, h4 {{ color: var(--oc-text) !important; font-family: var(--oc-font) !important; letter-spacing: -0.01em; }}
h1 {{ font-size: 28px !important; font-weight: 700 !important; }}
h2 {{ font-size: 20px !important; font-weight: 600 !important; }}
h3, h4 {{ font-size: 16px !important; font-weight: 600 !important; }}
h5 {{ font-size: 14px !important; font-weight: 600 !important; }}
[data-testid="stCaptionContainer"], [data-testid="stCaptionContainer"] p, .stCaption {{ color: var(--oc-text-2) !important; font-size: 12px !important; line-height: 1.5; }}
.stApp a, .stApp a:visited {{ color: var(--oc-accent-text) !important; text-decoration: none; font-weight: 600; }}
.stApp a:hover {{ text-decoration: underline; }}
*:focus-visible {{ outline: 2px solid var(--oc-accent) !important; outline-offset: 2px !important; box-shadow: none !important; }}
::selection {{ background: var(--oc-accent-tint); color: var(--oc-text); }}
code, .oc-mono {{ white-space: nowrap; font-family: var(--oc-mono) !important; font-size: 12px; color: var(--oc-text);
  background: var(--oc-surface-alt) !important; border-radius: 4px; padding: 1px 5px; }}
hr {{ border-color: var(--oc-border) !important; }}

/* ---------- sidebar (ink glass) ---------- */
[data-testid="stSidebar"] {{ background: var(--oc-side-glass) !important; {GLASS} border-right: 1px solid var(--oc-side-border); }}
[data-testid="stSidebar"] > div {{ background: transparent !important; }}
[data-testid="stSidebar"] * {{ color: var(--oc-side-text-2); }}
[data-testid="stSidebar"] h1, [data-testid="stSidebar"] h2, [data-testid="stSidebar"] h3,
[data-testid="stSidebar"] strong, [data-testid="stSidebar"] label p {{ color: var(--oc-side-text) !important; }}
[data-testid="stSidebar"] [data-baseweb="select"] > div, [data-testid="stSidebar"] input, [data-testid="stSidebar"] textarea,
[data-testid="stSidebar"] [data-baseweb="input"], [data-testid="stSidebar"] [data-baseweb="base-input"],
[data-testid="stSidebar"] [data-testid="stNumberInputContainer"], [data-testid="stSidebar"] [data-testid="stNumberInputContainer"] > div {{
  background: var(--oc-side-hover) !important; color: var(--oc-side-text) !important; border-color: var(--oc-side-border) !important;
}}
[data-testid="stSidebar"] [data-testid="stNumberInputStepDown"], [data-testid="stSidebar"] [data-testid="stNumberInputStepUp"] {{ color: var(--oc-side-text-2) !important; }}
[data-testid="stSidebar"] [data-baseweb="select"] svg {{ fill: var(--oc-side-text-2) !important; }}
[data-testid="stSidebar"] [data-testid="stExpander"] details {{ background: transparent; border-color: var(--oc-side-border) !important; }}
[data-testid="stSidebar"] [data-testid="stExpander"] summary:hover {{ color: var(--oc-side-text) !important; }}
[data-testid="stSidebar"] hr {{ border-color: var(--oc-side-border) !important; }}
[data-testid="stSidebar"] .stButton > button {{ background: var(--oc-white) !important; border: 1px solid var(--oc-white) !important; }}
[data-testid="stSidebar"] .stButton > button:hover {{ background: var(--oc-accent) !important; border-color: var(--oc-accent) !important; }}
[data-testid="stSidebar"] .stButton > button p {{ color: {t['text'] if not dark else t['on_ink']} !important; font-weight: 600; }}
[data-testid="stSidebar"] .stButton > button:hover p {{ color: var(--oc-white) !important; }}
[data-testid="stSidebarNav"] a[aria-current="page"] span {{ color: var(--oc-side-accent) !important; }}
.oc-wordmark {{ font-size: 20px; font-weight: 700; letter-spacing: -0.01em; color: var(--oc-side-text) !important; }}
.oc-wordmark .ai {{ color: var(--oc-side-accent) !important; }}
.oc-side-note {{ font-size: 12px; color: var(--oc-side-text-2) !important; }}

/* ---------- buttons (human action = ink) ---------- */
.stButton > button, .stDownloadButton > button, .stFormSubmitButton > button {{
  background: var(--oc-ink) !important; color: var(--oc-on-ink) !important; border: 1px solid var(--oc-ink) !important;
  border-radius: 10px !important; font-weight: 600 !important; min-height: 38px; box-shadow: none !important; transition: background .15s;
}}
.stButton > button p, .stDownloadButton > button p, .stFormSubmitButton > button p {{ color: var(--oc-on-ink) !important; font-weight: 600; white-space: nowrap; font-size: 13px; }}
.stButton > button, .stFormSubmitButton > button {{ padding-left: 10px !important; padding-right: 10px !important; }}
.stButton > button:hover, .stDownloadButton > button:hover, .stFormSubmitButton > button:hover {{ background: var(--oc-ink-hover) !important; border-color: var(--oc-ink-hover) !important; }}
.stButton > button:active {{ background: var(--oc-ink-pressed) !important; }}
.stButton > button:disabled, .stFormSubmitButton > button:disabled {{ opacity: .4; cursor: not-allowed; }}
[class*="st-key-btn-modify"] .stButton > button {{ background: var(--oc-glass-strong) !important; border: 1px solid var(--oc-ink) !important; }}
[class*="st-key-btn-modify"] .stButton > button p {{ color: var(--oc-text) !important; }}
[class*="st-key-btn-modify"] .stButton > button:hover {{ background: var(--oc-surface-alt) !important; }}
[class*="st-key-btn-reject"] .stButton > button, [class*="st-key-btn-reject"] .stFormSubmitButton > button {{
  background: var(--oc-glass-strong) !important; border: 1px solid var(--oc-accent) !important; }}
[class*="st-key-btn-reject"] .stButton > button p, [class*="st-key-btn-reject"] .stFormSubmitButton > button p {{ color: var(--oc-accent-text) !important; }}
[class*="st-key-btn-reject"] .stButton > button:hover {{ background: var(--oc-accent-tint) !important; }}

/* ---------- inputs ---------- */
[data-baseweb="select"] > div, [data-baseweb="input"], [data-baseweb="base-input"], [data-baseweb="textarea"],
.stNumberInput input, .stTextInput input, .stTextArea textarea,
[data-testid="stNumberInputContainer"], [data-testid="stNumberInputContainer"] > div {{
  background: var(--oc-glass-strong) !important; color: var(--oc-text) !important; border-color: var(--oc-input-border) !important; border-radius: 10px !important;
}}
[data-baseweb="select"] > div:focus-within, [data-baseweb="input"]:focus-within, [data-baseweb="textarea"]:focus-within {{
  border-color: var(--oc-accent) !important; box-shadow: 0 0 0 1px var(--oc-accent) !important; }}
[data-baseweb="select"] > div > div {{ background: transparent !important; }}
[data-testid="stTextInputRootElement"], .react-aria-ComboBox > div {{
  background: var(--oc-glass-strong) !important; border-color: var(--oc-input-border) !important; border-radius: 10px !important; }}
[data-testid="stSidebar"] [data-testid="stTextInputRootElement"], [data-testid="stSidebar"] .react-aria-ComboBox > div,
[data-testid="stSidebar"] .stTextInput input, [data-testid="stSidebar"] .stNumberInput input,
[data-testid="stSidebar"] [data-baseweb="input"], [data-testid="stSidebar"] [data-baseweb="base-input"],
[data-testid="stSidebar"] [data-baseweb="select"] > div, [data-testid="stSidebar"] [data-testid="stNumberInputContainer"],
[data-testid="stSidebar"] [data-testid="stNumberInputContainer"] > div {{
  background: var(--oc-side-hover) !important; color: var(--oc-side-text) !important; border-color: var(--oc-side-border) !important; }}
[data-testid="stSidebar"] [data-baseweb="select"] > div > div {{ background: transparent !important; }}
input::placeholder, textarea::placeholder {{ color: var(--oc-text-muted) !important; }}
[data-baseweb="popover"] ul, [data-baseweb="menu"] {{ background: var(--oc-surface) !important; }}
[data-baseweb="menu"] li {{ color: var(--oc-text) !important; }}
[data-baseweb="menu"] li[aria-selected="true"], [data-baseweb="menu"] li:hover {{ background: var(--oc-accent-tint) !important; }}
[data-testid="stNumberInputStepDown"], [data-testid="stNumberInputStepUp"] {{ color: var(--oc-text) !important; }}
[data-testid="stNumberInputStepDown"]:hover, [data-testid="stNumberInputStepUp"]:hover {{ background: var(--oc-accent) !important; color: var(--oc-white) !important; }}
[data-baseweb="slider"] [role="slider"] {{ background: var(--oc-accent) !important; box-shadow: none !important; border-color: var(--oc-accent) !important; }}
[data-baseweb="slider"] > div > div > div:first-child {{ background: var(--oc-accent) !important; }}
[data-testid="stSliderThumbValue"], [data-testid="stSliderTickBarMin"], [data-testid="stSliderTickBarMax"] {{ color: var(--oc-text-2) !important; }}
[data-testid="stSidebar"] [data-testid="stSliderThumbValue"] {{ color: var(--oc-side-accent) !important; }}
[data-baseweb="checkbox"] [role="checkbox"], [data-baseweb="radio"] div:first-child {{ border-color: var(--oc-input-border) !important; }}
/* toggle (React Aria): label > span(input) + div(track) > div(knob). Grey off, orange on; the label text is the second signal. */
[data-testid="stCheckbox"] label:has(input[role="switch"]) > div:not([data-testid]) {{ background: var(--oc-input-border) !important; border-color: transparent !important; }}
[data-testid="stCheckbox"] label:has(input[role="switch"]:checked) > div:not([data-testid]) {{ background: var(--oc-accent) !important; }}
[data-testid="stCheckbox"] label:has(input[role="switch"]) > div:not([data-testid]) > div {{ background: var(--oc-white) !important; box-shadow: none !important; }}
[data-testid="stSidebar"] [data-testid="stCheckbox"] label:has(input[role="switch"]) > div:not([data-testid]) {{ background: var(--oc-side-border) !important; }}
[data-testid="stSidebar"] [data-testid="stCheckbox"] label:has(input[role="switch"]:checked) > div:not([data-testid]) {{ background: var(--oc-side-accent) !important; }}
.stCheckbox [aria-checked="true"], .stRadio [aria-checked="true"] {{ accent-color: var(--oc-accent); }}

/* ---------- tabs (glass rail, orange underline) ---------- */
[data-testid="stTabs"] [role="tablist"], .stTabs [data-baseweb="tab-list"] {{ gap: 4px; border-bottom: 1px solid var(--oc-border);
  background: var(--oc-glass); {GLASS} border-radius: 12px 12px 0 0; padding: 0 6px; }}
[data-testid="stTab"], .stTabs [data-baseweb="tab"] {{ background: transparent !important; padding: 10px 14px; }}
[data-testid="stTab"] p, .stTabs [data-baseweb="tab"] p {{ color: var(--oc-text-2) !important; font-weight: 500; font-size: 14px; }}
[data-testid="stTab"]:hover p {{ color: var(--oc-text) !important; }}
[data-testid="stTab"][aria-selected="true"] p, .stTabs [data-baseweb="tab"][aria-selected="true"] p {{ color: var(--oc-text) !important; font-weight: 600; }}
[data-testid="stTab"][aria-selected="true"] {{ box-shadow: inset 0 -2px 0 var(--oc-accent); }}
[data-testid="stTabs"] [data-testid="stTabHighlight"], .stTabs [data-baseweb="tab-highlight"] {{ background: var(--oc-accent) !important; }}

/* ---------- glass surfaces: tables, metrics, charts, expanders, cards ---------- */
.oc-table {{ width: 100%; border-collapse: collapse; font-size: 13px; font-variant-numeric: tabular-nums; }}
.oc-table th {{ background: var(--oc-surface-alt); color: var(--oc-text); font-weight: 600; text-align: left; padding: 9px 12px; border-bottom: 1px solid var(--oc-border); }}
.oc-table td {{ padding: 9px 12px; border-bottom: 1px solid var(--oc-border); color: var(--oc-text); vertical-align: top; }}
.oc-table tr:nth-child(even) td {{ background: var(--oc-surface-alt); }}
.oc-table td.r, .oc-table th.r {{ text-align: right; }}
.oc-table td.best {{ color: var(--oc-success); font-weight: 700; }}
.oc-table-wrap, [data-testid="stMetric"], [data-testid="stPlotlyChart"], [data-testid="stExpander"] details, [data-testid="stForm"],
[class*="st-key-oc-card"], .oc-kpi, .oc-card, .oc-steps, .oc-empty {{
  background: var(--oc-glass) !important; {GLASS} border: 1px solid var(--oc-glass-border) !important; border-radius: 16px !important;
  box-shadow: var(--oc-shadow);
}}
.oc-table-wrap {{ overflow-x: auto; }}
[data-testid="stDataFrame"], [data-testid="stTable"] {{ border: 1px solid var(--oc-border); border-radius: 12px; }}
[data-testid="stMetric"] {{ padding: 14px 16px; }}
[data-testid="stMetricValue"] {{ color: var(--oc-text) !important; font-variant-numeric: tabular-nums; }}
[data-testid="stMetricLabel"] p {{ color: var(--oc-text-2) !important; }}
[data-testid="stMetricDelta"]:has(svg[data-testid="stMetricDeltaIcon-Up"]), [data-testid="stMetricDelta"]:has(svg[data-testid="stMetricDeltaIcon-Up"]) * {{ color: var(--oc-success) !important; }}
[data-testid="stMetricDelta"]:has(svg[data-testid="stMetricDeltaIcon-Down"]), [data-testid="stMetricDelta"]:has(svg[data-testid="stMetricDeltaIcon-Down"]) * {{ color: var(--oc-accent-text) !important; }}
.stProgress > div > div > div > div, [data-testid="stProgress"] [role="progressbar"] > div > div {{ background: var(--oc-accent) !important; }}
[data-testid="stSpinner"] i, .stSpinner > div {{ border-top-color: var(--oc-accent) !important; }}
[data-testid="stAlert"], [data-testid="stAlertContainer"] {{ border-radius: 14px !important; border: 1px solid transparent; }}
[data-testid="stAlertContentError"], [data-testid="stAlertContentError"] p {{ color: var(--oc-critical-body) !important; }}
[data-testid="stAlertContentWarning"], [data-testid="stAlertContentWarning"] p {{ color: var(--oc-warning-text) !important; }}
[data-testid="stAlertContentSuccess"], [data-testid="stAlertContentSuccess"] p {{ color: var(--oc-success-text) !important; }}
[data-testid="stAlertContentInfo"], [data-testid="stAlertContentInfo"] p {{ color: var(--oc-info-text) !important; }}
[data-testid="stAlertContainer"]:has([data-testid="stAlertContentError"]) {{ background: var(--oc-critical-tint) !important; border-left: 4px solid var(--oc-critical) !important; }}
[data-testid="stAlertContainer"]:has([data-testid="stAlertContentWarning"]) {{ background: var(--oc-warning-tint) !important; border-left: 4px solid var(--oc-warning-accent) !important; }}
[data-testid="stAlertContainer"]:has([data-testid="stAlertContentSuccess"]) {{ background: var(--oc-success-tint) !important; border-left: 4px solid var(--oc-success-accent) !important; }}
[data-testid="stAlertContainer"]:has([data-testid="stAlertContentInfo"]) {{ background: var(--oc-info-tint) !important; border-left: 4px solid var(--oc-info) !important; }}
[data-testid="stAlertContainer"] svg {{ display: none; }}
[data-testid="stExpander"] summary p {{ color: var(--oc-text) !important; font-weight: 600; }}
[data-testid="stVerticalBlockBorderWrapper"]:has(> div > [data-testid="stVerticalBlock"]) {{ border-color: var(--oc-border) !important; }}
[class*="st-key-oc-card"] {{ padding: 20px; }}
[class*="st-key-oc-ai-card"] {{ background: var(--oc-ai-glass) !important; border: 1px solid var(--oc-ai-line) !important; border-radius: 16px; padding: 20px; {GLASS} }}
[data-testid="stPlotlyChart"] {{ padding: 8px; }}

/* ---------- components ---------- */
.oc-badge {{ display: inline-flex; align-items: center; gap: 5px; height: 22px; padding: 0 9px; border-radius: 999px;
  font-size: 12px; font-weight: 600; white-space: nowrap; line-height: 1; border: 1px solid transparent; }}
.oc-badge.ai {{ background: var(--oc-ai); color: var(--oc-on-ai); border-color: var(--oc-ai); letter-spacing: .02em; }}
.oc-badge.critical {{ background: var(--oc-glass-strong); color: var(--oc-critical-text); border-color: var(--oc-critical-text); }}
.oc-badge.warning {{ background: var(--oc-warning-tint); color: var(--oc-warning-text); border-color: var(--oc-warning-accent); }}
.oc-badge.success {{ background: var(--oc-success-tint); color: var(--oc-success-text); border-color: var(--oc-success-accent); }}
.oc-badge.info {{ background: var(--oc-info-tint); color: var(--oc-info-text); border-color: var(--oc-info); }}
.oc-badge.accent {{ background: var(--oc-glass-strong); color: var(--oc-accent-text); border-color: var(--oc-accent); }}
.oc-badge.neutral {{ background: var(--oc-surface-alt); color: var(--oc-text); border-color: var(--oc-border); }}
.oc-badge .dot {{ width: 7px; height: 7px; border-radius: 50%; background: currentColor; }}
.oc-badge.warning .dot {{ background: var(--oc-warning-accent); }} .oc-badge.success .dot {{ background: var(--oc-success-accent); }}
.oc-conf {{ display: flex; align-items: center; gap: 10px; font-size: 12px; color: var(--oc-text-2); }}
.oc-conf .track {{ flex: 1; height: 6px; border-radius: 3px; background: var(--oc-border); overflow: hidden; min-width: 60px; }}
.oc-conf .fill {{ height: 100%; background: var(--oc-ai); border-radius: 3px; }}
.oc-conf.low .fill {{ background: var(--oc-warning-accent); }}
.oc-conf strong {{ color: var(--oc-text); font-variant-numeric: tabular-nums; white-space: nowrap; }}
.oc-kpi {{ padding: 16px; height: 100%; display: flex; flex-direction: column; gap: 6px; }}
.oc-kpi .label {{ font-size: 12px; color: var(--oc-text-2); font-weight: 500; }}
.oc-kpi .value {{ font-size: 30px; font-weight: 700; color: var(--oc-text); line-height: 1.1; font-variant-numeric: tabular-nums; }}
.oc-kpi .unit {{ font-size: 14px; font-weight: 500; color: var(--oc-text-2); margin-left: 4px; }}
.oc-kpi .status {{ display: inline-flex; align-items: center; gap: 6px; font-size: 12px; font-weight: 600; color: var(--oc-text); }}
.oc-kpi .status .dot {{ width: 8px; height: 8px; border-radius: 50%; background: var(--oc-text-2); }}
.oc-kpi .status.good .dot {{ background: var(--oc-success); }} .oc-kpi .status.bad .dot {{ background: var(--oc-critical); }}
.oc-kpi .status.warn .dot {{ background: var(--oc-warning-accent); }}
.oc-kpi .delta {{ font-size: 12px; color: var(--oc-text-2); }}
.oc-kpi.featured {{ background: var(--oc-featured) !important; border-color: var(--oc-featured) !important; }}
.oc-kpi.featured .label {{ color: var(--oc-featured-label); font-weight: 700; letter-spacing: .02em; }}
.oc-kpi.featured .value, .oc-kpi.featured .status {{ color: var(--oc-featured-value); }}
.oc-kpi.featured .unit, .oc-kpi.featured .delta {{ color: var(--oc-side-text-2); }}
.oc-banner {{ border-radius: 14px; padding: 14px 18px; display: flex; gap: 12px; align-items: flex-start; border: 1px solid transparent; margin-bottom: 8px; {GLASS} }}
.oc-banner .t {{ font-weight: 700; font-size: 15px; }} .oc-banner .d {{ font-size: 13px; margin-top: 2px; }}
.oc-banner .lbl {{ font-size: 11px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; margin-right: 8px; }}
.oc-banner.critical {{ background: var(--oc-critical-tint); border-color: var(--oc-critical); border-left-width: 4px; }}
.oc-banner.critical .icon, .oc-banner.critical .lbl {{ color: var(--oc-critical); }}
.oc-banner.critical .t {{ color: var(--oc-critical-text); font-size: 19px; }}
.oc-banner.critical .d {{ color: var(--oc-critical-body); }}
.oc-banner.warning {{ background: var(--oc-warning-tint); border-color: var(--oc-warning-accent); border-left-width: 4px; }}
.oc-banner.warning * {{ color: var(--oc-warning-text); }} .oc-banner.warning .icon {{ color: var(--oc-warning-accent); }}
.oc-banner.success {{ background: var(--oc-success-tint); border-color: var(--oc-success-accent); border-left-width: 4px; }}
.oc-banner.success * {{ color: var(--oc-success-text); }} .oc-banner.success .icon {{ color: var(--oc-success-accent); }}
.oc-banner.info, .oc-banner.ai {{ background: var(--oc-info-tint); border-color: var(--oc-info); border-left-width: 4px; }}
.oc-banner.info *, .oc-banner.ai * {{ color: var(--oc-info-text); }}
.oc-banner .icon {{ font-weight: 700; font-size: 13px; border: 1.5px solid currentColor; border-radius: 50%; width: 20px; height: 20px;
  display: inline-flex; align-items: center; justify-content: center; flex: none; margin-top: 1px; }}
.oc-banner.critical .icon {{ margin-top: 4px; }}
.oc-chip {{ display: inline-flex; align-items: center; gap: 4px; padding: 3px 10px; border-radius: 999px; font-size: 12px;
  background: var(--oc-warning-tint); color: var(--oc-warning-text); border: 1px solid var(--oc-warning-accent); margin: 2px 4px 2px 0; }}
.oc-chip b {{ font-weight: 700; }}
.oc-card {{ padding: 18px; display: flex; flex-direction: column; gap: 10px; height: 100%; }}
.oc-card.ai {{ background: var(--oc-ai-glass) !important; border-color: var(--oc-ai-line) !important; }}
.oc-card.ai h4, .oc-card.ai strong, .oc-card.ai dd {{ color: var(--oc-ai-text) !important; }}
.oc-card.rec {{ border: 2px solid var(--oc-accent) !important; }}
.oc-card h4 {{ margin: 0; font-size: 16px; font-weight: 600; color: var(--oc-text); }}
.oc-card .hd {{ display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; }}
.oc-card .sub {{ font-size: 12px; color: var(--oc-text-2); }}
.oc-card .rat {{ font-size: 13px; color: var(--oc-text-2); line-height: 1.5; }}
.oc-rat summary {{ list-style: none; cursor: pointer; display: flex; flex-direction: column; gap: 4px; }}
.oc-rat summary::-webkit-details-marker {{ display: none; }}
.oc-rat .clamp {{ display: -webkit-box; -webkit-line-clamp: 4; -webkit-box-orient: vertical; overflow: hidden; }}
.oc-rat .more {{ font-size: 12px; font-weight: 700; color: var(--oc-accent-text); }}
.oc-rat[open] .clamp {{ display: block; -webkit-line-clamp: unset; }}
.oc-rat .c, .oc-rat[open] .o {{ display: none; }} .oc-rat[open] .c {{ display: inline; }}
.oc-card .cap {{ font-size: 12px; color: var(--oc-text-2); }}
.oc-facts {{ display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px 14px; margin: 0; }}
.oc-facts div {{ display: flex; flex-direction: column; }}
.oc-facts dt {{ font-size: 12px; color: var(--oc-text-2); }}
.oc-facts dd {{ margin: 0; font-size: 14px; font-weight: 600; color: var(--oc-text); font-variant-numeric: tabular-nums; }}
.oc-facts dd.big {{ font-size: 22px; font-weight: 700; }}
.oc-steps {{ display: flex; flex-wrap: wrap; gap: 6px 18px; list-style: none; margin: 0; padding: 12px 16px; font-size: 13px; }}
.oc-steps li.done {{ color: var(--oc-text); }} .oc-steps li.cur {{ color: var(--oc-accent-text); font-weight: 700; }}
.oc-steps li.next {{ color: var(--oc-text-muted); }}
.oc-empty {{ text-align: center; padding: 40px 16px; color: var(--oc-text-2); border-style: dashed !important; }}
.oc-empty .t {{ font-size: 16px; font-weight: 600; color: var(--oc-text); margin-bottom: 4px; }}
.oc-head {{ display: flex; justify-content: space-between; align-items: flex-end; gap: 16px; flex-wrap: wrap; margin-bottom: 8px; }}
.oc-head h1 {{ margin: 0 !important; padding: 0 !important; }}
.oc-head .sub {{ color: var(--oc-text-2); font-size: 14px; margin-top: 4px; }}
.oc-eyebrow {{ font-size: 11px; letter-spacing: .2em; text-transform: uppercase; font-weight: 700; color: var(--oc-accent-text); }}
.oc-num {{ font-variant-numeric: tabular-nums; }}
@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {{
  .oc-card, .oc-kpi, [class*="st-key-oc-card"], [data-testid="stPlotlyChart"], .oc-table-wrap {{ background: var(--oc-surface) !important; }}
}}
@media (prefers-reduced-motion: reduce) {{ * {{ animation: none !important; transition: none !important; }} }}
"""


def inject_css(dark: bool = False) -> None:
    st.markdown(f"<style>{css(dark)}</style>", unsafe_allow_html=True)
