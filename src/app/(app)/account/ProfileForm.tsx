"use client";

import { useActionState } from "react";
import ProfileFields from "@/components/ProfileFields";
import { saveProfile, type ProfileFormState } from "./actions";

export default function ProfileForm({ initial }: { initial: { name: string; gender: string; age: string } }) {
  const [state, action, pending] = useActionState<ProfileFormState, FormData>(saveProfile, { values: initial });
  return (
    <form action={action} className="space-y-4" noValidate>
      <ProfileFields values={state.values} errors={state.fieldErrors} />
      <div className="flex items-center gap-3">
        <button
          type="submit"
          disabled={pending}
          className="rounded-lg bg-accent px-5 py-2 text-sm font-medium text-white disabled:opacity-60"
        >
          {pending ? "儲存中…" : "儲存"}
        </button>
        <p role="status" className="text-sm">
          {state.ok && !pending && <span className="text-down">✓ 已儲存</span>}
          {state.error && <span className="text-up">{state.error}</span>}
        </p>
      </div>
    </form>
  );
}
