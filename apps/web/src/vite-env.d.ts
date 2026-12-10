/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Absolute API base for Capacitor / remote; empty string allowed; omit → `/api` in api-base. */
  readonly VITE_API_URL?: string;
  readonly VITE_API_PROXY?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

declare module "*?url" {
  const src: string;
  export default src;
}
