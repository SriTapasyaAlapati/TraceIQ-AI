export default {
  server: {
    host: process.env.BIND || "127.0.0.1",
    port: 5173,
    strictPort: true,
    fs: {
      deny: [
        "**/.env*",
        "**/.git/**",
        "**/*.joblib",
        "**/*.local*",
        "**/.venv/**",
      ],
    },
    proxy: { "/api": process.env.COLLECTOR || "http://127.0.0.1:4000" },
  },
  test: { maxWorkers: 1 },
};
