// 웹 src/lib/auth/validation.ts 와 같은 규칙.
// 규칙이 두 곳에 생기므로, 한쪽을 고치면 다른 쪽도 같이 고칠 것.

export type PasswordRule = { ok: boolean; label: string };

export type PasswordCheck = {
  valid: boolean;
  rules: PasswordRule[];
};

/** 8자 이상 + 영문/숫자/특수문자 각 최소 1개. */
export function validatePassword(pw: string): PasswordCheck {
  const rules: PasswordRule[] = [
    { ok: pw.length >= 8, label: "8자 이상" },
    { ok: /[a-zA-Z]/.test(pw), label: "영문 포함" },
    { ok: /[0-9]/.test(pw), label: "숫자 포함" },
    { ok: /[^a-zA-Z0-9]/.test(pw), label: "특수문자 포함" },
  ];
  return { valid: rules.every((r) => r.ok), rules };
}

export function isValidEmail(email: string): boolean {
  const v = email.trim();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
}

/**
 * 생년월일(YYYY-MM-DD) 검증. 문제가 없으면 null, 있으면 안내 문구를 돌려준다.
 * 형식만이 아니라 실제로 있는 날짜인지(예: 03-45, 02-30 거부),
 * 그리고 1900년 이후 ~ 오늘 이전인지 본다.
 */
export function checkBirthDate(value: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return "생년월일 8자리를 입력해 주세요. 예: 19870126";
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  // Date 는 넘치는 값을 다음 달로 넘겨 버리므로, 되돌려 읽어 같은지 비교한다.
  const date = new Date(Date.UTC(y, mo - 1, d));
  const real =
    date.getUTCFullYear() === y &&
    date.getUTCMonth() === mo - 1 &&
    date.getUTCDate() === d;
  if (!real) return "존재하지 않는 날짜입니다. 생년월일을 다시 확인해 주세요.";
  if (y < 1900) return "생년월일을 다시 확인해 주세요.";
  // 시간대 차이로 오늘 날짜가 거부되지 않도록 하루 여유를 둔다.
  if (date.getTime() > Date.now() + 24 * 60 * 60 * 1000)
    return "생년월일은 오늘 이후일 수 없습니다.";
  return null;
}
