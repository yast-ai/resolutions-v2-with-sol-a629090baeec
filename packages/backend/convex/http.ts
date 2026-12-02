import { httpCookies } from "@convex-dev/auth/ssr";
import { ConvexError } from "convex/values";
import { createHttp } from "@disposabl-kit/server/http.ts";
import { cookieName, isAppRequest, readBody, reply, requestClient } from "../../disposabl-kit/server/requests";
import { api, internal } from "./_generated/api";
import { httpAction } from "./_generated/server";
import type { Change } from "../../../apps/apps/journal";

const http = createHttp(undefined, undefined, true);
const journal = httpAction(async (ctx, request) => {
  const web = new URL(request.url).pathname.endsWith("/web");
  if (!isAppRequest(request, web)) return reply({ error: "FORBIDDEN" }, 403);
  if (request.headers.get("Content-Type")?.split(";")[0] !== "application/json") {
    return reply({ error: "INVALID" }, 415);
  }
  const client = await requestClient(request, web);
  const owner = await client?.query(api.auth.viewerId, {}).catch(() => null);
  if (!owner) return reply({ error: "SIGN_IN_REQUIRED" }, 401);
  const input = await readBody(request, 2_048);
  if (!input || typeof input.kind !== "string") return reply({ error: "INVALID" }, 400);
  await new Promise((resolve) => setTimeout(resolve, input.kind === "read" ? 320 : 470));
  if (input.kind === "deleteAccount") {
    await ctx.runMutation(internal.journal.deleteAccount, { owner });
    const cookies = web ? httpCookies(request) : undefined;
    await cookies?.set(cookieName, "", { path: "/", httpOnly: true, secure: true, sameSite: "strict", maxAge: 0 });
    return reply({ deleted: true }, 200, cookies);
  }
  try {
    const updated = await ctx.runMutation(internal.journal.change, { owner, input: input as Change });
    return reply(updated);
  } catch (error) {
    if (!(error instanceof ConvexError)) {
      if (error instanceof Error && error.message.includes("ArgumentValidationError")) return reply({ error: "INVALID" }, 400);
      throw error;
    }
    const code = error.data;
    const status = code === "NOT_FOUND" ? 404 : code === "LIMIT" ? 409 : code === "SIGN_IN_REQUIRED" ? 401 : 400;
    return reply({ error: code }, status);
  }
});

http.route({ path: "/api/journal/web", method: "POST", handler: journal });
http.route({ path: "/api/journal/native", method: "POST", handler: journal });
http.route({ path: "/llms.txt", method: "GET", handler: httpAction(async (_ctx, request) =>
  new Response(null, { status: 302, headers: { Location: new URL("/assets/llms.txt", request.url).pathname } }),
) });
http.route({ path: "/robots.txt", method: "GET", handler: httpAction(async () =>
  new Response("User-agent: *\nAllow: /\nDisallow: /journal\nDisallow: /delete-account\nDisallow: /dashboard/\nDisallow: /api/\nDisallow: /consent\nSitemap: https://resolutions-v2-with-sol.disposabl.xyz/sitemap.xml\n", {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600" },
  }),
) });
export default http;
