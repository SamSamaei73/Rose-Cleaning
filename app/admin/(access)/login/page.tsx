import { AuthPage } from "@/components/auth-page";
export const metadata = {
  title: "Staff login",
  robots: { index: false, follow: false },
};
export default function AdminLogin() {
  return (
    <AuthPage kind="login" searchParams={Promise.resolve({ next: "/admin" })} />
  );
}
