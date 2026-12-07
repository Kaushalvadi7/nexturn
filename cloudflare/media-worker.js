// Cloudflare Worker "nexturn-media": serves the public images from R2.
// Needs one R2 binding: variable name BUCKET -> bucket nexturn-public.
export default {
  async fetch(request, env) {
    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response("Method not allowed", { status: 405 });
    }

    const key = decodeURIComponent(new URL(request.url).pathname.slice(1));
    if (!key.startsWith("media/")) return new Response("Not found", { status: 404 });

    const object = await env.BUCKET.get(key, { onlyIf: request.headers });
    if (!object) return new Response("Not found", { status: 404 });

    const headers = new Headers();
    object.writeHttpMetadata(headers);
    headers.set("etag", object.httpEtag);
    headers.set("access-control-allow-origin", "*"); // the site draws images on a canvas
    headers.set("x-content-type-options", "nosniff");

    if (!("body" in object)) return new Response(null, { status: 304, headers });
    return new Response(request.method === "HEAD" ? null : object.body, { headers });
  },
};
