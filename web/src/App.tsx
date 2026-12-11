import { useEffect } from "react";
import { Link, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { DataSources, Policies, Settings, Users } from "./pages/Admin";
import { Shell, allowedPaths } from "./components/Shell";
import { Empty } from "./components/ui";
import { useApp } from "./lib/store";
import { Landing } from "./pages/Landing";
import { ResetPassword, SignIn } from "./pages/SignIn";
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
import { Stock } from "./pages/Stock";

/** Unknown paths go to the site root with a full page load, where the server serves the 3D landing page. */
function ToSiteRoot() {
  useEffect(() => { window.location.replace("/"); }, []);
  return null;
}

const PAGES: [string, () => JSX.Element][] = [
  ["control-tower", ControlTower], ["disruption", Disruption], ["network", NetworkMap], ["agents", Agents],
  ["plans", PlanOptions], ["what-if", WhatIf], ["compare", Compare], ["tasks", Tasks], ["stock", Stock], ["approvals", Approvals],
  ["audit", Audit], ["notifications", Notifications], ["viewer", Viewer], ["data", DataSources], ["users", Users],
  ["policies", Policies], ["settings", Settings],
];

/** With sign-in on, /app pages need a session; the API also refuses calls without one. */
function RequireAuth({ children }: { children: JSX.Element }) {
  const { authEnabled, authReady, user, dark } = useApp();
  const loc = useLocation();
  if (!authReady) {
    return <div className={dark ? "oc dark" : "oc"} style={{ minHeight: "100vh", display: "grid", placeItems: "center" }} aria-busy="true"><span className="muted">Checking your session…</span></div>;
  }
  if (authEnabled && !user) return <Navigate to="/signin" replace state={{ from: loc.pathname }} />;
  return children;
}

function Guard({ path, Page }: { path: string; Page: () => JSX.Element }) {
  const { role, authEnabled } = useApp();
  const ok = allowedPaths(role).includes(`/app/${path}`);
  if (!ok) {
    const home = allowedPaths(role)[0] ?? "/app/notifications";
    return (
      <div className="card">
        <Empty title={`${role} cannot open this page`} action={<Link className="btn btn-primary" to={home}>Go to your start page</Link>}>
          {authEnabled
            ? "Access follows the role matrix in Users and roles. Ask an administrator if you need a different role."
            : "Access follows the role matrix in Users and roles. Switch the demo role in the top bar to see other views."}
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
      <Route path="/reset-password" element={<ResetPassword />} />
      {PAGES.map(([p, Page]) => (
        <Route key={p} path={`/app/${p}`} element={<RequireAuth><Shell><Guard path={p} Page={Page} /></Shell></RequireAuth>} />
      ))}
      <Route path="/app" element={<Navigate to="/app/control-tower" replace />} />
      <Route path="*" element={<ToSiteRoot />} />
    </Routes>
  );
}
