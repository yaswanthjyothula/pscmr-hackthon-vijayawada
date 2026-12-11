"""OpenChAIn design tokens and Plotly template. The only Python file in the UI that holds colour values.

Six-colour brand palette (WHITE, GREY, CREAM, ORANGE, NAVY, INK) plus a few derived shades. Roles:
ORANGE = brand accent and disruption. NAVY = anything the AI produced. INK solid = human action.
CREAM = data warning / low confidence. SUCCESS = approved / on target only.
Glass surfaces are WHITE (or the dark surface) at partial opacity over a soft blurred backdrop.
"""
from __future__ import annotations

import plotly.graph_objects as go
import plotly.io as pio

# ---- palette ----
WHITE = "#FFFFFF"
GREY = "#C4C6CA"
CREAM = "#FEEECA"
ORANGE = "#E95010"
NAVY = "#232F5D"
INK = "#030A09"

# ---- derived shades (the only extra colours allowed) ----
ORANGE_DARK = "#C7430D"     # hover on orange; orange text on white (4.96:1)
ORANGE_TINT = "#FDE6DC"     # light orange backgrounds
NAVY_TINT = "#E6E8F0"       # light navy backgrounds
CREAM_DARK = "#8A6A1F"      # accents on cream (body text on cream is INK: CREAM_DARK on CREAM is only 4.40:1)
GREY_LIGHT = "#F2F3F4"      # subtle panels, zebra rows
TEXT_SECONDARY = "#5A5F66"  # labels, captions (6.43:1 on white)
SUCCESS = "#2E7D4F"
SUCCESS_TINT = "#E3F2E8"

# ---- dark mode ----
DARK_SURFACE = "#0E1615"
DARK_BORDER = "#2A2F33"

FONT_STACK = 'Inter, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif'
MONO_STACK = '"JetBrains Mono", Consolas, "SFMono-Regular", Menlo, monospace'

METHOD_DASH = {"OpenChAIn": "solid", "Optimization only": "solid", "Reorder rule": "dash", "No action": "dot"}
METHOD_WIDTH = {"OpenChAIn": 3, "Optimization only": 2, "Reorder rule": 2, "No action": 2}


def rgba(hex_color: str, alpha: float) -> str:
    h = hex_color.lstrip("#")
    r, g, b = (int(h[i:i + 2], 16) for i in (0, 2, 4))
    return f"rgba({r},{g},{b},{alpha})"


def tokens(dark: bool = False) -> dict[str, str]:
    """The token set for one mode. Names describe roles, never hues."""
    light = {
        # page and glass surfaces
        "bg": WHITE, "surface": WHITE, "surface_alt": GREY_LIGHT, "panel_warm": CREAM,
        "glass": rgba(WHITE, 0.62), "glass_strong": rgba(WHITE, 0.82), "glass_border": rgba(GREY, 0.75),
        "glass_highlight": rgba(WHITE, 0.9), "glass_shadow": rgba(INK, 0.06),
        "blob_1": CREAM, "blob_2": NAVY_TINT, "blob_3": ORANGE_TINT,
        "border": GREY, "border_strong": GREY, "input_border": GREY, "grid": rgba(GREY, 0.5),
        "text": INK, "text_2": TEXT_SECONDARY, "text_muted": TEXT_SECONDARY,
        # human action
        "ink": INK, "ink_hover": NAVY, "ink_pressed": NAVY, "on_ink": WHITE,
        # brand accent
        "accent": ORANGE, "accent_hover": ORANGE_DARK, "accent_text": ORANGE_DARK, "accent_tint": ORANGE_TINT,
        # AI
        "ai": NAVY, "ai_tint": NAVY_TINT, "ai_line": NAVY, "ai_text": NAVY, "on_ai": WHITE,
        "ai_glass": rgba(NAVY_TINT, 0.72),
        # status (body text stays INK where the tinted pair would miss 4.5:1)
        "critical": ORANGE, "critical_tint": ORANGE_TINT, "critical_text": ORANGE_DARK, "critical_body": INK,
        "warning": CREAM_DARK, "warning_tint": CREAM, "warning_text": INK, "warning_accent": CREAM_DARK,
        "success": SUCCESS, "success_tint": SUCCESS_TINT, "success_text": INK, "success_accent": SUCCESS,
        "info": NAVY, "info_tint": NAVY_TINT, "info_text": NAVY,
        # sidebar
        "sidebar": INK, "sidebar_glass": rgba(INK, 0.92), "sidebar_hover": rgba(WHITE, 0.08),
        "sidebar_border": rgba(WHITE, 0.18), "sidebar_text": WHITE, "sidebar_text_2": GREY, "sidebar_accent": ORANGE,
        "white": WHITE, "featured": INK, "featured_value": WHITE, "featured_label": ORANGE,
        # chart series
        "s_openchain": ORANGE, "s_opt": NAVY, "s_reorder": GREY, "s_none": INK,
        "band": CREAM, "band_text": CREAM_DARK,
    }
    if not dark:
        return light
    return light | {
        "bg": INK, "surface": DARK_SURFACE, "surface_alt": DARK_SURFACE, "panel_warm": DARK_SURFACE,
        "glass": rgba(DARK_SURFACE, 0.66), "glass_strong": rgba(DARK_SURFACE, 0.86), "glass_border": DARK_BORDER,
        "glass_highlight": rgba(WHITE, 0.06), "glass_shadow": rgba(INK, 0.4),
        "blob_1": NAVY, "blob_2": rgba(ORANGE, 0.35), "blob_3": DARK_SURFACE,
        "border": DARK_BORDER, "border_strong": DARK_BORDER, "input_border": DARK_BORDER, "grid": rgba(GREY, 0.18),
        "text": WHITE, "text_2": GREY, "text_muted": GREY,
        "ink": WHITE, "ink_hover": GREY, "ink_pressed": GREY, "on_ink": INK,
        "accent_text": ORANGE, "accent_tint": rgba(ORANGE, 0.2),
        "ai": NAVY, "ai_tint": NAVY, "ai_line": NAVY, "ai_text": WHITE, "on_ai": WHITE, "ai_glass": rgba(NAVY, 0.85),
        "critical_tint": rgba(ORANGE, 0.2), "critical_text": ORANGE, "critical_body": WHITE,
        "warning_tint": rgba(CREAM, 0.16), "warning_text": WHITE, "warning_accent": CREAM,
        "success_tint": rgba(SUCCESS, 0.3), "success_text": WHITE, "success_accent": SUCCESS_TINT,
        "info": NAVY, "info_tint": rgba(NAVY, 0.85), "info_text": WHITE,
        "sidebar": INK, "sidebar_glass": rgba(DARK_SURFACE, 0.9),
        # NAVY lines vanish on INK (1.6:1), so the optimisation-only series lifts to NAVY_TINT in dark charts
        "s_opt": NAVY_TINT, "s_none": WHITE, "band": rgba(CREAM, 0.16), "band_text": CREAM,
    }


