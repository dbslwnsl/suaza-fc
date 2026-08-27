import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  View,
} from "react-native";

import { Card, Empty, ErrorBanner, Header, Loading, Screen } from "@/components/screen";
import { approveSignup, getSignups, type Signup } from "@/lib/api";
import { formatRelative } from "@/lib/posts";

/**
 * 신규 가입 승인 — 회장 전용.
 *
 * 이름이 같은 옛(soft-deleted) 프로필이 있으면 이관 후보로 보여준다.
 * 고르면 그 계정의 과거 기록이 새 계정으로 옮겨진다
 * (approve_and_merge_profile, 0044).
 */
export default function AdminSignupsScreen() {
  const [rows, setRows] = useState<Signup[]>([]);
  const [picked, setPicked] = useState<Record<string, string | null>>({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await getSignups();
    if (!res.ok) {
      setError(res.error);
      setRows([]);
      return;
    }
    setError(null);
    setRows(res.data.signups);
  }, []);

  useEffect(() => {
    load().finally(() => setLoading(false));
  }, [load]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  async function approve(s: Signup) {
    if (busy) return;
    setBusy(s.id);
    setError(null);
    const res = await approveSignup(s.id, picked[s.id] ?? null);
    setBusy(null);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    await load();
  }

  function confirmApprove(s: Signup) {
    const merge = picked[s.id];
    Alert.alert(
      "가입 승인",
      merge
        ? s.name + " 님을 승인하고 선택한 옛 기록을 이관합니다."
        : s.name + " 님을 승인합니다.",
      [
        { text: "취소", style: "cancel" },
        { text: "승인", onPress: () => approve(s) },
      ],
    );
  }

  if (loading) {
    return (
      <Screen>
        <Header title="가입 승인" back />
        <Loading />
      </Screen>
    );
  }

  return (
    <Screen>
      <Header
        title="가입 승인"
        subtitle={rows.length > 0 ? rows.length + "명 대기" : undefined}
        back
      />
      <ErrorBanner message={error} />

      <ScrollView
        contentContainerClassName="p-5 gap-3"
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
      >
        {rows.length === 0 ? (
          <Empty text="승인 대기 중인 가입자가 없습니다." />
        ) : (
          rows.map((s) => (
            <Card key={s.id}>
              <View className="flex-row items-center gap-3">
                <View className="w-10 h-10 rounded-full bg-suaza-bg border border-suaza-divider items-center justify-center">
                  <Text className="text-[13px] font-bold text-suaza-ink-muted">
                    {s.jersey_number != null ? s.jersey_number : s.name.slice(0, 1)}
                  </Text>
                </View>
                <View className="flex-1">
                  <Text className="text-[16px] font-bold text-suaza-ink">
                    {s.name}
                  </Text>
                  <Text className="text-[12px] text-suaza-ink-muted mt-0.5">
                    {formatRelative(s.joined_at)} 가입
                  </Text>
                </View>
              </View>

              {s.mergeCandidates.length > 0 && (
                <View className="mt-3 gap-2">
                  <Text className="text-[12px] text-suaza-ink-muted">
                    같은 이름의 옛 기록이 있습니다. 이관하려면 선택하세요.
                  </Text>
                  <View className="flex-row flex-wrap gap-2">
                    <Pressable
                      onPress={() => setPicked((p) => ({ ...p, [s.id]: null }))}
                      className={
                        "px-3 py-1.5 rounded-full border " +
                        (!picked[s.id]
                          ? "bg-suaza-ink border-suaza-ink"
                          : "bg-white border-suaza-border")
                      }
                    >
                      <Text
                        className={
                          "text-[12px] " +
                          (!picked[s.id]
                            ? "text-white font-bold"
                            : "text-suaza-ink-muted")
                        }
                      >
                        이관 안 함
                      </Text>
                    </Pressable>
                    {s.mergeCandidates.map((c) => (
                      <Pressable
                        key={c.id}
                        onPress={() => setPicked((p) => ({ ...p, [s.id]: c.id }))}
                        className={
                          "px-3 py-1.5 rounded-full border " +
                          (picked[s.id] === c.id
                            ? "bg-suaza-ink border-suaza-ink"
                            : "bg-white border-suaza-border")
                        }
                      >
                        <Text
                          className={
                            "text-[12px] " +
                            (picked[s.id] === c.id
                              ? "text-white font-bold"
                              : "text-suaza-ink-muted")
                          }
                        >
                          {c.name}
                          {c.jerseyNumber != null ? " #" + c.jerseyNumber : ""}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                </View>
              )}

              <Pressable
                onPress={() => confirmApprove(s)}
                disabled={busy !== null}
                className={
                  "h-10 rounded-xl items-center justify-center mt-3 " +
                  (busy === null ? "bg-suaza-button" : "bg-suaza-border")
                }
              >
                {busy === s.id ? (
                  <ActivityIndicator color="#ffffff" size="small" />
                ) : (
                  <Text className="text-[14px] font-bold text-white">승인</Text>
                )}
              </Pressable>
            </Card>
          ))
        )}
      </ScrollView>
    </Screen>
  );
}
