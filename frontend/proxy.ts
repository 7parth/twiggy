import { NextResponse, type NextRequest } from "next/server";
import { auth } from "@/lib/auth/server";

// Only the sign-in return page requires a session. Guests can use the sandbox.
export default auth?.middleware({ loginUrl: "/login" }) ??
  ((request: NextRequest) => NextResponse.redirect(new URL("/login", request.url)));

export const config = { matcher: ["/auth/complete"] };
