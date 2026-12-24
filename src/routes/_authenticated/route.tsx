import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { getMe } from "@/lib/users.functions";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async ({ context }) => {
    const me = await context.queryClient.fetchQuery({
      queryKey: ["me"],
      queryFn: () => getMe(),
      staleTime: 60_000,
    });
    if (!me.profile) throw redirect({ to: "/auth" });
  },
  component: () => <Outlet />,
});
