import { type NextRequest, NextResponse } from "next/server";

const STRIDE_SESSION_COOKIE = "stride_sid";
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30; // 30 days
const SESSION_TOKEN_PATTERN = /^[A-Za-z0-9_-]{16,128}$/;

export function middleware(request: NextRequest) {
  const existing = request.cookies.get(STRIDE_SESSION_COOKIE)?.value;
  if (existing && SESSION_TOKEN_PATTERN.test(existing)) {
    return NextResponse.next();
  }

  const freshToken = crypto.randomUUID();
  const requestHeaders = new Headers(request.headers);
  const priorCookie = requestHeaders.get("cookie");
  requestHeaders.set(
    "cookie",
    priorCookie
      ? `${priorCookie}; ${STRIDE_SESSION_COOKIE}=${freshToken}`
      : `${STRIDE_SESSION_COOKIE}=${freshToken}`,
  );

  const response = NextResponse.next({
    request: {
      headers: requestHeaders,
    },
  });

  response.cookies.set(STRIDE_SESSION_COOKIE, freshToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  });

  return response;
}

export const config = {
  matcher: ["/", "/api/orders", "/api/orders/:path*"],
};
