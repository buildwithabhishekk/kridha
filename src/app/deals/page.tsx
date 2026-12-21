import { redirect } from "next/navigation";

export default function DealsRedirectPage() {
  redirect("/products?dealActive=true");
}
