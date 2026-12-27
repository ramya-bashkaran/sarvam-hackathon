"use client";
import { useEffect, useRef, useState } from "react";
import { downloadDriveFile } from "@/lib/drive";
import { createClient } from "@/lib/supabase/client";

export interface DriveModalProps {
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

export function DriveModal({ onClose, onPick }: DriveModalProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [googleToken, setGoogleToken] = useState<string | null>(null);
  const [files, setFiles] = useState<DriveFile[]>([]);
  const [loadingFiles, setLoadingFiles] = useState(false);
  const [search, setSearch] = useState("");
  const [importingId, setImportingId] = useState<string | null>(null);
  const [error, setError] = useState("");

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

      if (!response.ok) {
        throw new Error("Unable to list Google Drive files. You can reconnect or paste a file link below.");
      }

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
    async function checkAuth() {
      try {
        const supabase = createClient();
        const {
          data: { session },
        } = await supabase.auth.getSession();
        const token = session?.provider_token ?? null;
        if (active) {
          setGoogleToken(token);
          if (token) {
            void fetchDriveFiles(token);
          }
        }
      } catch (e) {
        console.error("Auth check failed", e);
      } finally {
        if (active) setCheckingAuth(false);
      }
    }
    void checkAuth();
    return () => {
      active = false;
    };
  }, []);

  async function connectGoogle() {
    setError("");
    const supabase = createClient();
    const { error: authError } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        scopes: DRIVE_SCOPE,
        redirectTo: `${window.location.origin}${window.location.pathname}?drive=1`,
        queryParams: {
          access_type: "offline",
          prompt: "consent",
        },
      },
    });
    if (authError) setError(authError.message);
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
            <button type="button" className="button" onClick={() => void connectGoogle()}>
              Continue with Google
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
