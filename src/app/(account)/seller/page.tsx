import { redirect } from "next/navigation";

export default function AccountSellerRedirectPage() {
  redirect("/seller/dashboard");
}
