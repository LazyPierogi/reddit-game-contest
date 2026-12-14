// Vite turns an imported image into its served URL.
declare module '*.webp' {
  const url: string;
  export default url;
}

declare module '*.css' {}

interface ImportMetaEnv {
  readonly DEV: boolean;
  readonly VITE_LOCAL_EDITOR?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
