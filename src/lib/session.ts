import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import type { NextRequest, NextResponse } from "next/server";
import { sha256Hex } from "@/lib/crypto";

export const STRIDE_SESSION_COOKIE = "stride_sid";
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30; // 30 days

const SESSION_TOKEN_PATTERN = /^[A-Za-z0-9_-]{16,128}$/;

export function isValidSessionToken(token: string | undefined | null): token is string {
  return Boolean(token && SESSION_TOKEN_PATTERN.test(token));
}

export function hashViewerToken(sessionToken: string): string {
  return sha256Hex(`viewer:${sessionToken}`);
}

export function getSessionCookieAttributes() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  };
}

export async function getServerViewerHash(): Promise<string | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(STRIDE_SESSION_COOKIE)?.value;
  if (!isValidSessionToken(token)) {
    return null;
  }
  return hashViewerToken(token);
}

export function resolveRequestViewerSession(request: NextRequest): {
  viewerHash: string;
  freshTokenToSet: string | null;
} {
  const existing = request.cookies.get(STRIDE_SESSION_COOKIE)?.value;
  if (isValidSessionToken(existing)) {
    return {
      viewerHash: hashViewerToken(existing),
      freshTokenToSet: null,
    };
  }

  const freshToken = randomUUID();
  return {
    viewerHash: hashViewerToken(freshToken),
    freshTokenToSet: freshToken,
  };
}

export function attachSessionCookie(
  response: NextResponse,
  token: string | null,
): NextResponse {
  if (token) {
    response.cookies.set(
      STRIDE_SESSION_COOKIE,
      token,
      getSessionCookieAttributes(),
    );
  }
  return response;
}
