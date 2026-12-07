// Client-side Google Drive direct auto-upload helper using Google Identity Services (OAuth 2.0)
// Uses non-sensitive scope: https://www.googleapis.com/auth/drive.file
// Files go straight from browser -> student's own 15GB Google Drive; 0 KB hits our MySQL/Node server.

const GOOGLE_GIS_SCRIPT_URL = 'https://accounts.google.com/gsi/client';
const DRIVE_FILE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
const GOOGLE_CLIENT_ID_STORAGE_KEY = 'academic_tracker_google_client_id';
const VAULT_ROOT_FOLDER_NAME = 'Academic Tracker Vault';

interface TokenResponse {
  access_token?: string;
  expires_in?: number;
  error?: string;
  error_description?: string;
}

interface TokenClient {
  requestAccessToken: (overrideConfig?: { prompt?: string }) => void;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2?: {
          initTokenClient: (config: {
            client_id: string;
            scope: string;
            callback: (response: TokenResponse) => void;
            error_callback?: (err: { type: string; message?: string }) => void;
          }) => TokenClient;
          revoke?: (token: string, done?: () => void) => void;
        };
      };
    };
  }
}

let cachedAccessToken: string | null = null;
let tokenExpiresAt = 0;

export const getConfiguredGoogleClientId = (): string => {
  const envId = (import.meta.env.VITE_GOOGLE_CLIENT_ID || '').trim();
  if (envId) return envId;
  try {
    return (localStorage.getItem(GOOGLE_CLIENT_ID_STORAGE_KEY) || '').trim();
  } catch {
    return '';
  }
};

export const saveRuntimeGoogleClientId = (clientId: string): void => {
  try {
    const cleaned = clientId.trim();
    if (cleaned) {
      localStorage.setItem(GOOGLE_CLIENT_ID_STORAGE_KEY, cleaned);
    } else {
      localStorage.removeItem(GOOGLE_CLIENT_ID_STORAGE_KEY);
    }
    cachedAccessToken = null;
    tokenExpiresAt = 0;
  } catch {
    // Ignore storage errors
  }
};

export const isGoogleDriveConfigured = (): boolean => {
  return Boolean(getConfiguredGoogleClientId());
};

export const hasActiveGoogleDriveToken = (): boolean => {
  return Boolean(cachedAccessToken && Date.now() < tokenExpiresAt - 60_000);
};

export const disconnectGoogleDrive = (): void => {
  const token = cachedAccessToken;
  cachedAccessToken = null;
  tokenExpiresAt = 0;
  try {
    if (token && window.google?.accounts?.oauth2?.revoke) {
      window.google.accounts.oauth2.revoke(token);
    }
  } catch {
    // Ignore revoke errors
  }
};

const loadGoogleGisScript = (): Promise<void> => {
  if (window.google?.accounts?.oauth2) {
    return Promise.resolve();
  }

  return new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${GOOGLE_GIS_SCRIPT_URL}"]`
    );
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener(
        'error',
        () => reject(new Error('Failed to load Google Identity Services. Check internet connection.')),
        { once: true }
      );
      return;
    }

    const script = document.createElement('script');
    script.src = GOOGLE_GIS_SCRIPT_URL;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () =>
      reject(new Error('Failed to load Google Sign-In script. Are you online?'));
    document.head.appendChild(script);
  });
};

export const acquireGoogleDriveToken = async (interactivePrompt = false): Promise<string> => {
  const clientId = getConfiguredGoogleClientId();
  if (!clientId) {
    throw new Error(
      'Google Drive Client ID is not configured yet. Add VITE_GOOGLE_CLIENT_ID or paste your free Client ID in the Google Drive Setup box.'
    );
  }

  if (!interactivePrompt && cachedAccessToken && Date.now() < tokenExpiresAt - 60_000) {
    return cachedAccessToken;
  }

  await loadGoogleGisScript();

  const oauth2 = window.google?.accounts?.oauth2;
  if (!oauth2) {
    throw new Error('Google Identity Services could not initialize in this browser.');
  }

  return new Promise((resolve, reject) => {
    const tokenClient = oauth2.initTokenClient({
      client_id: clientId,
      scope: DRIVE_FILE_SCOPE,
      callback: (resp) => {
        if (resp.error || !resp.access_token) {
          reject(
            new Error(resp.error_description || resp.error || 'Google Drive authorization was denied.')
          );
          return;
        }
        cachedAccessToken = resp.access_token;
        const expiresSec = Number(resp.expires_in || 3600);
        tokenExpiresAt = Date.now() + expiresSec * 1000;
        resolve(resp.access_token);
      },
      error_callback: (err) => {
        reject(new Error(err.message || `Google popup closed or blocked (${err.type}).`));
      },
    });

    tokenClient.requestAccessToken({ prompt: interactivePrompt ? 'consent' : '' });
  });
};