def method_colors(dark: bool = False) -> dict[str, str]:
    t = tokens(dark)
    return {"OpenChAIn": t["s_openchain"], "Optimization only": t["s_opt"], "Reorder rule": t["s_reorder"],
            "No action": t["s_none"]}


def extra_series(dark: bool = False) -> list[str]:
    """Extra series beyond the three methods, in this order."""
    return [WHITE if dark else INK, CREAM if dark else CREAM_DARK, SUCCESS]


def apply_plotly_theme(dark: bool = False) -> None:
    """Register the 'openchain' Plotly template and make it the default."""
    t = tokens(dark)
    tpl = go.layout.Template()
    tpl.layout = go.Layout(
        paper_bgcolor="rgba(0,0,0,0)", plot_bgcolor="rgba(0,0,0,0)",
        font=dict(family=FONT_STACK, size=13, color=t["text_2"]),
        title=dict(font=dict(size=16, color=t["text"], family=FONT_STACK), x=0, xanchor="left", y=0.98),
        colorway=[t["s_openchain"], t["s_opt"], t["s_reorder"]] + extra_series(dark),
        xaxis=dict(showgrid=False, zeroline=False, linecolor=t["grid"], tickcolor=t["grid"], ticks="outside",
                   tickfont=dict(color=t["text_2"]), title=dict(font=dict(size=12, color=t["text_2"]))),
        yaxis=dict(showgrid=True, gridcolor=t["grid"], gridwidth=1, zeroline=True, zerolinecolor=t["grid"],
                   tickfont=dict(color=t["text_2"]), title=dict(font=dict(size=12, color=t["text_2"]))),
        legend=dict(orientation="h", x=0, xanchor="left", y=-0.22, yanchor="top", borderwidth=0,
                    bgcolor="rgba(0,0,0,0)", font=dict(color=t["text_2"])),
        hoverlabel=dict(bgcolor=t["surface"], bordercolor=t["border"], font=dict(color=t["text"], family=FONT_STACK)),
        margin=dict(l=56, r=16, t=48, b=96),
    )
    pio.templates["openchain"] = tpl
    pio.templates.default = "openchain"


def add_disruption_band(fig: go.Figure, start: int, end: int, label: str, dark: bool = False) -> go.Figure:
    """CREAM vertical band over the disruption window, labelled (e.g. 'S1 shut')."""
    t = tokens(dark)
    fig.add_vrect(x0=start - 0.5, x1=end + 0.5, fillcolor=t["band"], opacity=1, line_width=0, layer="below",
                  annotation_text=label, annotation_position="top left",
                  annotation_font=dict(color=t["band_text"], size=12))
    return fig
