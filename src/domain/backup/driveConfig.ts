import { GoogleDriveUser, DriveBackupFile } from './types';
import { APP_CONFIG } from '../../constants/appConfig';

/**
 * Independent Drive Configuration Boundary
 * Isolates all Google Drive OAuth, Client IDs, and Scopes strictly to this application.
 */
export interface GoogleDriveConfig {
  clientId?: string;
  apiKey?: string;
  scopes: string[];
  discoveryDocs: string[];
  appName: string;
}

// Vite statically replaces import.meta.env.* at build time. The previous
// `process.env` guard never matched under Vite, so the client ID was always
// undefined at runtime and Drive reported "not configured" in every build.
function readViteEnv(key: string): string | undefined {
  try {
    const value = (import.meta.env as Record<string, string | undefined>)[key];
    return value && value.trim().length > 0 ? value.trim() : undefined;
  } catch {
    return undefined;
  }
}

export const GOOGLE_DRIVE_CONFIG: GoogleDriveConfig = {
  // Configured via VITE_GOOGLE_CLIENT_ID at build time (Nyvessa's own Google
  // Cloud OAuth client — never Firebase, never another project's client).
  clientId: readViteEnv('VITE_GOOGLE_CLIENT_ID'),
  apiKey: readViteEnv('VITE_GOOGLE_API_KEY'),
  scopes: [
    'https://www.googleapis.com/auth/drive.file',
    'https://www.googleapis.com/auth/drive.appdata',
  ],
  discoveryDocs: [
    'https://www.googleapis.com/discovery/v1/apis/drive/v3/rest',
  ],
  appName: APP_CONFIG.APP_NAME,
};
