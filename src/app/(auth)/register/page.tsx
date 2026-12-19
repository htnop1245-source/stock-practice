import type { Metadata } from "next";
import AuthForm from "../AuthForm";

export const metadata: Metadata = { title: "註冊｜台股分析網" };

export default function RegisterPage() {
  return (
    <>
      <p className="text-xs tracking-[0.2em] text-muted">CREATE ACCOUNT</p>
      <h1 className="mt-2 text-2xl font-semibold">免費註冊</h1>
      <p className="mb-8 mt-1.5 text-sm text-muted">關注的股票與目標價會保存在你的帳號中，換裝置登入也看得到。</p>
      <AuthForm mode="register" />
    </>
  );
}
