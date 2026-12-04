// Vite turns an imported image into its served URL.
declare module '*.webp' {
  const url: string;
  export default url;
}
