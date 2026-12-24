import { QueryClient } from "@tanstack/react-query";
import { createMemoryHistory, createRouter, RouterProvider } from "@tanstack/react-router";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { toast } from "sonner";
import { Route as root } from "@/routes/__root";
import { Route as signedIn } from "@/routes/_authenticated/route";
import { Route as tracker } from "@/routes/_authenticated/index";
import { Route as shows } from "@/routes/_authenticated/shows";
import { Route as users } from "@/routes/_authenticated/users";
import { Route as account } from "@/routes/_authenticated/account";
import { Route as auth } from "@/routes/auth";
import "@/styles.css";
import { demo, type Demo } from "./mocks/data";

type Hot = { snapshot?: (fn: () => unknown) => void; ready?: (fn: (data: unknown) => void) => void; data?: unknown };
const hot = (window as unknown as { claude?: { hot?: Hot } }).claude?.hot;

function start(saved: unknown) {
  const kept = saved as Partial<Demo> | undefined;
  if (kept?.exhibitors && kept.users && kept.shows) Object.assign(demo, kept);

  /* eslint-disable @typescript-eslint/no-explicit-any */
  const rootRoute = (root as any).update({ shellComponent: ({ children }: any) => children });
  const parent = (signedIn as any).update({ id: "/_authenticated", getParentRoute: () => rootRoute });
  const page = (route: any, path: string) => route.update({ id: path, path, getParentRoute: () => parent });
  const routeTree = rootRoute.addChildren([
    parent.addChildren([page(tracker, "/"), page(shows, "/shows"), page(users, "/users"), page(account, "/account")]),
    (auth as any).update({ id: "/auth", path: "/auth", getParentRoute: () => rootRoute }),
  ]);
  const makeRouter = () => {
    const router = createRouter({
      routeTree,
      context: { queryClient: new QueryClient({ defaultOptions: { queries: { retry: false } } }) },
      history: createMemoryHistory({ initialEntries: [demo.as ? demo.path : "/auth"] }),
      defaultPreloadStaleTime: 0,
    }) as any;
    router.subscribe("onResolved", () => { demo.path = router.state.location.pathname; });
    return router;
  };
  hot?.snapshot?.(() => demo);

  // Switching person starts the app afresh, like a real sign-in.
  let become = (_id: string | null) => {};
  (window as any).designCopy = { signOut: () => become(null) };
  window.open = () => {
    toast("This opens the file on the real site. The copy only shows pictures.");
    return null;
  };
  // Things the frame around this page can't do.
  document.addEventListener("click", (event) => {
    const link = (event.target as HTMLElement).closest?.("a");
    if (!link) return;
    if (link.getAttribute("href")?.startsWith("/api/auth/login")) {
      event.preventDefault();
      become(demo.users[0]!.id);
    } else if (link.hasAttribute("download")) {
      event.preventDefault();
      toast("Downloads work on the real site, not in this copy.");
    }
  }, true);

  function App() {
    const [as, setAs] = useState(demo.as);
    const [router, setRouter] = useState(makeRouter);
    become = (id) => {
      demo.as = id;
      demo.path = id ? "/" : "/auth";
      setAs(id);
      setRouter(makeRouter());
    };
    return (
      <>
        <RouterProvider key={as ?? "out"} router={router} />
        <div className="design-bar">
          <span>Design copy with sample data</span>
          <label>
            View as{" "}
            <select id="view-as" value={as ?? ""} onChange={(e) => become(e.target.value || null)}>
              <option value={demo.users[0]!.id}>Admin</option>
              <option value={demo.users[1]!.id}>Regular user</option>
              <option value="">Signed out</option>
            </select>
          </label>
        </div>
      </>
    );
  }
  createRoot(document.getElementById("app")!).render(<App />);
}

if (hot?.ready) hot.ready(start);
else start(hot?.data);
