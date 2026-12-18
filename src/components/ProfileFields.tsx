// 會員個人資料欄位（姓名、性別、年齡），註冊表單與「會員資料」頁共用。

const INPUT =
  "w-full rounded-lg border border-border bg-surface-2 px-3 py-2 text-sm outline-none focus:border-accent aria-[invalid=true]:border-up";

const GENDER_OPTIONS = [
  ["male", "男"],
  ["female", "女"],
  ["other", "其他"],
  ["undisclosed", "不透露"],
] as const;

type Props = {
  values?: { name?: string; gender?: string; age?: string };
  errors?: Partial<Record<"name" | "gender" | "age", string>>;
};

export default function ProfileFields({ values = {}, errors = {} }: Props) {
  return (
    <>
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

      <div className="grid grid-cols-[1fr_7rem] gap-3">
        <fieldset
          className="space-y-1"
          aria-invalid={!!errors.gender}
          aria-describedby={errors.gender ? "gender-error" : undefined}
        >
          <legend className="mb-1 text-sm font-medium">性別</legend>
          {/* key：伺服器回傳的值改變時重建，讓 defaultChecked 生效 */}
          <div key={values.gender ?? ""} className="flex flex-wrap gap-1.5">
            {GENDER_OPTIONS.map(([value, label]) => (
              <label
                key={value}
                className="cursor-pointer rounded-lg border border-border bg-surface-2 px-2.5 py-1.5 text-sm has-[:checked]:border-accent has-[:checked]:bg-accent has-[:checked]:text-white has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent"
              >
                <input
                  type="radio"
                  name="gender"
                  value={value}
                  defaultChecked={values.gender === value}
                  required
                  className="sr-only"
                />
                {label}
              </label>
            ))}
          </div>
          {errors.gender && (
            <p id="gender-error" className="text-xs text-up">
              {errors.gender}
            </p>
          )}
        </fieldset>

        <div className="space-y-1">
          <label htmlFor="age" className="text-sm font-medium">
            年齡
          </label>
          <input
            id="age"
            name="age"
            type="number"
            inputMode="numeric"
            min={1}
            max={120}
            step={1}
            required
            defaultValue={values.age}
            aria-invalid={!!errors.age}
            aria-describedby={errors.age ? "age-error" : undefined}
            className={INPUT}
          />
          {errors.age && (
            <p id="age-error" className="text-xs text-up">
              {errors.age}
            </p>
          )}
        </div>
      </div>
    </>
  );
}
