import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";

/** GET with Authorization: Bearer <accessToken> -> the signed-in user */
export async function GET() {
  const u = await getCurrentUser();
  if (!u) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  return NextResponse.json({
    id: u.id,
    name: u.name,
    email: u.email,
    roles: u.roleKeys,
    isAdmin: u.isAdmin,
    departments: u.memberships.map((m) => ({ id: m.departmentId, name: m.department.name, position: m.position })),
  });
}
