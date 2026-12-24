import { useRef, useState } from "react";
import { Camera, ExternalLink, Loader2, Paperclip, X } from "lucide-react";
import { toast } from "sonner";
import { fileUrl, MAX_FILE_BYTES, safeFileName, uploadFile } from "@/lib/files";
import type { Attachment } from "@/lib/exhibitors.functions";
import { TwLabel } from "@/components/ui/tw";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";

const IMAGE_RE = /\.(png|jpe?g|gif|webp|bmp|svg|avif)$/i;

function formatSize(bytes?: number) {
  if (!bytes) return "";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

const isImage = (a: Attachment) => IMAGE_RE.test(a.name) || IMAGE_RE.test(a.path);

export function AttachmentsField({
  value,
  onChange,
  disabled,
  readOnly,
}: {
  value: Attachment[];
  onChange?: (next: Attachment[]) => void;
  disabled?: boolean;
  readOnly?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [viewing, setViewing] = useState<Attachment | null>(null);

  const upload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploading(true);
    const added: Attachment[] = [];
    for (const file of Array.from(files)) {
      if (file.size > MAX_FILE_BYTES) {
        toast.error(`${file.name} is larger than 20 MB.`);
        continue;
      }
      const path = `${crypto.randomUUID()}/${safeFileName(file.name)}`;
      try {
        await uploadFile(path, file);
        added.push({ path, name: file.name, size: file.size });
      } catch (error) {
        console.error(error);
        toast.error(`Couldn't upload ${file.name}. Please try again.`);
      }
    }
    setUploading(false);
    if (added.length) onChange?.([...value, ...added]);
    if (inputRef.current) inputRef.current.value = "";
  };

  const open = (item: Attachment) => {
    if (isImage(item)) {
      setViewing(item);
      return;
    }
    window.open(fileUrl(item.path), "_blank", "noopener");
  };

  const viewingUrl = viewing ? fileUrl(viewing.path) : undefined;

  return (
    <div>
      {!readOnly && <TwLabel htmlFor="attachments">Attachments</TwLabel>}
      {!readOnly && (<>
      <input
        ref={inputRef}
        id="attachments"
        type="file"
        multiple
        className="sr-only"
        disabled={disabled || uploading}
        onChange={(e) => upload(e.target.files)}
      />
      <input
        ref={cameraRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="sr-only"
        aria-hidden="true"
        tabIndex={-1}
        disabled={disabled || uploading}
        onChange={(e) => {
          upload(e.target.files);
          e.target.value = "";
        }}
      />
      <div className="mt-2 flex flex-wrap gap-2">
      <button
        type="button"
        disabled={disabled || uploading}
        onClick={() => inputRef.current?.click()}
        className="inline-flex h-10 items-center gap-2 rounded-full border border-input bg-card px-4 text-sm font-medium text-foreground shadow-sm transition-colors hover:bg-muted disabled:opacity-50"
      >
        {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Paperclip className="h-4 w-4" />}
        {uploading ? "Uploading..." : "Add attachment"}
      </button>
      <button
        type="button"
        disabled={disabled || uploading}
        onClick={() => cameraRef.current?.click()}
        className="inline-flex h-10 items-center gap-2 rounded-full border border-input bg-card px-4 text-sm font-medium text-foreground shadow-sm transition-colors hover:bg-muted disabled:opacity-50 sm:hidden"
      >
        <Camera className="h-4 w-4" />
        Take photo
      </button>
      </div>
      </>)}
      {readOnly && value.length === 0 ? <p className="text-sm text-muted-foreground">No attachments on this record.</p> : null}
      {value.length > 0 ? (
        <ul className={readOnly ? "space-y-2" : "mt-3 space-y-2"}>
          {value.map((item) => {
            const url = fileUrl(item.path);
            const img = isImage(item);
            return (
              <li
                key={item.path}
                className="flex items-center gap-3 rounded-2xl border border-border bg-card px-3 py-2 text-sm"
              >
                <button
                  type="button"
                  onClick={() => open(item)}
                  aria-label={`View ${item.name}`}
                  className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-muted"
                >
                  {img ? (
                    <img src={url} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <Paperclip className="h-4 w-4 text-muted-foreground" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => open(item)}
                  className="min-w-0 flex-1 truncate text-left text-foreground underline-offset-2 hover:underline"
                >
                  {item.name}
                </button>
                <span className="shrink-0 text-xs text-muted-foreground">{formatSize(item.size)}</span>
                {!readOnly && <button
                  type="button"
                  aria-label={`Remove ${item.name}`}
                  onClick={() => onChange?.(value.filter((a) => a.path !== item.path))}
                  className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <X className="h-4 w-4" />
                </button>}
              </li>
            );
          })}
        </ul>
      ) : null}

      <Dialog open={!!viewing} onOpenChange={(o) => !o && setViewing(null)}>
        <DialogContent className="max-w-4xl">
          <DialogTitle className="truncate pr-8">{viewing?.name}</DialogTitle>
          {viewingUrl ? (
            <>
              <img src={viewingUrl} alt={viewing?.name ?? ""} className="max-h-[75vh] w-full rounded-xl object-contain" />
              <a
                href={viewingUrl}
                target="_blank"
                rel="noopener"
                className="inline-flex w-fit items-center gap-2 rounded-full border border-input px-4 py-2 text-sm font-medium text-foreground hover:bg-muted"
              >
                <ExternalLink className="h-4 w-4" /> Open full size
              </a>
            </>
          ) : (
            <div className="flex h-40 items-center justify-center">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
