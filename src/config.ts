/** Project-wide configuration. The display name is configurable via VITE_APP_NAME. */
export const APP_NAME: string =
  (typeof import.meta !== 'undefined' && (import.meta as any).env?.VITE_APP_NAME) || 'CIVILISATION';
export const APP_TAGLINE = 'An emergent world simulation';
export const SAVE_FORMAT_VERSION = 6;
