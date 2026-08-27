import { useRouter } from "expo-router";
import { useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { isValidEmail } from "@/lib/auth-validation";
import { supabase } from "@/lib/supabase";

/**
 * 비밀번호 재설정 요청.
 *
 * 재설정 링크는 앱을 직접 연다(ourmatch:// 스킴, app.json 의 scheme).
 * reset-password 화면이 링크에서 토큰을 꺼내 세션을 세운 뒤
 * 새 비밀번호를 받는다.
 *
 * 주의: 이 리다이렉트 주소는 Supabase 대시보드의
 * Authentication > URL Configuration > Redirect URLs 에 등록되어 있어야 한다.
 * 없으면 메일 링크가 기본 사이트로 떨어진다.
 */
const RESET_REDIRECT = "ourmatch://reset-password";

export default function ForgotPasswordScreen() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit() {
    if (sending) return;
    if (!isValidEmail(email)) {
      setError("이메일 형식이 올바르지 않습니다.");
      return;
    }
    setSending(true);
    setError(null);
    try {
      const { error: e } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: RESET_REDIRECT,
      });
      if (e) throw e;
      // 가입되지 않은 이메일이어도 Supabase 는 성공으로 응답한다(계정 존재 여부 노출 방지).
      // 화면도 같은 문구를 보여준다.
      setSent(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "보내지 못했습니다.");
    } finally {
      setSending(false);
    }
  }

  return (
    <SafeAreaView className="flex-1 bg-white">
      <View className="flex-row items-center gap-3 px-4 py-4 border-b border-suaza-divider">
        <Pressable onPress={() => router.back()} hitSlop={12} className="px-1">
          <Text className="text-[24px] leading-[24px] text-suaza-ink">‹</Text>
        </Pressable>
        <Text className="text-[17px] font-bold text-suaza-ink flex-1">
          비밀번호 찾기
        </Text>
      </View>

      <KeyboardAvoidingView
        className="flex-1 px-7 pt-8"
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        {sent ? (
          <View className="items-center pt-12">
            <Text className="text-[40px] mb-4">📮</Text>
            <Text className="text-[17px] font-bold text-suaza-ink text-center">
              재설정 링크를 보냈습니다
            </Text>
            <Text className="text-[14px] text-suaza-ink-muted text-center mt-2 leading-5">
              {email} 로 메일이 갔다면 링크를 눌러 새 비밀번호를 설정해 주세요.
              {"\n"}링크를 누르면 앱이 열립니다.
            </Text>
            <Pressable
              onPress={() => router.replace("/login")}
              className="mt-8 h-12 px-6 rounded-xl bg-suaza-button items-center justify-center"
            >
              <Text className="text-white text-[15px] font-bold">로그인으로</Text>
            </Pressable>
          </View>
        ) : (
          <View className="gap-5">
            <Text className="text-[14px] text-suaza-ink-muted leading-5">
              가입한 이메일을 입력하시면 재설정 링크를 보내드립니다.
            </Text>

            {error && (
              <View className="p-3 rounded-xl bg-suaza-accent/10">
                <Text className="text-[13px] text-suaza-accent">{error}</Text>
              </View>
            )}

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

            <Pressable
              onPress={onSubmit}
              disabled={sending}
              className={
                "h-[52px] rounded-xl items-center justify-center " +
                (sending ? "bg-suaza-button/40" : "bg-suaza-button")
              }
            >
              {sending ? (
                <ActivityIndicator color="#ffffff" />
              ) : (
                <Text className="text-white text-[16px] font-bold">
                  재설정 링크 보내기
                </Text>
              )}
            </Pressable>
          </View>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
