// Builds the design copy into one self-contained page.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import viteReact from "@vitejs/plugin-react";
import { build } from "vite";

const here = (path) => fileURLToPath(new URL(path, import.meta.url));
const mock = (name) => ({ find: new RegExp(`^(@/lib|\\./|\\.\\./lib)/?${name}$`), replacement: here(`mocks/${name}.ts`) });
const result = await build({
  root: here(".."),
  configFile: false,
  logLevel: "warn",
  publicDir: false,
  define: { "process.env.NODE_ENV": '"production"' },
  resolve: {
    dedupe: ["react", "react-dom"],
    alias: [
      mock("exhibitors.functions"), mock("exhibitor-directory.functions"), mock("users.functions"), mock("files"),
      { find: /^@tanstack\/react-start$/, replacement: here("mocks/react-start.ts") },
      { find: "@", replacement: here("../src") },
    ],
  },
  plugins: [
    {
      name: "stay-in-the-copy",
      enforce: "pre",
      transform(code, id) {
        if (id.includes("SiteHeader")) return code.replace('window.location.assign("/api/auth/logout")', "window.designCopy.signOut()");
        return undefined;
      },
    },
    tailwindcss(),
    viteReact(),
  ],
  build: {
    write: false,
    assetsInlineLimit: 1e8,
    cssCodeSplit: false,
    lib: { entry: here("main.tsx"), formats: ["iife"], name: "LogiTrak" },
  },
});
const files = [result].flat().flatMap((r) => r.output);
const js = files.filter((f) => f.type === "chunk").map((f) => f.code).join("\n").replace(/<\/script/gi, "<\\/script");
const css = files.filter((f) => f.fileName.endsWith(".css")).map((f) => String(f.source)).join("\n");
const icon = (await readFile(here("../public/favicon.png"))).toString("base64");
const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>LogiTrak</title>
<meta name="claude:search" content="A working design copy of LogiTrak, the freight tracker for trade show exhibitors, filled with made-up shipments. A person clicks through the tracker table, show list, users and sign-in screens, and can add, edit or delete sample records to try out design changes. It has a white background with yellow buttons and a dark slim bar for switching between admin and regular user.">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="icon" type="image/png" href="data:image/png;base64,${icon}">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700&family=JetBrains+Mono:wght@400;500;600&display=swap">
<!-- Built from Ortiz-Co/logitrak-oac by preview/build.mjs. Change the code there, not in this file. -->
<style>${css}</style>
<style>
:root{color-scheme:light}
body{padding-bottom:44px}
.design-bar{position:fixed;inset:auto 0 0;z-index:40;display:flex;align-items:center;justify-content:space-between;gap:12px;height:44px;padding:0 16px;background:#1c1c1a;color:#fff;font:500 13px/1 Inter,system-ui,sans-serif}
.design-bar label{white-space:nowrap}
.design-bar select{height:30px;margin-left:6px;padding:0 8px;border:1px solid #6b6b66;border-radius:8px;background:#2b2b28;color:#fff;font:inherit}
.design-bar select:focus-visible{outline:2px solid #fddd62;outline-offset:2px}
/* Leave room for the bar under the full-height sign-in screen. */
[class*='h-[100dvh]']{height:calc(100dvh - 44px)!important}
[data-bottom-bar]{bottom:44px!important}
@media print{.design-bar{display:none}}
</style>
</head>
<body>
<div id="app"></div>
<script>${js}</script>
</body>
</html>
`;
await mkdir(here("dist"), { recursive: true });
await writeFile(here("dist/index.html"), html);
console.log(`preview/dist/index.html ${(html.length / 1024).toFixed(0)} KB`);
