import { demo, isAdmin, me, newId, reply } from "./data";
export type { AppUser } from "../../src/lib/users.functions";

type Role = "admin" | "user";
type Call<T> = { data: T };
const find = (id: string) => demo.users.find((u) => u.id === id)!;

export const getMe = () => {
  const user = me();
  if (!user) return reply({ profile: null, isAdmin: false });
  const { id, email, first_name, last_name, initials } = user;
  return reply({ profile: { id, email: email ?? "", first_name, last_name, initials }, isAdmin: user.role === "admin" });
};
export const listUsers = () => reply(demo.users.map((u) => ({ ...u, email: isAdmin() ? u.email : null })));
export const addMember = async ({ data }: Call<{ first_name: string; last_name: string; email: string; role: Role }>) => {
  if (demo.users.some((u) => u.email === data.email)) throw new Error("That email is already added");
  demo.users.push({
    ...data, id: newId(), initials: (data.first_name.charAt(0) + data.last_name.charAt(0)).toUpperCase(),
    is_active: true, has_signed_in: false, is_owner: false, created_at: new Date().toISOString(),
  });
  return reply({ email: data.email });
};
export const setMemberEmail = async ({ data }: Call<{ id: string; email: string }>) => {
  find(data.id).email = data.email;
  return reply({ id: data.id });
};
export const setMemberRole = async ({ data }: Call<{ id: string; role: Role }>) => {
  find(data.id).role = data.role;
  return reply({ id: data.id });
};
export const setUserActive = async ({ data }: Call<{ id: string; is_active: boolean }>) => {
  find(data.id).is_active = data.is_active;
  return reply(data);
};
