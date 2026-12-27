import { NextRequest } from "next/server";
import { auth } from "@/lib/auth/server";

async function proxy(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  const { path } = await context.params;
  if (!path.length || path[0] === "internal" || path.some((part) => /^(\.|\.\.)$|[/\\]/.test(part))) {
    return Response.json({ detail: "NOT_FOUND" }, { status: 404 });
  }

  // Read BACKEND_URL inside the handler so Vercel service bindings resolve at runtime.
  const backendBase = (process.env.BACKEND_URL ?? "http://127.0.0.1:8000").replace(
    /\/+$/,
    ""
  );
  const targetUrl = new URL(
    `api/${path.map(encodeURIComponent).join("/")}`,
    `${backendBase}/`
  );
  req.nextUrl.searchParams.forEach((value, key) => {
    targetUrl.searchParams.append(key, value);
  });

  const headers = new Headers();
  const authorization = req.headers.get("authorization");
  const contentType = req.headers.get("content-type");
  const accept = req.headers.get("accept");
  const accountId = req.headers.get("x-twiggy-user");
  if (accountId) {
    // The header prevents a stale tab from acting on another user's session.
    // Only the managed session supplies the bearer credential for FastAPI.
    const site = req.headers.get("sec-fetch-site");
    const origin = req.headers.get("origin");
    if ((site && site !== "same-origin") || (origin && origin !== req.nextUrl.origin)) {
      return Response.json({ detail: "INVALID_ORIGIN" }, { status: 403 });
    }
    if (!auth) {
      return Response.json({ detail: "NEON_AUTH_NOT_CONFIGURED" }, { status: 503 });
    }
    const session = await auth.getSession();
    if (session.error && session.error.status >= 500) {
      return Response.json({ detail: "AUTH_UNAVAILABLE" }, { status: 503 });
    }
    if (session.data?.user?.id !== accountId) {
      return Response.json({ detail: "INVALID_SESSION" }, { status: 401 });
    }
    const { data, error } = await auth.token();
    if (error && error.status >= 500) {
      return Response.json({ detail: "AUTH_UNAVAILABLE" }, { status: 503 });
    }
    if (!data?.token) {
      return Response.json({ detail: "INVALID_SESSION" }, { status: 401 });
    }
    headers.set("authorization", `Bearer ${data.token}`);
  } else if (authorization) {
    headers.set("authorization", authorization);
  }
  if (contentType) headers.set("content-type", contentType);
  if (accept) headers.set("accept", accept);

  const hasBody = !["GET", "HEAD"].includes(req.method);
  const body = hasBody ? await req.arrayBuffer() : undefined;

  let upstream: Response;
  try {
    upstream = await fetch(targetUrl, {
      method: req.method,
      headers,
      body: body && body.byteLength > 0 ? body : undefined,
      cache: "no-store",
      redirect: "manual",
    });
  } catch {
    return Response.json(
      { detail: "BACKEND_UNAVAILABLE" },
      { status: 503 }
    );
  }

  const responseHeaders = new Headers();
  const upstreamType = upstream.headers.get("content-type");
  if (upstreamType) responseHeaders.set("content-type", upstreamType);
  responseHeaders.set("cache-control", "no-store");
  if (upstreamType?.includes("text/event-stream")) {
    responseHeaders.set("x-accel-buffering", "no");
  }

  return new Response(upstream.body, {
    status: upstream.status,
    headers: responseHeaders,
  });
}

export {
  proxy as GET,
  proxy as POST,
  proxy as PATCH,
  proxy as PUT,
  proxy as DELETE,
};
