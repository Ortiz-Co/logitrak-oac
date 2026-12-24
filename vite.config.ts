import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { nitro } from "nitro/vite";
import { defineConfig } from "vite";
import tsConfigPaths from "vite-tsconfig-paths";

export default defineConfig(({ command }) => ({
  css: { transformer: "lightningcss" },
  resolve: { dedupe: ["react", "react-dom", "@tanstack/react-query"] },
  plugins: [
    tailwindcss(),
    tsConfigPaths({ projects: ["./tsconfig.json"] }),
    // src/server.ts wraps the server so crashes show a readable page.
    tanstackStart({ server: { entry: "server" } }),
    // Picks the right output for the host it builds on (Vercel sets this itself).
    ...(command === "build" ? [nitro()] : []),
    viteReact(),
  ],
}));
