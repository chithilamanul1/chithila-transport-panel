import { redirect } from "next/navigation";
import { DriverPortal } from "@/components/DriverPortal";
import { getSessionUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function DriverPage() {
  const user = await getSessionUser();
  if (!user) {
    redirect("/login");
  }
  return <DriverPortal user={user} />;
}
