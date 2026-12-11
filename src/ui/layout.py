"""Page-level layout helpers: page header, section card, sidebar wordmark."""
from __future__ import annotations

from contextlib import contextmanager
from html import escape
from itertools import count
from typing import Iterator, Optional

import streamlit as st

from src.ui.components import render

_ids = count()


def page_header(title: str, subtitle: str = "", eyebrow: str = "", action: Optional[str] = None,
                action_key: Optional[str] = None) -> bool:
    """Title 28px, secondary subtitle, optional right-aligned primary (charcoal) button. Returns True if clicked."""
    left, right = st.columns([5, 1.3], vertical_alignment="bottom") if action else (st.container(), None)
    with left:
        render(f'<div class="oc-head"><div>{f"<div class=oc-eyebrow>{escape(eyebrow)}</div>" if eyebrow else ""}'
               f'<h1>{escape(title)}</h1>{f"<div class=sub>{escape(subtitle)}</div>" if subtitle else ""}</div></div>')
    if action and right is not None:
        with right:
            return st.button(action, key=action_key or f"hdr-{title}", width="stretch")
    return False


@contextmanager
def section(title: str = "", subtitle: str = "", ai: bool = False) -> Iterator[None]:
    """White card (or teal-tint AI card) with 12px radius, border outline and 20px padding."""
    key = f"oc-{'ai-card' if ai else 'card'}-{next(_ids)}"
    with st.container(key=key):
        if title:
            render(f'<h2 style="margin:0 0 2px 0">{escape(title)}</h2>'
                   + (f'<div style="font-size:12px;margin-bottom:10px" class="oc-sub">{escape(subtitle)}</div>' if subtitle else ""))
        yield


def wordmark() -> None:
    render('<div class="oc-wordmark">OpenCh<span class="ai">AI</span>n</div>'
           '<div class="oc-side-note">AI proposes · mathematics validates · humans decide</div>')
