"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { FeedbackToast } from "@/app/components/feedback";
import { Pagination, TABLE_PAGE_SIZE } from "@/app/components/pagination";
import { TableAction } from "@/app/components/table-action";
import { LogoutButton } from "@/app/dashboard/logout-button";
import { apiErrorMessage } from "@/lib/client/api-error";
import type { ModuleActionAccess } from "@/lib/server/module-access";

type StorageType = "video" | "sermon_topic";
type StorageItem = {
  id: number;
  itemType: StorageType;
  title: string;
  description: string | null;
  speaker: string | null;
  itemDate: string | null;
  externalUrl: string | null;
  videoUrl: string | null;
  fileMime: string | null;
  fileSize: number | null;
  singers: string | null;
  sermonTypeId: number | null;
  sermonTypeName: string | null;
  folderId: number | null;
  folderName: string | null;
  seriesId: number | null;
  seriesName: string | null;
  createdAt: string;
};
type StorageCollection = { id: number; name: string };
type Draft = {
  itemType: StorageType;
  title: string;
  singers: string;
  sermonTypeId: string;
  folderId: string;
  seriesId: string;
  description: string;
  speaker: string;
  itemDate: string;
  externalUrl: string;
};

const emptyDraft = (itemType: StorageType): Draft => ({
  itemType,
  title: "",
  singers: "",
  sermonTypeId: "",
  folderId: "",
  seriesId: "",
  description: "",
  speaker: "",
  itemDate: "",
  externalUrl: "",
});

