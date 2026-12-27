import { auth } from "@/lib/auth/server";

function unconfigured() {
  return Response.json({ detail: "NEON_AUTH_NOT_CONFIGURED" }, { status: 503 });
}

export const { GET, POST, PUT, PATCH, DELETE } = auth?.handler() ?? {
  GET: unconfigured,
  POST: unconfigured,
  PUT: unconfigured,
  PATCH: unconfigured,
  DELETE: unconfigured,
};
