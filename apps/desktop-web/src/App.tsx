import { Link, Route, Routes } from "react-router-dom";
import { ArrowLeft, Compass, Plus } from "lucide-react";
import { AppShell } from "./components/app-shell";
import { Button } from "./components/ui/button";
import { EmptyState } from "./components/ui/empty-state";
import { OverviewPage } from "./pages/overview";
import { ProjectsPage } from "./pages/projects";
import { ProjectDetailPage } from "./pages/project/project-detail";
import { CreatePage } from "./pages/create/create";
import { SessionsPage } from "./pages/sessions";
import { ActivityPage } from "./pages/activity";
import { SettingsPage } from "./pages/settings";
import { DocsPage } from "./pages/docs";
import { WelcomePage } from "./pages/welcome";

function NotFoundPage() {
  return (
    <div className="page-enter flex min-h-[60vh] items-center justify-center">
      <EmptyState
        icon={<Compass size={20} />}
        title="This page does not exist"
        description="The link may be old, or the server it pointed to was deleted. Everything else is still where you left it."
        actions={
          <>
            <Link to="/">
              <Button variant="secondary" icon={<ArrowLeft size={13} />}>
                Back to overview
              </Button>
            </Link>
            <Link to="/mcps">
              <Button variant="primary" icon={<Plus size={13} />}>
                My MCPs
              </Button>
            </Link>
          </>
        }
      />
    </div>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return <AppShell>{children}</AppShell>;
}

export function App() {
  return (
    <Routes>
      <Route path="/welcome" element={<WelcomePage />} />
      <Route
        path="/"
        element={
          <Shell>
            <OverviewPage />
          </Shell>
        }
      />
      <Route
        path="/mcps"
        element={
          <Shell>
            <ProjectsPage />
          </Shell>
        }
      />
      <Route
        path="/mcps/:id"
        element={
          <Shell>
            <ProjectDetailPage />
          </Shell>
        }
      />
      <Route
        path="/create"
        element={
          <Shell>
            <CreatePage />
          </Shell>
        }
      />
      <Route
        path="/sessions"
        element={
          <Shell>
            <SessionsPage />
          </Shell>
        }
      />
      <Route
        path="/activity"
        element={
          <Shell>
            <ActivityPage />
          </Shell>
        }
      />
      <Route
        path="/settings"
        element={
          <Shell>
            <SettingsPage />
          </Shell>
        }
      />
      <Route
        path="/docs"
        element={
          <Shell>
            <DocsPage />
          </Shell>
        }
      />
      <Route
        path="*"
        element={
          <Shell>
            <NotFoundPage />
          </Shell>
        }
      />
    </Routes>
  );
}
