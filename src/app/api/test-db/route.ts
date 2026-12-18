import { requireApiUser } from "@/lib/auth/session";
import { getDb } from "@/lib/mongodb";

// 測試 MongoDB 連線：GET /api/test-db
export async function GET() {
  const user = await requireApiUser();
  if (user instanceof Response) return user;

  try {
    const db = await getDb();
    await db.command({ ping: 1 });
    const collections = await db.listCollections().toArray();

    return Response.json({
      ok: true,
      database: db.databaseName,
      collections: collections.map((c) => c.name),
    });
  } catch (error) {
    return Response.json(
      { ok: false, error: error instanceof Error ? error.message : String(error) },
      { status: 500 },
    );
  }
}
