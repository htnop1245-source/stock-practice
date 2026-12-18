// 會員個人資料（姓名、性別、年齡）的輸入驗證，註冊與修改資料共用。

import { isGender, type Profile } from "./users";

export type ProfileField = "name" | "gender" | "age";
export type ProfileValues = { name?: string; gender?: string; age?: string };

export const AGE_MIN = 1;
export const AGE_MAX = 120;

export function parseProfile(form: FormData): {
  profile: Profile | null;
  errors: Partial<Record<ProfileField, string>>;
  values: ProfileValues;
} {
  const str = (key: string) => {
    const v = form.get(key);
    return typeof v === "string" ? v.trim() : "";
  };
  const name = str("name");
  const gender = str("gender");
  const ageText = str("age");
  const values = { name, gender, age: ageText };

  const errors: Partial<Record<ProfileField, string>> = {};
  if (!name) errors.name = "請輸入姓名";
  else if (name.length > 30) errors.name = "姓名最多 30 個字";
  if (!isGender(gender)) errors.gender = "請選擇性別";
  const age = Number(ageText);
  if (!ageText) errors.age = "請輸入年齡";
  else if (!/^\d+$/.test(ageText) || age < AGE_MIN || age > AGE_MAX) errors.age = `年齡請輸入 ${AGE_MIN}–${AGE_MAX} 的整數`;

  if (Object.keys(errors).length > 0) return { profile: null, errors, values };
  return { profile: { name, gender: gender as Profile["gender"], age }, errors, values };
}
