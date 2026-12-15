import { NextResponse } from "next/server";

/** Deposits are now part of the monthly sheet's spreadsheet */
export async function GET(req: Request) {
  const url = new URL(req.url);
  return NextResponse.redirect(new URL(`/api/offerings${url.search}`, url));
}
