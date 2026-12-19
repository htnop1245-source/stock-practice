import type { Metadata } from "next";
import AuthForm from "../AuthForm";

export const metadata: Metadata = { title: "登入｜台股分析網" };

export default function LoginPage() {
  return (
    <>
      <p className="text-xs tracking-[0.2em] text-muted">SIGN IN</p>
      <h1 className="mt-2 text-2xl font-semibold">歡迎回來</h1>
      <p className="mb-8 mt-1.5 text-sm text-muted">登入後查看你的關注股票與本週觀察族群。</p>
      <AuthForm mode="login" />
    </>
  );
}
