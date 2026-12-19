// 會員個人資料（姓名）的輸入驗證，註冊與修改資料共用。

import type { Profile } from "./users";

export type ProfileField = "name";
export type ProfileValues = { name?: string };

export function parseProfile(form: FormData): {
  profile: Profile | null;
  errors: Partial<Record<ProfileField, string>>;
  values: ProfileValues;
} {
  const v = form.get("name");
  const name = typeof v === "string" ? v.trim() : "";
  const values = { name };

  const errors: Partial<Record<ProfileField, string>> = {};
  if (!name) errors.name = "請輸入姓名";
  else if (name.length > 30) errors.name = "姓名最多 30 個字";

  if (Object.keys(errors).length > 0) return { profile: null, errors, values };
  return { profile: { name }, errors, values };
}
