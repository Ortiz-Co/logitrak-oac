// Made-up data. Nothing here is a real customer, shipment or person.
import type { Exhibitor, Attachment } from "@/lib/exhibitors.functions";
import type { AppUser } from "@/lib/users.functions";
import type { DirectoryEntry } from "@/lib/exhibitor-directory.functions";

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const person = (n: number, first: string, last: string, role: "admin" | "user", signedIn = true, active = true) => ({
  id: uuid(n), first_name: first, last_name: last, initials: first.charAt(0) + last.charAt(0), role,
  is_active: active, created_at: `2026-09-0${n}T14:00:00.000Z`,
  email: `${first.toLowerCase()}@example.com`, has_signed_in: signedIn, is_owner: n === 1,
});
const users: AppUser[] = [
  person(1, "Dana", "Reyes", "admin"),
  person(2, "Marcus", "Bell", "user"),
  person(3, "Priya", "Nolan", "user"),
  person(4, "Owen", "Tate", "admin", false),
  person(5, "Ivy", "Marsh", "user", true, false),
];
const names = ["COASTAL TECH SUMMIT", "HARBOR HEALTH EXPO", "LAKESIDE LEGAL FORUM", "NORTHWIND RETAIL SHOW"];
const shows: DirectoryEntry[] = names.map((name, i) => ({
  id: uuid(100 + i), name, created_by_initials: i % 2 ? "MB" : "DR", created_at: "2026-09-02T14:00:00.000Z",
}));
const files = (...list: string[]): Attachment[] =>
  list.map((name, i) => ({ path: `sample/${name}`, name, size: 84_000 + i * 51_000 }));

// booth, show, exhibitor, pro, invoice, city, state, weight, ships, delivers, costs, final, revenue, who, files
const rows: [string, number, string, string, string, string, string, string, string, string, string, string, string, number, Attachment[]][] = [
  ["112", 0, "BRIGHTFERN SOFTWARE", "548700121", "2101", "ORLANDO", "FL", "145", "1/6/27", "1/12/27", "$615.20", "$1,015.24", "$400.04", 2, files("Brightfern label.png")],
  ["118", 0, "TIDEMARK ROBOTICS", "548700122", "2102", "TAMPA", "FL", "820", "1/6/27", "1/12/27", "$1,940.00", "$2,875.50", "$935.50", 2, files("Tidemark bill of lading.pdf", "Tidemark crate.png")],
  ["204", 0, "OAKHOLLOW DISPLAYS", "548700123", "2103", "ATLANTA", "GA", "310", "1/7/27", "1/13/27", "$880.75", "$1,290.00", "$409.25", 1, []],
  ["221", 0, "PAPERKITE STUDIO", "", "", "MIAMI", "FL", "95", "1/8/27", "1/13/27", "$240.00", "", "", 3, []],
  ["301", 1, "CLEARWELL DEVICES", "548700131", "2110", "CHICAGO", "IL", "1,240", "1/18/27", "1/25/27", "$2,310.40", "$3,480.00", "$1,169.60", 1, files("Clearwell invoice.pdf")],
  ["307", 1, "MERIDIAN CARE GROUP", "548700132", "2111", "DENVER", "CO", "455", "1/18/27", "1/26/27", "$1,105.00", "$1,650.00", "$545.00", 2, []],
  ["315", 1, "SUNDIAL DIAGNOSTICS", "548700133", "2112", "DALLAS", "TX", "270", "1/19/27", "1/26/27", "$698.30", "$1,040.00", "$341.70", 3, files("Sundial label.png")],
  ["402", 2, "HALYARD & FINCH", "548700140", "2120", "BOSTON", "MA", "180", "2/2/27", "2/9/27", "$512.00", "$790.00", "$278.00", 1, []],
  ["409", 2, "QUILLSTONE ARCHIVES", "548700141", "2121", "NEW YORK", "NY", "360", "2/2/27", "2/9/27", "$930.60", "$1,385.00", "$454.40", 2, files("Quillstone bill of lading.pdf")],
  ["417", 2, "DOCKET LANE", "548700142", "", "PHILADELPHIA", "PA", "125", "2/3/27", "2/10/27", "$388.00", "", "", 3, []],
  ["505", 3, "MARIGOLD FIXTURES", "548700150", "2130", "SEATTLE", "WA", "2,060", "2/15/27", "2/23/27", "$3,720.00", "$5,150.00", "$1,430.00", 1, files("Marigold crates.png")],
  ["512", 3, "COPPERLEAF GOODS", "548700151", "2131", "PORTLAND", "OR", "640", "2/15/27", "2/23/27", "$1,480.25", "$2,199.00", "$718.75", 2, []],
];
const exhibitors = rows.map((r, i) => ({
  id: uuid(200 + i), booth_number: r[0], show_name: names[r[1]], exhibitor_name: r[2], pro_number: r[3],
  invoice_number: r[4], city: r[5], state: r[6], estimated_weight: r[7], shipping_date: r[8], delivery_date: r[9],
  actual_costs: r[10], final_invoice: r[11], actual_revenue: r[12], attachments: r[14],
  created_by_initials: users[r[13] - 1]!.initials,
  created_at: new Date(Date.UTC(2026, 11, 1, 14, i)).toISOString(),
  updated_at: new Date(Date.UTC(2026, 11, 1, 14, i)).toISOString(),
})) as Exhibitor[];

export type Demo = {
  users: AppUser[]; shows: DirectoryEntry[]; exhibitors: Exhibitor[]; as: string | null; path: string;
};
export const demo: Demo = { users, shows, exhibitors, as: users[0]!.id, path: "/" };

export const newId = () => crypto.randomUUID();
export const me = () => demo.users.find((u) => u.id === demo.as) ?? null;
export const isAdmin = () => me()?.role === "admin";
/** A short pause, so loading states show the way they do on the real site. */
export const reply = async <T,>(value: T): Promise<T> => {
  await new Promise((done) => setTimeout(done, 120));
  return structuredClone(value);
};
