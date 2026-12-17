export default ({ mode }) => ({
  build: {
    rollupOptions: {
      input: [
        "index.html",
        "basin.html",
        "city.html",
        "ruins.html",
        "atlas.html",
        "shuttle.html",
        "wrecks.html",
      ],
    },
  },
  server: { allowedHosts: [".e2b.app"] },
  plugins: ["basin", "city", "ruins", "atlas", "shuttle", "wrecks"].includes(
    mode,
  )
    ? [
        {
          name: "basin-entry",
          configureServer(server) {
            server.middlewares.use((req, res, next) => {
              if (req.url.split("?")[0] === "/")
                req.url = "/" + mode + ".html" + req.url.slice(1);
              next();
            });
          },
        },
      ]
    : [],
});
