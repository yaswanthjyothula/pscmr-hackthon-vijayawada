"""OpenChAIn design tokens and Plotly template. The only file in the Streamlit UI that holds colour values.

Principle in colour: AI proposes (teal), mathematics validates, humans decide (charcoal).
Teal = produced by AI. Charcoal solid = human action. Red = disruption, stockout, violation, Reject only.
Amber = data warning or low confidence only. No blue anywhere.
"""
from __future__ import annotations

import plotly.graph_objects as go
import plotly.io as pio

# Brand
CHARCOAL = "#1F2421"        # sidebar, headers, primary human buttons
CHARCOAL_700 = "#2E3430"    # hover on charcoal
CHARCOAL_500 = "#4A524D"    # pressed, secondary dark, "no action" chart series
TEAL = "#0E9F8A"            # AI accent: badges, agent cards, confidence, focus
TEAL_DARK = "#0A7A6A"       # teal text and links (5.2:1 on white)
TEAL_TINT = "#E2F4EF"       # AI card background
TEAL_LINE = "#9FD9CF"       # TEAL at ~40% on white, AI card border

# Neutrals (warm grey)
BG = "#F6F7F6"
SURFACE = "#FFFFFF"
SURFACE_ALT = "#EFF1EF"
BORDER = "#E3E6E4"
BORDER_STRONG = "#C9CECA"
TEXT = "#1C211F"
TEXT_SECONDARY = "#5F6662"
TEXT_MUTED = "#8A918C"      # 3.2:1 on white: placeholders and disabled text only, never body copy
WHITE = "#FFFFFF"
ON_DARK_SECONDARY = "#D5DAD7"

# Status (meaning only)
CRITICAL, CRITICAL_TINT, CRITICAL_TEXT = "#E4572E", "#FCEDE8", "#B23A17"
WARNING, WARNING_TINT, WARNING_TEXT = "#E8A33D", "#FBF1DF", "#8A5A0E"
SUCCESS, SUCCESS_TINT, SUCCESS_TEXT = "#2E9E5B", "#E5F3EB", "#1E6E3E"
INFO, INFO_TINT, INFO_TEXT = "#7B4FA0", "#F1EAF7", "#5A3578"   # plum, not blue

# Chart series (same mapping in every chart)
REORDER_RULE = "#9AA19C"
OPT_ONLY = "#7B4FA0"
OPENCHAIN = "#0E9F8A"
NO_ACTION = CHARCOAL_500
SERIES_EXTRA = ["#E8A33D", "#2E9E5B", "#C2185B", "#8D6E63"]

# Dark mode
DARK_BG = "#121614"
DARK_SURFACE = "#1B201D"
DARK_SURFACE_ALT = "#232925"
DARK_BORDER = "#2C332F"
DARK_BORDER_STRONG = "#5E6762"
DARK_TEXT = "#ECEFED"
DARK_TEXT_SECONDARY = "#A9B0AB"
DARK_TEAL = "#2CC7AE"
DARK_TEAL_TINT = "#123A33"
DARK_TEAL_LINE = "#1F6E61"
DARK_CRITICAL_TEXT = "#F08A6C"
DARK_WARNING_TEXT = "#F0BC6B"
DARK_SUCCESS_TEXT = "#5FC48A"
DARK_INFO_TEXT = "#C4A3E0"
DARK_INFO_SERIES = "#B48AD6"     # plum lifted for dark charts (validated: 16 dE from the grey baseline)
DARK_REORDER_RULE = "#7A827D"
DARK_NO_ACTION = "#D5DAD7"

FONT_STACK = 'Inter, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif'
MONO_STACK = '"JetBrains Mono", Consolas, "SFMono-Regular", Menlo, monospace'

METHOD_COLORS = {"OpenChAIn": OPENCHAIN, "Optimization only": OPT_ONLY, "Reorder rule": REORDER_RULE,
                 "No action": NO_ACTION}
METHOD_DASH = {"OpenChAIn": "solid", "Optimization only": "solid", "Reorder rule": "dash", "No action": "dot"}
METHOD_WIDTH = {"OpenChAIn": 3, "Optimization only": 2, "Reorder rule": 2, "No action": 2}


def _rgba(hex_color: str, alpha: float) -> str:
    h = hex_color.lstrip("#")
    r, g, b = (int(h[i:i + 2], 16) for i in (0, 2, 4))
    return f"rgba({r},{g},{b},{alpha})"


