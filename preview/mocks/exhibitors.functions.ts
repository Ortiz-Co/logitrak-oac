import type { Exhibitor } from "../../src/lib/exhibitors.functions";
import { demo, isAdmin, me, newId, reply } from "./data";
export type { Attachment, Exhibitor, ExhibitorInput } from "../../src/lib/exhibitors.functions";

type Call<T> = { data: T };
const visible = () => demo.exhibitors.filter((r) => isAdmin() || r.created_by_initials === me()?.initials);

export const listExhibitors = () => reply(visible());
export const getExhibitor = ({ data }: Call<{ id: string }>) => reply(visible().find((r) => r.id === data.id) ?? null);
export const createExhibitor = ({ data }: Call<Partial<Exhibitor>>) => {
  const now = new Date().toISOString();
  const row = { attachments: [], ...data, id: newId(), created_by_initials: me()?.initials ?? "", created_at: now, updated_at: now } as unknown as Exhibitor;
  demo.exhibitors.push(row);
  return reply(row);
};
export const updateExhibitor = ({ data }: Call<Partial<Exhibitor> & { id: string }>) => {
  const row = demo.exhibitors.find((r) => r.id === data.id);
  if (!row) throw new Error("That record no longer exists. Please refresh and try again.");
  Object.assign(row, data, { updated_at: new Date().toISOString() });
  return reply(row);
};
export const deleteExhibitor = ({ data }: Call<{ id: string }>) => {
  demo.exhibitors = demo.exhibitors.filter((r) => r.id !== data.id);
  return reply({ ok: true });
};
