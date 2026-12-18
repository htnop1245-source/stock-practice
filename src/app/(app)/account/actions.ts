"use server";

import { refresh } from "next/cache";
import { parseProfile, type ProfileField, type ProfileValues } from "@/lib/auth/profile";
import { getSessionUser } from "@/lib/auth/session";
import { AuthError, updateProfile } from "@/lib/auth/users";

export type ProfileFormState = {
  ok?: boolean;
  error?: string;
  fieldErrors?: Partial<Record<ProfileField, string>>;
  values?: ProfileValues;
};

/** 修改會員資料（姓名、性別、年齡）。在 Action 內重新確認登入身分，只能改自己的資料 */
export async function saveProfile(_prev: ProfileFormState, form: FormData): Promise<ProfileFormState> {
  const user = await getSessionUser();
  if (!user) return { error: "登入已失效，請重新登入" };

  const { profile, errors, values } = parseProfile(form);
  if (!profile) return { fieldErrors: errors, values };
  try {
    await updateProfile(user.id, profile);
  } catch (error) {
    if (error instanceof AuthError) return { error: error.message, values };
    console.error("[account] 更新會員資料失敗：", error);
    return { error: "儲存失敗，請稍後再試", values };
  }
  // 重新產生目前頁面（頁首的姓名也會更新）
  refresh();
  return { ok: true, values };
}
