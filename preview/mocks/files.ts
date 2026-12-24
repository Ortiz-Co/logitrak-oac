export const MAX_FILE_BYTES = 20 * 1024 * 1024;
export const safeFileName = (name: string) => name.replace(/[^\w.-]+/g, "_").slice(-300);

const added = new Map<string, string>();
const sample = (path: string) => {
  const name = (path.split("/").pop() ?? "").replace(/[<>&"]/g, "");
  return `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 560"><rect width="800" height="560" fill="#e9e4d6"/><rect x="150" y="110" width="500" height="340" fill="#b98a52"/><path d="M150 110h500v50H150z" fill="#a37640"/><path d="M380 110h40v340h-40z" fill="#d8b98c"/><rect x="450" y="270" width="160" height="110" fill="#fff"/><path d="M465 290h90M465 308h120M465 326h70" stroke="#333" stroke-width="6"/><text x="400" y="510" text-anchor="middle" font-family="sans-serif" font-size="24" fill="#444">Sample: ${name}</text></svg>`,
  )}`;
};
export const fileUrl = (path: string) => added.get(path) ?? sample(path);
export async function uploadFile(path: string, file: File) {
  added.set(path, URL.createObjectURL(file));
}
