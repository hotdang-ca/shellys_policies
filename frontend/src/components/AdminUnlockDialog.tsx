import { type FormEvent, useEffect, useId, useRef, useState } from "react";

import { verifyAdminPasscode } from "../api/policies";

interface AdminUnlockDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onUnlocked: (passcode: string) => void;
}

export function AdminUnlockDialog({
  isOpen,
  onClose,
  onUnlocked,
}: AdminUnlockDialogProps) {
  const titleId = useId();
  const inputId = useId();
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [passcodeInput, setPasscodeInput] = useState("");
  const [isVerifying, setIsVerifying] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }
    if (isOpen && !dialog.open) {
      setPasscodeInput("");
      setErrorMessage(null);
      dialog.showModal();
    } else if (!isOpen && dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  const handleClose = () => {
    setPasscodeInput("");
    setErrorMessage(null);
    onClose();
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const candidate = passcodeInput;
    if (!candidate) {
      setErrorMessage("Enter the admin passcode.");
      return;
    }

    setIsVerifying(true);
    setErrorMessage(null);
    try {
      await verifyAdminPasscode(candidate);
      setPasscodeInput("");
      onUnlocked(candidate);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Invalid admin passcode.",
      );
    } finally {
      setIsVerifying(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={handleClose}
      className="m-auto w-full max-w-md rounded-2xl border border-linen bg-cream p-6 text-cedar-950 shadow-lg"
    >
      {isOpen && (
        <form
          onSubmit={(event) => void handleSubmit(event)}
          className="flex flex-col gap-4"
        >
          <h1 id={titleId} className="text-xl font-semibold text-cedar-950">
            Unlock Admin Mode
          </h1>
          <p className="text-sm leading-relaxed text-cedar-700">
            Enter the admin passcode to enable uploading, deleting, and
            re-indexing Policy Documents for this browser tab.
          </p>
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor={inputId}
              className="text-xs font-semibold uppercase tracking-[0.12em] text-cedar-700"
            >
              Admin Passcode
            </label>
            <input
              id={inputId}
              type="password"
              autoComplete="current-password"
              autoFocus
              value={passcodeInput}
              disabled={isVerifying}
              onChange={(event) => setPasscodeInput(event.target.value)}
              className="rounded-xl border border-cedar-200 bg-parchment px-3.5 py-2.5 text-sm text-cedar-950 focus:border-terracotta-600 focus:outline-none focus:ring-2 focus:ring-terracotta-200 disabled:opacity-60"
            />
          </div>
          {errorMessage && (
            <div
              role="alert"
              className="rounded-xl border border-terracotta-200 bg-terracotta-50 px-3.5 py-2.5 text-sm text-terracotta-700"
            >
              {errorMessage}
            </div>
          )}
          <div className="flex justify-end gap-2.5 pt-2">
            <button
              type="button"
              disabled={isVerifying}
              onClick={handleClose}
              className="rounded-xl border border-cedar-200 bg-parchment px-4 py-2 text-sm font-semibold text-cedar-700 transition hover:border-cedar-500 hover:text-cedar-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-terracotta-600 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isVerifying || !passcodeInput}
              className="rounded-xl bg-terracotta-600 px-4 py-2 text-sm font-semibold text-cream transition hover:bg-terracotta-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-terracotta-600 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isVerifying ? "Verifying..." : "Unlock"}
            </button>
          </div>
        </form>
      )}
    </dialog>
  );
}
