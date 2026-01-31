import { QuickDocsController } from "./app/controllers/QuickDocController.js";
import { getAssetFromKV } from "@cloudflare/kv-asset-handler";

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // Handle POST request to /docs/generate
    if (url.pathname === "/docs/generate" && request.method === "POST") {
      const controller = new QuickDocsController();
      return await controller.handleGenerateDocs(request, env);
    }

    // Serve static assets (HTML, CSS, JS) via Wrangler assets
    try {
      return await getAssetFromKV({ request });
    } catch (e) {
      return new Response("Not found", { status: 404 });
    }
  }
};
