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
  ArrowUpDown,
  Check,
  ChevronDown,
  ChevronUp,
  Download,

  MoreHorizontal,
  Paperclip,
  Pencil,
  Plus,
  Inbox,
  RefreshCw,
  MapPin,
  Search,
  SlidersHorizontal,

  SearchX,
  Store,
  Users,
  Trash2,
  X,
} from "lucide-react";
import { TwButton, TwInput, twButtonClass } from "@/components/ui/tw";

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

/** Parse loose row dates like "5/19/26" or "2026-05-19" into a timestamp. */
function parseRowDate(value: string | null | undefined) {
  const raw = String(value ?? "").trim();
  if (!raw) return null;
  const iso = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (iso) return Date.UTC(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
  const us = raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  if (us) {
    const year = Number(us[3]);
    return Date.UTC(year < 100 ? 2000 + year : year, Number(us[1]) - 1, Number(us[2]));
  }
  const parsed = Date.parse(raw);
  return Number.isNaN(parsed) ? null : parsed;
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

function SkeletonRows({ rows, columns }: { rows: number; columns: number }) {
  return (
    <>
      {Array.from({ length: rows }).map((_, index) => (
        <tr key={`skeleton-${index}`} className="divide-x divide-border">
          {Array.from({ length: columns }).map((__, cell) => (
            <td key={cell} className="px-3 py-3">
              <Skeleton className="h-4 w-full min-w-12" />
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}

function TrackerSkeleton() {
  return (
    <main className="min-h-screen bg-background">
      <div className="w-full px-4 py-10 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-center gap-3">
          <Skeleton className="h-9 min-w-0 flex-1 rounded-full" />
          <Skeleton className="h-9 w-28 rounded-full" />
          <Skeleton className="h-9 w-32 rounded-full" />
        </div>
        <div className="mt-8 rounded-t-lg bg-card p-4 shadow-sm ring-1 ring-border">
          <div className="space-y-3">
            {Array.from({ length: 8 }).map((_, index) => (
              <Skeleton key={index} className="h-8 w-full" />
            ))}
          </div>
        </div>
      </div>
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
  const [allFiltersOpen, setAllFiltersOpen] = useState(false);
  const [exhibitorFilter, setExhibitorFilter] = useState(showParam ?? "all");

  useEffect(() => {
    setExhibitorFilter(showParam ?? "all");
  }, [showParam]);
  const [userFilter, setUserFilter] = useState("all");
  const [stateFilter, setStateFilter] = useState("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const [sort, setSort] = useState<{ key: FieldKey; dir: "asc" | "desc" } | null>(null);
  const [headerMode, setHeaderMode] = useState<"short" | "full">("short");
  const [valueCase, setValueCase] = useState<ValueCase>("upper");

  useEffect(() => {
    const saved = localStorage.getItem("tracker:valueCase:v3");
    if (saved === "upper" || saved === "sentence") setValueCase(saved);
  }, []);

  const changeValueCase = (mode: ValueCase) => {
    setValueCase(mode);
    localStorage.setItem("tracker:valueCase:v3", mode);
  };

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

  const fromTime = dateFrom ? parseRowDate(dateFrom) : null;
  const toTime = dateTo ? parseRowDate(dateTo) : null;

  const rows = useMemo(() => {
    const filtered = exhibitors.filter((row) => {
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
      if (fromTime !== null || toTime !== null) {
        const shipped = parseRowDate(row.shipping_date);
        if (shipped === null) return false;
        if (fromTime !== null && shipped < fromTime) return false;
        if (toTime !== null && shipped > toTime) return false;
      }
      return activeUserFilter === "all" || row.created_by_initials === activeUserFilter;
    });

    if (!sort) return filtered;
    const factor = sort.dir === "asc" ? 1 : -1;
    return [...filtered].sort((a, b) => {
      const av = (a[sort.key] ?? "").trim().toLowerCase();
      const bv = (b[sort.key] ?? "").trim().toLowerCase();
      if (!av && !bv) return 0;
      if (!av) return 1;
      if (!bv) return -1;
      return av.localeCompare(bv, undefined, { numeric: true, sensitivity: "base" }) * factor;
    });
  }, [
    exhibitors,
    term,
    exhibitorFilter,
    stateFilter,
    fromTime,
    toTime,
    activeUserFilter,
    sort,
  ]);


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
    dateFrom !== "" ||
    dateTo !== "" ||
    term.length > 0;

  const clearFilters = () => {
    setSearch("");
    setUserFilter("all");
    setExhibitorFilter("all");
    setStateFilter("all");
    setDateFrom("");
    setDateTo("");

    if (showParam) {
      navigate({ to: "/", search: {}, replace: true });
    }
  };

  const pageRows = rows;


  const saveMutation = useMutation({
    mutationFn: (values: ExhibitorInput & { id: string; attachments?: Attachment[] }) => update({ data: values }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["exhibitors"] });
      toast.success("Row updated");
      setEditingId(null);
      setDraft(null);
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => remove({ data: { id } }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["exhibitors"] });
      toast.success("Row deleted");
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

  return (
    <main className="min-h-screen bg-background">
      <div className="w-full px-4 py-6 sm:px-6 sm:py-10 lg:px-8">
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="relative order-2 min-w-0 flex-1 sm:order-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <TwInput
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search exhibitors, shows, booths…"
                className="w-full rounded-full pl-9"
                aria-label="Search exhibitors"
              />
            </div>
            <div className="order-1 hidden items-center gap-2 sm:order-2 sm:ml-auto sm:flex">
              <TwButton
                variant="secondary"
                onClick={hardRefresh}
                disabled={refreshing}
                aria-label="Refresh data"
                className="h-9 w-9 shrink-0 justify-center rounded-full p-0"
              >
                <RefreshCw className={cn("h-4 w-4", refreshing && "animate-spin")} />
              </TwButton>
              <TwButton
                variant="secondary"
                onClick={exportCsv}
                aria-label="Export CSV"
                className="h-9 w-9 shrink-0 justify-center rounded-full p-0"
              >
                <Download className="h-4 w-4" />
              </TwButton>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            <TwButton
              variant="secondary"
              onClick={() => setAllFiltersOpen(true)}
              className="order-1 w-[calc(75%-0.125rem)] shrink-0 whitespace-nowrap sm:order-none sm:w-auto"
            >
              <SlidersHorizontal className="h-4 w-4" />
              All filters
            </TwButton>
            <Sheet open={allFiltersOpen} onOpenChange={setAllFiltersOpen}>
              <SheetContent side="bottom" className="max-h-[85vh] overflow-y-auto rounded-t-2xl">
                <SheetHeader>
                  <SheetTitle>All filters</SheetTitle>
                  <SheetDescription>Narrow the list by show, state, user or shipping date.</SheetDescription>
                </SheetHeader>
                <div className="mt-4 flex flex-col gap-3 px-4 pb-4">
            <FilterDropdown
              icon={Store}
              ariaLabel="Filter by show"
              value={exhibitorFilter}
              onChange={setExhibitorFilter}
              className="w-full justify-start [&>span]:flex-1 [&>span]:text-left"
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
              className="w-full justify-start [&>span]:flex-1 [&>span]:text-left"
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
                className="w-full justify-start [&>span]:flex-1 [&>span]:text-left"
                options={[{ value: "all", label: "All users" }, ...userOptions]}
              />
            ) : null}
            <div className="mt-2 flex gap-2">
                    <TwButton variant="secondary" onClick={clearFilters} disabled={!hasFilters} className="flex-1 justify-center">
                      Clear all
                    </TwButton>
                    <TwButton onClick={() => setAllFiltersOpen(false)} className="flex-1 justify-center">
                      Show results
                    </TwButton>
                  </div>
                </div>
              </SheetContent>
            </Sheet>
            <div className="hidden sm:contents">
            <FilterDropdown
              icon={Store}
              ariaLabel="Filter by show"
              value={exhibitorFilter}
              onChange={setExhibitorFilter}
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
                options={[{ value: "all", label: "All users" }, ...userOptions]}
              />
            ) : null}
            </div>
            <div className="order-3 flex w-full flex-wrap gap-2 empty:hidden sm:hidden">
            {[
              exhibitorFilter !== "all" && { key: "show", label: exhibitorFilter, clear: () => setExhibitorFilter("all") },
              stateFilter !== "all" && { key: "state", label: stateFilter, clear: () => setStateFilter("all") },
              isAdmin && userFilter !== "all" && {
                key: "user",
                label: userOptions.find((o) => o.value === userFilter)?.label ?? userFilter,
                clear: () => setUserFilter("all"),
              },
              dateFrom && { key: "from", label: `From ${dateFrom}`, clear: () => setDateFrom("") },
              dateTo && { key: "to", label: `To ${dateTo}`, clear: () => setDateTo("") },
            ]
              .filter((b): b is { key: string; label: string; clear: () => void } => Boolean(b))
              .map((b) => (
                <span
                  key={b.key}
                  className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-primary/10 py-1 pl-3 pr-1 text-xs font-semibold text-foreground sm:hidden"
                >
                  {b.label}
                  <button
                    type="button"
                    onClick={b.clear}
                    aria-label={`Remove ${b.label} filter`}
                    className="inline-flex h-5 w-5 items-center justify-center rounded-full hover:bg-primary/20"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
            <TwButton
              variant="secondary"
              onClick={clearFilters}
              disabled={!hasFilters}
              aria-label="Clear filters"
              className={`order-2 w-[calc(25%-0.375rem)] shrink-0 whitespace-nowrap sm:order-none sm:w-auto ${hasFilters ? "" : "sm:hidden"}`}
            >
              <X className="h-4 w-4" />
              <span className="hidden sm:inline">Clear</span>
            </TwButton>
          </div>
        </div>


        <div className="mt-4 pb-24 sm:hidden">
          {refreshing ? (
            <div className="space-y-2">
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="h-16 animate-pulse rounded-xl bg-muted" />
              ))}
            </div>
          ) : rows.length === 0 ? (
            <div className="rounded-xl border border-border bg-card px-6 py-12 text-center text-sm text-muted-foreground">
              {exhibitors.length === 0 ? "No exhibitors yet." : "No records match your search or filters."}
            </div>
          ) : (
            <>
              <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
                {rows.map((row, i) => {
                  const complete = EXHIBITOR_FIELDS.every((f) => String(row[f.key] ?? "").trim() !== "");
                  return (
                    <li key={row.id}>
                      <button
                        type="button"
                        onClick={() => setDetailRow(row)}
                        className={cn(
                          "grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 px-4 py-3 text-left",
                          complete ? "bg-sheet-green/8" : i % 2 === 1 && "bg-muted/40",
                        )}
                      >
                        <span className="w-6 text-xs tabular-nums text-muted-foreground">{i + 1}</span>
                        <span className="min-w-0">
                          <span className="flex items-center gap-1.5">
                            <span className="truncate text-sm font-semibold text-foreground uppercase">
                              {row.exhibitor_name || row.show_name}
                            </span>
                            {(row.attachments?.length ?? 0) > 0 ? (
                              <Paperclip className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-label="Has attachments" />
                            ) : null}
                          </span>
                          <span className="block truncate text-xs text-muted-foreground uppercase">
                            Booth {row.booth_number || "—"} · {row.show_name}
                          </span>
                        </span>
                        <span className="flex shrink-0 items-center gap-2.5">
                          <span className="text-right">
                            <span className="block text-sm font-semibold tabular-nums text-foreground">
                              {row.actual_revenue || "—"}
                            </span>
                            <span className="block text-[10px] uppercase text-muted-foreground">Revenue</span>
                          </span>
                          <span
                            className={cn(
                              "inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold",
                              avatarTone(row.created_by_initials || "?"),
                            )}
                            aria-label={`Created by ${row.created_by_initials || "—"}`}
                          >
                            {row.created_by_initials || "—"}
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
              <div className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-3 gap-2 border-t border-border bg-card px-3 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] text-center shadow-[0_-4px_12px_-6px_rgb(0_0_0/0.15)]">
                {MONEY_FIELDS.map((key) => (
                  <div key={key} className="min-w-0">
                    <div className="text-[10px] uppercase text-muted-foreground">
                      {EXHIBITOR_FIELDS.find((f) => f.key === key)?.short}
                    </div>
                    <div className="truncate text-sm font-semibold tabular-nums">{formatMoney(totals[key] ?? 0)}</div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>

        <Sheet open={!!detailRow} onOpenChange={(o) => !o && setDetailRow(null)}>
          <SheetContent side="bottom" className="max-h-[85vh] overflow-y-auto rounded-t-2xl p-0">
            <SheetHeader className="border-b border-border px-4 py-4 text-left">
              <SheetTitle className="pr-8 uppercase">{detailRow?.exhibitor_name || detailRow?.show_name}</SheetTitle>
              <SheetDescription className="uppercase">{detailRow?.show_name}</SheetDescription>
            </SheetHeader>
            {detailRow ? (
              <>
                <dl className="divide-y divide-border px-4">
                  {EXHIBITOR_FIELDS.filter((f) => f.key !== "show_name" && f.key !== "exhibitor_name").map((f) => (
                    <div key={f.key} className="flex items-center justify-between gap-4 py-2.5">
                      <dt className="text-xs uppercase text-muted-foreground">{f.label}</dt>
                      <dd className="text-right text-sm font-medium text-foreground uppercase">{detailRow[f.key] || "—"}</dd>
                    </div>
                  ))}
                </dl>
                <div className="flex gap-2 border-t border-border p-4">
                  <TwButton variant="primary" className="flex-1" onClick={() => { const r = detailRow; setDetailRow(null); startEdit(r); }}>
                    <Pencil className="h-4 w-4" /> Edit
                  </TwButton>
                  <TwButton variant="secondary" className="flex-1" onClick={() => { const r = detailRow; setDetailRow(null); setViewingFiles(r); }}>
                    <Paperclip className="h-4 w-4" /> Files ({detailRow.attachments?.length ?? 0})
                  </TwButton>
                  <TwButton variant="danger" onClick={() => { const r = detailRow; setDetailRow(null); setPendingDelete(r); }} aria-label="Delete">
                    <Trash2 className="h-4 w-4" />
                  </TwButton>
                </div>
              </>
            ) : null}
          </SheetContent>
        </Sheet>

        <div className="mt-8 hidden sm:flow-root">
          <div className="block min-w-full align-middle">
            <div className="rounded-t-lg rounded-b-none bg-card shadow-sm ring-1 ring-border">
              <div
                ref={(el) => {
                  if (!el) return;
                  const fit = () => {
                    const head = el.querySelector("thead") as HTMLElement | null;
                    const foot = el.querySelector("tfoot") as HTMLElement | null;
                    const rows = Array.from(el.querySelectorAll("tbody > tr")).slice(0, 20) as HTMLElement[];
                    if (rows.length < 20) { el.style.maxHeight = ""; return; }
                    const h = (head?.offsetHeight ?? 0) + (foot?.offsetHeight ?? 0) + rows.reduce((s, r) => s + r.offsetHeight, 0) + 2;
                    el.style.maxHeight = `${h}px`;
                  };
                  requestAnimationFrame(fit);
                }}
                className="overflow-x-auto overflow-y-auto rounded-t-lg sm:overflow-x-hidden"
              >
                <table className="fluid-table w-full min-w-[1100px] table-auto divide-y divide-border sm:min-w-0">



                  <thead>
                    <tr className="divide-x divide-border">
                      {isAdmin ? (
                        <th
                          scope="col"
                          className="sticky top-0 z-10 w-[64px] min-w-[64px] bg-muted px-3 py-3.5 text-center text-xs font-semibold whitespace-nowrap text-foreground"
                        >
                          <span className="sr-only">User</span>
                        </th>
                      ) : null}
                      <th scope="col" className="sticky top-0 z-10 w-10 bg-muted px-2 py-3.5 text-center text-xs font-semibold whitespace-nowrap text-foreground">#</th>
                      <th scope="col" className="sticky top-0 z-10 w-8 bg-muted px-1 py-3.5 text-center text-xs font-semibold text-foreground"><Paperclip className="mx-auto h-3.5 w-3.5" aria-label="Attachments" /></th>
                      {EXHIBITOR_FIELDS.map((field, index) => {

                        const active = sort?.key === field.key;
                        return (
                          <th
                            key={field.key}
                            scope="col"
                            aria-sort={
                              active
                                ? sort!.dir === "asc"
                                  ? "ascending"
                                  : "descending"
                                : "none"
                            }
                            className={cn(
                              "sticky top-0 z-10 bg-muted px-3 py-3.5 text-left text-xs font-semibold whitespace-nowrap text-foreground",
                            )}
                          >
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => toggleSort(field.key)}
                                className="group inline-flex items-center gap-1 rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                                aria-label={`Sort by ${field.label}`}
                              >
                                <span
                                  className={cn(
                                    valueCase === "upper" && "uppercase",
                                    headerMode === "short" && "tracking-wide",
                                    headerMode === "full" && "md:whitespace-normal",
                                  )}
                                >
                                  {headerMode === "short" ? field.short : field.label}
                                </span>
                                <span
                                  className={cn(
                                    "rounded text-muted-foreground",
                                    !active &&
                                      "hidden group-hover:inline-flex group-focus-visible:inline-flex",
                                  )}
                                >
                                  {active ? (
                                    sort!.dir === "asc" ? (
                                      <ChevronUp className="h-3.5 w-3.5" />
                                    ) : (
                                      <ChevronDown className="h-3.5 w-3.5" />
                                    )
                                  ) : (
                                    <ArrowUpDown className="h-3.5 w-3.5" />
                                  )}
                                </span>
                              </button>
                            </div>
                          </th>
                        );
                      })}

                      <th
                        scope="col"
                        className="sticky top-0 z-10 w-24 min-w-24 bg-muted px-1 py-3.5 text-right text-sm font-semibold whitespace-nowrap text-foreground"
                      >
                        <span className="sr-only">Actions</span>
                      </th>

                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border bg-card">
                    {refreshing ? <SkeletonRows rows={Math.max(pageRows.length, 5)} columns={EXHIBITOR_FIELDS.length + (isAdmin ? 4 : 3)} /> : null}
                    {!refreshing && pageRows.map((row, rowIndex) => {
                      const complete = EXHIBITOR_FIELDS.every((f) => String(row[f.key] ?? "").trim() !== "");
                      return (
                        <tr
                          key={row.id}
                          className={cn(
                            "divide-x divide-border",
                            complete
                              ? "bg-sheet-green/8 hover:bg-sheet-green/15"
                              : cn(rowIndex % 2 === 1 && "bg-muted/40", "hover:bg-muted/60"),
                          )}
                        >
                          {isAdmin ? (
                            <td className="w-[64px] min-w-[64px] px-3 py-2 text-center text-sm whitespace-nowrap">
                              <span className="inline-flex items-center gap-1">
                              <span
                                className={cn(
                                  "inline-flex h-7 w-7 items-center justify-center rounded-full text-[11px] font-semibold",
                                  avatarTone(row.created_by_initials || "?"),
                                )}
                                aria-label={`Created by ${row.created_by_initials || "—"}`}
                              >
                                {row.created_by_initials || "—"}
                              </span>
                              
                              </span>

                            </td>
                          ) : null}
                          <td className="w-10 px-2 py-2 text-center text-sm whitespace-nowrap text-muted-foreground tabular-nums">
                            <span className="inline-flex items-center gap-1">
                              {rowIndex + 1}
                              
                            </span>
                          </td>
                          <td className="w-8 px-1 py-2 text-center text-sm">
                            {(row.attachments?.length ?? 0) > 0 ? (
                              <button
                                type="button"
                                onClick={() => setViewingFiles(row)}
                                aria-label={`${row.attachments.length} attachment${row.attachments.length === 1 ? "" : "s"}`}
                                className="inline-flex text-foreground"
                              >
                                <Paperclip className="h-3.5 w-3.5" />
                              </button>
                            ) : null}
                          </td>
                          {EXHIBITOR_FIELDS.map((field, index) => (

                            <td
                              key={field.key}
                              className={cn(
                                "px-3 py-2 text-sm whitespace-nowrap text-foreground",
                                index === 0 && "font-medium text-foreground",
                              )}
                            >
                              {row[field.key] ? (
                                <Num caseMode={valueCase} highlight={search}>
                                  {row[field.key]}
                                </Num>
                              ) : (
                                <span className="text-muted-foreground/50">—</span>
                              )}
                            </td>
                          ))}
                          <td className="w-24 min-w-24 px-1 py-2 text-center text-sm whitespace-nowrap">
                            {(
                              <div className="flex justify-center gap-1">
                                <DropdownMenu>
                                  <DropdownMenuTrigger asChild>
                                    <button
                                      type="button"
                                      className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-border text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus:outline-2 focus:-outline-offset-2 focus:outline-primary"
                                      aria-label={`Actions for ${row.exhibitor_name}`}
                                    >
                                      <MoreHorizontal className="h-4 w-4" />
                                    </button>
                                  </DropdownMenuTrigger>

                                  <DropdownMenuContent align="end" className="w-36">
                                    <DropdownMenuItem
                                      className="cursor-pointer"
                                      onSelect={() => startEdit(row)}
                                    >
                                      <Pencil className="mr-2 h-4 w-4" />
                                      Edit
                                    </DropdownMenuItem>
                                    <DropdownMenuItem
                                      className="cursor-pointer"
                                      onSelect={() => setViewingFiles(row)}
                                    >
                                      <Paperclip className="mr-2 h-4 w-4" />
                                      Files ({row.attachments?.length ?? 0})
                                    </DropdownMenuItem>
                                    <DropdownMenuItem
                                      className="cursor-pointer text-destructive focus:text-destructive"
                                      disabled={deleteMutation.isPending}
                                      onSelect={() => setPendingDelete(row)}
                                    >
                                      <Trash2 className="mr-2 h-4 w-4" />
                                      Delete
                                    </DropdownMenuItem>
                                  </DropdownMenuContent>
                                </DropdownMenu>
                              </div>

                            )}
                          </td>
                        </tr>
                      );
                    })}
                    {!refreshing && pageRows.length === 0 ? (
                      <tr>
                        <td
                          colSpan={EXHIBITOR_FIELDS.length + (isAdmin ? 4 : 3)}
                          className="px-6 py-16 text-center"
                        >
                          {exhibitors.length === 0 ? (
                            <div className="mx-auto max-w-sm">
                              <Inbox
                                className="mx-auto h-10 w-10 text-muted-foreground/40"
                                aria-hidden="true"
                              />
                              <h3 className="mt-3 text-sm font-semibold text-foreground">
                                No exhibitors yet
                              </h3>
                              <p className="mt-1 text-sm text-muted-foreground">
                                Add your first exhibitor to start tracking PAFs, quotes, and
                                receiver numbers.
                              </p>
                              <button type="button" onClick={openCreate} className={cn(twButtonClass("primary"), "mt-5")}>
                                <Plus className="-ml-0.5 h-4 w-4" />
                                Add exhibitor
                              </button>
                            </div>
                          ) : (
                            <div className="mx-auto max-w-sm">
                              <SearchX
                                className="mx-auto h-10 w-10 text-muted-foreground/40"
                                aria-hidden="true"
                              />
                              <h3 className="mt-3 text-sm font-semibold text-foreground">
                                No matching exhibitors
                              </h3>
                              <p className="mt-1 text-sm text-muted-foreground">
                                No records match your current search or filters. Try a different
                                term or clear the filters.
                              </p>
                              <TwButton
                                variant="secondary"
                                className="mt-5"
                                disabled={!hasFilters}
                                onClick={clearFilters}
                              >
                                <X className="-ml-0.5 h-4 w-4" />
                                Clear search and filters
                              </TwButton>
                            </div>
                          )}
                        </td>
                      </tr>
                    ) : null}
                  </tbody>
                  {rows.length > 0 ? (
                    <tfoot className="border-t-2 border-border bg-muted/60 font-semibold">
                      <tr className="divide-x divide-border">
                        <td className="px-3 py-2.5 text-xs uppercase text-muted-foreground" colSpan={isAdmin ? 4 : 3}>
                          Total
                        </td>
                        {EXHIBITOR_FIELDS.slice(1).map((field) => (
                          <td key={field.key} className="whitespace-nowrap px-3 py-2.5 text-sm">
                            {(MONEY_FIELDS as readonly string[]).includes(field.key) ? (
                              <Num>{formatMoney(totals[field.key] ?? 0)}</Num>
                            ) : null}
                          </td>
                        ))}
                        <td className="px-3 py-2.5" />
                      </tr>
                    </tfoot>
                  ) : null}
                </table>
              </div>



            </div>
          </div>
        </div>
      </div>
      <AlertDialog
        open={pendingDelete !== null}
        onOpenChange={(open) => !open && setPendingDelete(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this exhibitor?</AlertDialogTitle>
            <AlertDialogDescription>
              {pendingDelete?.exhibitor_name} will be permanently removed. This
              can&apos;t be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="rounded-full">Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="rounded-full bg-destructive text-destructive-foreground hover:bg-destructive/90"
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
            <SheetTitle className="text-base font-semibold">Edit exhibitor</SheetTitle>
            <SheetDescription className="sr-only">Update this exhibitor record.</SheetDescription>
          </SheetHeader>
          <div className="flex min-h-0 flex-1 flex-col">
            {draft ? (
              <ExhibitorForm
                initialValues={draft}
                initialAttachments={exhibitors.find((r) => r.id === editingId)?.attachments ?? []}
                submitLabel="Save Changes"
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
