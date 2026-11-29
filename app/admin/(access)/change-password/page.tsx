import { redirect } from "next/navigation";
import { getSession } from "@/lib/server/auth";
import { AuthForm } from "@/components/auth-form";
export default async function ChangePassword() {
  const session = await getSession();
  if (!session || session.role === "customer") redirect("/admin/login");
  return (
    <>
      <p className="notice">
        Set a new password before using the staff workspace.
      </p>
      <AuthForm kind="reset" configured demo={false} next="/admin" />
    </>
  );
}
