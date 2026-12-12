import { NextResponse } from "next/server";

export class PlatformOwnerUnauthorizedError extends Error {
  constructor(message = "Unauthorized") {
    super(message);
    this.name = "PlatformOwnerUnauthorizedError";
  }
}

export class PlatformOwnerForbiddenError extends Error {
  constructor(message = "Forbidden") {
    super(message);
    this.name = "PlatformOwnerForbiddenError";
  }
}

export function platformOwnerErrorResponse(error: unknown) {
  if (error instanceof PlatformOwnerUnauthorizedError) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (error instanceof PlatformOwnerForbiddenError) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  if (error instanceof Error) {
    const status = error.message.includes("Acceso denegado") ? 403 : 400;
    return NextResponse.json({ error: error.message }, { status });
  }
  return NextResponse.json({ error: "Internal error" }, { status: 500 });
}
