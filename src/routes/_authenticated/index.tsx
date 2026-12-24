import { createFileRoute, useNavigate } from "@tanstack/react-router";
import {
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";

import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  ChevronDown,
  ChevronUp,
  Download,
  MapPin,
  MoreHorizontal,
  Paperclip,
  Pencil,
  RefreshCw,
  Store,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { TwButton, TwInput } from "@/components/ui/tw";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

import {
  listExhibitors,
  updateExhibitor,
  deleteExhibitor,
  type Exhibitor,
  type Attachment,
  type ExhibitorInput,
} from "@/lib/exhibitors.functions";
import { EXHIBITOR_FIELDS } from "@/lib/exhibitor-fields";
import { getMe, listUsers } from "@/lib/users.functions";
import { Num } from "@/components/Num";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { FilterDropdown } from "@/components/FilterDropdown";


import { avatarTone, normalizeValue, type ValueCase } from "@/lib/text-case";
import { useOpenExhibitorCreate } from "@/lib/exhibitor-create-context";
import { cn } from "@/lib/utils";
import { ExhibitorForm } from "@/components/ExhibitorForm";
import { AttachmentsField } from "@/components/AttachmentsField";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";




const MONEY_FIELDS = ["actual_costs", "final_invoice", "actual_revenue"] as const;

function parseMoney(value: string | null | undefined) {
  const n = Number(String(value ?? "").replace(/[^0-9.-]/g, ""));
  return Number.isFinite(n) ? n : 0;
}

function formatMoney(value: number) {
  return value.toLocaleString("en-US", { style: "currency", currency: "USD" });
}

/** The labels of the fields still empty on a shipment. None means it is complete. */
const missingFields = (row: Exhibitor) =>
  EXHIBITOR_FIELDS.filter((f) => String(row[f.key] ?? "").trim() === "").map((f) => f.label);

type Status = "all" | "open" | "complete";

function StatusPill({ row }: { row: Exhibitor }) {
  const missing = missingFields(row);
  return missing.length ? (
    <span
      title={`Missing: ${missing.join(", ")}`}
      className="inline-block rounded-full bg-warn-soft px-2.5 py-0.5 text-xs font-medium whitespace-nowrap text-warn"
    >
      {missing.length} missing
    </span>
  ) : (
    <span className="inline-block rounded-full bg-ok-soft px-2.5 py-0.5 text-xs font-medium text-ok">
      Complete
    </span>
  );
}

function Owner({ initials }: { initials: string }) {
  return (
    <span
      className={cn(
        "inline-flex size-7 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold",
        avatarTone(initials || "?"),
      )}
      aria-label={`Created by ${initials || "unknown"}`}
    >
      {initials || "—"}
    </span>
  );
}

const exhibitorsQuery = queryOptions({
  queryKey: ["exhibitors"],
  queryFn: () => listExhibitors(),
});

const meQuery = queryOptions({ queryKey: ["me"], queryFn: () => getMe() });

const usersQuery = queryOptions({ queryKey: ["users"], queryFn: () => listUsers() });

function csvCell(value: string) {
  return `"${(value ?? "").replace(/"/g, '""')}"`;
}


type FieldKey = (typeof EXHIBITOR_FIELDS)[number]["key"];

function TrackerSkeleton() {
  return (
    <main className="space-y-5 px-4 pt-7 sm:px-5" aria-label="Loading shipments">
      <Skeleton className="h-9 w-48" />
      <Skeleton className="h-9.5 w-full" />
      <Skeleton className="h-96 w-full" />
    </main>
  );
}

export const Route = createFileRoute("/_authenticated/")({
  validateSearch: (search: Record<string, unknown>): { show?: string } => {
    const value = search['show'];
    return typeof value === "string" && value ? { show: value } : {};
  },

  head: () => ({
    meta: [
      { title: "Exhibitor Shipping Tracker" },
      {
        name: "description",
        content:
          "Track exhibitor booths, PAF paperwork, quotes, shipment charges, and receiver numbers in one shared list.",
      },
      { property: "og:title", content: "Exhibitor Shipping Tracker" },
      {
        property: "og:description",
        content:
          "Track exhibitor booths, PAF paperwork, quotes, shipment charges, and receiver numbers in one shared list.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  loader: async ({ context }) => {
    await context.queryClient.ensureQueryData(exhibitorsQuery);
  },
  component: TrackerPage,
  pendingMs: 200,
  pendingComponent: TrackerSkeleton,
  errorComponent: ({ error }) => (
    <div className="mx-auto max-w-xl p-10 text-center" role="alert">
      <h1 className="text-lg font-semibold">Couldn't load the tracker</h1>
      <p className="mt-2 text-sm text-muted-foreground">{error instanceof Error ? error.message : String(error)}</p>
    </div>
  ),
  notFoundComponent: () => <div className="p-10 text-center">Nothing here.</div>,
});

function toInput(row: Exhibitor): ExhibitorInput {
  return Object.fromEntries(
    EXHIBITOR_FIELDS.map((field) => [field.key, row[field.key] ?? ""]),
  ) as ExhibitorInput;
}

function TrackerPage() {
  const { data: exhibitors } = useSuspenseQuery(exhibitorsQuery);
  const { data: me } = useQuery(meQuery);
  const isAdmin = Boolean(me?.isAdmin);
  const { data: allUsers } = useQuery({ ...usersQuery, enabled: isAdmin });
  const openCreate = useOpenExhibitorCreate();



  const queryClient = useQueryClient();
  const update = useServerFn(updateExhibitor);
  const remove = useServerFn(deleteExhibitor);


  const navigate = useNavigate();
  const { show: showParam } = Route.useSearch();
  const [search, setSearch] = useState("");
  const [exhibitorFilter, setExhibitorFilter] = useState(showParam ?? "all");

  useEffect(() => {
    setExhibitorFilter(showParam ?? "all");
  }, [showParam]);
  const [userFilter, setUserFilter] = useState("all");
  const [stateFilter, setStateFilter] = useState("all");
  const [status, setStatus] = useState<Status>("all");
  const [sort, setSort] = useState<{ key: FieldKey; dir: "asc" | "desc" } | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  async function hardRefresh() {
    setRefreshing(true);
    try {
      await queryClient.invalidateQueries({ queryKey: ["exhibitors"] });
      await queryClient.invalidateQueries({ queryKey: ["users"] });
      await queryClient.refetchQueries({ queryKey: ["exhibitors"] });
      toast.success("Data refreshed");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Refresh failed");
    } finally {
      setRefreshing(false);
    }
  }


  const [editingId, setEditingId] = useState<string | null>(null);
  const [detailRow, setDetailRow] = useState<Exhibitor | null>(null);
  const [viewingFiles, setViewingFiles] = useState<Exhibitor | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Exhibitor | null>(null);
  const [draft, setDraft] = useState<ExhibitorInput | null>(null);

  const term = search.trim().toLowerCase();

  const userOptions = useMemo(() => {
    const byInitials = new Map<string, string>();
    for (const initials of exhibitors.map((row) => row.created_by_initials).filter(Boolean)) {
      byInitials.set(initials, initials);
    }
    for (const user of allUsers ?? []) {
      if (!user.initials) continue;
      const fullName = [user.first_name, user.last_name].filter(Boolean).join(" ").trim();
      byInitials.set(user.initials, fullName || user.initials);
    }
    return Array.from(byInitials, ([value, label]) => ({ value, label })).sort((a, b) =>
      a.label.localeCompare(b.label),
    );
  }, [exhibitors, allUsers]);

  const activeUserFilter = isAdmin ? userFilter : "all";

  const exhibitorOptions = useMemo(() => {
    const names = new Set<string>();
    for (const row of exhibitors) {
      const name = (row.show_name ?? "").trim();
      if (name) names.add(name);
    }
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [exhibitors]);

  const stateOptions = useMemo(() => {
    const codes = new Set<string>();
    for (const row of exhibitors) {
      const code = (row.state ?? "").trim();
      if (code) codes.add(code.toUpperCase());
    }
    return Array.from(codes).sort((a, b) => a.localeCompare(b));
  }, [exhibitors]);

  const matching = useMemo(
    () => exhibitors.filter((row) => {
      if (
        term &&
        !EXHIBITOR_FIELDS.some((field) => (row[field.key] ?? "").toLowerCase().includes(term))
      ) {
        return false;
      }
      if (
        exhibitorFilter !== "all" &&
        (row.show_name ?? "").trim().toLowerCase() !== exhibitorFilter.trim().toLowerCase()
      ) {
        return false;
      }
      if (
        stateFilter !== "all" &&
        (row.state ?? "").trim().toUpperCase() !== stateFilter.toUpperCase()
      ) {
        return false;
      }
      return activeUserFilter === "all" || row.created_by_initials === activeUserFilter;
    }),
    [exhibitors, term, exhibitorFilter, stateFilter, activeUserFilter],
  );
  const complete = matching.filter((row) => !missingFields(row).length);
  const counts = {
    all: matching.length,
    open: matching.length - complete.length,
    complete: complete.length,
  };

  const rows = useMemo(() => {
    const list = matching.filter(
      (row) => status === "all" || (status === "complete") === !missingFields(row).length,
    );
    if (!sort) return list;
    const factor = sort.dir === "asc" ? 1 : -1;
    // Dates sort by day, not as text.
    const value = (row: Exhibitor) => {
      const raw = (row[sort.key] ?? "").trim().toLowerCase();
      const date = raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
      return date ? `${date[3]!.slice(-2)}${date[1]!.padStart(2, "0")}${date[2]!.padStart(2, "0")}` : raw;
    };
    return [...list].sort((a, b) => {
      const [av, bv] = [value(a), value(b)];
      if (!av || !bv) return av ? -1 : bv ? 1 : 0;
      return av.replace(/[$,]/g, "").localeCompare(bv.replace(/[$,]/g, ""), undefined, { numeric: true }) * factor;
    });
  }, [matching, status, sort]);

  const totals = useMemo(() => {
    const acc: Record<string, number> = {};
    for (const key of MONEY_FIELDS) {
      acc[key] = rows.reduce((sum, row) => sum + parseMoney(row[key]), 0);
    }
    return acc;
  }, [rows]);

  const exportCsv = () => {
    if (rows.length === 0) {
      toast.error("Nothing to export");
      return;
    }
    const header = ["User", ...EXHIBITOR_FIELDS.map((field) => field.label)];
    const lines = [
      header.map(csvCell).join(","),
      ...rows.map((row) =>
        [row.created_by_initials ?? "", ...EXHIBITOR_FIELDS.map((f) => row[f.key] ?? "")]
          .map(csvCell)
          .join(","),
      ),
    ];
    const blob = new Blob([`\uFEFF${lines.join("\r\n")}`], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `exhibitors-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    toast.success(`Exported ${rows.length} row${rows.length === 1 ? "" : "s"}`);
  };

  const hasFilters =
    activeUserFilter !== "all" ||
    exhibitorFilter !== "all" ||
    stateFilter !== "all" ||
    status !== "all" ||
    term.length > 0;

  const clearFilters = () => {
    setSearch("");
    setUserFilter("all");
    setExhibitorFilter("all");
    setStateFilter("all");
    setStatus("all");

    if (showParam) {
      navigate({ to: "/", search: {}, replace: true });
    }
  };



  const saveMutation = useMutation({
    mutationFn: (values: ExhibitorInput & { id: string; attachments?: Attachment[] }) => update({ data: values }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["exhibitors"] });
      toast.success("Shipment saved");
      setEditingId(null);
      setDraft(null);
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => remove({ data: { id } }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["exhibitors"] });
      toast.success("Shipment deleted");
      setPendingDelete(null);
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const startEdit = (row: Exhibitor) => {
    setEditingId(row.id);
    setDraft(toInput(row));
  };

  const cancelEdit = () => {
    setEditingId(null);
    setDraft(null);
  };


  const toggleSort = (key: FieldKey) =>
    setSort((prev) =>
      prev?.key !== key ? { key, dir: "asc" } : prev.dir === "asc" ? { key, dir: "desc" } : null,
    );

  const sortable = (key: FieldKey, label: string) => {
    const active = sort?.key === key;
    return (
      <button
        type="button"
        onClick={() => toggleSort(key)}
        className={cn(
          "inline-flex items-center gap-1 rounded hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2",
          active && "font-semibold text-foreground",
        )}
      >
        {label}
        {active ? (
          sort.dir === "asc" ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" />
        ) : null}
      </button>
    );
  };
  const ariaSort = (key: FieldKey) =>
    sort?.key === key ? (sort.dir === "asc" ? "ascending" : "descending") : undefined;
  const cell = (row: Exhibitor, key: FieldKey) =>
    row[key] ? (
      <Num caseMode="upper" highlight={search}>
        {row[key]}
      </Num>
    ) : (
      <span className="text-muted-foreground/60">—</span>
    );
  const place = (row: Exhibitor) => [row.city, row.state].filter(Boolean).join(", ");

  const COLUMNS: { key: FieldKey; label: string; money?: boolean }[] = [
    { key: "booth_number", label: "Booth" },
    { key: "city", label: "City" },
    { key: "pro_number", label: "PRO #" },
    { key: "invoice_number", label: "Invoice #" },
    { key: "estimated_weight", label: "Weight" },
    { key: "shipping_date", label: "Ships" },
    { key: "delivery_date", label: "Delivers" },
    { key: "actual_costs", label: "Costs", money: true },
    { key: "final_invoice", label: "Final invoice", money: true },
    { key: "actual_revenue", label: "Revenue", money: true },
  ];
  const STATUSES: [Status, string][] = [
    ["all", "All"],
    ["open", "Needs info"],
    ["complete", "Complete"],
  ];

  const empty = (
    <div className="px-5 py-12 text-center text-sm text-muted-foreground">
      <p>{exhibitors.length ? "No shipments match that search." : "No shipments yet. Add your first one."}</p>
      {exhibitors.length ? (
        <TwButton variant="secondary" className="mt-4" onClick={clearFilters}>
          Clear search and filters
        </TwButton>
      ) : null}
    </div>
  );

  return (
    <main>
      <div className="flex flex-col gap-5 px-4 pt-7 pb-28 sm:px-5 xl:pb-16">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="page-title">Shipments</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Every exhibitor's freight, with what's still missing.
            </p>
          </div>
          <TwButton onClick={openCreate} className="min-h-10.5 w-full sm:min-h-9 sm:w-auto">
            New shipment
          </TwButton>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <TwInput
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search by exhibitor, show, booth or number"
            aria-label="Search shipments"
            className="h-11 min-w-0 flex-[1_1_100%] sm:h-9.5 sm:flex-[1_1_320px]"
          />
          <div
            role="group"
            aria-label="Filter by status"
            className="flex w-full divide-x divide-border overflow-hidden rounded-md border border-border bg-card sm:w-auto"
          >
            {STATUSES.map(([value, label]) => (
              <button
                key={value}
                type="button"
                aria-pressed={status === value}
                onClick={() => setStatus(value)}
                className={cn(
                  "h-10.5 flex-1 px-3 text-sm font-medium whitespace-nowrap tabular-nums transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 sm:h-9",
                  status === value
                    ? "bg-brand-soft text-foreground"
                    : "text-muted-foreground hover:bg-muted",
                )}
              >
                {label} {counts[value]}
              </button>
            ))}
          </div>
          <FilterDropdown
            icon={Store}
            ariaLabel="Filter by show"
            value={exhibitorFilter}
            onChange={setExhibitorFilter}
            className="flex-1 sm:flex-none"
            options={[
              { value: "all", label: "All shows" },
              ...exhibitorOptions.map((name) => ({ value: name, label: name })),
            ]}
          />
          <FilterDropdown
            icon={MapPin}
            ariaLabel="Filter by state"
            value={stateFilter}
            onChange={setStateFilter}
            className="flex-1 sm:flex-none"
            options={[
              { value: "all", label: "All states" },
              ...stateOptions.map((code) => ({ value: code, label: code })),
            ]}
          />
          {isAdmin ? (
            <FilterDropdown
              icon={Users}
              ariaLabel="Filter by user"
              value={userFilter}
              onChange={setUserFilter}
              className="flex-1 sm:flex-none"
              options={[{ value: "all", label: "All users" }, ...userOptions]}
            />
          ) : null}
          {hasFilters ? (
            <TwButton variant="ghost" className="h-9.5 px-2" onClick={clearFilters}>
              <X className="size-4" /> Clear
            </TwButton>
          ) : null}
          <div className="ml-auto hidden gap-2 sm:flex">
            <TwButton
              variant="secondary"
              onClick={hardRefresh}
              disabled={refreshing}
              aria-label="Refresh"
              title="Refresh"
              className="size-9.5 p-0"
            >
              <RefreshCw className={cn("size-4", refreshing && "animate-spin")} />
            </TwButton>
            <TwButton variant="secondary" onClick={exportCsv} className="h-9.5">
              <Download className="size-4" /> Export
            </TwButton>
          </div>
        </div>

        {/* Phones and narrow windows: one card per shipment */}
        <ul className="grid gap-2.5 md:grid-cols-2 lg:grid-cols-3 xl:hidden">
          {rows.map((row) => (
            <li key={row.id}>
              <button
                type="button"
                onClick={() => setDetailRow(row)}
                className="flex h-full w-full flex-col gap-2.5 rounded-lg border border-border bg-card p-3.5 text-left hover:bg-muted focus-visible:outline-2"
              >
                <span className="flex w-full items-start justify-between gap-3">
                  <span className="min-w-0">
                    <span className="block font-semibold [overflow-wrap:anywhere] uppercase">
                      {row.exhibitor_name || row.show_name}
                    </span>
                    <span className="mt-0.5 block text-[13px] text-muted-foreground uppercase">
                      {row.show_name}
                    </span>
                  </span>
                  <StatusPill row={row} />
                </span>
                <span className="mt-auto flex w-full items-center gap-3 text-[13px] text-muted-foreground">
                  <Owner initials={row.created_by_initials} />
                  <span>Booth {row.booth_number || "—"}</span>
                  {row.attachments?.length ? (
                    <span className="inline-flex items-center gap-1">
                      <Paperclip className="size-3.5" aria-label="Files" /> {row.attachments.length}
                    </span>
                  ) : null}
                  <span className="ml-auto text-sm font-semibold text-foreground tabular-nums">
                    {row.actual_revenue || "—"}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
        {rows.length ? null : (
          <div className="rounded-lg border border-border bg-card xl:hidden">{empty}</div>
        )}

        <div className="relative hidden overflow-x-auto rounded-lg border border-border bg-card xl:block">
          {rows.length ? (
            <table className={cn("w-full text-[13px]", refreshing && "opacity-50")}>
              <thead>
                <tr className="border-b border-border text-left text-xs whitespace-nowrap text-muted-foreground [&>th]:px-2.5 [&>th]:py-2.5 [&>th]:font-medium">
                  <th scope="col" className="pl-3.5!" aria-sort={ariaSort("exhibitor_name")}>
                    {sortable("exhibitor_name", "Exhibitor")} <span aria-hidden>/</span>{" "}
                    {sortable("show_name", "Show")}
                  </th>
                  {COLUMNS.map((column) => (
                    <th
                      key={column.key}
                      scope="col"
                      aria-sort={ariaSort(column.key)}
                      className={column.money ? "text-right" : undefined}
                    >
                      {sortable(column.key, column.label)}
                    </th>
                  ))}
                  <th scope="col">Status</th>
                  <th scope="col" className="pr-3.5!">
                    <span className="sr-only">Files, owner and actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr
                    key={row.id}
                    onClick={() => startEdit(row)}
                    className="cursor-pointer border-b border-border last:border-b-0 hover:bg-muted [&>td]:px-2.5 [&>td]:py-2.5"
                  >
                    <td className="min-w-44 pl-3.5!">
                      <button
                        type="button"
                        className="block rounded text-left text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2"
                        aria-label={`Edit ${row.exhibitor_name || row.show_name}`}
                      >
                        {cell(row, row.exhibitor_name ? "exhibitor_name" : "show_name")}
                      </button>
                      <span className="block text-[12.5px] text-muted-foreground">
                        {cell(row, "show_name")}
                      </span>
                    </td>
                    {COLUMNS.map((column) => (
                      <td
                        key={column.key}
                        className={cn(
                          column.key !== "city" && "whitespace-nowrap",
                          column.money && "text-right",
                          column.key === "actual_revenue" && "font-semibold",
                        )}
                      >
                        {column.key === "city" && place(row) ? (
                          <Num caseMode="upper" highlight={search}>
                            {place(row)}
                          </Num>
                        ) : (
                          cell(row, column.key)
                        )}
                      </td>
                    ))}
                    <td>
                      <StatusPill row={row} />
                    </td>
                    <td className="pr-3.5!" onClick={(event) => event.stopPropagation()}>
                      <div className="flex cursor-default items-center justify-end gap-1.5">
                        {row.attachments?.length ? (
                          <button
                            type="button"
                            onClick={() => setViewingFiles(row)}
                            aria-label={`${row.attachments.length} ${row.attachments.length === 1 ? "file" : "files"} for ${row.exhibitor_name}`}
                            className="inline-flex h-7 items-center gap-1 rounded-md px-1.5 text-muted-foreground hover:bg-border hover:text-foreground"
                          >
                            <Paperclip className="size-3.5" /> {row.attachments.length}
                          </button>
                        ) : null}
                        {isAdmin ? <Owner initials={row.created_by_initials} /> : null}
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <button
                              type="button"
                              className="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-border hover:text-foreground focus-visible:outline-2"
                              aria-label={`Actions for ${row.exhibitor_name}`}
                            >
                              <MoreHorizontal className="size-4" />
                            </button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="w-36">
                            <DropdownMenuItem onSelect={() => startEdit(row)}>
                              <Pencil className="mr-2 size-4" /> Edit
                            </DropdownMenuItem>
                            <DropdownMenuItem onSelect={() => setViewingFiles(row)}>
                              <Paperclip className="mr-2 size-4" /> Files ({row.attachments?.length ?? 0})
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              className="text-destructive focus:text-destructive"
                              disabled={deleteMutation.isPending}
                              onSelect={() => setPendingDelete(row)}
                            >
                              <Trash2 className="mr-2 size-4" /> Delete
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t border-border bg-muted text-sm font-semibold [&>td]:px-2.5 [&>td]:py-3">
                  <td className="pl-3.5!" colSpan={COLUMNS.length - MONEY_FIELDS.length + 1}>
                    Total for {rows.length} {rows.length === 1 ? "shipment" : "shipments"}
                  </td>
                  {MONEY_FIELDS.map((key) => (
                    <td key={key} className="text-right text-[13px] whitespace-nowrap">
                      <Num>{formatMoney(totals[key] ?? 0)}</Num>
                    </td>
                  ))}
                  <td colSpan={2} />
                </tr>
              </tfoot>
            </table>
          ) : (
            empty
          )}
        </div>
      </div>

      {rows.length ? (
        <dl
          data-bottom-bar
          className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-3 gap-2 border-t border-border bg-card px-4 pt-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom))] xl:hidden"
        >
          {(["Costs", "Final invoice", "Revenue"] as const).map((label, i) => (
            <div key={label} className="min-w-0">
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd className="truncate text-sm font-semibold tabular-nums">
                {formatMoney(totals[MONEY_FIELDS[i]!] ?? 0)}
              </dd>
            </div>
          ))}
        </dl>
      ) : null}

      <Sheet open={!!detailRow} onOpenChange={(open) => !open && setDetailRow(null)}>
        <SheetContent side="bottom" className="max-h-[85vh] overflow-y-auto rounded-t-xl p-0">
          <SheetHeader className="border-b border-border px-4 py-4 text-left">
            <SheetTitle className="pr-8 font-head text-xl font-medium uppercase">
              {detailRow?.exhibitor_name || detailRow?.show_name}
            </SheetTitle>
            <SheetDescription className="uppercase">{detailRow?.show_name}</SheetDescription>
          </SheetHeader>
          {detailRow ? (
            <>
              <dl className="divide-y divide-border px-4">
                {EXHIBITOR_FIELDS.filter((f) => f.key !== "show_name" && f.key !== "exhibitor_name").map((f) => (
                  <div key={f.key} className="flex items-center justify-between gap-4 py-2.5 text-sm">
                    <dt className="text-muted-foreground">{f.key === "state" ? "State" : f.label}</dt>
                    <dd className="text-right font-medium uppercase">
                      {detailRow[f.key] || <span className="text-warn normal-case">Missing</span>}
                    </dd>
                  </div>
                ))}
              </dl>
              <div className="flex gap-2 border-t border-border p-4">
                <TwButton className="min-h-11 flex-1" onClick={() => { const r = detailRow; setDetailRow(null); startEdit(r); }}>
                  Edit
                </TwButton>
                <TwButton variant="secondary" className="flex-1" onClick={() => { const r = detailRow; setDetailRow(null); setViewingFiles(r); }}>
                  Files ({detailRow.attachments?.length ?? 0})
                </TwButton>
                <TwButton variant="secondary" className="text-destructive" onClick={() => { const r = detailRow; setDetailRow(null); setPendingDelete(r); }}>
                  Delete
                </TwButton>
              </div>
            </>
          ) : null}
        </SheetContent>
      </Sheet>

      <AlertDialog
        open={pendingDelete !== null}
        onOpenChange={(open) => !open && setPendingDelete(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this shipment?</AlertDialogTitle>
            <AlertDialogDescription>
              {pendingDelete?.exhibitor_name} will be permanently removed. This
              can&apos;t be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={(event) => {
                event.preventDefault();
                if (pendingDelete) deleteMutation.mutate(pendingDelete.id);
              }}
              disabled={deleteMutation.isPending}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <Dialog open={!!viewingFiles} onOpenChange={(o) => !o && setViewingFiles(null)}>
        <DialogContent className="max-w-lg">
          <DialogTitle>Files · {viewingFiles?.exhibitor_name || viewingFiles?.show_name}</DialogTitle>
          <DialogDescription className="sr-only">Attachments on this record.</DialogDescription>
          {viewingFiles ? <AttachmentsField value={viewingFiles.attachments ?? []} readOnly /> : null}
        </DialogContent>
      </Dialog>
      <Sheet
        open={editingId !== null}
        onOpenChange={(open) => {
          if (!open) cancelEdit();
        }}
      >
        <SheetContent
          side="right"
          className="flex w-full flex-col gap-0 p-0 sm:max-w-xl [&>button]:right-4 [&>button]:top-8 [&>button]:-translate-y-1/2 [&>button>svg]:h-6 [&>button>svg]:w-6"
        >
          <SheetHeader className="flex h-16 shrink-0 flex-row items-center border-b border-border bg-card px-4 py-0 sm:px-6">
            <SheetTitle className="font-head text-xl font-medium">Edit shipment</SheetTitle>
            <SheetDescription className="sr-only">Update this shipment.</SheetDescription>
          </SheetHeader>
          <div className="flex min-h-0 flex-1 flex-col">
            {draft ? (
              <ExhibitorForm
                initialValues={draft}
                initialAttachments={exhibitors.find((r) => r.id === editingId)?.attachments ?? []}
                submitLabel="Save changes"
                currentId={editingId ?? undefined}
                pending={saveMutation.isPending}
                onSubmit={(values, attachments) => {
                  if (!editingId) return;
                  const trimmed = Object.fromEntries(
                    Object.entries(values).map(([k, v]) => [k, normalizeValue(v ?? "")]),
                  ) as ExhibitorInput;
                  saveMutation.mutate({ ...trimmed, id: editingId, attachments });
                }}
                onCancel={cancelEdit}
              />
            ) : null}
          </div>
        </SheetContent>
      </Sheet>
    </main>


  );
}
