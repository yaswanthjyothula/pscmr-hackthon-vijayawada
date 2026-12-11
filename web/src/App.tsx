import { useEffect } from "react";
import { Link, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { DataSources, Policies, Settings, Users } from "./pages/Admin";
import { Shell, allowedPaths } from "./components/Shell";
import { Empty } from "./components/ui";
import { useApp } from "./lib/store";
import { Landing } from "./pages/Landing";
import { SignIn } from "./pages/SignIn";
import { ControlTower } from "./pages/ControlTower";
import { Disruption } from "./pages/Disruption";
import { NetworkMap } from "./pages/NetworkMap";
import { Agents } from "./pages/Agents";
import { PlanOptions } from "./pages/PlanOptions";
import { WhatIf } from "./pages/WhatIf";
import { Compare } from "./pages/Compare";
import { Tasks } from "./pages/Tasks";
import { Approvals } from "./pages/Approvals";
import { Audit } from "./pages/Audit";
import { Notifications } from "./pages/Notifications";
import { Viewer } from "./pages/Viewer";

const PAGES: [string, () => JSX.Element][] = [
  ["control-tower", ControlTower], ["disruption", Disruption], ["network", NetworkMap], ["agents", Agents],
  ["plans", PlanOptions], ["what-if", WhatIf], ["compare", Compare], ["tasks", Tasks], ["approvals", Approvals],
  ["audit", Audit], ["notifications", Notifications], ["viewer", Viewer], ["data", DataSources], ["users", Users],
  ["policies", Policies], ["settings", Settings],
];

function Guard({ path, Page }: { path: string; Page: () => JSX.Element }) {
  const { role } = useApp();
  const ok = allowedPaths(role).includes(`/app/${path}`);
  if (!ok) {
    const home = allowedPaths(role)[0] ?? "/app/notifications";
    return (
      <div className="card">
        <Empty title={`${role} cannot open this page`} action={<Link className="btn btn-primary" to={home}>Go to your start page</Link>}>
          Access follows the role matrix in Users and roles. Switch the demo role in the top bar to see other views.
        </Empty>
      </div>
    );
  }
  return <Page />;
}

export function App() {
  const { dark } = useApp();
  const loc = useLocation();
  useEffect(() => { document.body.classList.toggle("dark-body", dark); }, [dark]);
  useEffect(() => { window.scrollTo(0, 0); }, [loc.pathname]);
  return (
    <Routes>
      <Route path="/" element={<div className={dark ? "oc dark" : "oc"}><Landing /></div>} />
      <Route path="/signin" element={<div className={dark ? "oc dark" : "oc"}><SignIn /></div>} />
      {PAGES.map(([p, Page]) => (
        <Route key={p} path={`/app/${p}`} element={<Shell><Guard path={p} Page={Page} /></Shell>} />
      ))}
      <Route path="/app" element={<Navigate to="/app/control-tower" replace />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
