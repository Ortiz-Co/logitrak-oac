import { useEffect, useState } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import companyLogo from "@/assets/ortiz-and-co-logo.svg";
import logo from "@/assets/freighttrak-logo.svg";
import { getMe } from "@/lib/users.functions";
import { cn } from "@/lib/utils";

const PAGES = [
  { to: "/", label: "Tracker" },
  { to: "/shows", label: "Shows" },
  { to: "/users", label: "Users", adminOnly: true },
] as const;

/** Laid out like Contract Builder: logo, yellow divider, app name, then the pages as buttons. */
export function SiteHeader({
  createOpen,
  onCreateNew,
}: {
  createOpen: boolean;
  onCreateNew: () => void;
}) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const { data: me } = useQuery({
    queryKey: ["me"],
    queryFn: () => getMe(),
    retry: false,
    enabled: pathname !== "/auth",
  });

  // Render only after hydration: the server has no session, so a server-rendered
  // header can survive as stale markup next to the hydrated one on slow loads.
  if (!mounted || pathname === "/auth") return null;

  return (
    <header
      data-site-header
      className="z-30 flex flex-wrap items-center gap-x-9 gap-y-3 border-b border-border bg-card px-4 py-3 sm:sticky sm:top-0 sm:px-6 lg:px-8 print:hidden"
    >
      <Link to="/" className="flex items-center gap-3 rounded sm:gap-4" aria-label="LogiTrak home">
        <img src={companyLogo} alt="" className="h-[clamp(20px,6vw,28px)] w-auto" />
        <span aria-hidden className="h-[34px] w-0.5 bg-[#ffdf6c]" />
        <img src={logo} alt="LogiTrak" className="h-[clamp(15px,4.4vw,20px)] w-auto" />
      </Link>

      {me?.profile ? (
        <>
          <nav className="order-last flex w-full gap-2 sm:order-none sm:w-auto" aria-label="Main">
            {PAGES.filter((page) => !("adminOnly" in page) || me.isAdmin).map((page) => {
              const current = pathname === page.to;
              return (
                <Link
                  key={page.to}
                  to={page.to}
                  aria-current={current ? "page" : undefined}
                  className={cn(
                    "flex min-h-10.5 flex-1 items-center justify-center rounded-md px-3.5 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:min-h-9 sm:flex-none",
                    current ? "bg-[#111110] text-white" : "bg-[#ffdf6c] text-black hover:bg-[#ffeba6]",
                  )}
                >
                  {page.label}
                </Link>
              );
            })}
          </nav>
          <div className="ml-auto flex items-center gap-3.5 text-[13px]">
            {pathname === "/" ? (
              <button
                type="button"
                onClick={onCreateNew}
                aria-haspopup="dialog"
                aria-expanded={createOpen}
                aria-controls="create-exhibitor-panel"
                className="order-last min-h-9 cursor-pointer rounded-md bg-black px-3.5 text-sm font-semibold whitespace-nowrap text-white transition-colors hover:bg-[#3a3a37] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black"
              >
                Create New
              </button>
            ) : null}
            <Link to="/account" className="py-2 underline underline-offset-2">
              <span className="sm:hidden">Account</span>
              <span className="hidden sm:inline">
                {me.profile.first_name} {me.profile.last_name}
              </span>
            </Link>
            <button
              type="button"
              className="py-2 underline underline-offset-2"
              onClick={() => {
                window.location.assign("/api/auth/logout");
              }}
            >
              Sign out
            </button>
          </div>
        </>
      ) : null}
    </header>
  );
}
