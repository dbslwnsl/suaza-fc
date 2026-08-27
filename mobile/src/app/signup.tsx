import { useRouter } from "expo-router";
import { useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { isValidEmail, validatePassword } from "@/lib/auth-validation";
import {
  FOOT_LABEL,
  POSITION_COLOR,
  POSITION_LABEL,
  POSITIONS,
  PREFERRED_FEET,
} from "@/lib/profiles";
import { supabase } from "@/lib/supabase";

/**
 * 회원가입.
 * 웹 signup 액션과 같은 순서로 검증하고, 모두 통과한 뒤에야 계정을 만든다.
 * 계정만 만들어지고 프로필이 비는 상태를 피하기 위해서다.
 *
 * 가입 후에는 팀 가입/생성 신청과 회장 승인이 남는다.
 * 팀 가입은 /join-team, 팀 생성은 /create-team, 진행 상태는 /pending-approval.
 */
export default function SignupScreen() {
  const router = useRouter();

  // 1단계
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [passwordConfirm, setPasswordConfirm] = useState("");
  const [name, setName] = useState("");
  const [terms, setTerms] = useState(false);
  const [privacy, setPrivacy] = useState(false);

  // 2단계
  const [jersey, setJersey] = useState("");
  const [birth, setBirth] = useState("");
  const [nickname, setNickname] = useState("");
  const [positions, setPositions] = useState<string[]>([]);
  const [foot, setFoot] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const pwCheck = validatePassword(password);

  function togglePosition(p: string) {
    setPositions((cur) => {
      if (cur.includes(p)) return cur.filter((x) => x !== p);
      if (cur.length >= 2) return [cur[1], p];
      return [...cur, p];
    });
  }

  function validate(): string | null {
    if (!isValidEmail(email)) return "이메일 형식이 올바르지 않습니다.";
    if (!name.trim()) return "이름을 입력해 주세요.";
    if (!pwCheck.valid)
      return "비밀번호는 영문·숫자·특수문자 조합 8자 이상이어야 합니다.";
    if (password !== passwordConfirm) return "비밀번호가 일치하지 않습니다.";
    if (!terms || !privacy) return "필수 약관에 동의해 주세요.";
    if (!jersey.trim()) return "등번호를 입력해 주세요.";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(birth.trim()))
      return "생년월일을 YYYY-MM-DD 형식으로 입력해 주세요.";
    if (positions.length === 0) return "주포지션을 선택해 주세요.";
    if (!foot) return "주발을 선택해 주세요.";
    return null;
  }

  async function onSubmit() {
    if (submitting) return;
    const invalid = validate();
    if (invalid) {
      setError(invalid);
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const now = new Date().toISOString();
      const { data, error: signErr } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: {
            name: name.trim(),
            terms_agreed_at: now,
            privacy_agreed_at: now,
          },
        },
      });

      if (signErr) {
        const msg = signErr.message.toLowerCase();
        throw new Error(
          msg.includes("already") || msg.includes("registered")
            ? "이미 가입된 이메일입니다."
            : signErr.message,
        );
      }

      // Supabase 는 보안상 중복 이메일이어도 성공으로 응답한다.
      // identities 가 비어 있으면 이미 가입된 계정이다. 웹과 같은 판별.
      if (data.user && (data.user.identities?.length ?? 0) === 0) {
        throw new Error("이미 가입된 이메일입니다.");
      }

      // 이메일 확인이 꺼져 있으면 세션이 함께 온다 → 프로필을 바로 채운다.
      if (data.session && data.user) {
        const { error: pErr } = await supabase
          .from("profiles")
          .update({
            name: name.trim(),
            nickname: nickname.trim().slice(0, 6) || null,
            positions,
            jersey_number: Number(jersey.trim()),
            birth_date: birth.trim(),
            preferred_foot: foot,
            profile_completed: true,
          })
          .eq("id", data.user.id);
        if (pErr) throw pErr;
        // 세션이 생겼으므로 _layout 의 AuthGate 가 앱 화면으로 넘긴다.
        return;
      }

      // 이메일 확인이 켜진 환경 — 메일함 안내로 끝낸다.
      setDone(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "가입하지 못했습니다.");
    } finally {
      setSubmitting(false);
    }
  }

  if (done) {
    return (
      <SafeAreaView className="flex-1 bg-white items-center justify-center px-8">
        <Text className="text-[40px] mb-4">📮</Text>
        <Text className="text-[18px] font-bold text-suaza-ink text-center">
          확인 메일을 보냈습니다
        </Text>
        <Text className="text-[14px] text-suaza-ink-muted text-center mt-2 leading-5">
          {email} 로 보낸 링크를 눌러 가입을 완료해 주세요.
        </Text>
        <Pressable
          onPress={() => router.replace("/login")}
          className="mt-8 h-12 px-6 rounded-xl bg-suaza-button items-center justify-center"
        >
          <Text className="text-white text-[15px] font-bold">로그인으로</Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView className="flex-1 bg-white">
      <View className="flex-row items-center gap-3 px-4 py-4 border-b border-suaza-divider">
        <Pressable onPress={() => router.back()} hitSlop={12} className="px-1">
          <Text className="text-[24px] leading-[24px] text-suaza-ink">‹</Text>
        </Pressable>
        <Text className="text-[17px] font-bold text-suaza-ink flex-1">회원가입</Text>
      </View>

      <KeyboardAvoidingView
        className="flex-1"
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView contentContainerClassName="px-6 py-6 gap-5" keyboardShouldPersistTaps="handled">
          {error && (
            <View className="p-3 rounded-xl bg-suaza-accent/10">
              <Text className="text-[13px] text-suaza-accent">{error}</Text>
            </View>
          )}

          <Field label="이메일">
            <TextInput
              value={email}
              onChangeText={setEmail}
              placeholder="your@email.com"
              placeholderTextColor="#B0B0B5"
              autoCapitalize="none"
              keyboardType="email-address"
              inputMode="email"
              className="h-[52px] px-4 rounded-xl bg-white border border-[#E5E5EA] text-[15px] text-suaza-ink"
            />
          </Field>

          <Field label="이름">
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder="실명"
              placeholderTextColor="#B0B0B5"
              className="h-[52px] px-4 rounded-xl bg-white border border-[#E5E5EA] text-[15px] text-suaza-ink"
            />
          </Field>

          <Field label="비밀번호">
            <TextInput
              value={password}
              onChangeText={setPassword}
              placeholder="••••••••"
              placeholderTextColor="#B0B0B5"
              secureTextEntry
              autoCapitalize="none"
              className="h-[52px] px-4 rounded-xl bg-white border border-[#E5E5EA] text-[15px] text-suaza-ink"
            />
            <View className="flex-row flex-wrap gap-2 mt-2">
              {pwCheck.rules.map((r) => (
                <Text
                  key={r.label}
                  className={
                    "text-[12px] " +
                    (r.ok ? "text-[#33BD73]" : "text-suaza-ink-faint")
                  }
                >
                  {r.ok ? "✓" : "·"} {r.label}
                </Text>
              ))}
            </View>
          </Field>

          <Field label="비밀번호 확인">
            <TextInput
              value={passwordConfirm}
              onChangeText={setPasswordConfirm}
              placeholder="••••••••"
              placeholderTextColor="#B0B0B5"
              secureTextEntry
              autoCapitalize="none"
              className="h-[52px] px-4 rounded-xl bg-white border border-[#E5E5EA] text-[15px] text-suaza-ink"
            />
          </Field>

          <View className="h-px bg-suaza-divider" />

          <Field label="등번호">
            <TextInput
              value={jersey}
              onChangeText={(v) => setJersey(v.replace(/[^0-9]/g, ""))}
              placeholder="예: 7"
              placeholderTextColor="#B0B0B5"
              keyboardType="number-pad"
              className="h-[52px] px-4 rounded-xl bg-white border border-[#E5E5EA] text-[15px] text-suaza-ink"
            />
          </Field>

          <Field label="생년월일">
            <TextInput
              value={birth}
              onChangeText={setBirth}
              placeholder="YYYY-MM-DD"
              placeholderTextColor="#B0B0B5"
              keyboardType="numbers-and-punctuation"
              className="h-[52px] px-4 rounded-xl bg-white border border-[#E5E5EA] text-[15px] text-suaza-ink"
            />
          </Field>

          <Field label="별명 (선택)">
            <TextInput
              value={nickname}
              onChangeText={setNickname}
              placeholder="최대 6자"
              placeholderTextColor="#B0B0B5"
              maxLength={6}
              className="h-[52px] px-4 rounded-xl bg-white border border-[#E5E5EA] text-[15px] text-suaza-ink"
            />
          </Field>

          <Field label="포지션 — 먼저 고른 쪽이 주포지션">
            <View className="flex-row gap-2">
              {POSITIONS.map((p) => {
                const idx = positions.indexOf(p);
                const on = idx >= 0;
                return (
                  <Pressable
                    key={p}
                    onPress={() => togglePosition(p)}
                    className={
                      "flex-1 h-12 rounded-xl items-center justify-center border " +
                      (on ? "border-transparent" : "bg-white border-suaza-border")
                    }
                    style={on ? { backgroundColor: POSITION_COLOR[p] } : undefined}
                  >
                    <Text
                      className={
                        "text-[13px] font-bold " +
                        (on ? "text-white" : "text-suaza-ink-muted")
                      }
                    >
                      {p}
                      {idx === 0 ? " ●" : ""}
                    </Text>
                    <Text
                      className={
                        "text-[10px] " + (on ? "text-white" : "text-suaza-ink-faint")
                      }
                    >
                      {POSITION_LABEL[p]}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </Field>

          <Field label="주발">
            <View className="flex-row gap-2">
              {PREFERRED_FEET.map((f) => (
                <Pressable
                  key={f}
                  onPress={() => setFoot(f)}
                  className={
                    "flex-1 h-12 rounded-xl items-center justify-center border " +
                    (foot === f
                      ? "bg-suaza-button border-suaza-button"
                      : "bg-white border-suaza-border")
                  }
                >
                  <Text
                    className={
                      "text-[13px] font-bold " +
                      (foot === f ? "text-white" : "text-suaza-ink-muted")
                    }
                  >
                    {FOOT_LABEL[f]}
                  </Text>
                </Pressable>
              ))}
            </View>
          </Field>

          <View className="h-px bg-suaza-divider" />

          <Check
            label="[필수] 이용약관에 동의합니다"
            value={terms}
            onChange={setTerms}
            onOpen={() => router.push("/terms" as never)}
          />
          <Check
            label="[필수] 개인정보 처리방침에 동의합니다"
            value={privacy}
            onChange={setPrivacy}
            onOpen={() => router.push("/privacy" as never)}
          />

          <Pressable
            onPress={onSubmit}
            disabled={submitting}
            className={
              "h-[52px] rounded-xl items-center justify-center " +
              (submitting ? "bg-suaza-button/40" : "bg-suaza-button")
            }
          >
            {submitting ? (
              <ActivityIndicator color="#ffffff" />
            ) : (
              <Text className="text-white text-[16px] font-bold">가입하기</Text>
            )}
          </Pressable>

          <Text className="text-[12px] text-suaza-ink-faint text-center leading-5">
            가입 후 팀 합류와 승인은 웹에서 진행합니다.
          </Text>

          <View className="h-8" />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View>
      <Text className="text-[12px] text-[#8E8E93] mb-1.5 ml-1">{label}</Text>
      {children}
    </View>
  );
}

function Check({
  label,
  value,
  onChange,
  onOpen,
}: {
  label: string;
  value: boolean;
  onChange: (v: boolean) => void;
  onOpen?: () => void;
}) {
  return (
    <Pressable onPress={() => onChange(!value)} className="flex-row items-center gap-3">
      <View
        className={
          "w-6 h-6 rounded-md items-center justify-center border " +
          (value ? "bg-suaza-button border-suaza-button" : "bg-white border-suaza-border")
        }
      >
        {value && <Text className="text-white text-[14px]">✓</Text>}
      </View>
      <Text className="text-[14px] text-suaza-ink flex-1">{label}</Text>
      {onOpen && (
        <Pressable onPress={onOpen} hitSlop={8}>
          <Text className="text-[12px] text-[#2563EB]">보기</Text>
        </Pressable>
      )}
    </Pressable>
  );
}
