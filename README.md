# Bupert Games

A minimal web proxy built on Ultraviolet, using bare-mux + Epoxy as the transport and Wisp on the server.

## Run

```
npm install
npm start
```

Open http://localhost:8080 and type a URL or search.

Set `PORT` to change the port. When you host it somewhere other than localhost, it **must** be served over HTTPS, or the service worker won't register.

## Layout

- `src/index.js` – Express server; serves the UV, Epoxy and bare-mux files and handles Wisp WebSocket upgrades at `/wisp/`
- `public/sw.js` – service worker that routes `/uv/service/*` through Ultraviolet
- `public/uv/uv.config.js` – UV settings (prefix, URL codec)
- `public/app.js` – registers the SW, sets the transport, loads pages in the iframe

## Deploy on bunny.net (Magic Containers)

1. Push this folder to a GitHub repo.
2. Build and push the image (on your computer, with Docker installed):
   ```
   docker build --platform linux/amd64 -t ghcr.io/YOUR_USERNAME/uv-proxy:latest .
   docker push ghcr.io/YOUR_USERNAME/uv-proxy:latest
   ```
   Make the package public on GitHub, or add your registry under Magic Containers > Image Registries.
3. In the bunny.net dashboard: Magic Containers > Add App > pick the image, set the container port to 8080, and choose a CDN endpoint.
4. On the pull zone that gets created: General > WebSockets > turn it on (required for /wisp/).
5. Optional: add your own domain under the app's Endpoints. Bunny gives you HTTPS automatically.
