import type { Metadata } from "next";
import { Suspense } from "react";
import { requireUser } from "@/lib/auth/session";
import { findUserById, GENDERS } from "@/lib/auth/users";
import ProfileForm from "./ProfileForm";

export const metadata: Metadata = { title: "會員資料｜台股進場價評估" };

export default function AccountPage() {
  return (
    <div className="mx-auto max-w-lg space-y-5">
      <div>
        <h1 className="text-2xl font-semibold">會員資料</h1>
        <p className="mt-1 text-sm text-muted">查看與修改你的姓名、性別、年齡。</p>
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
  const missing = !user.gender || user.age === null;
  return (
    <div className="space-y-4 rounded-xl border border-border bg-surface p-6">
      <dl className="grid grid-cols-[5rem_1fr] gap-y-2 text-sm">
        <dt className="text-muted">Email</dt>
        <dd>{user.email}</dd>
        <dt className="text-muted">註冊日期</dt>
        <dd>{dateFmt.format(user.createdAt)}</dd>
        {user.gender && (
          <>
            <dt className="text-muted">目前資料</dt>
            <dd>
              {user.name}・{GENDERS[user.gender]}・{user.age} 歲
            </dd>
          </>
        )}
      </dl>
      {missing && (
        <p className="rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn">你的會員資料還沒填完整，請補上性別與年齡。</p>
      )}
      <hr className="border-border" />
      <ProfileForm initial={{ name: user.name, gender: user.gender ?? "", age: user.age?.toString() ?? "" }} />
    </div>
  );
}
