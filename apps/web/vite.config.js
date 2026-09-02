import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";
import { fileURLToPath } from "node:url";
const __dirname = path.dirname(fileURLToPath(import.meta.url));
export default defineConfig(({ mode }) => {
    const env = loadEnv(mode, process.cwd(), "");
    const apiBase = env.VITE_API_BASE ?? "http://127.0.0.1:4000";
    return {
        root: ".",
        base: "./",
        plugins: [react()],
        resolve: {
            alias: {
                "@": path.resolve(__dirname, "src"),
                "@airtone/shared": path.resolve(__dirname, "../../packages/shared/src/index.ts"),
            },
        },
        server: {
            host: "127.0.0.1",
            port: 4001,
            proxy: {
                "/api": { target: apiBase, changeOrigin: true },
                "/static": { target: apiBase, changeOrigin: true },
                "/ws": { target: apiBase.replace(/^http/, "ws"), ws: true, changeOrigin: true },
            },
        },
        build: {
            outDir: "dist",
            target: "es2023",
            sourcemap: true,
            chunkSizeWarningLimit: 2048,
        },
    };
});
//# sourceMappingURL=vite.config.js.map