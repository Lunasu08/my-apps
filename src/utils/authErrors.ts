// ============================================================================
// §3. Supabase Auth, Edge Function болон серверийн алдааг Монгол руу хөрвүүлэх
// Бүх буцах мессеж 100% кирилл монгол хэл дээр байна (латин үсэггүй).
// ============================================================================

interface ErrorLike {
  code?: unknown;
  status?: unknown;
  message?: unknown;
  error_description?: unknown;
}

const CODE_TRANSLATIONS: Record<string, string> = {
  invalid_credentials: 'Имэйл хаяг эсвэл нууц үг буруу байна.',
  email_not_confirmed:
    'Имэйл хаяг баталгаажаагүй байна. Имэйл хайрцгаа шалгаад баталгаажуулах холбоосыг дарна уу.',
  user_already_exists: 'Энэ имэйл хаягаар бүртгэл аль хэдийн үүссэн байна.',
  email_exists: 'Энэ имэйл хаягаар бүртгэл аль хэдийн үүссэн байна.',
  weak_password:
    'Нууц үг хэт сул байна. Дор хаяж 8 тэмдэгттэй, найдвартай нууц үг сонгоно уу.',
  same_password: 'Шинэ нууц үг өмнөх нууц үгтэй ижил байж болохгүй.',
  over_request_rate_limit:
    'Хэт олон хүсэлт илгээсэн байна. Түр хүлээгээд дахин оролдоно уу.',
  over_email_send_rate_limit:
    'Имэйл илгээх хязгаар хэтэрлээ. Хэдэн минутын дараа дахин оролдоно уу.',
  otp_expired: 'Баталгаажуулах холбоосын хугацаа дууссан байна. Шинээр хүсэлт илгээнэ үү.',
  otp_disabled: 'Нэг удаагийн нэвтрэлт одоогоор идэвхгүй байна.',
  signup_disabled: 'Шинэ бүртгэл түр хаагдсан байна.',
  user_not_found: 'Бүртгэлтэй хэрэглэгч олдсонгүй.',
  user_banned: 'Энэ бүртгэл түр хязгаарлагдсан байна.',
  session_expired: 'Нэвтрэлтийн хугацаа дууссан байна. Дахин нэвтэрнэ үү.',
  session_not_found: 'Нэвтрэлтийн хугацаа дууссан байна. Дахин нэвтэрнэ үү.',
  refresh_token_not_found: 'Нэвтрэлтийн хугацаа дууссан байна. Дахин нэвтэрнэ үү.',
  refresh_token_already_used: 'Нэвтрэлт шинэчлэгдсэн байна. Дахин нэвтэрнэ үү.',
  email_address_invalid: 'Имэйл хаягийн формат буруу байна.',
  email_address_not_authorized: 'Энэ имэйл хаягт зөвшөөрөл олгогдоогүй байна.',
  validation_failed: 'Оруулсан мэдээлэл буруу байна. Шалгаад дахин оролдоно уу.',
  bad_jwt: 'Нэвтрэлтийн баталгаажуулалт хүчингүй байна. Дахин нэвтэрнэ үү.',
  no_authorization: 'Нэвтэрсэн байх шаардлагатай.',
  '42501': 'Энэ үйлдлийг хийх эрхгүй байна.',
  '23505': 'Энэ мэдээлэл аль хэдийн бүртгэгдсэн байна.',
  P0002: 'Хайсан мэдээлэл олдсонгүй.',
};

