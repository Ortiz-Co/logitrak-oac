import { createServerFn } from "@tanstack/react-start";
import { requireAppAuth } from "@/lib/supabase-auth-middleware";
import { z } from "zod";
import { initialsFrom } from "./username";

export type AppUser = {
  id: string;
  username: string;
  first_name: string;
  last_name: string;
  initials: string;
  role: "admin" | "user";
  is_active: boolean;
  created_at: string;
  password: string | null;
  email: string | null;
  uses_microsoft: boolean;
};

export type PendingMember = {
  email: string;
  first_name: string;
  last_name: string;
  role: "admin" | "user";
};

const workEmail = z
  .string()
  .trim()
  .toLowerCase()
  .email("Enter a valid work email")
  .max(200);

const newUserInput = z.object({
  first_name: z.string().trim().min(1, "First name is required").max(60),
  last_name: z.string().trim().min(1, "Last name is required").max(60),
  email: workEmail,
  role: z.enum(["admin", "user"]).default("user"),
});

export const getMe = createServerFn({ method: "GET" })
  .middleware([requireAppAuth])
  .handler(async ({ context }) => {
    const { data: profile } = await context.supabase
      .from("profiles")
      .select("id, username, first_name, last_name, initials")
      .eq("id", context.userId)
      .maybeSingle();
    const { data: isAdmin } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    return { profile: profile ?? null, isAdmin: Boolean(isAdmin) };
  });

export const listUsers = createServerFn({ method: "GET" })
  .middleware([requireAppAuth])
  .handler(async ({ context }) => {
    const { data: profiles, error } = await context.supabase
      .from("profiles")
      .select("id, username, first_name, last_name, initials, is_active, created_at")
      .order("created_at", { ascending: true });
    if (error) throw new Error(error.message);
    const { data: roles } = await context.supabase.from("user_roles").select("user_id, role");
    const roleFor = new Map((roles ?? []).map((r) => [r.user_id, r.role]));
    // Only admins can read this table (enforced by access rules); others get nothing.
    const { data: creds } = await context.supabase
      .from("user_credentials")
      .select("user_id, password");
    const passwordFor = new Map((creds ?? []).map((c) => [c.user_id, c.password]));
    const { data: emails } = await context.supabase
      .from("member_emails")
      .select("email, profile_id, claimed_at");
    const emailFor = new Map((emails ?? []).map((e) => [e.profile_id, e]));
    return (profiles ?? []).map((p) => ({
      ...p,
      role: (roleFor.get(p.id) ?? "user") as "admin" | "user",
      password: passwordFor.get(p.id) ?? null,
      email: emailFor.get(p.id)?.email ?? null,
      uses_microsoft: Boolean(emailFor.get(p.id)?.claimed_at),
    })) as AppUser[];
  });

/** People an admin added who haven't signed in with Microsoft yet. */
export const listPendingMembers = createServerFn({ method: "GET" })
  .middleware([requireAppAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("member_emails")
      .select("email, first_name, last_name, role")
      .is("profile_id", null)
      .order("created_at", { ascending: true });
    if (error) throw new Error(error.message);
    return (data ?? []) as PendingMember[];
  });

export const addMember = createServerFn({ method: "POST" })
  .middleware([requireAppAuth])
  .inputValidator((input: unknown) => newUserInput.parse(input))
  .handler(async ({ data, context }) => {
    const { data: isAdmin } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (!isAdmin) throw new Error("Only admins can add users");
    const { error } = await context.supabase.from("member_emails").insert({
      ...data,
      initials: initialsFrom(data.first_name, data.last_name, data.email),
    });
    if (error) {
      throw new Error(error.code === "23505" ? "That email is already added" : error.message);
    }
    return { email: data.email };
  });

export const removePendingMember = createServerFn({ method: "POST" })
  .middleware([requireAppAuth])
  .inputValidator((input: unknown) => z.object({ email: workEmail }).parse(input))
  .handler(async ({ data, context }) => {
    const { data: removed, error } = await context.supabase
      .from("member_emails")
      .delete()
      .eq("email", data.email)
      .is("profile_id", null)
      .select("email");
    if (error) throw new Error(error.message);
    if (!removed?.length) throw new Error("That person has already signed in. Refresh the page.");
    return { email: data.email };
  });

/** Sets the work email an existing person will use to sign in with Microsoft. */
export const setMemberEmail = createServerFn({ method: "POST" })
  .middleware([requireAppAuth])
  .inputValidator((input: unknown) =>
    z.object({ id: z.string().uuid(), email: workEmail }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { data: isAdmin } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (!isAdmin) throw new Error("Only admins can change emails");
    const { data: changed, error } = await context.supabase
      .from("member_emails")
      .upsert({ profile_id: data.id, email: data.email }, { onConflict: "profile_id" })
      .select("email");
    if (error) {
      throw new Error(error.code === "23505" ? "That email is already in use" : error.message);
    }
    if (!changed?.length) throw new Error("This person already signs in with Microsoft.");
    return { id: data.id };
  });

// Records the password an admin already knows for an account so it can be
// viewed later. It does not change the login itself.
export const saveUserPassword = createServerFn({ method: "POST" })
  .middleware([requireAppAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        id: z.string().uuid(),
        password: z.string().min(1).max(72),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { data: isAdmin } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (!isAdmin) throw new Error("Only admins can save passwords");

    const { error } = await context.supabase
      .from("user_credentials")
      .upsert({ user_id: data.id, password: data.password });
    if (error) throw new Error(error.message);
    return { id: data.id };
  });

export const setUserActive = createServerFn({ method: "POST" })
  .middleware([requireAppAuth])
  .inputValidator((input: unknown) =>
    z.object({ id: z.string().uuid(), is_active: z.boolean() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { data: isAdmin } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (!isAdmin) throw new Error("Only admins can change access");
    if (data.id === context.userId) throw new Error("You can't change your own access");

    const { data: row, error } = await context.supabase
      .from("profiles")
      .update({ is_active: data.is_active })
      .eq("id", data.id)
      .select("id, is_active")
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!row) throw new Error("That account no longer exists.");
    return row;
  });
