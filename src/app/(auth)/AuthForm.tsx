"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useActionState } from "react";
import ProfileFields from "@/components/ProfileFields";
import { login, register, type AuthFormState } from "./actions";

type Mode = "login" | "register";

const INPUT =
  "w-full rounded-md border border-border-strong bg-surface px-3 py-2.5 text-sm outline-none transition-shadow focus:border-accent focus:ring-2 focus:ring-accent/15 aria-[invalid=true]:border-up";

export default function AuthForm({ mode }: { mode: Mode }) {
  const [state, action, pending] = useActionState<AuthFormState, FormData>(mode === "login" ? login : register, {});
  const next = useSearchParams().get("next") ?? "/";
  const fe = state.fieldErrors ?? {};

  return (
    <form action={action} className="space-y-4" noValidate>
      <input type="hidden" name="next" value={next} />

      {state.error && (
        <p role="alert" className="rounded-lg bg-up-soft px-3 py-2 text-sm text-up">
          {state.error}
        </p>
      )}

      {mode === "register" && <ProfileFields values={state.values} errors={fe} />}
      <Field id="email" label="Email" error={fe.email}>
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          required
          defaultValue={state.values?.email}
          aria-invalid={!!fe.email}
          aria-describedby={fe.email ? "email-error" : undefined}
          className={INPUT}
        />
      </Field>

      <Field
        id="password"
        label="密碼"
        error={fe.password}
        hint={mode === "register" ? "至少 8 個字元，需包含英文字母與數字" : undefined}
      >
        <input
          id="password"
          name="password"
          type="password"
          autoComplete={mode === "login" ? "current-password" : "new-password"}
          required
          aria-invalid={!!fe.password}
          aria-describedby={fe.password ? "password-error" : mode === "register" ? "password-hint" : undefined}
          className={INPUT}
        />
      </Field>

      {mode === "register" && (
        <Field id="confirm" label="確認密碼" error={fe.confirm}>
          <input
            id="confirm"
            name="confirm"
            type="password"
            autoComplete="new-password"
            required
            aria-invalid={!!fe.confirm}
            aria-describedby={fe.confirm ? "confirm-error" : undefined}
            className={INPUT}
          />
        </Field>
      )}

      <button
        type="submit"
        disabled={pending}
        className="w-full rounded-md bg-nav py-2.5 text-sm font-medium text-nav-fg transition-opacity hover:opacity-90 disabled:opacity-60"
      >
        {pending ? "處理中…" : mode === "login" ? "登入" : "註冊並登入"}
      </button>

      <p className="text-center text-sm text-muted">
        {mode === "login" ? "還沒有帳號？" : "已經有帳號了？"}
        <Link
          href={`${mode === "login" ? "/register" : "/login"}${next !== "/" ? `?next=${encodeURIComponent(next)}` : ""}`}
          className="ml-1 text-accent hover:underline"
        >
          {mode === "login" ? "免費註冊" : "前往登入"}
        </Link>
      </p>
    </form>
  );
}

function Field({
  id,
  label,
  error,
  hint,
  children,
}: {
  id: string;
  label: string;
  error?: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      {children}
      {error ? (
        <p id={`${id}-error`} className="text-xs text-up">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="text-xs text-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