const MESSAGE_PATTERNS: Array<{ pattern: RegExp; text: string }> = [
  {
    pattern: /invalid login credentials|invalid email or password/i,
    text: 'Имэйл хаяг эсвэл нууц үг буруу байна.',
  },
  {
    pattern: /email not confirmed/i,
    text: 'Имэйл хаяг баталгаажаагүй байна. Имэйл хайрцгаа шалгаад баталгаажуулах холбоосыг дарна уу.',
  },
  {
    pattern: /user already registered|already been registered|already exists/i,
    text: 'Энэ имэйл хаягаар бүртгэл аль хэдийн үүссэн байна.',
  },
  {
    pattern: /password should be at least|weak password|password is too short/i,
    text: 'Нууц үг дор хаяж 8 тэмдэгттэй, найдвартай байх ёстой.',
  },
  {
    pattern: /new password should be different/i,
    text: 'Шинэ нууц үг өмнөх нууц үгтэй ижил байж болохгүй.',
  },
  {
    pattern: /rate limit|too many requests|for security purposes, you can only request/i,
    text: 'Олон удаа хүсэлт илгээсэн тул түр хүлээгээд дахин оролдоно уу.',
  },
  {
    pattern: /token has expired|otp.*expired|link.*expired|invalid.*otp/i,
    text: 'Баталгаажуулах холбоосын хугацаа дууссан эсвэл хүчингүй байна.',
  },
  {
    pattern: /jwt expired|invalid jwt|refresh token|session.*expired|auth session missing/i,
    text: 'Нэвтрэлтийн хугацаа дууссан байна. Дахин нэвтэрнэ үү.',
  },
  {
    pattern: /unable to validate email|invalid email/i,
    text: 'Зөв имэйл хаяг оруулна уу.',
  },
  {
    pattern: /failed to fetch|networkerror|network request failed|load failed|fetch failed/i,
    text: 'Сүлжээний холболт тасарсан байна. Интернэтээ шалгаад дахин оролдоно уу.',
  },
  {
    pattern: /row-level security|permission denied|not authorized|unauthorized/i,
    text: 'Энэ үйлдлийг хийх эрхгүй байна.',
  },
  {
    pattern: /duplicate key|already exists|unique constraint/i,
    text: 'Энэ мэдээлэл аль хэдийн бүртгэгдсэн байна.',
  },
  {
    pattern: /edge function returned a non-2xx/i,
    text: 'Баталгаажуулах хүсэлт амжилтгүй боллоо. Дахин оролдоно уу.',
  },
];

function isPureMongolianMessage(msg: string): boolean {
  const trimmed = msg.trim();
  if (!trimmed) return false;
  return /[А-Яа-яӨөҮүЁё]/.test(trimmed) && !/[A-Za-z]/.test(trimmed);
}

/**
 * Ямар ч Supabase Auth / RPC / Edge Function алдааг монгол хэл рүү хөрвүүлнэ.
 */
export function translateAuthError(error: unknown): string {
  if (!error) {
    return 'Тодорхойгүй алдаа гарлаа. Дахин оролдоно уу.';
  }

  if (typeof error === 'string') {
    if (isPureMongolianMessage(error)) {
      return error.trim();
    }
    for (const entry of MESSAGE_PATTERNS) {
      if (entry.pattern.test(error)) {
        return entry.text;
      }
    }
    return 'Алдаа гарлаа. Дахин оролдоно уу.';
  }

  const obj = error as ErrorLike;
  const rawCode = typeof obj.code === 'string' ? obj.code.trim() : '';
  if (rawCode && CODE_TRANSLATIONS[rawCode]) {
    return CODE_TRANSLATIONS[rawCode];
  }

  const rawMessage =
    typeof obj.message === 'string'
      ? obj.message.trim()
      : typeof obj.error_description === 'string'
        ? obj.error_description.trim()
        : '';

  if (isPureMongolianMessage(rawMessage)) {
    return rawMessage;
  }

  if (rawMessage) {
    for (const entry of MESSAGE_PATTERNS) {
      if (entry.pattern.test(rawMessage)) {
        return entry.text;
      }
    }
  }

  const status = typeof obj.status === 'number' ? obj.status : null;
  if (status === 429) {
    return 'Олон удаа хүсэлт илгээсэн тул түр хүлээгээд дахин оролдоно уу.';
  }
  if (status === 423) {
    return 'Олон удаа буруу оруулсан тул түр түгжигдлээ.';
  }
  if (status === 401) {
    return 'Нэвтрэлтийн хугацаа дууссан байна. Дахин нэвтэрнэ үү.';
  }
  if (status === 403) {
    return 'Энэ үйлдлийг хийх эрхгүй байна.';
  }

  return 'Алдаа гарлаа. Мэдээллээ шалгаад дахин оролдоно уу.';
}
