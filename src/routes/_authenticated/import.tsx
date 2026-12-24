import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";
import { TwButton, TwInput, TwLabel } from "@/components/ui/tw";
import { safeFileName, uploadFile } from "@/lib/files";
import { importData, importStatus } from "@/lib/import.functions";
import { openOldSite } from "@/lib/old-site";
import { getMe } from "@/lib/users.functions";

export const Route = createFileRoute("/_authenticated/import")({
  head: () => ({ meta: [{ title: "Import | FreightTRAK Admin" }] }),
  component: ImportPage,
});

function ImportPage() {
  const queryClient = useQueryClient();
  const { data: me } = useQuery({ queryKey: ["me"], queryFn: () => getMe() });
  const status = useQuery({
    queryKey: ["import-status"],
    queryFn: () => importStatus(),
    enabled: Boolean(me?.isAdmin),
  });
  const run = useServerFn(importData);
  const [json, setJson] = useState("");
  const [sure, setSure] = useState(false);
  const [uploading, setUploading] = useState(false);

  const importing = useMutation({
    mutationFn: () => run({ data: { json, replace: sure } }),
    onSuccess: async (done) => {
      setJson("");
      setSure(false);
      await queryClient.invalidateQueries();
      toast.success(
        `Imported ${done.shipments} shipments, ${done.shows} shows and ${done.members} people.`,
      );
      if (done.withoutOwner)
        toast.warning(`${done.withoutOwner} shipments have no owner. Only admins will see them.`);
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [withData, setWithData] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);

  async function copyFromOldSite() {
    setProgress("Signing in to the old site...");
    try {
      const old = await openOldSite(username, password);
      try {
        if (withData) {
          setProgress("Copying shipments, shows and people...");
          const done = await run({ data: { json: await old.exportData(), replace: true } });
          await queryClient.invalidateQueries();
          toast.success(
            `Copied ${done.shipments} shipments, ${done.shows} shows and ${done.members} people.`,
          );
        }
        const { missing: files } = await importStatus();
        let copied = 0;
        for (const [i, file] of files.entries()) {
          setProgress(`Copying file ${i + 1} of ${files.length}...`);
          try {
            await uploadFile(file.path, await old.getFile(file.path, file.name));
            copied += 1;
          } catch (error) {
            console.error(error);
            toast.error(`Couldn't copy ${file.name}.`);
          }
        }
        toast.success(
          files.length
            ? `Copied ${copied} of ${files.length} files.`
            : "All files are already here.",
        );
      } finally {
        await old.signOut();
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The copy didn't finish.");
    } finally {
      setPassword("");
      setWithData(false);
      setProgress(null);
      await queryClient.invalidateQueries({ queryKey: ["import-status"] });
    }
  }

  async function addFiles(list: FileList | null) {
    if (!list) return;
    setUploading(true);
    let added = 0;
    const left = [...(status.data?.missing ?? [])];
    for (const file of Array.from(list)) {
      const same = (name: string) => safeFileName(name) === safeFileName(file.name);
      const i = left.findIndex(
        (item) =>
          (same(item.name) || same(item.path.split("/").pop() ?? "")) &&
          (item.size === undefined || item.size === file.size),
      );
      const match = left[i];
      if (!match) {
        toast.error(`${file.name} doesn't match a missing attachment.`);
        continue;
      }
      try {
        await uploadFile(match.path, file);
        left.splice(i, 1);
        added += 1;
      } catch (error) {
        console.error(error);
        toast.error(`Couldn't upload ${file.name}.`);
      }
    }
    setUploading(false);
    if (added) toast.success(`Added ${added} ${added === 1 ? "file" : "files"}.`);
    await queryClient.invalidateQueries({ queryKey: ["import-status"] });
  }

  if (me && !me.isAdmin) {
    return <main className="px-4 py-16 text-center text-lg font-semibold">Admins only</main>;
  }

  const { shipments = 0, files = 0, missing = [] } = status.data ?? {};
  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6 lg:px-8">
      <h1 className="text-2xl font-bold tracking-tight text-foreground">Import from Lovable</h1>

      <form
        className="mt-6 rounded-2xl border border-border bg-card p-6"
        onSubmit={(event) => {
          event.preventDefault();
          void copyFromOldSite();
        }}
      >
        <h2 className="text-base font-semibold text-foreground">Copy from the old site</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Use an admin login from the old LogiTrak. It goes only to the old site and isn't saved.
        </p>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <TwLabel htmlFor="old-username">Old username</TwLabel>
            <TwInput
              id="old-username"
              className="mt-2"
              autoComplete="off"
              autoCapitalize="none"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
            />
          </div>
          <div>
            <TwLabel htmlFor="old-password">Old password</TwLabel>
            <TwInput
              id="old-password"
              className="mt-2"
              type="password"
              autoComplete="off"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </div>
        </div>
        <label className="mt-4 flex items-center gap-2 text-sm text-foreground">
          <input
            type="checkbox"
            checked={withData}
            onChange={(event) => setWithData(event.target.checked)}
          />
          Also copy the data again and replace all shipments and shows on this site
        </label>
        <TwButton
          type="submit"
          className="mt-4"
          disabled={!username.trim() || !password || progress !== null}
        >
          {progress ?? (withData ? "Copy data and files" : "Copy missing files")}
        </TwButton>
      </form>

      <h2 className="mt-10 text-sm font-semibold text-muted-foreground">Or do it by hand</h2>

      <section className="mt-3 rounded-2xl border border-border bg-card p-6">
        <h2 className="text-base font-semibold text-foreground">1. Data</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Paste the copied result here. This site has {shipments} shipments now.
        </p>
        <TwLabel htmlFor="json" className="sr-only">
          Copied data
        </TwLabel>
        <textarea
          id="json"
          value={json}
          onChange={(event) => setJson(event.target.value)}
          rows={8}
          spellCheck={false}
          className="mt-4 block w-full rounded-md bg-card p-3 font-mono text-xs outline-1 outline-border focus:outline-2 focus:outline-primary"
        />
        {shipments ? (
          <label className="mt-3 flex items-center gap-2 text-sm text-foreground">
            <input
              type="checkbox"
              checked={sure}
              onChange={(event) => setSure(event.target.checked)}
            />
            Replace all shipments and shows on this site
          </label>
        ) : null}
        <TwButton
          className="mt-4"
          disabled={!json.trim() || importing.isPending || (shipments > 0 && !sure)}
          onClick={() => importing.mutate()}
        >
          {importing.isPending ? "Importing..." : "Import"}
        </TwButton>
      </section>

      <section className="mt-6 rounded-2xl border border-border bg-card p-6">
        <h2 className="text-base font-semibold text-foreground">2. Attachments</h2>
        {status.isError || status.data?.storageReady === false ? (
          <p className="mt-1 text-sm text-destructive">
            File storage couldn't be checked. Make sure the Blob store is connected.
          </p>
        ) : (
          <p className="mt-1 text-sm text-muted-foreground">
            {files - missing.length} of {files} files are here.
          </p>
        )}
        {missing.length && status.data?.storageReady ? (
          <>
            <ul className="mt-3 list-disc pl-5 text-sm text-foreground">
              {missing.map((file) => (
                <li key={file.path}>{file.name}</li>
              ))}
            </ul>
            <TwLabel htmlFor="files" className="mt-4">
              Choose the downloaded files
            </TwLabel>
            <input
              id="files"
              type="file"
              multiple
              disabled={uploading}
              className="mt-2 block text-sm"
              onChange={(event) => {
                void addFiles(event.target.files);
                event.target.value = "";
              }}
            />
          </>
        ) : null}
      </section>
    </main>
  );
}
