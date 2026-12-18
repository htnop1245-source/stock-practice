import type { Metadata } from "next";
import AuthForm from "../AuthForm";

export const metadata: Metadata = { title: "登入｜台股進場價評估" };

export default function LoginPage() {
  return (
    <>
      <h1 className="text-xl font-semibold">會員登入</h1>
      <p className="mb-6 mt-1 text-sm text-muted">登入後即可使用選股、個股分析與訂閱功能。</p>
      <AuthForm mode="login" />
    </>
  );
}
