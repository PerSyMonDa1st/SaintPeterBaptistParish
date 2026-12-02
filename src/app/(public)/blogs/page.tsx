import { redirect } from "next/navigation";

export default function LegacyBlogsRedirect() {
  redirect("/bulletins");
}
