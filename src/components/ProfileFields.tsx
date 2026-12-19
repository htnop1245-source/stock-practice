// 會員個人資料欄位（姓名），註冊表單與「會員資料」頁共用。

const INPUT =
  "w-full rounded-lg border border-border bg-surface-2 px-3 py-2 text-sm outline-none focus:border-accent aria-[invalid=true]:border-up";

type Props = {
  values?: { name?: string };
  errors?: Partial<Record<"name", string>>;
};

export default function ProfileFields({ values = {}, errors = {} }: Props) {
  return (
    <div className="space-y-1">
      <label htmlFor="name" className="text-sm font-medium">
        姓名
      </label>
      <input
        id="name"
        name="name"
        autoComplete="name"
        maxLength={30}
        required
        defaultValue={values.name}
        aria-invalid={!!errors.name}
        aria-describedby={errors.name ? "name-error" : undefined}
        className={INPUT}
      />
      {errors.name && (
        <p id="name-error" className="text-xs text-up">
          {errors.name}
        </p>
      )}
    </div>
  );
}
