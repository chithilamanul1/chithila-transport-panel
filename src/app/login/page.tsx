import { LoginForm } from "@/components/LoginForm";

export const dynamic = "force-dynamic";

export default function LoginPage() {
  return <LoginForm demoMode={process.env.DEMO_MODE === "true"} />;
}
