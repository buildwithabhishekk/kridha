import { Suspense } from "react";
import AuthPage from "../login/AuthPage";

export default function SignupPage() {
  return (
    <Suspense fallback={<div>Loading...</div>}>
      <AuthPage defaultTab="signup" />
    </Suspense>
  );
}
