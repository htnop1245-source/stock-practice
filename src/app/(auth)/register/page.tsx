import type { Metadata } from "next";
import AuthForm from "../AuthForm";

export const metadata: Metadata = { title: "註冊｜台股進場價評估" };

export default function RegisterPage() {
  return (
    <>
      <h1 className="text-xl font-semibold">註冊會員</h1>
      <p className="mb-6 mt-1 text-sm text-muted">填寫基本資料即可免費註冊，訂閱的股票會保存在你的帳號中，換裝置登入也看得到。</p>
      <AuthForm mode="register" />
    </>
  );
}