def tokens(dark: bool = False) -> dict[str, str]:
    """The token set for one mode. Status colours stay; their tints become 20% versions on dark."""
    light = {
        "bg": BG, "surface": SURFACE, "surface_alt": SURFACE_ALT, "border": BORDER, "border_strong": BORDER_STRONG,
        "input_border": TEXT_MUTED,  # 3.2:1, meets the 3:1 rule for UI borders (BORDER_STRONG is 1.6:1)
        "text": TEXT, "text_2": TEXT_SECONDARY, "text_muted": TEXT_MUTED,
        "ink": CHARCOAL, "ink_hover": CHARCOAL_700, "ink_pressed": CHARCOAL_500, "on_ink": WHITE,
        "teal": TEAL, "teal_text": TEAL_DARK, "teal_tint": TEAL_TINT, "teal_line": TEAL_LINE,
        "critical": CRITICAL, "critical_tint": CRITICAL_TINT, "critical_text": CRITICAL_TEXT,
        "warning": WARNING, "warning_tint": WARNING_TINT, "warning_text": WARNING_TEXT,
        "success": SUCCESS, "success_tint": SUCCESS_TINT, "success_text": SUCCESS_TEXT,
        "info": INFO, "info_tint": INFO_TINT, "info_text": INFO_TEXT,
        "sidebar": CHARCOAL, "sidebar_hover": CHARCOAL_700, "sidebar_border": CHARCOAL_500,
        "sidebar_text": WHITE, "sidebar_text_2": ON_DARK_SECONDARY, "sidebar_accent": DARK_TEAL,
        "shadow": _rgba(TEXT, 0.06), "white": WHITE,
        "s_openchain": OPENCHAIN, "s_opt": OPT_ONLY, "s_reorder": REORDER_RULE, "s_none": NO_ACTION,
    }
    if not dark:
        return light
    return light | {
        "bg": DARK_BG, "surface": DARK_SURFACE, "surface_alt": DARK_SURFACE_ALT, "border": DARK_BORDER,
        "border_strong": DARK_BORDER_STRONG, "input_border": DARK_BORDER_STRONG,
        "text": DARK_TEXT, "text_2": DARK_TEXT_SECONDARY, "text_muted": DARK_TEXT_SECONDARY,
        "ink": DARK_TEXT, "ink_hover": ON_DARK_SECONDARY, "ink_pressed": BORDER_STRONG, "on_ink": DARK_BG,
        "teal": DARK_TEAL, "teal_text": DARK_TEAL, "teal_tint": DARK_TEAL_TINT, "teal_line": DARK_TEAL_LINE,
        "critical_tint": _rgba(CRITICAL, 0.2), "critical_text": DARK_CRITICAL_TEXT,
        "warning_tint": _rgba(WARNING, 0.2), "warning_text": DARK_WARNING_TEXT,
        "success_tint": _rgba(SUCCESS, 0.2), "success_text": DARK_SUCCESS_TEXT,
        "info_tint": _rgba(INFO, 0.25), "info_text": DARK_INFO_TEXT,
        "sidebar": CHARCOAL, "shadow": _rgba("#000000", 0.4),
        "s_openchain": DARK_TEAL, "s_opt": DARK_INFO_SERIES, "s_reorder": DARK_REORDER_RULE, "s_none": DARK_NO_ACTION,
    }


def method_colors(dark: bool = False) -> dict[str, str]:
    t = tokens(dark)
    return {"OpenChAIn": t["s_openchain"], "Optimization only": t["s_opt"], "Reorder rule": t["s_reorder"],
            "No action": t["s_none"]}


def apply_plotly_theme(dark: bool = False) -> None:
    """Register the 'openchain' Plotly template and make it the default."""
    t = tokens(dark)
    tpl = go.layout.Template()
    tpl.layout = go.Layout(
        paper_bgcolor="rgba(0,0,0,0)", plot_bgcolor="rgba(0,0,0,0)",
        font=dict(family=FONT_STACK, size=13, color=t["text_2"]),
        title=dict(font=dict(size=16, color=t["text"], family=FONT_STACK), x=0, xanchor="left", y=0.98),
        colorway=[t["s_openchain"], t["s_opt"], t["s_reorder"]] + SERIES_EXTRA,
        xaxis=dict(showgrid=False, zeroline=False, linecolor=t["border_strong"], tickcolor=t["border_strong"],
                   ticks="outside", title=dict(font=dict(size=12, color=t["text_2"]))),
        yaxis=dict(showgrid=True, gridcolor=t["border"], gridwidth=1, zeroline=True, zerolinecolor=t["border_strong"],
                   title=dict(font=dict(size=12, color=t["text_2"]))),
        legend=dict(orientation="h", x=0, xanchor="left", y=-0.22, yanchor="top", borderwidth=0,
                    bgcolor="rgba(0,0,0,0)", font=dict(color=t["text_2"])),
        hoverlabel=dict(bgcolor=t["surface"], bordercolor=t["border_strong"], font=dict(color=t["text"], family=FONT_STACK)),
        margin=dict(l=56, r=16, t=48, b=96),
    )
    pio.templates["openchain"] = tpl
    pio.templates.default = "openchain"


def add_disruption_band(fig: go.Figure, start: int, end: int, label: str, dark: bool = False) -> go.Figure:
    """Light critical-tint vertical band over the disruption window, labelled (e.g. 'S1 shut')."""
    t = tokens(dark)
    fig.add_vrect(x0=start - 0.5, x1=end + 0.5, fillcolor=CRITICAL, opacity=0.12 if not dark else 0.18,
                  line_width=0, layer="below",
                  annotation_text=label, annotation_position="top left",
                  annotation_font=dict(color=t["critical_text"], size=11))
    return fig
