import { redirect } from "next/navigation";
import { AdminDashboard } from "@/components/AdminDashboard";
import { getSessionUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const user = await getSessionUser();
  if (!user) {
    redirect("/login");
  }
  if (user.role === "DRIVER") {
    redirect("/driver");
  }

  return <AdminDashboard user={user} demoMode={process.env.DEMO_MODE === "true"} />;
}
