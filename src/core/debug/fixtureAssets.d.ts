/** Vite's no-inline query is intentional: ship the complete third-party licence with the build. */
declare module '*?url&no-inline' {
  const url: string;
  export default url;
}
