import { GoogleDriveUser, DriveBackupFile } from './types';

// In-memory token storage (never written to localStorage or disk)
let cachedAccessToken: string | null = null;
let cachedAccessTokenExpiresAt = 0;
let cachedUser: GoogleDriveUser | null = null;
let activeSignInPromise: Promise<{ user: GoogleDriveUser; token: string } | null> | null = null;
const listeners = new Set<(user: GoogleDriveUser | null, token: string | null) => void>();
let pendingSignInResolver: ((result: { user: GoogleDriveUser; token: string } | null) => void) | null = null;
let signInTimeoutHandle: ReturnType<typeof setTimeout> | null = null;

function notifyListeners() {
  listeners.forEach((cb) => cb(cachedUser, cachedAccessToken));
}

/**
 * Direct Google OAuth 2.0 (implicit token flow) for the Drive API.
 *
 * NO Firebase involvement: the user sees Google's own account picker and
 * consent screen, authenticates THEIR OWN Google account, and the resulting
 * access token is used against the Drive REST API. The OAuth client must
 * belong to the Nyvessa Google Cloud project (VITE_GOOGLE_CLIENT_ID).
 *
 * Scopes are least-privilege: drive.file (files created by Nyvessa only)
 * and drive.appdata (hidden app data folder).
 */

const OAUTH_AUTH_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth';
const OAUTH_USERINFO_ENDPOINT = 'https://www.googleapis.com/oauth2/v3/userinfo';
const OAUTH_REVOKE_ENDPOINT = 'https://oauth2.googleapis.com/revoke';
const DRIVE_SCOPES = [
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/drive.appdata',
];

function isNativeAndroid(): boolean {
  try {
    const cap = (window as unknown as {
      Capacitor?: { isNativePlatform?: () => boolean; getPlatform?: () => string };
    }).Capacitor;
    return Boolean(cap?.isNativePlatform?.()) && cap?.getPlatform?.() === 'android';
  } catch {
    return false;
  }
}

function getClientId(): string | null {
  const env = (import.meta as unknown as { env?: Record<string, string> }).env || {};
  const clientId = env.VITE_GOOGLE_CLIENT_ID;
  return clientId && clientId.trim() ? clientId.trim() : null;
}

function buildRedirectUri(): string {
  if (isNativeAndroid()) {
    // Deep link handled by MainActivity and forwarded into the WebView
    return 'in.nyxen.nyvessa://oauth2redirect';
  }
  return `${window.location.origin}/oauth2redirect`;
}

