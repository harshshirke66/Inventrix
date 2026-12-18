import { prisma } from "@/lib/db";
import { apiSuccess } from "@/lib/api-response";

export async function GET() {
  // Checked side by side, and briefly, so a sleeping AI service does not hold up the answer.
  const aiUrl = process.env.AI_SERVICE_URL || "http://localhost:8000";
  const [databaseStatus, aiServiceStatus] = await Promise.all([
    prisma.$queryRaw`SELECT 1`.then(
      () => "connected" as const,
      () => "unavailable" as const
    ),
    fetch(`${aiUrl}/health`, { signal: AbortSignal.timeout(1500), cache: "no-store" }).then(
      (res) => (res.ok ? ("connected" as const) : ("unavailable" as const)),
      () => "unavailable" as const
    ),
  ]);

  return apiSuccess({
    service: "inventrix-web",
    status: databaseStatus === "connected" ? "healthy" : "degraded",
    integrations: {
      database: databaseStatus,
      aiService: aiServiceStatus,
      voiceProvider: process.env.VOICE_PROVIDER || "simulator",
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
      chainConfigured: Boolean(process.env.CHAIN_PRIVATE_KEY),
      groqConfigured: Boolean(process.env.GROQ_API_KEY),
      r2Configured: Boolean(process.env.R2_BUCKET_NAME && process.env.R2_ACCESS_KEY_ID),
    },
    timestamp: new Date().toISOString(),
  });
}