const findOrCreateDriveFolder = async (
  accessToken: string,
  folderName: string,
  parentId?: string
): Promise<string> => {
  const escaped = folderName.replace(/'/g, "\\'");
  let q = `mimeType='application/vnd.google-apps.folder' and name='${escaped}' and trashed=false`;
  if (parentId) {
    q += ` and '${parentId}' in parents`;
  }

  const searchRes = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id,name)&pageSize=1`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );

  if (searchRes.ok) {
    const json = (await searchRes.json()) as { files?: Array<{ id: string }> };
    if (json.files && json.files.length > 0) {
      return json.files[0].id;
    }
  }

  const metadata: Record<string, unknown> = {
    name: folderName,
    mimeType: 'application/vnd.google-apps.folder',
  };
  if (parentId) {
    metadata.parents = [parentId];
  }

  const createRes = await fetch('https://www.googleapis.com/drive/v3/files?fields=id', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(metadata),
  });

  if (!createRes.ok) {
    const errText = await createRes.text();
    throw new Error(`Could not create "${folderName}" folder in Google Drive (${createRes.status}): ${errText}`);
  }

  const created = (await createRes.json()) as { id: string };
  return created.id;
};

export interface DriveUploadResult {
  driveFileId: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  webViewLink: string;
}

export const uploadFileToGoogleDrive = async (
  file: File,
  options?: {
    folderLabel?: string;
    makeShareableLink?: boolean;
    onProgress?: (percent: number) => void;
  }
): Promise<DriveUploadResult> => {
  const accessToken = await acquireGoogleDriveToken(false);

  options?.onProgress?.(5);
  const rootFolderId = await findOrCreateDriveFolder(accessToken, VAULT_ROOT_FOLDER_NAME);
  let targetParentId = rootFolderId;

  if (options?.folderLabel && options.folderLabel.trim()) {
    targetParentId = await findOrCreateDriveFolder(
      accessToken,
      options.folderLabel.trim(),
      rootFolderId
    );
  }

  const metadata = {
    name: file.name,
    mimeType: file.type || 'application/octet-stream',
    parents: [targetParentId],
  };

  const multipartBody = new Blob([
    `--academic_vault_boundary\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n`,
    JSON.stringify(metadata),
    `\r\n--academic_vault_boundary\r\nContent-Type: ${file.type || 'application/octet-stream'}\r\n\r\n`,
    file,
    `\r\n--academic_vault_boundary--`,
  ]);

  const uploaded = await new Promise<{
    id: string;
    name: string;
    mimeType?: string;
    size?: string;
    webViewLink?: string;
  }>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(
      'POST',
      'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType,size,webViewLink'
    );
    xhr.setRequestHeader('Authorization', `Bearer ${accessToken}`);
    xhr.setRequestHeader('Content-Type', 'multipart/related; boundary=academic_vault_boundary');

    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && options?.onProgress) {
        const pct = Math.min(95, Math.max(10, Math.round((ev.loaded / ev.total) * 90) + 5));
        options.onProgress(pct);
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          resolve(JSON.parse(xhr.responseText));
        } catch {
          reject(new Error('Invalid response received from Google Drive.'));
        }
      } else {
        reject(new Error(`Google Drive upload failed (${xhr.status}): ${xhr.responseText}`));
      }
    };

    xhr.onerror = () => reject(new Error('Network error while uploading to Google Drive.'));
    xhr.send(multipartBody);
  });

  if (options?.makeShareableLink) {
    try {
      await fetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(uploaded.id)}/permissions`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ role: 'reader', type: 'anyone' }),
        }
      );
    } catch {
      // Non-fatal: file itself is safely uploaded
    }
  }

  options?.onProgress?.(100);

  return {
    driveFileId: uploaded.id,
    fileName: uploaded.name || file.name,
    mimeType: uploaded.mimeType || file.type || 'application/octet-stream',
    fileSize: Number(uploaded.size || file.size || 0),
    webViewLink:
      uploaded.webViewLink || `https://drive.google.com/file/d/${encodeURIComponent(uploaded.id)}/view`,
  };
};

export const getGoogleDriveEmbedUrl = (driveFileId: string): string => {
  return `https://drive.google.com/file/d/${encodeURIComponent(driveFileId)}/preview`;
};
