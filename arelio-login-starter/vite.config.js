import { defineConfig } from "vite";
import { resolve } from "node:path";

export default defineConfig({

  server: {
    host: "0.0.0.0",
    port: 5173,
    strictPort: true
  },

  build: {
    rollupOptions: {
      input: {
        login: resolve(__dirname, "index.html"),
        dashboard: resolve(__dirname, "dashboard.html")
      }
    }
  }

});