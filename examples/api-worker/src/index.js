export default {
  // HTTP requests
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/api/hello") {
      return Response.json({ message: `${env.GREETING} from ${request.cf?.city ?? "the edge"}` });
    }

    if (url.pathname === "/api/notes" && request.method === "POST") {
      // Secret set with: npx wrangler secret put API_TOKEN
      if (request.headers.get("Authorization") !== `Bearer ${env.API_TOKEN}`) {
        return new Response("Unauthorized", { status: 401 });
      }
      const { text } = await request.json();
      const id = crypto.randomUUID();
      await env.NOTES.put(id, text, { expirationTtl: 60 * 60 * 24 * 30 });
      return Response.json({ id }, { status: 201 });
    }

    if (url.pathname.startsWith("/api/notes/")) {
      const text = await env.NOTES.get(url.pathname.split("/").pop());
      return text ? new Response(text) : new Response("Not found", { status: 404 });
    }

    // Everything else → static files from ./public
    return env.ASSETS.fetch(request);
  },

  // Cron trigger
  async scheduled(event, env, ctx) {
    console.log("cron ran at", new Date(event.scheduledTime).toISOString());
  },
};
