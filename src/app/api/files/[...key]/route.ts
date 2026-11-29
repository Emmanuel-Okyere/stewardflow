import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { canViewRequest } from "@/lib/access";
import { db } from "@/lib/db";
import { getFile } from "@/lib/storage";

/** Streams a stored file after checking the viewer may see it */
export async function GET(_: Request, { params }: { params: Promise<{ key: string[] }> }) {
  const user = await getCurrentUser();
  if (!user) return new NextResponse("Unauthorized", { status: 401 });
  const key = (await params).key.map(decodeURIComponent).join("/");

  if (key.startsWith("attachments/")) {
    const att = await db.attachment.findFirst({ where: { blobKey: key } });
    if (!att || !(await canViewRequest(user, att.requestId))) return new NextResponse("Not found", { status: 404 });
  } else if (!key.startsWith("signatures/") && !key.startsWith("branding/")) {
    return new NextResponse("Not found", { status: 404 });
  }

  const file = await getFile(key);
  if (!file) return new NextResponse("Not found", { status: 404 });
  const att = key.startsWith("attachments/") ? await db.attachment.findFirst({ where: { blobKey: key } }) : null;
  return new NextResponse(new Uint8Array(file.data), {
    headers: {
      "Content-Type": file.contentType,
      "Cache-Control": "private, max-age=3600",
      "X-Content-Type-Options": "nosniff",
      ...(att ? { "Content-Disposition": `inline; filename="${att.fileName.replace(/"/g, "")}"` } : {}),
    },
  });
}