function createRandomState(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

async function fetchUserInfo(accessToken: string): Promise<GoogleDriveUser> {
  const res = await fetch(OAUTH_USERINFO_ENDPOINT, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    return { email: 'Google account' };
  }
  const info = await res.json();
  return {
    email: info.email || 'Google account',
    displayName: info.name || undefined,
    photoUrl: info.picture || undefined,
  };
}

function consumeOAuthRedirectFromUrl(): { token: string; expiresIn: number } | null {
  try {
    const hash = window.location.hash || '';
    const params = new URLSearchParams(hash.startsWith('#') ? hash.slice(1) : hash);
    const token = params.get('access_token');
    const expiresIn = parseInt(params.get('expires_in') || '0', 10);
    if (token) {
      // Clean the URL so the token is not re-consumed or linger in history
      window.history.replaceState({}, document.title, window.location.pathname + window.location.search);
      return { token, expiresIn };
    }
  } catch {
    // ignore
  }
  return null;
}

/**
 * Boot-time hook: on web, the OAuth redirect lands on the app URL with the
 * token in the URL fragment. Consumes it and completes any in-flight sign-in.
 */
export function initGoogleOAuthRedirectHandler(): void {
  if (typeof window === 'undefined') return;

  const handleRedirect = (raw: string) => {
    try {
      const fragment = raw.includes('#') ? raw.slice(raw.indexOf('#') + 1) : raw;
      const params = new URLSearchParams(fragment);
      const token = params.get('access_token');
      const expiresIn = parseInt(params.get('expires_in') || '3600', 10);
      const error = params.get('error');

      if (signInTimeoutHandle) {
        clearTimeout(signInTimeoutHandle);
        signInTimeoutHandle = null;
      }

      if (!token) {
        if (pendingSignInResolver) {
          pendingSignInResolver(null);
          pendingSignInResolver = null;
        }
        if (error && import.meta.env.DEV) {
          console.warn('Google OAuth redirect error:', error);
        }
        return;
      }

      cachedAccessToken = token;
      cachedAccessTokenExpiresAt = Date.now() + expiresIn * 1000;

      void (async () => {
        try {
          cachedUser = await fetchUserInfo(token);
        } catch (e) {
          // Userinfo is display-only; a failure must not break the OAuth
          // sign-in that already succeeded. Resolver still fires below.
          if (import.meta.env.DEV) console.warn('Google userinfo fetch failed:', e);
          cachedUser = null;
        }
        notifyListeners();
        if (pendingSignInResolver) {
          pendingSignInResolver({ user: cachedUser, token });
          pendingSignInResolver = null;
        }
      })();
    } catch (err) {
      if (import.meta.env.DEV) {
        console.warn('OAuth redirect handling failed:', err);
      }
    }
  };

  // Native: MainActivity forwards the deep-link URL into the WebView
  (window as unknown as { __handleNyvessaOAuthRedirect?: (raw: string) => void }).__handleNyvessaOAuthRedirect = handleRedirect;

  // Web: consume the URL fragment on boot
  const fromUrl = consumeOAuthRedirectFromUrl();
  if (fromUrl) {
    handleRedirect(`#access_token=${fromUrl.token}&expires_in=${fromUrl.expiresIn}`);
  }
}

export class GoogleDriveService {
  /**
   * Subscribe to auth state & token updates in memory.
   */
  public static subscribe(
    callback: (user: GoogleDriveUser | null, token: string | null) => void
  ): () => void {
    listeners.add(callback);
    callback(cachedUser, cachedAccessToken);
    return () => {
      listeners.delete(callback);
    };
  }

  /**
   * Checks if device currently has network connectivity.
   */
  public static isOnline(): boolean {
    return typeof navigator !== 'undefined' ? navigator.onLine : true;
  }

  /**
   * Returns current authenticated user if signed in.
   */
  public static getCurrentUser(): GoogleDriveUser | null {
    return cachedUser;
  }

  /**
   * Returns current active access token.
   */
  public static getAccessToken(): string | null {
    if (cachedAccessToken && cachedAccessTokenExpiresAt && Date.now() > cachedAccessTokenExpiresAt) {
      cachedAccessToken = null;
      notifyListeners();
      return null;
    }
    return cachedAccessToken;
  }

  /**
   * Connects to Google Drive using direct Google OAuth.
   * The user picks THEIR OWN Google account in Google's account picker.
   * Returns null if the user cancelled or no redirect arrived.
   */
  public static async connect(): Promise<{ user: GoogleDriveUser; token: string } | null> {
    if (!this.isOnline()) {
      throw new Error(
        'Google Drive unavailable offline. Your local data is still available — reconnect when you have internet.'
      );
    }

    // Reuse existing in-flight sign-in promise to avoid conflicting flows
    if (activeSignInPromise) {
      return activeSignInPromise;
    }

    const clientId = getClientId();
    if (!clientId) {
      throw new Error(
        'Google Drive is not configured in this build of Nyvessa. Add VITE_GOOGLE_CLIENT_ID (Nyvessa OAuth client) to the build environment.'
      );
    }

    activeSignInPromise = new Promise<{ user: GoogleDriveUser; token: string } | null>((resolve) => {
      pendingSignInResolver = resolve;

      const state = createRandomState();
      const redirectUri = buildRedirectUri();
      const authUrl =
        `${OAUTH_AUTH_ENDPOINT}?client_id=${encodeURIComponent(clientId)}` +
        `&redirect_uri=${encodeURIComponent(redirectUri)}` +
        `&response_type=token` +
        `&scope=${encodeURIComponent(DRIVE_SCOPES.join(' '))}` +
        `&include_granted_scopes=true` +
        `&prompt=select_account` +
        `&state=${state}`;

      // Resolve once the redirect handler fires (or on timeout / explicit cancel)
      signInTimeoutHandle = setTimeout(() => {
        pendingSignInResolver = null;
        resolve(null);
      }, 180_000);

      if (isNativeAndroid()) {
        // Opens the system browser / Custom Tab with Google's own account picker
        window.open(authUrl, '_blank');
      } else {
        // Web/preview: full-page navigation; token returns via URL fragment
        window.location.href = authUrl;
      }
    }).finally(() => {
      activeSignInPromise = null;
      if (signInTimeoutHandle) {
        clearTimeout(signInTimeoutHandle);
        signInTimeoutHandle = null;
      }
    });

    return activeSignInPromise;
  }

  /**
   * Explicit cancel for the in-flight sign-in (e.g. user closes the sheet).
   */
  public static cancelSignIn(): void {
    if (pendingSignInResolver) {
      pendingSignInResolver(null);
      pendingSignInResolver = null;
    }
    // The 180s watchdog must not outlive an explicit cancel — otherwise it
    // fires later and resolves an already-settled promise (harmless today,
    // but a real timer leak holding the flow's closure).
    if (signInTimeoutHandle) {
      clearTimeout(signInTimeoutHandle);
      signInTimeoutHandle = null;
    }
    activeSignInPromise = null;
  }

  /**
   * Disconnects from Google Drive, clears in-memory tokens and revokes the
   * Google grant. All local data remains intact.
   */
  public static async disconnect(): Promise<void> {
    const token = cachedAccessToken;
    cachedAccessToken = null;
    cachedUser = null;
    notifyListeners();

    if (token) {
      try {
        await fetch(OAUTH_REVOKE_ENDPOINT, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: `token=${encodeURIComponent(token)}`,
        });
      } catch (err) {
        if (import.meta.env.DEV) {
          console.warn('Google token revoke notice:', err);
        }
      }
    }
  }

  /**
   * Lists all encrypted backup files created by Nyvessa in the user's Drive.
   * Legacy prefixes (Nyessa/Luma) are included so older backups still list.
   */
  public static async listBackups(): Promise<DriveBackupFile[]> {
    if (!this.isOnline()) {
      throw new Error('Google Drive requires an active internet connection to list backups.');
    }

    const token = this.getAccessToken();
    if (!token) {
      throw new Error('Google Drive is not connected. Please connect your Google account first.');
    }

    const query = encodeURIComponent("(name contains 'Nyvessa_Backup_' or name contains 'Nyessa_Backup_' or name contains 'Luma_Backup_') and trashed = false");
    const fields = encodeURIComponent('files(id, name, size, createdTime, modifiedTime)');
    const url = `https://www.googleapis.com/drive/v3/files?q=${query}&fields=${fields}&orderBy=createdTime%20desc&pageSize=20`;

    const response = await fetch(url, {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });

    if (!response.ok) {
      if (response.status === 401) {
        cachedAccessToken = null;
        notifyListeners();
        throw new Error('Google Drive session expired. Please reconnect your Google account.');
      }
      const errText = await response.text().catch(() => '');
      throw new Error(`Failed to list backups from Google Drive: ${response.statusText} ${errText}`);
    }

    const data = await response.json();
    const files: any[] = data.files || [];

    return files.map((f) => {
      const sizeBytes = parseInt(f.size || '0', 10);
      const createdDate = new Date(f.createdTime || f.modifiedTime || Date.now());

      const formattedDate = createdDate.toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
      });

      const sizeKb = Math.max(1, Math.round(sizeBytes / 1024));
      const formattedSize =
        sizeBytes > 1024 * 1024
          ? `${(sizeBytes / (1024 * 1024)).toFixed(1)} MB`
          : `${sizeKb} KB`;

      return {
        id: f.id,
        name: f.name,
        sizeBytes,
        createdTime: f.createdTime || new Date().toISOString(),
        modifiedTime: f.modifiedTime || new Date().toISOString(),
        formattedDate,
        formattedSize,
      };
    });
  }

  /**
   * Uploads an encrypted backup file to the user's own Google Drive using multipart upload.
   */
  public static async uploadBackup(
    fileName: string,
    encryptedContent: string
  ): Promise<DriveBackupFile> {
    if (!this.isOnline()) {
      throw new Error('Google Drive requires an active internet connection to upload backups.');
    }

    const token = this.getAccessToken();
    if (!token) {
      throw new Error('Google Drive is not connected. Please connect your Google account first.');
    }

    const boundary = '-------314159265358979323846';
    const delimiter = `\r\n--${boundary}\r\n`;
    const closeDelimiter = `\r\n--${boundary}--`;

    const metadata = {
      name: fileName,
      mimeType: 'application/octet-stream',
      description: 'Nyvessa Encrypted Financial Backup',
    };

    const multipartRequestBody =
      delimiter +
      'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
      JSON.stringify(metadata) +
      delimiter +
      'Content-Type: application/octet-stream\r\n\r\n' +
      encryptedContent +
      closeDelimiter;

    const response = await fetch(
      'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': `multipart/related; boundary=${boundary}`,
        },
        body: multipartRequestBody,
      }
    );

    if (!response.ok) {
      if (response.status === 401) {
        cachedAccessToken = null;
        notifyListeners();
        throw new Error('Google Drive session expired. Please reconnect your Google account.');
      }
      const errText = await response.text().catch(() => '');
      throw new Error(`Failed to upload backup to Google Drive: ${response.statusText} ${errText}`);
    }

    const uploaded = await response.json();
    const sizeBytes = new Blob([encryptedContent]).size;

    return {
      id: uploaded.id,
      name: uploaded.name || fileName,
      sizeBytes,
      createdTime: new Date().toISOString(),
      modifiedTime: new Date().toISOString(),
      formattedDate: 'Just now',
      formattedSize: `${Math.max(1, Math.round(sizeBytes / 1024))} KB`,
    };
  }

  /**
   * Downloads the raw encrypted string of a backup file from Google Drive.
   */
  public static async downloadBackup(fileId: string): Promise<string> {
    if (!this.isOnline()) {
      throw new Error('Google Drive requires an active internet connection to download backups.');
    }

    const token = this.getAccessToken();
    if (!token) {
      throw new Error('Google Drive is not connected. Please connect your Google account first.');
    }

    const url = `https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`;
    const response = await fetch(url, {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });

    if (!response.ok) {
      if (response.status === 401) {
        cachedAccessToken = null;
        notifyListeners();
        throw new Error('Google Drive session expired. Please reconnect your Google account.');
      }
      throw new Error(`Failed to download backup file: ${response.statusText}`);
    }

    return await response.text();
  }

  /**
   * Deletes a specific backup file from the user's Google Drive.
   */
  public static async deleteBackup(fileId: string): Promise<void> {
    if (!this.isOnline()) {
      throw new Error('Google Drive requires an active internet connection to delete backups.');
    }

    const token = this.getAccessToken();
    if (!token) {
      throw new Error('Google Drive is not connected. Please connect your Google account first.');
    }

    const url = `https://www.googleapis.com/drive/v3/files/${fileId}`;
    const response = await fetch(url, {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });

    if (!response.ok && response.status !== 204 && response.status !== 404) {
      if (response.status === 401) {
        cachedAccessToken = null;
        notifyListeners();
        throw new Error('Google Drive session expired. Please reconnect your Google account.');
      }
      throw new Error(`Failed to delete backup from Google Drive: ${response.statusText}`);
    }
  }

  /**
   * Fetches the latest backup file from Google Drive.
   */
  public static async getLatestBackup(): Promise<DriveBackupFile | null> {
    const list = await this.listBackups();
    return list.length > 0 ? list[0] : null;
  }
}
