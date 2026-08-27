import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";

import { Card, ErrorBanner, Header, Loading, Screen } from "@/components/screen";
import {
  getTeamSettings,
  regenerateInviteCode,
  updateTeamSettings,
  type TeamSettings,
} from "@/lib/team-settings";
import { useTeam } from "@/lib/team-context";

/**
 * 팀 설정 — 회장·감독만.
 * 판정은 RLS(teams_update → is_team_manager)가 한다.
 */
export default function TeamSettingsScreen() {
  const { team, reload } = useTeam();

  const [settings, setSettings] = useState<TeamSettings | null>(null);
  const [name, setName] = useState("");
  const [region, setRegion] = useState("");
  const [description, setDescription] = useState("");

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!team) return;
    try {
      setError(null);
      const s = await getTeamSettings(team.id);
      setSettings(s);
      if (s) {
        setName(s.name);
        setRegion(s.region ?? "");
        setDescription(s.description ?? "");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "불러오지 못했습니다.");
    }
  }, [team]);

  useEffect(() => {
    load().finally(() => setLoading(false));
  }, [load]);

  async function onSave() {
    if (!team || saving) return;
    setSaving(true);
    setError(null);
    try {
      await updateTeamSettings(team.id, {
        name,
        region: region || null,
        description: description || null,
      });
      setSaved(true);
      await load();
      // 헤더·목록에 표시되는 팀 이름도 갱신한다.
      await reload();
    } catch (e) {
      // 권한이 없으면 RLS 가 거부한다.
      setError(e instanceof Error ? e.message : "저장하지 못했습니다.");
    } finally {
      setSaving(false);
    }
  }

  function confirmRegenerate() {
    Alert.alert(
      "초대 코드 재발급",
      "기존 코드는 즉시 사용할 수 없게 됩니다.",
      [
        { text: "취소", style: "cancel" },
        { text: "재발급", style: "destructive", onPress: doRegenerate },
      ],
    );
  }

  async function doRegenerate() {
    if (!team || regenerating) return;
    setRegenerating(true);
    setError(null);
    try {
      await regenerateInviteCode(team.id);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "재발급하지 못했습니다.");
    } finally {
      setRegenerating(false);
    }
  }

  if (loading) {
    return (
      <Screen>
        <Header title="팀 설정" back />
        <Loading />
      </Screen>
    );
  }

  return (
    <Screen>
      <Header
        title="팀 설정"
        back
        right={
          <Pressable
            onPress={onSave}
            disabled={saving}
            className={
              "px-3.5 py-1.5 rounded-lg " +
              (saving ? "bg-suaza-border" : "bg-suaza-button")
            }
          >
            {saving ? (
              <ActivityIndicator color="#ffffff" size="small" />
            ) : (
              <Text className="text-[13px] font-bold text-white">
                {saved ? "저장됨" : "저장"}
              </Text>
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
            <Text className="text-[13px] text-suaza-ink-muted mb-1.5">
              팀 이름{"  "}
              <Text className="text-[12px] text-suaza-ink-faint">20자 이내</Text>
            </Text>
            <TextInput
              value={name}
              onChangeText={(v) => {
                setName(v);
                setSaved(false);
              }}
              maxLength={20}
              className="h-11 px-3 rounded-xl bg-suaza-bg border border-suaza-border text-[15px] text-suaza-ink"
            />

            <Text className="text-[13px] text-suaza-ink-muted mb-1.5 mt-4">지역</Text>
            <TextInput
              value={region}
              onChangeText={(v) => {
                setRegion(v);
                setSaved(false);
              }}
              placeholder="예: 수원"
              placeholderTextColor="#B0B0B5"
              className="h-11 px-3 rounded-xl bg-suaza-bg border border-suaza-border text-[15px] text-suaza-ink"
            />

            <Text className="text-[13px] text-suaza-ink-muted mb-1.5 mt-4">소개</Text>
            <TextInput
              value={description}
              onChangeText={(v) => {
                setDescription(v);
                setSaved(false);
              }}
              placeholder="팀 가입 화면에 보입니다"
              placeholderTextColor="#B0B0B5"
              multiline
              textAlignVertical="top"
              className="min-h-[90px] p-3 rounded-xl bg-suaza-bg border border-suaza-border text-[15px] text-suaza-ink"
            />
          </Card>

          <View className="gap-2">
            <Text className="text-[13px] text-suaza-ink-muted px-1">초대 코드</Text>
            <Card>
              <View className="flex-row items-center justify-between">
                <Text className="text-[22px] font-bold text-suaza-ink tracking-[3px]">
                  {settings?.invite_code ?? "—"}
                </Text>
                <Pressable
                  onPress={confirmRegenerate}
                  disabled={regenerating}
                  className="px-3 py-1.5 rounded-lg border border-suaza-border"
                >
                  {regenerating ? (
                    <ActivityIndicator size="small" color="#121726" />
                  ) : (
                    <Text className="text-[13px] text-suaza-ink-muted">재발급</Text>
                  )}
                </Pressable>
              </View>
              <Text className="text-[12px] text-suaza-ink-faint mt-2">
                이 코드로 팀에 바로 가입 신청할 수 있습니다.
              </Text>
            </Card>
          </View>

          <View className="h-8" />
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}
