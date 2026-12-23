import { redirect } from "next/navigation";
import { getCurrentOfficeUser } from "@/lib/office/session";
import { getRoleHomePath } from "@/lib/office/utils";

export const dynamic = "force-dynamic";

export default async function OfficeIndexPage() {
  const user = await getCurrentOfficeUser();
  if (!user) redirect("/office/login");
  redirect(getRoleHomePath(user.position));
}
