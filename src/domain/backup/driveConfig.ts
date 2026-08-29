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

export const GOOGLE_DRIVE_CONFIG: GoogleDriveConfig = {
  // Configured via environment variable or native wrapper bridge
  clientId: typeof process !== 'undefined' && process.env?.VITE_GOOGLE_CLIENT_ID ? process.env.VITE_GOOGLE_CLIENT_ID : undefined,
  apiKey: typeof process !== 'undefined' && process.env?.VITE_GOOGLE_API_KEY ? process.env.VITE_GOOGLE_API_KEY : undefined,
  scopes: [
    'https://www.googleapis.com/auth/drive.file',
    'https://www.googleapis.com/auth/drive.appdata',
  ],
  discoveryDocs: [
    'https://www.googleapis.com/discovery/v1/apis/drive/v3/rest',
  ],
  appName: APP_CONFIG.APP_NAME,
};
