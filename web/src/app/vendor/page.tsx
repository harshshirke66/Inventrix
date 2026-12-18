import { redirect } from "next/navigation";
import { getCurrentSession } from "@/lib/session";
import { VendorOrders } from "@/components/vendor-orders";

/** The vendor's own page: none of the warehouse screens, only the orders placed with them. */
export default async function VendorPage() {
  const session = await getCurrentSession();
  if (!session) redirect("/login");
  if (session.mustChangePassword) redirect("/change-password");
  if (session.role !== "VENDOR") redirect("/");

  return <VendorOrders name={session.name} />;
}
