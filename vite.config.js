export default {
  root: "src/",
  publicDir: "../static/",
  base: process.env.VITE_BASE_PATH || "/",
  server: {
    host: true,
    open: false,
    port: 5176,
    strictPort: true,
    // Native file watching misses changes under WSL2.
    watch: { usePolling: true, interval: 300 },
  },
  preview: {
    port: 5176,
    strictPort: true,
  },
  build: {
    outDir: "../dist",
    emptyOutDir: true,
    sourcemap: true,
  },
};
