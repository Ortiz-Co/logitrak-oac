import { demo, me, newId, reply } from "./data";
export type { DirectoryEntry } from "../../src/lib/exhibitor-directory.functions";

type Call<T> = { data: T };
const check = (name: string, id?: string) => {
  if (demo.shows.some((s) => s.name === name && s.id !== id)) throw new Error("That show is already on the list");
};
export const listDirectory = () => reply([...demo.shows].sort((a, b) => a.name.localeCompare(b.name)));
export const createDirectoryEntry = async ({ data }: Call<{ name: string }>) => {
  const name = data.name.trim().toUpperCase();
  check(name);
  const row = { id: newId(), name, created_by_initials: me()?.initials ?? "", created_at: new Date().toISOString() };
  demo.shows.push(row);
  return reply(row);
};
export const deleteDirectoryEntry = async ({ data }: Call<{ id: string }>) => {
  demo.shows = demo.shows.filter((s) => s.id !== data.id);
  return reply({ ok: true });
};
export const updateDirectoryEntry = async ({ data }: Call<{ id: string; name: string }>) => {
  const row = demo.shows.find((s) => s.id === data.id)!;
  const name = data.name.trim().toUpperCase();
  check(name, row.id);
  for (const e of demo.exhibitors) if (e.show_name === row.name) e.show_name = name;
  row.name = name;
  return reply(row);
};
