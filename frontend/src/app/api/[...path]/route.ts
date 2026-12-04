import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type RouteContext = {
  params: Promise<{ path: string[] }>;
};

const ALLOWED_REQUEST_HEADERS = new Set([
  "accept",
  "accept-language",
  "authorization",
  "content-type",
  "cookie",
  "origin",
  "referer",
  "user-agent",
  "webhook-id",
  "webhook-signature",
  "webhook-timestamp",
  "svix-id",
  "svix-signature",
  "svix-timestamp",
]);

const STRIPPED_RESPONSE_HEADERS = new Set([
  "set-cookie",
  "content-encoding",
  "content-length",
  "transfer-encoding",
  "connection",
  "keep-alive",
]);

function getBackendBaseUrl(): string {
  const raw =
    process.env.BACKEND_URL ||
    process.env.NEXT_PUBLIC_BACKEND_URL ||
    "http://localhost:5000";
  return raw.replace(/\/+$/, "");
}

function buildForwardHeaders(request: NextRequest): Headers {
  const headers = new Headers();

  // Only forward safe application/auth headers so CDN/platform headers
  // (e.g. cf-*, cdn-loop, x-vercel-*, x-forwarded-host) do not trigger
  // upstream WAF/proxy 403 rejections.
  request.headers.forEach((value, key) => {
    if (ALLOWED_REQUEST_HEADERS.has(key.toLowerCase())) {
      headers.set(key, value);
    }
  });

  return headers;
}

function rewriteSetCookieForFrontend(cookie: string): string {
  // Strip any upstream Domain attribute so the cookie binds as a host-only
  // first-party cookie on the frontend domain.
  return cookie.replace(/;\s*Domain=[^;]*/gi, "");
}

function buildResponseHeaders(
  backendHeaders: Headers,
  isEventStream: boolean,
): Headers {
  const headers = new Headers();

  backendHeaders.forEach((value, key) => {
    if (!STRIPPED_RESPONSE_HEADERS.has(key.toLowerCase())) {
      headers.set(key, value);
    }
  });

  const setCookies =
    typeof backendHeaders.getSetCookie === "function"
      ? backendHeaders.getSetCookie()
      : [];

  for (const cookie of setCookies) {
    headers.append("set-cookie", rewriteSetCookieForFrontend(cookie));
  }

  if (isEventStream) {
    headers.set("cache-control", "no-cache, no-transform");
    headers.set("x-accel-buffering", "no");
  }

  return headers;
}

async function proxyRequest(request: NextRequest, context: RouteContext) {
  const { path } = await context.params;
  const targetUrl = `${getBackendBaseUrl()}/api/${path.join("/")}${request.nextUrl.search}`;

  const method = request.method.toUpperCase();
  const hasBody = method !== "GET" && method !== "HEAD";
  const bodyBuffer = hasBody ? await request.arrayBuffer() : undefined;

  try {
    const backendRes = await fetch(targetUrl, {
      method,
      headers: buildForwardHeaders(request),
      body: bodyBuffer && bodyBuffer.byteLength > 0 ? bodyBuffer : undefined,
      redirect: "manual",
    });

    const contentType = backendRes.headers.get("content-type") ?? "";
    const isEventStream = contentType.includes("text/event-stream");
    const responseHeaders = buildResponseHeaders(
      backendRes.headers,
      isEventStream,
    );

    const isNullBodyStatus =
      backendRes.status === 204 ||
      backendRes.status === 205 ||
      backendRes.status === 304;

    return new Response(isNullBodyStatus ? null : backendRes.body, {
      status: backendRes.status,
      statusText: backendRes.statusText,
      headers: responseHeaders,
    });
  } catch (error) {
    console.error(`[API Proxy] Failed forwarding ${method} ${targetUrl}:`, error);
    return NextResponse.json(
      { success: false, message: "Upstream service unavailable" },
      { status: 502 },
    );
  }
}

export const GET = proxyRequest;
export const POST = proxyRequest;
export const PUT = proxyRequest;
export const PATCH = proxyRequest;
export const DELETE = proxyRequest;
export const OPTIONS = proxyRequest;
export const HEAD = proxyRequest;
