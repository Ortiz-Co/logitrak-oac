// Reads from the old Lovable site, in the admin's own browser. Remove this once the move is finished.
const URL_BASE = "https://rjwddoqyqiltdhodacpu.supabase.co";
// The public key the old site already sends to every visitor. It gives no access without a login.
const PUBLIC_KEY = "sb_publishable_Zg7E2Me5HvCvGMD-VHVYTw_MdM9xRz-";
const BUCKET = "exhibitor-attachments";

export type OldSite = {
  exportData: () => Promise<string>;
  getFile: (path: string, name: string) => Promise<File>;
  signOut: () => Promise<void>;
};

type Row = Record<string, unknown>;

export async function openOldSite(username: string, password: string): Promise<OldSite> {
  const email = `${username
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, "")}@shiplist.local`;
  const login = await fetch(`${URL_BASE}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: PUBLIC_KEY, "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  if (!login.ok) throw new Error("The old site didn't accept that username and password.");
  const { access_token: token } = (await login.json()) as { access_token: string };
  const headers = { apikey: PUBLIC_KEY, authorization: `Bearer ${token}` };

  async function table(name: string): Promise<Row[]> {
    const response = await fetch(`${URL_BASE}/rest/v1/${name}?select=*&limit=1000`, {
      headers: { ...headers, prefer: "count=exact" },
    });
    if (!response.ok) throw new Error(`Couldn't read ${name} from the old site.`);
    const rows = (await response.json()) as Row[];
    const total = Number(response.headers.get("content-range")?.split("/")[1]);
    if (Number.isFinite(total) && total !== rows.length) {
      throw new Error(`Only part of ${name} could be read. Nothing was copied.`);
    }
    return rows;
  }

  return {
    async exportData() {
      const [profiles, roles, emails, shipments, shows, audit] = (await Promise.all(
        [
          "profiles",
          "user_roles",
          "member_emails",
          "exhibitors",
          "exhibitor_directory",
          "exhibitor_audit",
        ].map(table),
      )) as [Row[], Row[], Row[], Row[], Row[], Row[]];
      const admins = new Set(roles.filter((r) => r["role"] === "admin").map((r) => r["user_id"]));
      if (!admins.size || !audit.length) {
        throw new Error(
          "Use an admin login from the old site, so everyone's shipments are included.",
        );
      }
      const emailFor = new Map(emails.map((r) => [r["profile_id"], r["email"]]));
      return JSON.stringify({
        members: profiles.map((p) => ({
          ...p,
          email: emailFor.get(p["id"]) ?? null,
          role: admins.has(p["id"]) ? "admin" : "user",
        })),
        shipments,
        shows,
        audit: audit.map((r) => ({ ...r, shipment_id: r["exhibitor_id"] })),
      });
    },
    async getFile(path, name) {
      const response = await fetch(
        `${URL_BASE}/storage/v1/object/authenticated/${BUCKET}/${path.split("/").map(encodeURIComponent).join("/")}`,
        { headers },
      );
      if (!response.ok) throw new Error(`Couldn't read ${name} from the old site.`);
      const blob = await response.blob();
      return new File([blob], name, { type: blob.type });
    },
    async signOut() {
      await fetch(`${URL_BASE}/auth/v1/logout?scope=local`, { method: "POST", headers }).catch(
        () => {},
      );
    },
  };
}
