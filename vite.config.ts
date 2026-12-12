import { defineConfig } from "vite";

export default defineConfig({
  base: "/xmas-slay/",
  // Preserve the Vite 5 browser baseline across the bundler upgrade.
  build: { target: ["es2020", "edge88", "firefox78", "chrome87", "safari14"] },
  server: { watch: { ignored: ["**/.artifacts/**"] } },
});
