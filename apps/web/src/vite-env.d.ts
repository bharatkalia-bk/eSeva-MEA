/// <reference types="vite/client" />

declare const __BUILD_DATE__: string;

declare module '*.module.css' {
  const classes: Record<string, string>;
  export default classes;
}
