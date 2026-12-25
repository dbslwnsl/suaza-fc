import { Image } from "expo-image";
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
import {
  pickTeamEmblem,
  setTeamEmblem,
  uploadTeamEmblemFile,
  type PickedImage,
} from "@/lib/team-emblem";
import { useTeam } from "@/lib/team-context";

/**
 * 팀 생성 신청.
 *
 * 팀 자체는 create_team_with_owner RPC 가 만든다(security definer).
 * 만들어진 팀은 status='pending' 이라 승인 전까지 목록에 안 뜬다.
 *
 * 플랫폼 관리자에게 알리는 것은 service_role 이 필요해 서버가 한다.
 * 신청과 알림이 갈라지지 않게 서버 API 에서 둘 다 처리한다.
 *
 * 팀 이미지는 필수다. 이미지를 먼저 올리고, 성공해야 팀을 신청한다 —
 * 이미지 없는 팀이 만들어지지 않게 하기 위해서다. 팀에 연결하는 것은
 * 팀 id 가 필요해 신청 뒤에 한다.
 */
export default function CreateTeamScreen() {
  const router = useRouter();
  const { reload } = useTeam();

  const [name, setName] = useState("");
  const [region, setRegion] = useState("");
  const [description, setDescription] = useState("");
  const [emblem, setEmblem] = useState<PickedImage | null>(null);
  // 이미 올린 이미지의 URL. 신청이 실패해 다시 누를 때 또 올리지 않는다.
  const [emblemUrl, setEmblemUrl] = useState<string | null>(null);
  const [emblemFailed, setEmblemFailed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  // 웹 createTeam 과 같은 제한.
  const canSubmit =
    name.trim().length > 0 &&
    name.trim().length <= 20 &&
    !!emblem &&
    region.trim().length <= 30 &&
    description.trim().length <= 100 &&
    !submitting;

  async function onPickEmblem() {
    try {
      setError(null);
      const picked = await pickTeamEmblem();
      if (picked) {
        setEmblem(picked);
        setEmblemUrl(null);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "이미지를 불러오지 못했습니다.");
    }
  }

  async function onSubmit() {
    if (!canSubmit || !emblem) return;
    setSubmitting(true);
    setError(null);

    let url = emblemUrl;
    if (!url) {
      try {
        url = await uploadTeamEmblemFile(emblem);
        setEmblemUrl(url);
      } catch (e) {
        setSubmitting(false);
        setError(
          "팀 이미지를 올리지 못했습니다. " +
            (e instanceof Error ? e.message : "다시 시도해 주세요."),
        );
        return;
      }
    }

    const res = await requestCreateTeam({
      name: name.trim(),
      region: region.trim(),
      description: description.trim(),
    });
    if (!res.ok) {
      setSubmitting(false);
      setError(res.error);
      return;
    }
    try {
      await setTeamEmblem(res.data.teamId, url);
    } catch (e) {
      // 팀은 이미 신청됐다. 되돌릴 수 없으므로 완료 화면에서 알린다.
      console.warn("[create-team] 팀 이미지 연결 실패", e);
      setEmblemFailed(true);
    }
    setSubmitting(false);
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
          {emblemFailed && (
            <Text className="text-[13px] text-suaza-accent text-center mt-3 leading-5">
              팀 이미지는 등록하지 못했습니다.
              {"\n"}승인 후 웹의 팀 설정에서 다시 등록할 수 있습니다.
            </Text>
          )}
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
            <View className="mb-4">
              <Text className="text-[13px] text-suaza-ink-muted mb-1.5">
                팀 이미지
              </Text>
              <View className="flex-row items-center gap-3">
                <Pressable
                  onPress={onPickEmblem}
                  accessibilityRole="button"
                  accessibilityLabel="팀 이미지 선택"
                  className="w-[72px] h-[72px] rounded-2xl overflow-hidden bg-suaza-bg border border-suaza-border items-center justify-center"
                >
                  {emblem ? (
                    // expo-image 에는 className 이 적용되지 않는다. style 로 준다.
                    <Image
                      source={{ uri: emblem.uri }}
                      style={{ width: "100%", height: "100%" }}
                      contentFit="cover"
                    />
                  ) : (
                    <Text className="text-[28px] text-suaza-ink-faint">＋</Text>
                  )}
                </Pressable>
                <View className="flex-1 gap-2">
                  <View className="flex-row gap-2">
                    <Pressable
                      onPress={onPickEmblem}
                      className="px-3 py-2 rounded-lg border border-suaza-border"
                    >
                      <Text className="text-[13px] text-suaza-ink">
                        {emblem ? "다른 이미지" : "이미지 선택"}
                      </Text>
                    </Pressable>
                    {emblem && (
                      <Pressable
                        onPress={() => {
                          setEmblem(null);
                          setEmblemUrl(null);
                        }}
                        className="px-3 py-2 rounded-lg border border-suaza-border"
                      >
                        <Text className="text-[13px] text-suaza-accent">삭제</Text>
                      </Pressable>
                    )}
                  </View>
                  <Text className="text-[11px] text-suaza-ink-faint">
                    필수 · JPG · PNG · WEBP, 5MB 이하
                  </Text>
                </View>
              </View>
            </View>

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
