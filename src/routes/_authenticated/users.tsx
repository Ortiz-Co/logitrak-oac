import { createFileRoute } from "@tanstack/react-router";
import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";
import { ChevronDown } from "lucide-react";
import { TwButton, TwInput, TwLabel } from "@/components/ui/tw";
import {
  addMember,
  getMe,
  listUsers,
  setMemberEmail,
  setMemberRole,
  setUserActive,
  type AppUser,
} from "@/lib/users.functions";

export const Route = createFileRoute("/_authenticated/users")({
  head: () => ({
    meta: [
      { title: "Users | LogiTrak" },
      {
        name: "description",
        content: "Add people to LogiTrak by work email and manage their access.",
      },
      { property: "og:title", content: "Users | LogiTrak" },
      {
        property: "og:description",
        content: "Add people to LogiTrak by work email and manage their access.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: UsersPage,
});

const usersQuery = queryOptions({ queryKey: ["users"], queryFn: () => listUsers() });
const meQuery = queryOptions({ queryKey: ["me"], queryFn: () => getMe() });

function UsersPage() {
  const queryClient = useQueryClient();
  const { data: users } = useQuery(usersQuery);
  const { data: me } = useQuery(meQuery);
  const create = useServerFn(addMember);
  const setEmailFor = useServerFn(setMemberEmail);
  const [emailDraft, setEmailDraft] = useState<Record<string, string>>({});
  const setActive = useServerFn(setUserActive);
  const setRoleFor = useServerFn(setMemberRole);

  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"admin" | "user">("user");
  const [error, setError] = useState<string | null>(null);

  const createMutation = useMutation({
    mutationFn: () =>
      create({
        data: {
          first_name: firstName,
          last_name: lastName,
          email,
          role,
        },
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["users"] });
      setFirstName("");
      setLastName("");
      setEmail("");
      setRole("user");
      setError(null);
      toast.success("Added. They can now sign in with Microsoft.");
    },
    onError: (err: Error) => setError(err.message),
  });

  const emailMutation = useMutation({
    mutationFn: (vars: { id: string; email: string }) => setEmailFor({ data: vars }),
    onSuccess: async (_result, vars) => {
      setEmailDraft((prev) => {
        const next = { ...prev };
        delete next[vars.id];
        return next;
      });
      await queryClient.invalidateQueries({ queryKey: ["users"] });
      toast.success("Work email saved");
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const accessMutation = useMutation({
    mutationFn: (vars: { id: string; is_active: boolean }) => setActive({ data: vars }),
    onSuccess: async (_result, vars) => {
      await queryClient.invalidateQueries({ queryKey: ["users"] });
      toast.success(vars.is_active ? "Access restored" : "Access removed");
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const roleMutation = useMutation({
    mutationFn: (vars: { id: string; role: "admin" | "user" }) => setRoleFor({ data: vars }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["users"] });
      toast.success("Role updated");
    },
    onError: (err: Error) => toast.error(err.message),
  });

  if (me && !me.isAdmin) {
    return (
      <main className="px-4 py-16 text-center sm:px-6 lg:px-8">
        <h1 className="text-lg font-semibold text-foreground">Admins only</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Ask an admin if you need access to user management.
        </p>
      </main>
    );
  }

  return (
    <main className="px-4 pt-7 pb-16 sm:px-5">
      <h1 className="page-title">Users</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Add people by work email. They sign in with their Ortiz&amp;Co. Microsoft account.
      </p>

      <div className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)]">
        <form
          className="rounded-lg bg-card p-6 ring-1 ring-border"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            if (!firstName.trim() || !lastName.trim() || !email.trim()) {
              setError("First name, last name and work email are required.");
              return;
            }
            createMutation.mutate();
          }}
        >
          <h2 className="text-base font-semibold text-foreground">Add user</h2>

          <div className="mt-4 grid grid-cols-2 gap-4">
            <div>
              <TwLabel htmlFor="first-name">First name</TwLabel>
              <div className="mt-2">
                <TwInput
                  id="first-name"
                  value={firstName}
                  maxLength={60}
                  onChange={(event) => setFirstName(event.target.value)}
                />
              </div>
            </div>
            <div>
              <TwLabel htmlFor="last-name">Last name</TwLabel>
              <div className="mt-2">
                <TwInput
                  id="last-name"
                  value={lastName}
                  maxLength={60}
                  onChange={(event) => setLastName(event.target.value)}
                />
              </div>
            </div>
          </div>

          <div className="mt-4">
            <TwLabel htmlFor="new-email">Work email</TwLabel>
            <div className="mt-2">
              <TwInput
                id="new-email"
                type="email"
                value={email}
                maxLength={200}
                autoCapitalize="none"
                placeholder="name@ortizandco.com"
                onChange={(event) => setEmail(event.target.value)}
              />
            </div>
          </div>

          <div className="mt-4">
            <TwLabel htmlFor="new-role">Role</TwLabel>
            <div className="relative mt-2">
              <select
                id="new-role"
                value={role}
                onChange={(event) => setRole(event.target.value as "admin" | "user")}
                className="block w-full appearance-none rounded-md bg-card py-1.5 pr-9 pl-3 text-sm text-foreground outline-1 -outline-offset-1 outline-border focus:outline-2 focus:-outline-offset-2 focus:outline-primary"
              >
                <option value="user">User</option>
                <option value="admin">Admin</option>
              </select>
              <ChevronDown className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            </div>
          </div>

          {error ? (
            <p className="mt-4 text-sm text-destructive" role="alert">
              {error}
            </p>
          ) : null}

          <div className="mt-6">
            <TwButton type="submit" disabled={createMutation.isPending}>
              {createMutation.isPending ? "Adding..." : "Add user"}
            </TwButton>
          </div>
        </form>

        <div>
        <div className="relative overflow-x-auto rounded-lg bg-card ring-1 ring-border">
          <table className="w-full divide-y divide-border text-sm">
            <thead>
              <tr className="text-left text-xs font-medium text-muted-foreground">
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">Work email</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Access</th>
                <th className="w-40 px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {(users ?? []).map((user: AppUser) => (
                <tr key={user.id}>
                  <td className="px-4 py-3 text-foreground">
                    {user.first_name} {user.last_name}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    {user.has_signed_in ? (
                      <span className="text-foreground">{user.email}</span>
                    ) : (
                      <div className="flex items-center gap-2">
                        <TwInput
                          type="email"
                          className="h-8 w-52"
                          placeholder="name@ortizandco.com"
                          autoCapitalize="none"
                          aria-label={`Work email for ${user.first_name} ${user.last_name}`}
                          value={emailDraft[user.id] ?? user.email ?? ""}
                          onChange={(event) =>
                            setEmailDraft((prev) => ({ ...prev, [user.id]: event.target.value }))
                          }
                        />
                        {(emailDraft[user.id] ?? "").trim() &&
                        emailDraft[user.id] !== user.email ? (
                          <TwButton
                            variant="secondary"
                            disabled={emailMutation.isPending}
                            onClick={() =>
                              emailMutation.mutate({ id: user.id, email: emailDraft[user.id] ?? "" })
                            }
                          >
                            Save
                          </TwButton>
                        ) : null}
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <select
                      className="h-8 cursor-pointer rounded-md bg-card px-2 text-foreground ring-1 ring-border ring-inset disabled:cursor-not-allowed disabled:opacity-60"
                      aria-label={`Role for ${user.first_name} ${user.last_name}`}
                      value={user.role}
                      disabled={
                        user.is_owner || me?.profile?.id === user.id || roleMutation.isPending
                      }
                      onChange={(event) =>
                        roleMutation.mutate({
                          id: user.id,
                          role: event.target.value as "admin" | "user",
                        })
                      }
                    >
                      <option value="user">User</option>
                      <option value="admin">Admin</option>
                    </select>
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ${
                        !user.is_active
                          ? "bg-destructive/10 text-destructive"
                          : user.has_signed_in
                            ? "bg-ok-soft text-ok"
                            : "bg-muted text-muted-foreground ring-1 ring-border ring-inset"
                      }`}
                    >
                      {!user.is_active ? "No access" : user.has_signed_in ? "Active" : "Not signed in yet"}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    <div className="flex items-center justify-end gap-2">
                      {user.is_owner || me?.profile?.id === user.id ? null : (
                      <TwButton
                        variant="secondary"
                        className="whitespace-nowrap"
                        disabled={accessMutation.isPending}
                        aria-label={
                          user.is_active
                            ? `Remove access for ${user.first_name} ${user.last_name}`
                            : `Restore access for ${user.first_name} ${user.last_name}`
                        }
                        onClick={() =>
                          accessMutation.mutate({ id: user.id, is_active: !user.is_active })
                        }
                      >
                        {user.is_active ? "Remove access" : "Restore"}
                      </TwButton>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {(users ?? []).length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-muted-foreground">
                    No users yet.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
        </div>
      </div>
    </main>
  );
}
