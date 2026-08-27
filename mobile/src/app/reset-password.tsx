import * as Linking from "expo-linking";
import { useRouter } from "expo-router";
import { useCallback, useEffect, useState } from "react";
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

import { validatePassword } from "@/lib/auth-validation";
import { supabase } from "@/lib/supabase";

/**
 * 새 비밀번호 설정.
 *
 * 메일의 재설정 링크는 ourmatch://reset-password#access_token=...&refresh_token=...
 * 로 앱을 연다. 네이티브에서는 detectSessionInUrl 을 꺼놨기 때문에
 * (URL 콜백이 없는 환경이라) supabase-js 가 자동으로 세션을 잡지 않는다.
 * 그래서 여기서 직접 토큰을 꺼내 setSession 한다.
 *
 * 세션이 서면 updateUser 로 비밀번호를 바꿀 수 있다.
 */
export default function ResetPasswordScreen() {
  const router = useRouter();

  const [ready, setReady] = useState(false);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const check = useCallback(async (url: string | null) => {
    // 이미 세션이 있으면(앱에서 바로 들어온 경우) 그대로 쓴다.
    const { data } = await supabase.auth.getSession();
    if (data.session) {
      setReady(true);
      return;
    }

    if (!url) {
      setError("재설정 링크로 열어 주세요.");
      return;
    }

    // 토큰은 fragment(#) 또는 query(?) 에 온다. 둘 다 본다.
    const frag = url.includes("#") ? url.split("#")[1] : "";
    const query = url.includes("?") ? url.split("?")[1].split("#")[0] : "";
    const params = new URLSearchParams(frag || query);

    const access_token = params.get("access_token");
    const refresh_token = params.get("refresh_token");

    if (!access_token || !refresh_token) {
      setError("링크가 만료되었거나 올바르지 않습니다.");
      return;
    }

    const { error: e } = await supabase.auth.setSession({
      access_token,
      refresh_token,
    });
    if (e) {
      setError("링크가 만료되었거나 올바르지 않습니다.");
      return;
    }
    setReady(true);
  }, []);

  useEffect(() => {
    Linking.getInitialURL().then(check);
    const sub = Linking.addEventListener("url", (e) => check(e.url));
    return () => sub.remove();
  }, [check]);

  const pwCheck = validatePassword(password);
  const canSave = ready && pwCheck.valid && password === confirm && !saving;

  async function onSave() {
    if (!canSave) return;
    setSaving(true);
    setError(null);
    const { error: e } = await supabase.auth.updateUser({ password });
    setSaving(false);
    if (e) {
      setError(e.message);
      return;
    }
    setDone(true);
  }

  if (done) {
    return (
      <SafeAreaView className="flex-1 bg-white items-center justify-center px-8">
        <Text className="text-[40px] mb-4">✅</Text>
        <Text className="text-[18px] font-bold text-suaza-ink text-center">
          비밀번호가 변경되었습니다
        </Text>
        <Pressable
          onPress={() => router.replace("/(app)" as never)}
          className="mt-8 h-12 px-6 rounded-xl bg-suaza-button items-center justify-center"
        >
          <Text className="text-white text-[15px] font-bold">시작하기</Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView className="flex-1 bg-white">
      <View className="flex-row items-center gap-3 px-4 py-4 border-b border-suaza-divider">
        <Text className="text-[17px] font-bold text-suaza-ink flex-1">
          새 비밀번호 설정
        </Text>
      </View>

      <KeyboardAvoidingView
        className="flex-1 px-7 pt-8 gap-5"
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        {error && (
          <View className="p-3 rounded-xl bg-suaza-accent/10">
            <Text className="text-[13px] text-suaza-accent">{error}</Text>
          </View>
        )}

        {!ready && !error ? (
          <View className="items-center py-10">
            <ActivityIndicator color="#121726" />
            <Text className="text-[13px] text-suaza-ink-muted mt-3">
              링크를 확인하고 있습니다…
            </Text>
          </View>
        ) : (
          <>
            <View>
              <Text className="text-[12px] text-[#8E8E93] mb-1.5 ml-1">
                새 비밀번호
              </Text>
              <TextInput
                value={password}
                onChangeText={setPassword}
                placeholder="••••••••"
                placeholderTextColor="#B0B0B5"
                secureTextEntry
                autoCapitalize="none"
                editable={ready}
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
            </View>

            <View>
              <Text className="text-[12px] text-[#8E8E93] mb-1.5 ml-1">
                비밀번호 확인
              </Text>
              <TextInput
                value={confirm}
                onChangeText={setConfirm}
                placeholder="••••••••"
                placeholderTextColor="#B0B0B5"
                secureTextEntry
                autoCapitalize="none"
                editable={ready}
                className="h-[52px] px-4 rounded-xl bg-white border border-[#E5E5EA] text-[15px] text-suaza-ink"
              />
              {confirm.length > 0 && password !== confirm && (
                <Text className="text-[12px] text-suaza-accent mt-1.5 ml-1">
                  비밀번호가 일치하지 않습니다.
                </Text>
              )}
            </View>

            <Pressable
              onPress={onSave}
              disabled={!canSave}
              className={
                "h-[52px] rounded-xl items-center justify-center " +
                (canSave ? "bg-suaza-button" : "bg-suaza-button/40")
              }
            >
              {saving ? (
                <ActivityIndicator color="#ffffff" />
              ) : (
                <Text className="text-white text-[16px] font-bold">변경하기</Text>
              )}
            </Pressable>
          </>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
