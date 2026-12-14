import {
  type ChangeEvent,
  type DragEvent,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";

import {
  deletePolicyDocument,
  getPolicyDocumentUrl,
  MAX_POLICY_UPLOAD_BYTES,
  PolicyApiError,
  type PolicyDocumentSummary,
  reindexAllPolicyDocuments,
  reindexPolicyDocument,
  uploadPolicyDocument,
} from "../api/policies";
import {
  clearAdminPasscode,
  loadAdminPasscode,
  saveAdminPasscode,
} from "../storage/adminSession";
import { AdminUnlockDialog } from "./AdminUnlockDialog";

interface PolicyManagerProps {
  documents: PolicyDocumentSummary[];
  readOnlyMode?: boolean;
  errorMessage?: string | null;
  onDocumentsChanged: () => Promise<void>;
}

function formatIndexedTimestamp(isoTimestamp: string): string {
  const parsed = new Date(isoTimestamp);
  if (Number.isNaN(parsed.getTime())) {
    return isoTimestamp;
  }
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(parsed);
}

function validatePolicyUpload(file: File): string | null {
  const lowerName = file.name.toLowerCase();
  if (!lowerName.endsWith(".pdf")) {
    return "Only PDF Policy Documents are supported.";
  }
  if (file.size === 0) {
    return "Selected Policy Document is empty.";
  }
  if (file.size > MAX_POLICY_UPLOAD_BYTES) {
    const maxMb = Math.round(MAX_POLICY_UPLOAD_BYTES / (1024 * 1024));
    return `Policy Document exceeds the ${maxMb} MB upload limit.`;
  }
  return null;
}

export function PolicyManager({
  documents,
  readOnlyMode = false,
  errorMessage = null,
  onDocumentsChanged,
}: PolicyManagerProps) {
  const fileInputId = useId();
  const deleteDialogTitleId = useId();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const deleteDialogRef = useRef<HTMLDialogElement | null>(null);
  const [adminPasscode, setAdminPasscode] = useState<string | null>(() =>
    loadAdminPasscode(),
  );
  const [isUnlockModalOpen, setIsUnlockModalOpen] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [pendingDelete, setPendingDelete] =
    useState<PolicyDocumentSummary | null>(null);
  const [deletingDocumentId, setDeletingDocumentId] = useState<string | null>(
    null,
  );
  const [reindexingDocumentId, setReindexingDocumentId] = useState<
    string | null
  >(null);
  const [isReindexingAll, setIsReindexingAll] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  const isLocked = readOnlyMode && adminPasscode === null;
  const canMutate = !isLocked;

  useEffect(() => {
    const dialog = deleteDialogRef.current;
    if (!dialog) {
      return;
    }
    if (pendingDelete && !dialog.open) {
      dialog.showModal();
    } else if (!pendingDelete && dialog.open) {
      dialog.close();
    }
  }, [pendingDelete]);

  const isMutating =
    isUploading ||
    deletingDocumentId !== null ||
    reindexingDocumentId !== null ||
    isReindexingAll;

  const activePasscode = readOnlyMode ? adminPasscode : null;

  const handleAdminUnlocked = (passcode: string) => {
    saveAdminPasscode(passcode);
    setAdminPasscode(passcode);
    setIsUnlockModalOpen(false);
    setActionError(null);
    setActionNotice(
      "Admin mode unlocked for this browser tab. Policy Manager mutations are enabled.",
    );
  };

  const handleLockAdmin = () => {
    clearAdminPasscode();
    setAdminPasscode(null);
    setPendingDelete(null);
    setActionError(null);
    setActionNotice(
      "Admin mode locked. Policy Manager returned to read-only mode.",
    );
  };

  const runMutation = async (
    action: () => Promise<string>,
    fallbackError: string,
    onFinally?: () => void,
  ) => {
    setActionError(null);
    setActionNotice(null);
    try {
      const notice = await action();
      await onDocumentsChanged();
      setActionNotice(notice);
    } catch (err) {
      if (err instanceof PolicyApiError && err.status === 403 && readOnlyMode) {
        clearAdminPasscode();
        setAdminPasscode(null);
      }
      setActionError(err instanceof Error ? err.message : fallbackError);
    } finally {
      onFinally?.();
    }
  };

  const handleUploadFile = async (file: File) => {
    const validationError = validatePolicyUpload(file);
    if (validationError) {
      setActionNotice(null);
      setActionError(validationError);
      return;
    }

    setIsUploading(true);
    await runMutation(
      async () => {
        const uploaded = await uploadPolicyDocument(file, activePasscode);
        return `Indexed "${uploaded.document_title}" (${uploaded.passage_count} ${
          uploaded.passage_count === 1 ? "Policy Passage" : "Policy Passages"
        }).`;
      },
      "Unable to upload Policy Document.",
      () => {
        setIsUploading(false);
        if (fileInputRef.current) {
          fileInputRef.current.value = "";
        }
      },
    );
  };

  const handleFileInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    const selected = event.target.files?.[0];
    if (selected) {
      void handleUploadFile(selected);
    }
  };

  const handleDragOver = (event: DragEvent<HTMLElement>) => {
    event.preventDefault();
    if (!isMutating) {
      setIsDragging(true);
    }
  };

  const handleDragLeave = (event: DragEvent<HTMLElement>) => {
    event.preventDefault();
    if (
      event.relatedTarget instanceof Node &&
      event.currentTarget.contains(event.relatedTarget)
    ) {
      return;
    }
    setIsDragging(false);
  };

  const handleDrop = (event: DragEvent<HTMLElement>) => {
    event.preventDefault();
    setIsDragging(false);
    if (isMutating) {
      return;
    }
    const dropped = event.dataTransfer.files?.[0];
    if (dropped) {
      void handleUploadFile(dropped);
    }
  };

  const handleConfirmDelete = async () => {
    if (!pendingDelete) {
      return;
    }
    const target = pendingDelete;
    setDeletingDocumentId(target.document_id);
    setPendingDelete(null);

    await runMutation(
      async () => {
        await deletePolicyDocument(target.document_id, activePasscode);
        return `Removed "${target.document_title}" from disk and Qdrant.`;
      },
      "Unable to delete Policy Document.",
      () => setDeletingDocumentId(null),
    );
  };

  const handleReindexDocument = async (doc: PolicyDocumentSummary) => {
    setReindexingDocumentId(doc.document_id);
    await runMutation(
      async () => {
        const updated = await reindexPolicyDocument(
          doc.document_id,
          activePasscode,
        );
        return `Re-indexed "${updated.document_title}" (${updated.passage_count} ${
          updated.passage_count === 1 ? "Policy Passage" : "Policy Passages"
        }).`;
      },
      "Unable to re-index Policy Document.",
      () => setReindexingDocumentId(null),
    );
  };

  const handleReindexAll = async () => {
    setIsReindexingAll(true);
    await runMutation(
      async () => {
        const updated = await reindexAllPolicyDocuments(activePasscode);
        return `Re-indexed ${updated.length} ${
          updated.length === 1 ? "Policy Document" : "Policy Documents"
        }.`;
      },
      "Unable to re-index Policy Documents.",
      () => setIsReindexingAll(false),
    );
  };

  const combinedError = actionError ?? errorMessage;

  return (
    <section
      aria-labelledby="policy-manager-heading"
      className="flex flex-col gap-6"
    >
      <div className="rounded-2xl border border-linen bg-parchment/60 p-6 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-sage-700">
              Document Ingestion &amp; Index
            </p>
            <h2
              id="policy-manager-heading"
              className="mt-1.5 text-2xl font-medium text-cedar-900 sm:text-3xl"
            >
              Policy Manager
            </h2>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-cedar-700">
              {isLocked
                ? "Browse and open indexed Policy Documents. Uploading, deleting, and re-indexing are locked in public demo mode."
                : "Inspect indexed Policy Documents, upload new Policy Documents, remove retired ones, or re-index Policy Passages without leaving the workspace."}
            </p>
          </div>

          {readOnlyMode && (
            <div className="flex flex-wrap items-center gap-2.5">
              {isLocked ? (
                <>
                  <span className="inline-flex items-center gap-2 rounded-full border border-terracotta-200 bg-terracotta-50 px-3 py-1 text-xs font-semibold text-terracotta-700">
                    <span
                      className="h-2 w-2 rounded-full bg-terracotta-600"
                      aria-hidden="true"
                    />
                    Read-Only Mode
                  </span>
                  <button
                    type="button"
                    onClick={() => setIsUnlockModalOpen(true)}
                    className="rounded-full bg-terracotta-600 px-4 py-1.5 text-xs font-semibold text-cream transition hover:bg-terracotta-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-terracotta-600"
                  >
                    Unlock Admin
                  </button>
                </>
              ) : (
                <>
                  <span className="inline-flex items-center gap-2 rounded-full border border-sage-200 bg-sage-50 px-3 py-1 text-xs font-semibold text-sage-800">
                    <span
                      className="h-2 w-2 rounded-full bg-sage-700"
                      aria-hidden="true"
                    />
                    Admin Unlocked
                  </span>
                  <button
                    type="button"
                    disabled={isMutating}
                    onClick={handleLockAdmin}
                    className="rounded-full border border-cedar-200 bg-cream px-4 py-1.5 text-xs font-semibold text-cedar-700 transition hover:border-terracotta-600 hover:text-terracotta-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-terracotta-600 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Lock
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {combinedError && (
        <div
          role="alert"
          className="rounded-xl border border-terracotta-200 bg-terracotta-50 px-5 py-3.5 text-sm text-terracotta-700"
        >
          {combinedError}
        </div>
      )}

      {actionNotice && (
        <output
          aria-live="polite"
          className="rounded-xl border border-sage-200 bg-sage-50 px-5 py-3.5 text-sm text-sage-800"
        >
          {actionNotice}
        </output>
      )}

      {canMutate && (
        <section
          aria-label="Policy Document upload dropzone"
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={`rounded-2xl border-2 border-dashed p-6 text-center transition ${
            isDragging
              ? "border-terracotta-600 bg-terracotta-50/70"
              : "border-cedar-200 bg-parchment/50 hover:border-cedar-500"
          }`}
        >
          <input
            ref={fileInputRef}
            id={fileInputId}
            type="file"
            accept=".pdf,application/pdf"
            disabled={isMutating}
            onChange={handleFileInputChange}
            className="sr-only"
          />
          <p className="text-sm font-medium text-cedar-900">
            {isUploading
              ? "Uploading and indexing Policy Document..."
              : "Drag and drop a Policy Document PDF here, or choose one from your computer."}
          </p>
          <p className="mt-1 text-xs text-cedar-500">
            Digital text-selectable PDF up to 20 MB.
          </p>
          <label
            htmlFor={fileInputId}
            className={`mt-4 inline-flex cursor-pointer items-center rounded-xl bg-terracotta-600 px-5 py-2.5 text-sm font-semibold text-cream transition hover:bg-terracotta-700 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-terracotta-600 ${
              isMutating ? "pointer-events-none opacity-60" : ""
            }`}
          >
            {isUploading ? "Indexing..." : "Upload Policy Document"}
          </label>
        </section>
      )}

      <div className="rounded-2xl border border-linen bg-parchment/40 p-6 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-linen pb-4">
          <div>
            <h3 className="text-lg font-medium text-cedar-900">
              Indexed Policy Documents ({documents.length})
            </h3>
            <p className="mt-0.5 text-xs text-cedar-500">
              Changes sync immediately with the Chat Policy Document filter.
            </p>
          </div>
          {canMutate && (
            <button
              type="button"
              disabled={isMutating}
              onClick={() => void handleReindexAll()}
              className="rounded-full border border-cedar-200 bg-cream px-4 py-1.5 text-xs font-semibold text-cedar-700 transition hover:border-terracotta-600 hover:text-terracotta-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-terracotta-600 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isReindexingAll ? "Re-indexing All..." : "Re-index All"}
            </button>
          )}
        </div>

        {documents.length === 0 ? (
          <p className="mt-5 text-sm text-cedar-700">
            No Policy Documents are currently indexed.
          </p>
        ) : (
          <ul className="mt-4 flex flex-col gap-3">
            {documents.map((doc) => (
              <li
                key={doc.document_id}
                className="flex flex-col justify-between gap-4 rounded-xl border border-cedar-200 bg-cream p-4 sm:flex-row sm:items-center"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
                    <h4 className="text-base font-semibold text-cedar-950">
                      {doc.document_title}
                    </h4>
                    <span className="font-mono text-xs text-cedar-500">
                      {doc.filename}
                    </span>
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-cedar-700">
                    <span>
                      {doc.page_count} {doc.page_count === 1 ? "page" : "pages"}
                    </span>
                    <span aria-hidden="true">&bull;</span>
                    <span>
                      {doc.passage_count}{" "}
                      {doc.passage_count === 1
                        ? "Policy Passage"
                        : "Policy Passages"}
                    </span>
                    <span aria-hidden="true">&bull;</span>
                    <span>
                      Indexed{" "}
                      <time dateTime={doc.ingested_at}>
                        {formatIndexedTimestamp(doc.ingested_at)}
                      </time>
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href={getPolicyDocumentUrl(doc.filename)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded-full border border-cedar-200 bg-parchment px-3 py-1.5 text-xs font-semibold text-cedar-700 transition hover:border-terracotta-600 hover:text-terracotta-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-terracotta-600"
                  >
                    Open Policy Document
                  </a>
                  {canMutate && (
                    <>
                      <button
                        type="button"
                        disabled={isMutating}
                        onClick={() => void handleReindexDocument(doc)}
                        className="rounded-full border border-cedar-200 bg-parchment px-3 py-1.5 text-xs font-semibold text-cedar-700 transition hover:border-sage-700 hover:text-sage-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-terracotta-600 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {reindexingDocumentId === doc.document_id
                          ? "Re-indexing..."
                          : "Re-index"}
                      </button>
                      <button
                        type="button"
                        disabled={isMutating}
                        onClick={() => setPendingDelete(doc)}
                        className="rounded-full border border-terracotta-200 bg-terracotta-50 px-3 py-1.5 text-xs font-semibold text-terracotta-700 transition hover:border-terracotta-600 hover:bg-terracotta-600 hover:text-cream focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-terracotta-600 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {deletingDocumentId === doc.document_id
                          ? "Deleting..."
                          : "Delete"}
                      </button>
                    </>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <AdminUnlockDialog
        isOpen={isUnlockModalOpen}
        onClose={() => setIsUnlockModalOpen(false)}
        onUnlocked={handleAdminUnlocked}
      />

      <dialog
        ref={deleteDialogRef}
        aria-labelledby={deleteDialogTitleId}
        onClose={() => setPendingDelete(null)}
        className="m-auto w-full max-w-md rounded-2xl border border-linen bg-cream p-6 text-cedar-950 shadow-lg"
      >
        {pendingDelete && (
          <div className="flex flex-col gap-4">
            <h1
              id={deleteDialogTitleId}
              className="text-xl font-semibold text-cedar-950"
            >
              Delete Policy Document?
            </h1>
            <p className="text-sm leading-relaxed text-cedar-700">
              This will permanently remove{" "}
              <strong className="font-semibold text-cedar-950">
                {pendingDelete.document_title}
              </strong>{" "}
              (
              <span className="font-mono text-xs">
                {pendingDelete.filename}
              </span>
              ) from disk and delete all of its Policy Passages from Qdrant.
            </p>
            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                // biome-ignore lint/a11y/noAutofocus: Native modal dialog places initial focus on the safe Cancel action.
                autoFocus
                onClick={() => setPendingDelete(null)}
                className="rounded-xl border border-cedar-200 bg-parchment px-4 py-2 text-sm font-semibold text-cedar-700 transition hover:border-cedar-500 hover:text-cedar-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-terracotta-600"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDelete()}
                className="rounded-xl bg-terracotta-600 px-4 py-2 text-sm font-semibold text-cream transition hover:bg-terracotta-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-terracotta-600"
              >
                Delete Policy Document
              </button>
            </div>
          </div>
        )}
      </dialog>
    </section>
  );
}
