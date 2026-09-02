/**
 * NYVESSA — CENTRALIZED PRODUCT METADATA CONFIGURATION
 * Single source of truth for all brand names, taglines, company metadata, and support endpoints.
 */

export const APP_CONFIG = {
  APP_NAME: 'Nyvessa',
  APP_TAGLINE: 'KNOW YOUR MONEY.',
  APP_DESCRIPTION: 'A private financial companion that lives on your phone. Fast, calm, and 100% offline-first.',
  APP_VERSION: '0.2.0',
  APP_VERSION_DISPLAY: 'v0.2',
  APP_BUILD: '2',
  APP_PACKAGE_ID: 'in.nyxen.nyvessa',
  APP_SUPPORT_EMAIL: 'hello@nyxen.in',
  APP_COMPANY_NAME: 'NYXEN',
  APP_COMPANY_WEBSITE: 'https://nyxen.in',
  APP_PRIVACY_URL: 'https://nyxen.in/privacy',
  APP_TERMS_URL: 'https://nyxen.in/terms',
  APP_COPYRIGHT: '© 2026 NYXEN. All rights reserved.',
} as const;

export type AppConfig = typeof APP_CONFIG;
