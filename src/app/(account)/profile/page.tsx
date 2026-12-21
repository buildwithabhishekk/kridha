import { redirect } from "next/navigation";

export default function AccountProfileRedirectPage() {
  redirect("/profile/dashboard");
}
