import { defineConfig } from "vite";

// One script, which Stash loads as it is. The manifest is copied from public/
export default defineConfig({
  // Not every server says that scripts are UTF-8
  esbuild: { charset: "ascii" },
  build: {
    target: "safari16",
    minify: false,
    lib: {
      entry: "src/main.ts",
      formats: ["iife"],
      name: "CardboardVr",
      fileName: () => "cardboard-vr.js",
      cssFileName: "cardboard-vr",
    },
  },
});
