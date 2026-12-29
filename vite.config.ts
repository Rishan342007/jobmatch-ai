import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { viteSingleFile } from "vite-plugin-singlefile";

// One self-contained index.html: JS and CSS inlined, no network at runtime.
export default defineConfig({
  base: "/jobmatch-ai/",
  plugins: [react(), viteSingleFile()],
  build: { target: "es2019", cssCodeSplit: false, assetsInlineLimit: 100000000, reportCompressedSize: false },
});
