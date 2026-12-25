import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

// The built page may run its own scripts and talk to its API (fetch and the socket) and nothing else.
// A meta tag is the only place to set this without hosting config; frame-ancestors cannot be set from a meta tag.
export function cspPlugin(apiUrl) {
  const api = apiUrl ? new URL(apiUrl) : null;
  const socketScheme = api?.protocol === "https:" ? "wss:" : "ws:";
  const images = ["'self'", "data:", "https:", ...(api ? [api.origin] : [])];
  const connect = api
    ? ["'self'", api.origin, `${socketScheme}//${api.host}`]
    : ["'self'"];
  const policy = [
    "default-src 'self'",
    "script-src 'self'",
    // React sets inline style attributes.
    "style-src 'self' 'unsafe-inline'",
    // Uploaded pictures come from the API, stored outside addresses from any https host, and small
    // bundled images are inlined as data URIs.
    `img-src ${images.join(" ")}`,
    `connect-src ${connect.join(" ")}`,
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'"
  ].join("; ");
  return {
    name: "content-security-policy",
    // The dev server injects an inline script that script-src 'self' would block.
    apply: "build",
    transformIndexHtml: () => ({
      tags: [
        {
          tag: "meta",
          attrs: { "http-equiv": "Content-Security-Policy", content: policy },
          injectTo: "head-prepend"
        }
      ]
    })
  };
}

// The API URL comes from loadEnv: .env files and the process environment (which wins), as import.meta.env does.
export const createConfig = (mode, envDir) => ({
  build: {
    assetsDir: "assets",
    manifest: true,
    rollupOptions: {
      output: {
        entryFileNames: "assets/[name].[hash].js",
        chunkFileNames: "assets/[name].[hash].js",
        assetFileNames: "assets/[name].[hash].[ext]"
      }
    }
  },
  plugins: [react(), cspPlugin(loadEnv(mode, envDir, "VITE_").VITE_API_URL)],
  server: {
    proxy: {
      "/api": "http://localhost:8080"
    }
  },
  assetsInclude: ["**/*.jpg", "**/*.png"]
});

// https://vite.dev/config/
export default defineConfig(({ mode }) =>
  createConfig(mode, import.meta.dirname)
);
