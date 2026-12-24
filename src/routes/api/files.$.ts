// Attachments. They live in private storage and are only handed out to people who may see them.
import { createFileRoute } from "@tanstack/react-router";
import { get, issueSignedToken } from "@vercel/blob";
import { handleUploadPresigned, type HandleUploadPresignedBody } from "@vercel/blob/client";
import { tx } from "@/lib/db.server";
import { FILE_PATH, MAX_FILE_BYTES } from "@/lib/files";
import { currentMember } from "@/lib/session.server";

const reply = (status: number, body: unknown) =>
  Response.json(body, { status, headers: { "cache-control": "no-store" } });

// Shown in the browser. Anything else downloads, so a file can never run as a page on this site.
const INLINE = /^(image\/(png|jpeg|gif|webp|bmp|avif)|application\/pdf)$/;

async function download(request: Request, path: string) {
  const member = await currentMember(request);
  if (!member) return reply(401, { error: "Please sign in again." });
  if (!FILE_PATH.test(path)) return reply(404, { error: "File not found." });
  const { rows } = await tx((c) =>
    c.query(
      `select 1 where $1::boolean
         or exists (select 1 from files where path = $3 and uploaded_by = $2)
         or exists (select 1 from shipments where created_by = $2
                      and attachments @> jsonb_build_array(jsonb_build_object('path', $3::text)))`,
      [member.isAdmin, member.id, path],
    ),
  );
  if (!rows.length) return reply(404, { error: "File not found." });
  const file = await get(path, { access: "private" });
  if (!file?.stream) return reply(404, { error: "File not found." });
  const type = file.blob.contentType.split(";")[0]?.trim().toLowerCase() ?? "";
  const inline = INLINE.test(type);
  return new Response(file.stream, {
    headers: {
      "content-type": inline ? type : "application/octet-stream",
      "content-disposition": `${inline ? "inline" : "attachment"}; filename="${path.split("/").pop()}"`,
      "cache-control": "private, max-age=3600",
      "x-content-type-options": "nosniff",
      "content-security-policy": "default-src 'none'; frame-ancestors 'none'",
    },
  });
}

async function startUpload(request: Request) {
  const member = await currentMember(request);
  if (!member) return reply(401, { error: "Please sign in again." });
  const from = request.headers.get("origin");
  if (!from || new URL(from).host !== request.headers.get("host")) {
    return reply(403, { error: "Not allowed." });
  }
  const body = (await request.json()) as HandleUploadPresignedBody;
  if (body.type !== "blob.generate-presigned-url") return reply(400, { error: "Not supported." });
  const result = await handleUploadPresigned({
    request,
    body,
    // Only used to check completion messages, which this site doesn't ask for.
    webhookPublicKey: process.env["BLOB_WEBHOOK_PUBLIC_KEY"] || "unused",
    getSignedToken: async (pathname) => {
      if (!FILE_PATH.test(pathname)) throw new Error("That file name isn't supported.");
      const { rows } = await tx((c) =>
        c.query(
          `insert into files (path, uploaded_by) values ($1, $2)
             on conflict (path) do update set path = excluded.path returning uploaded_by`,
          [pathname, member.id],
        ),
      );
      if (rows[0].uploaded_by !== member.id) throw new Error("That file already exists.");
      const limits = { validUntil: Date.now() + 10 * 60_000, maximumSizeInBytes: MAX_FILE_BYTES };
      const token = await issueSignedToken({ pathname, operations: ["put"], ...limits });
      return { token, urlOptions: { ...limits, allowOverwrite: false, addRandomSuffix: false } };
    },
  });
  return reply(200, result);
}

export const Route = createFileRoute("/api/files/$")({
  server: {
    handlers: {
      GET: async ({ request, params }) => {
        try {
          return await download(request, params._splat ?? "");
        } catch (error) {
          console.error("Download failed", error);
          return reply(500, { error: "That file couldn't be opened." });
        }
      },
      POST: async ({ request, params }) => {
        if (params._splat !== "upload") return reply(404, { error: "Not found." });
        try {
          return await startUpload(request);
        } catch (error) {
          console.error("Upload failed to start", error);
          return reply(400, { error: "That file couldn't be uploaded." });
        }
      },
    },
  },
});
