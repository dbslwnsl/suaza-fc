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

import { Card, ErrorBanner, Header, Screen } from "@/components/screen";
import { requestCreateTeam } from "@/lib/api";
import { useTeam } from "@/lib/team-context";

/**
 * 팀 생성 신청.
 *
 * 팀 자체는 create_team_with_owner RPC 가 만든다(security definer).
 * 만들어진 팀은 status='pending' 이라 승인 전까지 목록에 안 뜬다.
 *
 * 플랫폼 관리자에게 알리는 것은 service_role 이 필요해 서버가 한다.
 * 신청과 알림이 갈라지지 않게 서버 API 에서 둘 다 처리한다.
 */
export default function CreateTeamScreen() {
  const router = useRouter();
  const { reload } = useTeam();

  const [name, setName] = useState("");
  const [region, setRegion] = useState("");
  const [description, setDescription] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  // 웹 createTeam 과 같은 제한.
  const canSubmit =
    name.trim().length > 0 &&
    name.trim().length <= 20 &&
    region.trim().length <= 30 &&
    description.trim().length <= 100 &&
    !submitting;

  async function onSubmit() {
    if (!canSubmit) return;
    setSubmitting(true);
    setError(null);
    const res = await requestCreateTeam({
      name: name.trim(),
      region: region.trim(),
      description: description.trim(),
    });
    setSubmitting(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setDone(true);
    await reload();
  }

  if (done) {
    return (
      <Screen>
        <Header title="팀 만들기" back />
        <View className="flex-1 items-center justify-center px-8">
          <Text className="text-[40px] mb-4">📮</Text>
          <Text className="text-[18px] font-bold text-suaza-ink text-center">
            신청이 접수되었습니다
          </Text>
          <Text className="text-[14px] text-suaza-ink-muted text-center mt-2 leading-5">
            운영자 승인 후 팀을 이용할 수 있습니다.
            {"\n"}승인되면 알림으로 알려드립니다.
          </Text>
          <Pressable
            onPress={() => router.replace("/" as never)}
            className="mt-8 h-12 px-6 rounded-xl bg-suaza-button items-center justify-center"
          >
            <Text className="text-white text-[15px] font-bold">홈으로</Text>
          </Pressable>
        </View>
      </Screen>
    );
  }

  return (
    <Screen>
      <Header
        title="팀 만들기"
        back
        right={
          <Pressable
            onPress={onSubmit}
            disabled={!canSubmit}
            className={
              "px-3.5 py-1.5 rounded-lg " +
              (canSubmit ? "bg-suaza-button" : "bg-suaza-border")
            }
          >
            {submitting ? (
              <ActivityIndicator color="#ffffff" size="small" />
            ) : (
              <Text className="text-[13px] font-bold text-white">신청</Text>
            )}
          </Pressable>
        }
      />
      <ErrorBanner message={error} />

      <KeyboardAvoidingView
        className="flex-1"
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView contentContainerClassName="p-5 gap-4" keyboardShouldPersistTaps="handled">
          <Card>
            <Field label="팀 이름" hint="20자 이내" value={name.length} max={20}>
              <TextInput
                value={name}
                onChangeText={setName}
                placeholder="예: 수아자FC"
                placeholderTextColor="#B0B0B5"
                maxLength={20}
                className="h-11 px-3 rounded-xl bg-suaza-bg border border-suaza-border text-[15px] text-suaza-ink"
              />
            </Field>

            <Field label="활동 지역" hint="30자 이내" value={region.length} max={30}>
              <TextInput
                value={region}
                onChangeText={setRegion}
                placeholder="예: 수원"
                placeholderTextColor="#B0B0B5"
                maxLength={30}
                className="h-11 px-3 rounded-xl bg-suaza-bg border border-suaza-border text-[15px] text-suaza-ink"
              />
            </Field>

            <Field label="팀 소개" hint="100자 이내" value={description.length} max={100}>
              <TextInput
                value={description}
                onChangeText={setDescription}
                placeholder="가입 화면에 보입니다"
                placeholderTextColor="#B0B0B5"
                maxLength={100}
                multiline
                textAlignVertical="top"
                className="min-h-[90px] p-3 rounded-xl bg-suaza-bg border border-suaza-border text-[15px] text-suaza-ink"
              />
            </Field>
          </Card>

          <Text className="text-[12px] text-suaza-ink-faint text-center leading-5">
            신청한 팀은 운영자 승인 후 사용할 수 있습니다.
            {"\n"}신청자는 회장이 됩니다.
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

function Field({
  label,
  hint,
  value,
  max,
  children,
}: {
  label: string;
  hint: string;
  value: number;
  max: number;
  children: React.ReactNode;
}) {
  return (
    <View className="mb-4">
      <View className="flex-row items-center justify-between mb-1.5">
        <Text className="text-[13px] text-suaza-ink-muted">{label}</Text>
        <Text
          className={
            "text-[12px] " +
            (value > max ? "text-suaza-accent" : "text-suaza-ink-faint")
          }
        >
          {value}/{max}
        </Text>
      </View>
      {children}
      <Text className="text-[11px] text-suaza-ink-faint mt-1">{hint}</Text>
    </View>
  );
}
