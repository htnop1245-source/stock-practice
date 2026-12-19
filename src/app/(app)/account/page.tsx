import type { Metadata } from "next";
import { Suspense } from "react";
import { requireUser } from "@/lib/auth/session";
import { findUserById } from "@/lib/auth/users";
import ProfileForm from "./ProfileForm";

export const metadata: Metadata = { title: "會員資料｜台股分析網" };

export default function AccountPage() {
  return (
    <div className="mx-auto max-w-lg space-y-5">
      <div>
        <h1 className="text-2xl font-semibold">會員資料</h1>
        <p className="mt-1 text-sm text-muted">查看與修改你的姓名。</p>
      </div>
      <Suspense fallback={<div className="h-80 animate-pulse rounded-xl border border-border bg-surface" />}>
        <Account />
      </Suspense>
    </div>
  );
}

const dateFmt = new Intl.DateTimeFormat("zh-TW", { timeZone: "Asia/Taipei", dateStyle: "long" });

async function Account() {
  const session = await requireUser();
  const user = await findUserById(session.id);
  if (!user) return <p className="text-sm text-up">找不到會員資料，請重新登入。</p>;
  return (
    <div className="space-y-4 rounded-xl border border-border bg-surface p-6">
      <dl className="grid grid-cols-[5rem_1fr] gap-y-2 text-sm">
        <dt className="text-muted">Email</dt>
        <dd>{user.email}</dd>
        <dt className="text-muted">註冊日期</dt>
        <dd>{dateFmt.format(user.createdAt)}</dd>
        <dt className="text-muted">姓名</dt>
        <dd>{user.name}</dd>
      </dl>
      <hr className="border-border" />
      <ProfileForm initial={{ name: user.name }} />
    </div>
  );
}
