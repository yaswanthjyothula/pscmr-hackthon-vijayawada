# OpenChAIn design source

AI proposes, mathematics validates, humans decide.

- `styles/openchain.css`: design tokens (light + `.dark`) and shared component classes
  (buttons, AI badge, confidence bar, pills, chips, KPI tile, tables, modal, drawer, toast).
- `pages/*.dc.html`: one file per screen. Markup is plain HTML with inline layout styles;
  `{{holes}}`, `<sc-for>`, `<sc-if>` and the `class Component` script hold the demo data and
  interactions (role switcher, dark mode, approve/modify/reject, run-agents stepper, etc.).
- `pages/Sidebar.dc.html` and `pages/Topbar.dc.html`: shared app shell used by every app page.
- `canvas.json`: the canvas layout and page grouping.

These files use the Claude Design component format, so they render live only on the canvas.
For pixel previews, export PDF or PNG from the canvas (Share > Export).
