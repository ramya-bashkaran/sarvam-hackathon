"use client";
import { useEffect, useRef, useState } from "react";
import { DRIVE_COOKIE, DRIVE_PAGE, authProblem, nextCookie, noDriveCookie, type DriveNotice } from "@/lib/account";
import { downloadDriveFile } from "@/lib/drive";
import { createClient } from "@/lib/supabase/client";

export interface DriveModalProps {
  notice?: DriveNotice;
  onClose: () => void;
  onPick: (file: File) => void;
}

export type DriveFile = {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  modifiedTime?: string;
};

const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.readonly";

const NOTICES: Partial<Record<DriveNotice, string>> = {
  taken: "That Google account already has its own library. Your books here are safe. Use a different Google account, or choose a file from your device.",
  other: "That was a different Google account, so we kept you in this library. Choose the account you sign in with.",
  cancelled: "You left Google before finishing. Your books are still here.",
  expired: "That didn't finish. Try again.",
};

/** The Google email this reader signs in with. Null when they are a guest or use only an email and password. */
async function googleOf() {
  const { data, error } = await createClient().auth.getUserIdentities();
  const google = data?.identities.find((identity) => identity.provider === "google");
  return { error, email: google ? String(google.identity_data?.email ?? "") : null };
}

export function DriveModal({ notice, onClose, onPick }: DriveModalProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [googleToken, setGoogleToken] = useState<string | null>(null);
  const [files, setFiles] = useState<DriveFile[]>([]);
  const [loadingFiles, setLoadingFiles] = useState(false);
  const [search, setSearch] = useState("");
  const [importingId, setImportingId] = useState<string | null>(null);
  const [error, setError] = useState((notice && NOTICES[notice]) ?? "");
  const [google, setGoogle] = useState<string | null>();
  const [connecting, setConnecting] = useState(false);

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  async function fetchDriveFiles(accessToken: string) {
    setLoadingFiles(true);
    setError("");
    try {
      const params = new URLSearchParams({
        pageSize: "100",
        orderBy: "modifiedTime desc",
        fields: "files(id,name,mimeType,size,modifiedTime)",
        q: "trashed = false",
      });

      const response = await fetch(`https://www.googleapis.com/drive/v3/files?${params.toString()}`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });

      if (response.status === 401 || response.status === 403) {
        document.cookie = noDriveCookie;
        setGoogleToken(null);
        throw new Error("Google didn't let us see your Drive. Connect again, and tick the box that lets Readora see your files.");
      }
      if (!response.ok) throw new Error("We couldn't list your Drive files. Refresh to try again.");

      const data = (await response.json()) as { files?: DriveFile[] };
      const supported = (data.files ?? []).filter(
        (file) =>
          file.mimeType === "application/pdf" ||
          file.mimeType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
          file.mimeType === "application/epub+zip" ||
          file.mimeType === "text/plain" ||
          file.mimeType === "application/vnd.google-apps.document" ||
          /\.(pdf|epub|docx|txt)$/i.test(file.name),
      );
      setFiles(supported);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load Drive files.");
    } finally {
      setLoadingFiles(false);
    }
  }

  useEffect(() => {
    let active = true;
    async function check() {
      const pass = document.cookie.split("; ").find((part) => part.startsWith(`${DRIVE_COOKIE}=`))?.slice(DRIVE_COOKIE.length + 1);
      if (pass) {
        const token = decodeURIComponent(pass);
        setGoogleToken(token);
        void fetchDriveFiles(token);
      } else {
        const found = await googleOf();
        if (active && !found.error) setGoogle(found.email);
      }
      if (active) setCheckingAuth(false);
    }
    void check();
    return () => {
      active = false;
    };
  }, []);

  /** Adds Google to the library that is open. Only a reader who already uses Google signs in with it again. */
  async function connectGoogle() {
    setError("");
    setConnecting(true);
    const { auth } = createClient();
    const found = await googleOf();
    const queryParams: Record<string, string> = found.email === null ? { prompt: "consent select_account" } : { prompt: "consent", login_hint: found.email };
    const request = {
      provider: "google" as const,
      options: {
        scopes: DRIVE_SCOPE,
        redirectTo: `${window.location.origin}/auth/confirm`,
        skipBrowserRedirect: true,
        queryParams,
      },
    };
    document.cookie = nextCookie(`${DRIVE_PAGE}1`);
    const { data, error: failed } = found.error ? { data: null, error: found.error } : found.email === null ? await auth.linkIdentity(request) : await auth.signInWithOAuth(request);
    if (failed || !data?.url) {
      setError(failed?.code === "manual_linking_disabled" ? "Google Drive can't be connected right now. Choose a file from your device instead." : authProblem(failed ?? {}));
      setConnecting(false);
      return;
    }
    // Google refuses to open inside the phone view, so the whole window goes there.
    (window.top ?? window).location.assign(data.url);
  }

  async function importSingleFile(fileItem: DriveFile) {
    setImportingId(fileItem.id);
    setError("");
    try {
      const isDoc = fileItem.mimeType === "application/vnd.google-apps.document";
      const file = await downloadDriveFile(fileItem.id, googleToken, isDoc);
      onPick(file);
      dialog.current?.close();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not import file from Google Drive.");
      setImportingId(null);
    }
  }

  const filtered = files.filter((f) => f.name.toLowerCase().includes(search.toLowerCase()));

  return (
    <dialog ref={dialog} onClose={onClose} aria-labelledby="drive-modal-title">
      <div className="row spread">
        <h2 id="drive-modal-title">Import from Google Drive</h2>
        <button type="button" className="link" onClick={() => dialog.current?.close()} aria-label="Close dialog">
          ✕
        </button>
      </div>

      {checkingAuth ? (
        <p className="muted" role="status">
          Checking Google Drive connection…
        </p>
      ) : googleToken ? (
        <div className="stack">
          <p className="small muted">
            ✓ Google Drive connected. Select any book to import it into your library.
          </p>

          <div className="stack tight">
            <div className="row spread">
              <label htmlFor="drive-search">Your Drive books</label>
              <button
                type="button"
                className="link small"
                disabled={loadingFiles}
                onClick={() => fetchDriveFiles(googleToken)}
              >
                {loadingFiles ? "Refreshing…" : "Refresh"}
              </button>
            </div>
            <input
              id="drive-search"
              type="search"
              placeholder="Search your Drive files..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              disabled={loadingFiles}
              autoFocus
            />

            {loadingFiles ? (
              <p className="muted small" role="status">
                Fetching books from your Drive…
              </p>
            ) : filtered.length === 0 ? (
              <p className="muted small">
                {search ? "No matching book files found." : "No supported book files found in your Drive."}
              </p>
            ) : (
              <div className="drive-file-list" role="list">
                {filtered.map((item) => {
                  const isImporting = importingId === item.id;
                  const format =
                    item.mimeType === "application/vnd.google-apps.document"
                      ? "Google Doc"
                      : item.mimeType === "application/pdf"
                        ? "PDF"
                        : item.mimeType === "application/epub+zip"
                          ? "EPUB"
                          : item.name.split(".").pop()?.toUpperCase() ?? "Book";
                  return (
                    <div key={item.id} className="drive-file-item" role="listitem">
                      <div className="drive-file-info">
                        <div className="drive-file-title" title={item.name}>
                          {item.name}
                        </div>
                        <div className="drive-file-meta">{format}</div>
                      </div>
                      <button
                        type="button"
                        className="button small"
                        disabled={importingId !== null}
                        onClick={() => void importSingleFile(item)}
                      >
                        {isImporting ? "Importing…" : "Import"}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}

          <div className="row spread">
            <button type="button" className="button quiet" onClick={() => dialog.current?.close()}>
              Cancel
            </button>
            <a
              href="https://drive.google.com"
              target="_blank"
              rel="noopener noreferrer"
              className="button quiet small"
            >
              Open Google Drive ↗
            </a>
          </div>
        </div>
      ) : (
        <div className="stack">
          <div className="notice stack tight">
            <p>
              <strong>Connect your Google Drive</strong>
            </p>
            <p className="small">
              Allow Readora read-only access to browse and select your Google Drive books directly.
            </p>
            {google === null && <p className="small">This also adds Google to your library, so you can open it with that account. Your books stay here.</p>}
            <button type="button" className="button" disabled={connecting} onClick={() => void connectGoogle()}>
              {connecting ? "Opening Google…" : "Continue with Google"}
            </button>
          </div>

          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}

          <div className="row">
            <button type="button" className="button quiet" onClick={() => dialog.current?.close()}>
              Cancel
            </button>
          </div>
        </div>
      )}
    </dialog>
  );
}
