import { prisma } from "@/lib/db";

/** Tells a vendor's phone that a call is waiting. A failure never stops the call itself. */
export async function sendCallPush(userId: string, poNumber: string) {
  try {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { pushToken: true },
    });
    if (!user?.pushToken) return;
    const res = await fetch("https://exp.host/--/api/v2/push/send", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        to: user.pushToken,
        title: "Incoming call from INVENTRIX",
        body: `Follow-up for ${poNumber}. Tap to answer.`,
        sound: "default",
        priority: "high",
        channelId: "calls",
        // A call nobody can still answer should not arrive later.
        ttl: 300,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    const reply = await res.json();
    if (reply.data?.status === "error") {
      console.error("Push refused:", reply.data.message);
      if (reply.data.details?.error === "DeviceNotRegistered") {
        await prisma.user.update({ where: { id: userId }, data: { pushToken: null } });
      }
    }
  } catch (error) {
    console.error("Push failed:", error instanceof Error ? error.message : error);
  }
}
