import type { Auth, User } from 'firebase/auth';
import firebaseConfig from '../../../firebase-applet-config.json';
import { DriveBackupFile, GoogleDriveUser } from './types';

// In-memory token storage (never written to localStorage or disk)
let cachedAccessToken: string | null = null;
let cachedUser: GoogleDriveUser | null = null;
let activeSignInPromise: Promise<{ user: GoogleDriveUser; token: string } | null> | null = null;
const listeners = new Set<(user: GoogleDriveUser | null, token: string | null) => void>();

function notifyListeners() {
  listeners.forEach((cb) => cb(cachedUser, cachedAccessToken));
}

/**
 * Firebase SDK is lazily loaded on first Drive interaction so it stays
 * out of the startup bundle (~200 KB saved on cold start).
 */
type FirebaseBundle = {
  auth: Auth;
  provider: InstanceType<typeof import('firebase/auth')['GoogleAuthProvider']>;
  signInWithPopup: typeof import('firebase/auth')['signInWithPopup'];
  GoogleAuthProvider: typeof import('firebase/auth')['GoogleAuthProvider'];
  signOut: typeof import('firebase/auth')['signOut'];
};

let firebaseBundlePromise: Promise<FirebaseBundle> | null = null;

async function getFirebase(): Promise<FirebaseBundle> {
  if (!firebaseBundlePromise) {
    firebaseBundlePromise = (async () => {
      const [appMod, authMod] = await Promise.all([
        import('firebase/app'),
        import('firebase/auth'),
      ]);
      const app = appMod.getApps().length === 0 ? appMod.initializeApp(firebaseConfig) : appMod.getApp();
      const auth = authMod.getAuth(app);
      const provider = new authMod.GoogleAuthProvider();
      provider.addScope('https://www.googleapis.com/auth/drive.file');
      provider.addScope('https://www.googleapis.com/auth/drive.appdata');

      // Global Auth State Observer
      authMod.onAuthStateChanged(auth, async (user: User | null) => {
        if (user) {
          cachedUser = {
            email: user.email || 'user@google.com',
            displayName: user.displayName || undefined,
            photoUrl: user.photoURL || undefined,
          };
        } else {
          cachedAccessToken = null;
          cachedUser = null;
        }
        notifyListeners();
      });

      return {
        auth,
        provider,
        signInWithPopup: authMod.signInWithPopup,
        GoogleAuthProvider: authMod.GoogleAuthProvider,
        signOut: authMod.signOut,
      };
    })();
  }
  return firebaseBundlePromise;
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
    return cachedAccessToken;
  }

  /**
   * Connects to Google Drive using Google OAuth popup.
   * Gracefully handles popup closure or cancellation without throwing disruptive errors.
   */
  public static async connect(): Promise<{ user: GoogleDriveUser; token: string } | null> {
    if (!this.isOnline()) {
      throw new Error(
        'Google Drive requires an active internet connection. Please check your network and try again.'
      );
    }

    // Reuse existing in-flight sign-in promise to avoid conflicting popups
    if (activeSignInPromise) {
      return activeSignInPromise;
    }

    activeSignInPromise = (async () => {
      try {
        const fb = await getFirebase();
        const result = await fb.signInWithPopup(fb.auth, fb.provider);
        const credential = fb.GoogleAuthProvider.credentialFromResult(result);

        if (!credential?.accessToken) {
          throw new Error('Failed to acquire Google Drive access token from authentication.');
        }

        cachedAccessToken = credential.accessToken;
        cachedUser = {
          email: result.user.email || 'user@google.com',
          displayName: result.user.displayName || undefined,
          photoUrl: result.user.photoURL || undefined,
        };

        notifyListeners();
        return { user: cachedUser, token: cachedAccessToken };
      } catch (err: any) {
        const code = err?.code || '';
        // Normal user actions: window closed or superseded by new click
        if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
          return null;
        }

        if (code === 'auth/popup-blocked') {
          throw new Error(
            'Pop-up window was blocked by your browser. Please allow pop-ups for this site and try again.'
          );
        }

        if (import.meta.env.DEV) {
          console.warn('Google Drive sign-in notice:', err?.message || err);
        }
        throw new Error(
          err?.message || 'Authentication with Google failed. Please check permissions.'
        );
      } finally {
        activeSignInPromise = null;
      }
    })();

    return activeSignInPromise;
  }

  /**
   * Disconnects from Google Drive, clearing in-memory tokens.
   * Retains all local data intact.
   */
  public static async disconnect(): Promise<void> {
    try {
      if (firebaseBundlePromise) {
        const fb = await getFirebase();
        await fb.signOut(fb.auth);
      }
    } catch (err) {
      if (import.meta.env.DEV) {
        console.warn('Google sign-out error:', err);
      }
    } finally {
      cachedAccessToken = null;
      cachedUser = null;
      notifyListeners();
    }
  }

  /**
   * Lists all encrypted backup files created by Luma in the user's Google Drive.
   */
  public static async listBackups(): Promise<DriveBackupFile[]> {
    if (!this.isOnline()) {
      throw new Error('Google Drive requires an active internet connection to list backups.');
    }

    const token = cachedAccessToken;
    if (!token) {
      throw new Error('Google Drive is not connected. Please connect your Google account first.');
    }

    // Include the legacy 'Nyessa_Backup_' prefix so backups created before the rename still list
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
   * Uploads an encrypted backup file to the user's Google Drive using multipart upload.
   */
  public static async uploadBackup(
    fileName: string,
    encryptedContent: string
  ): Promise<DriveBackupFile> {
    if (!this.isOnline()) {
      throw new Error('Google Drive requires an active internet connection to upload backups.');
    }

    const token = cachedAccessToken;
    if (!token) {
      throw new Error('Google Drive is not connected. Please connect your Google account first.');
    }

    const boundary = '-------314159265358979323846';
    const delimiter = `\r\n--${boundary}\r\n`;
    const closeDelimiter = `\r\n--${boundary}--`;

    const metadata = {
      name: fileName,
      mimeType: 'application/octet-stream',
      description: 'Luma Encrypted Financial Backup',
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

    const token = cachedAccessToken;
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
   * Deletes a specific backup file created by Luma from the user's Google Drive.
   */
  public static async deleteBackup(fileId: string): Promise<void> {
    if (!this.isOnline()) {
      throw new Error('Google Drive requires an active internet connection to delete backups.');
    }

    const token = cachedAccessToken;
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
