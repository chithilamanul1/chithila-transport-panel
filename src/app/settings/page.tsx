import { redirect } from "next/navigation";
import { SettingsView } from "@/components/SettingsView";
import { getSessionUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ gmail_connected?: string; gmail_error?: string }>;
}) {
  const user = await getSessionUser();
  if (!user) {
    redirect("/login");
  }
  if (user.role !== "ADMIN") {
    redirect("/driver");
  }

  const sp = await searchParams;
  return (
    <SettingsView
      gmailQueryStatus={{
        connected: sp.gmail_connected,
        error: sp.gmail_error,
      }}
    />
  );
}
