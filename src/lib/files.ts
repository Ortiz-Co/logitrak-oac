import { uploadPresigned } from "@vercel/blob/client";

export const MAX_FILE_BYTES = 20 * 1024 * 1024;

/** Files are stored as a random folder plus a simplified name. */
export const FILE_PATH = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\/[\w.-]{1,300}$/i;

export const safeFileName = (name: string) => name.replace(/[^\w.-]+/g, "_").slice(-300);

export const fileUrl = (path: string) =>
  `/api/files/${path.split("/").map(encodeURIComponent).join("/")}`;

/** Sends a file straight from the browser to the private file storage. */
export async function uploadFile(path: string, file: File) {
  await uploadPresigned(path, file, {
    access: "private",
    handleUploadUrl: "/api/files/upload",
    ...(file.type ? { contentType: file.type } : {}),
  });
}
