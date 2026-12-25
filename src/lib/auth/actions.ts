"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import {
  POSITIONS,
  PREFERRED_FEET,
  type PreferredFoot,
} from "@/lib/members/positions";
import { checkBirthDate, isValidEmail, validatePassword } from "./validation";

/**
 * 로그인/가입 폼의 intent(hidden input) — 인증 완료 후 이어갈 목적지.
 * 허용된 값만 인정한다 (임의 값으로 리다이렉트되는 것 방지).
 */
function readIntent(formData: FormData): "create-team" | null {
  return formData.get("intent") === "create-team" ? "create-team" : null;
}

export async function login(formData: FormData) {
  const email = String(formData.get("email") ?? "");
  const password = String(formData.get("password") ?? "");
  const intent = readIntent(formData);
  const intentQS = intent ? `&intent=${intent}` : "";

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });

  if (error) {
    redirect(`/login?error=${encodeURIComponent(error.message)}${intentQS}`);
  }

  const userId = data.user?.id;
  if (userId) {
    const { data: profile } = await supabase
      .from("profiles")
      .select("profile_completed, deleted_at")
      .eq("id", userId)
      .single();
    // 삭제(탈퇴 처리)된 계정은 로그인 차단 — 세션 즉시 해제 후 안내
    if (profile?.deleted_at) {
      await supabase.auth.signOut();
      redirect(
        `/login?error=${encodeURIComponent(
          "삭제된 계정입니다. 관리자에게 문의해 주세요.",
        )}`,
      );
    }
    // 프로필 미완성 시 본인 프로필 수정 페이지로 강제 이동
    // (드문 복구 경로 — 팀 생성 intent 는 여기서 잇지 않는다)
    if (!profile?.profile_completed) {
      revalidatePath("/", "layout");
      redirect(
        `/members/${userId}?message=${encodeURIComponent(
          "프로필 정보를 채워 주세요",
        )}`,
      );
    }
  }

  revalidatePath("/", "layout");
  // 팀 생성 의도로 온 로그인 → 곧장 팀 생성 화면으로
  redirect(intent === "create-team" ? "/onboarding/team/create" : "/");
}

export async function signup(formData: FormData) {
  // 1단계: 계정 기본 정보
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const passwordConfirm = String(formData.get("passwordConfirm") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  const terms = formData.get("terms") === "on";
  const privacy = formData.get("privacy") === "on";
  const intent = readIntent(formData);
  const intentQS = intent ? `&intent=${intent}` : "";

  // 프로필 (별명·생년월일·활동 지역·포지션·주발)
  const validPos = new Set<string>(POSITIONS);
  const positions = formData
    .getAll("positions")
    .map(String)
    .filter((p) => validPos.has(p))
    .filter((p, i, arr) => arr.indexOf(p) === i)
    .slice(0, 2);
  const birthRaw = String(formData.get("birth_date") ?? "").trim();
  const nickname = String(formData.get("nickname") ?? "").trim().slice(0, 6);
  const region = String(formData.get("region") ?? "").trim().slice(0, 30);
  const footRaw = String(formData.get("preferred_foot") ?? "");
  const preferred_foot = (PREFERRED_FEET as readonly string[]).includes(footRaw)
    ? (footRaw as PreferredFoot)
    : null;

  // 1단계 검증
  if (!name) {
    redirect(`/signup?error=${encodeURIComponent("이름을 입력해 주세요")}${intentQS}`);
  }
  if (!isValidEmail(email)) {
    redirect(
      `/signup?error=${encodeURIComponent(
        "이메일 형식이 올바르지 않습니다. 예: name@example.com",
      )}${intentQS}`,
    );
  }
  if (!validatePassword(password).valid) {
    redirect(
      `/signup?error=${encodeURIComponent(
        "비밀번호는 영문·숫자·특수문자 조합 8자 이상이어야 합니다",
      )}${intentQS}`,
    );
  }
  if (password !== passwordConfirm) {
    redirect(`/signup?error=${encodeURIComponent("비밀번호가 일치하지 않습니다")}${intentQS}`);
  }
  if (!terms || !privacy) {
    redirect(`/signup?error=${encodeURIComponent("필수 약관에 동의해 주세요")}${intentQS}`);
  }
  // 프로필 검증 — 모두 채워야 최종 가입
  const birthInvalid = checkBirthDate(birthRaw);
  if (birthInvalid) {
    redirect(`/signup?error=${encodeURIComponent(birthInvalid)}${intentQS}`);
  }
  if (positions.length === 0) {
    redirect(`/signup?error=${encodeURIComponent("주포지션을 선택해 주세요")}${intentQS}`);
  }
  if (!preferred_foot) {
    redirect(`/signup?error=${encodeURIComponent("주발을 선택해 주세요")}${intentQS}`);
  }

  const supabase = await createClient();
  const now = new Date().toISOString();
  // 이메일 확인이 켜진 환경 대비 — 확인 링크 클릭 후 온보딩(의도가 있으면 팀 생성)으로 복귀.
  const h = await headers();
  const host = h.get("host") ?? "localhost:3000";
  const protocol = host.startsWith("localhost") ? "http" : "https";
  const confirmNext =
    intent === "create-team" ? "/onboarding/team/create" : "/onboarding/team";
  // 모든 검증을 통과한 마지막 단계에서만 계정을 생성한다.
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo: `${protocol}://${host}/auth/confirm?next=${encodeURIComponent(confirmNext)}`,
      data: {
        name,
        terms_agreed_at: now,
        privacy_agreed_at: now,
      },
    },
  });

  if (error) {
    const msg = error.message.toLowerCase();
    if (msg.includes("already") || msg.includes("registered")) {
      redirect(
        `/signup?error=${encodeURIComponent("이미 가입된 이메일입니다")}${intentQS}`,
      );
    }
    redirect(`/signup?error=${encodeURIComponent(error.message)}${intentQS}`);
  }

  // Supabase 는 보안상 중복 이메일이어도 성공으로 응답하지만
  // identities 배열이 비어있어서 식별 가능.
  if (data.user && (data.user.identities?.length ?? 0) === 0) {
    redirect(
      `/signup?error=${encodeURIComponent("이미 가입된 이메일입니다")}${intentQS}`,
    );
  }

  // 이메일 확인 OFF: 세션이 함께 와 즉시 로그인 상태 → 프로필을 곧바로 저장해 가입 확정.
  if (data.session && data.user) {
    // 신규 가입자의 approved_at 는 컬럼 default(NULL)로 유지 → 회장 승인 전 차단.
    // 명시적으로 null 을 setting 하지 않는다(컬럼 미적용 환경에서 schema cache 에러 회피).
    const { error: profileError } = await supabase
      .from("profiles")
      .update({
        name,
        nickname: nickname || null,
        positions,
        birth_date: birthRaw,
        // 선택 항목 — 입력했을 때만 보낸다.
        ...(region ? { region } : {}),
        preferred_foot,
        profile_completed: true,
      })
      .eq("id", data.user.id);
    if (profileError) {
      // 계정은 생성됐지만 프로필 저장만 실패 → 프로필 편집 페이지에서 마저 완성
      redirect(
        `/members/${data.user.id}?error=${encodeURIComponent(
          profileError.message,
        )}`,
      );
    }

    // 멀티팀 — 계정 생성만으로는 아무에게도 알림을 보내지 않는다.
    // 실제 알림은 이후 단계에서 발송된다:
    //   팀 가입 신청 → 그 팀 회장에게 / 팀 생성 신청 → 플랫폼 관리자에게

    revalidatePath("/", "layout");
    // cold start — 계정 생성 완료 후에는 반드시 팀 선택/생성 화면으로.
    // (팀 가입 신청 또는 팀 생성 신청 후에 승인 대기 화면으로 이동한다)
    redirect(
      intent === "create-team" ? "/onboarding/team/create" : "/onboarding/team",
    );
  }

  // 이메일 확인이 필요한 경우(기본 설정 아님) — 메일 발송 안내 화면으로.
  // (이 경우 프로필은 최초 로그인 후 완성)
  redirect(`/signup?completed=1&email=${encodeURIComponent(email)}`);
}