function formatFileSize(bytes: number | null) {
  if (!bytes) return "";
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function StorageWorkspace({
  displayName,
  permissions,
}: {
  displayName: string;
  permissions: ModuleActionAccess;
}) {
  const [activeTab, setActiveTab] = useState<StorageType>("video");
  const [query, setQuery] = useState("");
  const [folderFilter, setFolderFilter] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [seriesFilter, setSeriesFilter] = useState("");
  const [sort, setSort] = useState("date_desc");
  const [items, setItems] = useState<StorageItem[]>([]);
  const [folders, setFolders] = useState<StorageCollection[]>([]);
  const [series, setSeries] = useState<StorageCollection[]>([]);
  const [addingCollection, setAddingCollection] = useState<
    "folder" | "series" | "sermon_type" | null
  >(null);
  const [collectionName, setCollectionName] = useState("");
  const [sermonTypes, setSermonTypes] = useState<StorageCollection[]>([]);
  const [duplicateItemId, setDuplicateItemId] = useState<number | null>(null);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [editing, setEditing] = useState<StorageItem | null>(null);
  const [video, setVideo] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [deleteCandidate, setDeleteCandidate] = useState<StorageItem | null>(null);
  const pageCount = Math.max(1, Math.ceil(items.length / TABLE_PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const pageItems = items.slice((currentPage - 1) * TABLE_PAGE_SIZE, currentPage * TABLE_PAGE_SIZE);
  const columnCount = activeTab === "video" ? 6 : 7;

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({ type: activeTab, q: query, sort });
      if (duplicateItemId) params.set("itemId", String(duplicateItemId));
      if (activeTab === "video" && folderFilter) params.set("folderId", folderFilter);
      if (activeTab === "sermon_topic" && typeFilter) params.set("sermonTypeId", typeFilter);
      if (activeTab === "sermon_topic" && seriesFilter) params.set("seriesId", seriesFilter);
      const response = await fetch(`/api/storage?${params}`, { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(apiErrorMessage(data, "Could not load Storage."));
      setItems(data.items as StorageItem[]);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load Storage.");
    } finally {
      setLoading(false);
    }
  }, [activeTab, duplicateItemId, folderFilter, query, seriesFilter, sort, typeFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    void (async () => {
      try {
        const response = await fetch("/api/storage/collections", { cache: "no-store" });
        const data = await response.json();
        if (!response.ok)
          throw new Error(apiErrorMessage(data, "Could not load folders and series."));
        setFolders(data.folders as StorageCollection[]);
        setSeries(data.series as StorageCollection[]);
        setSermonTypes(data.sermonTypes as StorageCollection[]);
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : "Could not load folders and series.");
      }
    })();
  }, []);

  function openCreate() {
    setEditing(null);
    setDuplicateItemId(null);
    setVideo(null);
    setDraft(emptyDraft(activeTab));
  }

  function openEdit(item: StorageItem) {
    setEditing(item);
    setDuplicateItemId(null);
    setVideo(null);
    setDraft({
      itemType: item.itemType,
      title: item.title,
      singers: item.singers ?? "",
      sermonTypeId: item.sermonTypeId ? String(item.sermonTypeId) : "",
      folderId: item.folderId ? String(item.folderId) : "",
      seriesId: item.seriesId ? String(item.seriesId) : "",
      description: item.description ?? "",
      speaker: item.speaker ?? "",
      itemDate: item.itemDate ?? "",
      externalUrl: item.externalUrl ?? "",
    });
  }

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft) return;
    if (draft.itemType === "video" && !video && !draft.externalUrl.trim() && !editing?.videoUrl) {
      setError("Choose an MP4 or WebM video, or enter a secure video link.");
      return;
    }
    setSaving(true);
    setError("");
    setNotice("");
    const form = new FormData();
    form.set("title", draft.title);
    form.set("singers", draft.singers);
    form.set("sermonTypeId", draft.sermonTypeId);
    form.set("folderId", draft.folderId);
    form.set("seriesId", draft.seriesId);
    form.set("description", draft.description);
    form.set("speaker", draft.speaker);
    form.set("itemDate", draft.itemDate);
    form.set("externalUrl", video ? "" : draft.externalUrl);
    if (video) form.set("video", video);
    if (!editing) form.set("itemType", draft.itemType);
    try {
      const response = await fetch(editing ? `/api/storage/${editing.id}` : "/api/storage", {
        method: editing ? "PATCH" : "POST",
        body: form,
      });
      const data = await response.json();
      if (!response.ok)
        throw new Error(
          apiErrorMessage(data, editing ? "Could not update item." : "Could not save item."),
        );
      if (data.duplicate && data.item) {
        const existing = data.item as StorageItem;
        setDraft(null);
        setEditing(null);
        setActiveTab(existing.itemType);
        setQuery(existing.title);
        setFolderFilter("");
        setTypeFilter("");
        setSeriesFilter("");
        setSort("date_desc");
        setPage(1);
        setItems([existing]);
        setDuplicateItemId(existing.id);
        setNotice("A matching record already exists. It is displayed below.");
        return;
      }
      setDraft(null);
      setEditing(null);
      setVideo(null);
      setDuplicateItemId(null);
      setNotice(editing ? "Storage item updated." : "Storage item added.");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save the item.");
    } finally {
      setSaving(false);
    }
  }

  async function createCollection() {
    if (!addingCollection) return;
    try {
      const response = await fetch("/api/storage/collections", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ collectionType: addingCollection, name: collectionName }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(apiErrorMessage(data, "Could not add this option."));
      const collection = data.collection as StorageCollection & {
        collectionType: "folder" | "series" | "sermon_type";
      };
      if (collection.collectionType === "folder") {
        setFolders((current) =>
          [...current, collection].sort((a, b) => a.name.localeCompare(b.name)),
        );
        setDraft((current) =>
          current ? { ...current, folderId: String(collection.id) } : current,
        );
      } else if (collection.collectionType === "series") {
        setSeries((current) =>
          [...current, collection].sort((a, b) => a.name.localeCompare(b.name)),
        );
        setDraft((current) =>
          current ? { ...current, seriesId: String(collection.id) } : current,
        );
      } else {
        setSermonTypes((current) =>
          [...current, collection].sort((a, b) => a.name.localeCompare(b.name)),
        );
        setDraft((current) =>
          current ? { ...current, sermonTypeId: String(collection.id) } : current,
        );
      }
      setNotice(
        `${addingCollection === "folder" ? "Folder" : addingCollection === "series" ? "Series" : "Type"} added.`,
      );
      setAddingCollection(null);
      setCollectionName("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not add this option.");
    }
  }

  async function remove(item: StorageItem) {
    setBusyId(item.id);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`/api/storage/${item.id}`, { method: "DELETE" });
      const data = await response.json();
      if (!response.ok)
        throw new Error(apiErrorMessage(data, "Could not move item to recycle bin."));
      setNotice("Storage item moved to the recycle bin.");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not remove item.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <main className="min-h-screen bg-stone-50 text-stone-900">
      <FeedbackToast message={error} kind="error" onDismiss={() => setError("")} />
      <FeedbackToast message={notice} kind="success" onDismiss={() => setNotice("")} />
      <header className="border-b border-stone-200 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-5 py-4 sm:px-8">
          <Link href="/dashboard" className="flex items-center gap-3">
            <span className="grid size-10 place-items-center rounded-xl bg-indigo-50 text-indigo-900">
              <svg
                aria-hidden="true"
                className="size-6"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.7"
              >
                <path d="M4 5h16v14H4zM8 5V3m8 2V3M4 10h16" />
                <path d="m10 13 5 2.5-5 2.5z" />
              </svg>
            </span>
            <span>
              <span className="block text-sm font-semibold">MBC Management</span>
              <span className="block text-xs text-stone-500">Storage</span>
            </span>
          </Link>
          <div className="flex items-center gap-3">
            <span className="hidden text-sm text-stone-600 sm:inline">{displayName}</span>
            <LogoutButton />
          </div>
        </div>
      </header>
      <div className="mx-auto max-w-7xl px-5 py-7 sm:px-8">
        <Link href="/dashboard" className="text-sm font-medium text-emerald-800 hover:underline">
          ← Back to workspace
        </Link>
        <div className="mt-5 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-emerald-800">
              Media library
            </p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight">Storage</h1>
            <p className="mt-2 text-sm text-stone-500">
              Find Special Number videos and sermon topics in one place.
            </p>
          </div>
          {permissions.create && (
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800"
            >
              <svg
                aria-hidden="true"
                className="size-4"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
              >
                <path d="M12 5v14m-7-7h14" />
              </svg>
              Add {activeTab === "video" ? "video" : "sermon topic"}
            </button>
          )}
        </div>

        <section className="mt-6 rounded-2xl border border-stone-200 bg-white p-4 shadow-sm sm:p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div
              className="inline-flex w-fit rounded-xl border border-stone-200 bg-stone-50 p-1"
              aria-label="Storage categories"
            >
              <button
                type="button"
                aria-pressed={activeTab === "video"}
                onClick={() => {
                  setPage(1);
                  setDuplicateItemId(null);
                  setActiveTab("video");
                  setFolderFilter("");
                  setTypeFilter("");
                  setSeriesFilter("");
                  setSort("date_desc");
                }}
                className={`inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium ${activeTab === "video" ? "bg-indigo-900 text-white" : "text-stone-600 hover:bg-white"}`}
              >
                <svg
                  aria-hidden="true"
                  className="size-4"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                >
                  <rect x="3" y="5" width="18" height="14" rx="2" />
                  <path d="m10 9 5 3-5 3z" />
                </svg>
                Special Number videos
              </button>
              <button
                type="button"
                aria-pressed={activeTab === "sermon_topic"}
                onClick={() => {
                  setPage(1);
                  setDuplicateItemId(null);
                  setActiveTab("sermon_topic");
                  setFolderFilter("");
                  setTypeFilter("");
                  setSeriesFilter("");
                  setSort("date_desc");
                }}
                className={`inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium ${activeTab === "sermon_topic" ? "bg-indigo-900 text-white" : "text-stone-600 hover:bg-white"}`}
              >
                <svg
                  aria-hidden="true"
                  className="size-4"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                >
                  <path d="M5 4h14v16H5zM8 8h8M8 12h8M8 16h5" />
                </svg>
                Sermon topics
              </button>
            </div>
            <div className="grid gap-2 sm:grid-cols-2 lg:flex lg:flex-wrap lg:justify-end">
              {activeTab === "video" ? (
                <label>
                  <span className="sr-only">Filter by folder</span>
                  <select
                    aria-label="Filter by folder"
                    value={folderFilter}
                    onChange={(event) => {
                      setPage(1);
                      setDuplicateItemId(null);
                      setFolderFilter(event.target.value);
                    }}
                    className="w-full rounded-xl border border-stone-200 bg-white px-3 py-2.5 text-sm lg:w-44"
                  >
                    <option value="">All folders</option>
                    {folders.map((folder) => (
                      <option key={folder.id} value={folder.id}>
                        {folder.name}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <>
                  <label>
                    <span className="sr-only">Filter by sermon type</span>
                    <select
                      aria-label="Filter by sermon type"
                      value={typeFilter}
                      onChange={(event) => {
                        setPage(1);
                        setDuplicateItemId(null);
                        setTypeFilter(event.target.value);
                      }}
                      className="w-full rounded-xl border border-stone-200 bg-white px-3 py-2.5 text-sm lg:w-44"
                    >
                      <option value="">All types</option>
                      {sermonTypes.map((type) => (
                        <option key={type.id} value={type.id}>
                          {type.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    <span className="sr-only">Filter by series</span>
                    <select
                      aria-label="Filter by series"
                      value={seriesFilter}
                      onChange={(event) => {
                        setPage(1);
                        setDuplicateItemId(null);
                        setSeriesFilter(event.target.value);
                      }}
                      className="w-full rounded-xl border border-stone-200 bg-white px-3 py-2.5 text-sm lg:w-44"
                    >
                      <option value="">All series</option>
                      {series.map((entry) => (
                        <option key={entry.id} value={entry.id}>
                          {entry.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </>
              )}
              <label>
                <span className="sr-only">Sort Storage items</span>
                <select
                  aria-label="Sort Storage items"
                  value={sort}
                  onChange={(event) => {
                    setPage(1);
                    setDuplicateItemId(null);
                    setSort(event.target.value);
                  }}
                  className="w-full rounded-xl border border-stone-200 bg-white px-3 py-2.5 text-sm lg:w-48"
                >
                  <option value="date_desc">Newest date</option>
                  <option value="date_asc">Oldest date</option>
                  {activeTab === "video" ? (
                    <>
                      <option value="title_asc">Song title A to Z</option>
                      <option value="title_desc">Song title Z to A</option>
                      <option value="singers_asc">Singers A to Z</option>
                      <option value="folder_asc">Folder A to Z</option>
                    </>
                  ) : (
                    <>
                      <option value="title_asc">Topic A to Z</option>
                      <option value="title_desc">Topic Z to A</option>
                      <option value="type_asc">Type A to Z</option>
                      <option value="series_asc">Series A to Z</option>
                      <option value="speaker_asc">Speaker A to Z</option>
                    </>
                  )}
                </select>
              </label>
              <label className="sm:col-span-2 lg:col-span-1">
                <span className="sr-only">Search Storage</span>
                <input
                  value={query}
                  onChange={(event) => {
                    setPage(1);
                    setDuplicateItemId(null);
                    setQuery(event.target.value);
                  }}
                  placeholder="Search title, singer, or speaker..."
                  className="w-full rounded-xl border border-stone-200 px-4 py-2.5 text-sm outline-none focus:border-emerald-700 lg:w-64"
                />
              </label>
            </div>
          </div>

          <div className="mt-5 overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead>
                <tr className="border-b border-stone-100 text-xs uppercase tracking-wide text-stone-400">
                  {activeTab === "video" ? (
                    <>
                      <th className="px-3 py-3 font-medium">Song title</th>
                      <th className="px-3 py-3 font-medium">Singers</th>
                      <th className="px-3 py-3 font-medium">Folder</th>
                      <th className="px-3 py-3 font-medium">Date</th>
                      <th className="px-3 py-3 font-medium">Media</th>
                    </>
                  ) : (
                    <>
                      <th className="px-3 py-3 font-medium">Topic</th>
                      <th className="px-3 py-3 font-medium">Type</th>
                      <th className="px-3 py-3 font-medium">Series</th>
                      <th className="px-3 py-3 font-medium">Speaker</th>
                      <th className="px-3 py-3 font-medium">Date</th>
                      <th className="px-3 py-3 font-medium">Canva</th>
                    </>
                  )}
                  <th className="sticky right-0 bg-white px-3 py-3 text-right font-medium">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td className="px-3 py-12 text-center text-stone-500" colSpan={columnCount}>
                      Loading Storage...
                    </td>
                  </tr>
                ) : items.length === 0 ? (
                  <tr>
                    <td className="px-3 py-12 text-center" colSpan={columnCount}>
                      <p className="font-medium">
                        No {activeTab === "video" ? "videos" : "sermon topics"} found
                      </p>
                      <p className="mt-1 text-stone-500">
                        {query ? "Try a different search." : "New items will appear here."}
                      </p>
                    </td>
                  </tr>
                ) : (
                  pageItems.map((item) => (
                    <tr
                      key={item.id}
                      className={`border-b border-stone-50 last:border-0 ${duplicateItemId === item.id ? "bg-amber-50" : ""}`}
                    >
                      {activeTab === "video" ? (
                        <>
                          <td className="max-w-sm px-3 py-4">
                            <p className="font-medium">{item.title}</p>
                            {item.description && (
                              <p className="mt-1 line-clamp-2 text-xs leading-5 text-stone-500">
                                {item.description}
                              </p>
                            )}
                          </td>
                          <td className="px-3 py-4 text-stone-600">{item.singers || "—"}</td>
                          <td className="px-3 py-4 text-stone-600">{item.folderName || "—"}</td>
                          <td className="px-3 py-4 text-stone-600">
                            {item.itemDate
                              ? new Date(`${item.itemDate}T00:00:00`).toLocaleDateString()
                              : "—"}
                          </td>
                          <td className="px-3 py-4">
                            {item.videoUrl ? (
                              <a
                                href={item.videoUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 font-semibold text-indigo-800 hover:underline"
                              >
                                <svg
                                  aria-hidden="true"
                                  className="size-4"
                                  viewBox="0 0 24 24"
                                  fill="none"
                                  stroke="currentColor"
                                  strokeWidth="1.8"
                                >
                                  <path d="m9 6 10 6-10 6z" />
                                </svg>
                                Open video
                                <span className="sr-only">({formatFileSize(item.fileSize)})</span>
                              </a>
                            ) : item.externalUrl ? (
                              <a
                                href={item.externalUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="font-semibold text-indigo-800 hover:underline"
                              >
                                Open video link
                              </a>
                            ) : (
                              <span className="text-stone-400">Not available</span>
                            )}
                          </td>
                        </>
                      ) : (
                        <>
                          <td className="max-w-sm px-3 py-4">
                            <p className="font-medium">{item.title}</p>
                            {item.description && (
                              <p className="mt-1 line-clamp-2 text-xs leading-5 text-stone-500">
                                {item.description}
                              </p>
                            )}
                          </td>
                          <td className="px-3 py-4 text-stone-600">{item.sermonTypeName || "—"}</td>
                          <td className="px-3 py-4 text-stone-600">{item.seriesName || "—"}</td>
                          <td className="px-3 py-4 text-stone-600">{item.speaker || "—"}</td>
                          <td className="px-3 py-4 text-stone-600">
                            {item.itemDate
                              ? new Date(`${item.itemDate}T00:00:00`).toLocaleDateString()
                              : "—"}
                          </td>
                          <td className="px-3 py-4">
                            {item.externalUrl ? (
                              <a
                                href={item.externalUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="font-semibold text-indigo-800 hover:underline"
                              >
                                Open Canva
                              </a>
                            ) : (
                              <span className="text-stone-400">Not available</span>
                            )}
                          </td>
                        </>
                      )}
                      <td className="sticky right-0 bg-white px-3 py-3">
                        <div className="flex justify-end gap-2">
                          {permissions.update && (
                            <TableAction
                              icon="edit"
                              label={`Edit ${item.title}`}
                              tone="blue"
                              onClick={() => openEdit(item)}
                            />
                          )}
                          {permissions.delete && (
                            <TableAction
                              icon="delete"
                              label={`Move ${item.title} to recycle bin`}
                              tone="red"
                              disabled={busyId === item.id}
                              onClick={() => setDeleteCandidate(item)}
                            />
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
            {!loading && items.length > 0 && (
              <Pagination
                currentPage={currentPage}
                totalItems={items.length}
                onPageChange={setPage}
                itemLabel={activeTab === "video" ? "videos" : "sermon topics"}
              />
            )}
          </div>
        </section>
      </div>

      {deleteCandidate && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/50 p-4"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && busyId === null) {
              setDeleteCandidate(null);
            }
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="storage-delete-title"
            className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl sm:p-6"
          >
            <div className="flex items-start gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-red-50 text-red-700">
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  className="h-5 w-5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M4 7h16M9 7V4h6v3m3 0-.8 13H6.8L6 7m4 4v5m4-5v5"
                  />
                </svg>
              </span>
              <div>
                <h2 id="storage-delete-title" className="text-lg font-semibold">
                  Move to recycle bin?
                </h2>
                <p className="mt-1 text-sm text-stone-600">
                  This Storage item will be moved to the recycle bin, where an admin can restore it
                  for 30 days.
                </p>
                <p className="mt-3 rounded-lg bg-stone-50 px-3 py-2 text-sm font-medium text-stone-800">
                  {deleteCandidate.title}
                </p>
              </div>
            </div>
            <div className="mt-6 flex justify-end gap-2">
              <button
                type="button"
                disabled={busyId !== null}
                onClick={() => setDeleteCandidate(null)}
                className="rounded-xl border border-stone-200 px-4 py-2.5 text-sm font-medium hover:bg-stone-50 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyId !== null}
                onClick={() => {
                  const item = deleteCandidate;
                  setDeleteCandidate(null);
                  void remove(item);
                }}
                className="inline-flex items-center gap-2 rounded-xl bg-red-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-red-800 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  className="h-4 w-4"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M4 7h16M9 7V4h6v3m3 0-.8 13H6.8L6 7m4 4v5m4-5v5"
                  />
                </svg>
                Move to recycle bin
              </button>
            </div>
          </section>
        </div>
      )}

      {draft && (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-stone-950/45 p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !saving) {
              setDraft(null);
              setAddingCollection(null);
            }
          }}
          role="presentation"
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="storage-form-title"
            className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white p-5 shadow-xl sm:p-6"
          >
            <h2 id="storage-form-title" className="text-xl font-semibold">
              {editing ? "Edit" : "Add"}{" "}
              {draft.itemType === "video" ? "Special Number video" : "sermon topic"}
            </h2>
            {!editing && (
              <label className="mt-4 block text-sm font-medium">
                Content type
                <select
                  value={draft.itemType}
                  onChange={(event) => {
                    setDraft(emptyDraft(event.target.value as StorageType));
                    setVideo(null);
                  }}
                  className="mt-1.5 w-full rounded-xl border border-stone-200 bg-white px-3 py-2.5"
                >
                  <option value="video">Special Number video</option>
                  <option value="sermon_topic">Sermon topic</option>
                </select>
              </label>
            )}
            <form onSubmit={(event) => void save(event)} className="mt-4 space-y-4">
              <label className="block text-sm font-medium">
                {draft.itemType === "video" ? "Song title" : "Topic"}
                <input
                  required
                  maxLength={200}
                  value={draft.title}
                  onChange={(event) => setDraft({ ...draft, title: event.target.value })}
                  className="mt-1.5 w-full rounded-xl border border-stone-200 px-3 py-2.5"
                />
              </label>
              {draft.itemType === "video" ? (
                <>
                  <label className="block text-sm font-medium">
                    Singers
                    <input
                      maxLength={500}
                      value={draft.singers}
                      onChange={(event) => setDraft({ ...draft, singers: event.target.value })}
                      className="mt-1.5 w-full rounded-xl border border-stone-200 px-3 py-2.5"
                      placeholder="Add singer names"
                    />
                  </label>
                  <label className="block text-sm font-medium">
                    Folder
                    <div className="mt-1.5 flex gap-2">
                      <select
                        value={draft.folderId}
                        onChange={(event) => setDraft({ ...draft, folderId: event.target.value })}
                        className="min-w-0 flex-1 rounded-xl border border-stone-200 bg-white px-3 py-2.5"
                      >
                        <option value="">No folder</option>
                        {folders.map((folder) => (
                          <option key={folder.id} value={folder.id}>
                            {folder.name}
                          </option>
                        ))}
                      </select>
                      {permissions.create && (
                        <button
                          type="button"
                          onClick={() => {
                            setAddingCollection("folder");
                            setCollectionName("");
                          }}
                          className="shrink-0 rounded-xl border border-stone-200 px-3 text-sm font-medium text-indigo-900 hover:bg-indigo-50"
                        >
                          + Add folder
                        </button>
                      )}
                    </div>
                    {addingCollection === "folder" && (
                      <div className="mt-2 flex gap-2">
                        <input
                          autoFocus
                          maxLength={120}
                          value={collectionName}
                          onChange={(event) => setCollectionName(event.target.value)}
                          placeholder="Folder name"
                          className="min-w-0 flex-1 rounded-xl border border-stone-200 px-3 py-2 text-sm"
                        />
                        <button
                          type="button"
                          disabled={!collectionName.trim()}
                          onClick={() => void createCollection()}
                          className="rounded-xl bg-indigo-900 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => setAddingCollection(null)}
                          className="rounded-xl border border-stone-200 px-3 py-2 text-sm"
                        >
                          Cancel
                        </button>
                      </div>
                    )}
                  </label>
                </>
              ) : (
                <>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <label className="block text-sm font-medium">
                      Type (optional)
                      <div className="mt-1.5 flex gap-2">
                        <select
                          value={draft.sermonTypeId}
                          onChange={(event) =>
                            setDraft({ ...draft, sermonTypeId: event.target.value })
                          }
                          className="min-w-0 flex-1 rounded-xl border border-stone-200 bg-white px-3 py-2.5"
                        >
                          <option value="">No type</option>
                          {sermonTypes.map((type) => (
                            <option key={type.id} value={type.id}>
                              {type.name}
                            </option>
                          ))}
                        </select>
                        {permissions.create && (
                          <button
                            type="button"
                            onClick={() => {
                              setAddingCollection("sermon_type");
                              setCollectionName("");
                            }}
                            className="shrink-0 rounded-xl border border-stone-200 px-3 text-sm font-medium text-indigo-900 hover:bg-indigo-50"
                          >
                            + Add type
                          </button>
                        )}
                      </div>
                      {addingCollection === "sermon_type" && (
                        <div className="mt-2 flex gap-2">
                          <input
                            autoFocus
                            maxLength={120}
                            value={collectionName}
                            onChange={(event) => setCollectionName(event.target.value)}
                            placeholder="Type name"
                            className="min-w-0 flex-1 rounded-xl border border-stone-200 px-3 py-2 text-sm"
                          />
                          <button
                            type="button"
                            disabled={!collectionName.trim()}
                            onClick={() => void createCollection()}
                            className="rounded-xl bg-indigo-900 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => setAddingCollection(null)}
                            className="rounded-xl border border-stone-200 px-3 py-2 text-sm"
                          >
                            Cancel
                          </button>
                        </div>
                      )}
                    </label>
                    <label className="block text-sm font-medium">
                      Series
                      <div className="mt-1.5 flex gap-2">
                        <select
                          value={draft.seriesId}
                          onChange={(event) => setDraft({ ...draft, seriesId: event.target.value })}
                          className="min-w-0 flex-1 rounded-xl border border-stone-200 bg-white px-3 py-2.5"
                        >
                          <option value="">No series</option>
                          {series.map((entry) => (
                            <option key={entry.id} value={entry.id}>
                              {entry.name}
                            </option>
                          ))}
                        </select>
                        {permissions.create && (
                          <button
                            type="button"
                            onClick={() => {
                              setAddingCollection("series");
                              setCollectionName("");
                            }}
                            className="shrink-0 rounded-xl border border-stone-200 px-3 text-sm font-medium text-indigo-900 hover:bg-indigo-50"
                          >
                            + Add series
                          </button>
                        )}
                      </div>
                      {addingCollection === "series" && (
                        <div className="mt-2 flex gap-2">
                          <input
                            autoFocus
                            maxLength={120}
                            value={collectionName}
                            onChange={(event) => setCollectionName(event.target.value)}
                            placeholder="Series name"
                            className="min-w-0 flex-1 rounded-xl border border-stone-200 px-3 py-2 text-sm"
                          />
                          <button
                            type="button"
                            disabled={!collectionName.trim()}
                            onClick={() => void createCollection()}
                            className="rounded-xl bg-indigo-900 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => setAddingCollection(null)}
                            className="rounded-xl border border-stone-200 px-3 py-2 text-sm"
                          >
                            Cancel
                          </button>
                        </div>
                      )}
                    </label>
                  </div>
                  <label className="block text-sm font-medium">
                    Speaker
                    <input
                      maxLength={160}
                      value={draft.speaker}
                      onChange={(event) => setDraft({ ...draft, speaker: event.target.value })}
                      className="mt-1.5 w-full rounded-xl border border-stone-200 px-3 py-2.5"
                    />
                  </label>
                </>
              )}
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block text-sm font-medium">
                  Date
                  <input
                    type="date"
                    value={draft.itemDate}
                    onChange={(event) => setDraft({ ...draft, itemDate: event.target.value })}
                    className="mt-1.5 w-full rounded-xl border border-stone-200 px-3 py-2.5"
                  />
                </label>
              </div>
              {draft.itemType === "video" && (
                <label className="block text-sm font-medium">
                  Video file (MP4 or WebM, up to 100 MB)
                  <input
                    type="file"
                    accept="video/mp4,video/webm,.mp4,.webm"
                    onChange={(event) => {
                      const selected = event.target.files?.[0] ?? null;
                      setVideo(selected);
                      if (selected)
                        setDraft((current) =>
                          current ? { ...current, externalUrl: "" } : current,
                        );
                    }}
                    className="mt-1.5 block w-full rounded-xl border border-stone-200 px-3 py-2 text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-stone-100 file:px-3 file:py-2"
                  />
                  {video && (
                    <span className="mt-1 block text-xs text-stone-500">
                      Selected: {video.name}
                    </span>
                  )}
                  {editing?.videoUrl && !video && (
                    <span className="mt-1 block text-xs text-stone-500">
                      Existing uploaded video will be kept unless replaced by a link.
                    </span>
                  )}
                </label>
              )}
              <label className="block text-sm font-medium">
                {draft.itemType === "video"
                  ? "Video link (optional if uploading a file)"
                  : "Canva link"}
                <input
                  type="url"
                  inputMode="url"
                  required={
                    draft.itemType === "sermon_topic" ||
                    Boolean(editing && !editing.videoUrl && !video)
                  }
                  placeholder="https://..."
                  value={draft.externalUrl}
                  onChange={(event) => setDraft({ ...draft, externalUrl: event.target.value })}
                  className="mt-1.5 w-full rounded-xl border border-stone-200 px-3 py-2.5"
                />
              </label>
              <label className="block text-sm font-medium">
                Notes
                <textarea
                  rows={3}
                  maxLength={5000}
                  value={draft.description}
                  onChange={(event) => setDraft({ ...draft, description: event.target.value })}
                  className="mt-1.5 w-full resize-y rounded-xl border border-stone-200 px-3 py-2.5"
                />
              </label>
              <div className="flex justify-end gap-2 border-t border-stone-100 pt-4">
                <button
                  type="button"
                  onClick={() => setDraft(null)}
                  className="rounded-xl border border-stone-200 px-4 py-2.5 text-sm font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-emerald-900 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
                >
                  {saving ? "Saving..." : "Save item"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </main>
  );
}
