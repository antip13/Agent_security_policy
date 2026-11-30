/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_CONSOLE_CLIENT_ID?: string;
  readonly VITE_TENANT_ID?: string;
  readonly VITE_READER_API_SCOPE?: string;
  readonly VITE_WRITER_API_SCOPE?: string;
  readonly VITE_READER_API_BASE_URL?: string;
  readonly VITE_WRITER_API_BASE_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