/**
 * 비밀번호 재설정 메일 발송.
 * 보안: 이메일 존재 여부와 무관하게 동일한 응답을 반환(계정 열거 공격 방지).
 */
export async function requestPasswordReset(formData: FormData) {
  const email = String(formData.get("email") ?? "")
    .trim()
    .toLowerCase();
  if (!email || !isValidEmail(email)) {
    redirect(
      `/forgot-password?error=${encodeURIComponent(
        "올바른 이메일 형식이 아닙니다",
      )}`,
    );
  }

  const h = await headers();
  const host = h.get("host") ?? "localhost:3000";
  const protocol = host.startsWith("localhost") ? "http" : "https";
  const origin = `${protocol}://${host}`;

  const supabase = await createClient();
  await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${origin}/auth/confirm?next=/reset-password`,
  });

  redirect(
    `/forgot-password?completed=1&email=${encodeURIComponent(email)}`,
  );
}

/**
 * 비밀번호 재설정 완료 — 이메일 링크 클릭 후 로그인된 상태에서 호출.
 */
export async function updatePassword(formData: FormData) {
  const password = String(formData.get("password") ?? "");
  const passwordConfirm = String(formData.get("passwordConfirm") ?? "");

  if (!validatePassword(password).valid) {
    redirect(
      `/reset-password?error=${encodeURIComponent(
        "비밀번호는 영문·숫자·특수문자 조합 8자 이상이어야 합니다",
      )}`,
    );
  }
  if (password !== passwordConfirm) {
    redirect(
      `/reset-password?error=${encodeURIComponent(
        "비밀번호가 일치하지 않습니다",
      )}`,
    );
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    redirect(
      `/forgot-password?error=${encodeURIComponent(
        "재설정 링크가 만료되었습니다. 다시 시도해 주세요.",
      )}`,
    );
  }

  const { error } = await supabase.auth.updateUser({ password });
  if (error) {
    redirect(`/reset-password?error=${encodeURIComponent(error.message)}`);
  }

  // 안전상 로그아웃 → 새 비밀번호로 다시 로그인
  await supabase.auth.signOut();
  revalidatePath("/", "layout");
  redirect(
    `/login?message=${encodeURIComponent(
      "비밀번호가 변경되었습니다. 새 비밀번호로 로그인해 주세요.",
    )}`,
  );
}

export async function logout() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  revalidatePath("/", "layout");
  redirect("/login");
}

/**
 * 이메일 중복 확인 (회원가입 폼의 onBlur 검증용).
 * 형식이 명백히 잘못된 경우 false 반환 (서버 라운드트립 회피).
 */
export async function checkEmailExists(email: string): Promise<boolean> {
  const normalized = email.trim().toLowerCase();
  if (!normalized.includes("@") || normalized.length < 5) return false;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("email_exists", {
    p_email: normalized,
  });
  if (error) return false;
  return Boolean(data);
}
