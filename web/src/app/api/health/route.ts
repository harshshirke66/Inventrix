import { prisma } from "@/lib/db";
import { apiSuccess } from "@/lib/api-response";

export async function GET() {
  let databaseStatus: "connected" | "unavailable" = "unavailable";
  try {
    await prisma.$queryRaw`SELECT 1`;
    databaseStatus = "connected";
  } catch {
    databaseStatus = "unavailable";
  }

  let aiServiceStatus: "connected" | "unavailable" = "unavailable";
  const aiUrl = process.env.AI_SERVICE_URL || "http://localhost:8000";
  try {
    const res = await fetch(`${aiUrl}/health`, {
      signal: AbortSignal.timeout(1500),
      cache: "no-store",
    });
    if (res.ok) {
      aiServiceStatus = "connected";
    }
  } catch {
    aiServiceStatus = "unavailable";
  }

  return apiSuccess({
    service: "inventrix-web",
    status: databaseStatus === "connected" ? "healthy" : "degraded",
    integrations: {
      database: databaseStatus,
      aiService: aiServiceStatus,
      voiceProvider: process.env.VOICE_PROVIDER || "simulator",
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
      r2Configured: Boolean(process.env.R2_BUCKET_NAME && process.env.R2_ACCESS_KEY_ID),
    },
    timestamp: new Date().toISOString(),
  });
}
