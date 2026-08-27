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

import { ErrorBanner, Header, Screen } from "@/components/screen";
import {
  canHomeExpose,
  canUseCategory,
  CATEGORY_LABEL,
  createPost,
  DEFAULT_CATEGORY,
  POST_CATEGORIES,
} from "@/lib/posts";
import { useTeam } from "@/lib/team-context";

export default function NewPostScreen() {
  const router = useRouter();
  const { team } = useTeam();

  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [category, setCategory] = useState<string>(DEFAULT_CATEGORY);
  const [isNotice, setIsNotice] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // 권한 판정은 현재 팀에서의 역할·직책 기준. 웹과 같다.
  const exposeAllowed = canHomeExpose(team?.role, team?.title, category);
  const canSubmit =
    title.trim().length > 0 && content.trim().length > 0 && !!team && !submitting;

  function pickCategory(next: string) {
    setCategory(next);
    // 카테고리를 바꾸면 홈 노출 권한이 달라질 수 있다. 권한을 잃으면 꺼준다.
    if (!canHomeExpose(team?.role, team?.title, next)) setIsNotice(false);
  }

  async function onSubmit() {
    if (!canSubmit || !team) return;
    setSubmitting(true);
    setError(null);
    try {
      const id = await createPost({
        teamId: team.id,
        title,
        content,
        category,
        isNotice,
      });
      router.replace(("/board/" + id) as never);
    } catch (e) {
      // 권한이 없으면 RLS 가 거부한다(0057). 화면 제한을 우회해도 여기서 막힌다.
      setError(e instanceof Error ? e.message : "저장하지 못했습니다.");
      setSubmitting(false);
    }
  }

  return (
    <Screen>
      <Header
        title="글쓰기"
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
              <Text className="text-[13px] font-bold text-white">등록</Text>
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
          {/* 카테고리 */}
          <View className="gap-2">
            <Text className="text-[13px] text-suaza-ink-muted">분류</Text>
            <View className="flex-row flex-wrap gap-2">
              {POST_CATEGORIES.filter((c) => canUseCategory(c, team?.title)).map(
                (c) => (
                  <Pressable
                    key={c}
                    onPress={() => pickCategory(c)}
                    className={
                      "px-3 py-1.5 rounded-full border " +
                      (c === category
                        ? "bg-suaza-ink border-suaza-ink"
                        : "bg-white border-suaza-border")
                    }
                  >
                    <Text
                      className={
                        "text-[13px] " +
                        (c === category
                          ? "text-white font-bold"
                          : "text-suaza-ink-muted")
                      }
                    >
                      {CATEGORY_LABEL[c]}
                    </Text>
                  </Pressable>
                ),
              )}
            </View>
          </View>

          {/* 홈 노출 — 권한이 있을 때만 보인다 */}
          {exposeAllowed && (
            <Pressable
              onPress={() => setIsNotice((v) => !v)}
              className="flex-row items-center justify-between bg-white rounded-2xl border border-suaza-border px-4 py-3"
            >
              <View className="flex-1">
                <Text className="text-[15px] text-suaza-ink">홈 화면에 노출</Text>
                <Text className="text-[12px] text-suaza-ink-faint mt-0.5">
                  최근 3건까지 홈에 표시됩니다.
                </Text>
              </View>
              <View
                className={
                  "w-6 h-6 rounded-md items-center justify-center border " +
                  (isNotice
                    ? "bg-suaza-button border-suaza-button"
                    : "bg-white border-suaza-border")
                }
              >
                {isNotice && <Text className="text-white text-[14px]">✓</Text>}
              </View>
            </Pressable>
          )}

          <TextInput
            value={title}
            onChangeText={setTitle}
            placeholder="제목"
            placeholderTextColor="#B0B0B5"
            className="h-[52px] px-4 rounded-xl bg-white border border-suaza-border text-[16px] text-suaza-ink"
          />

          <TextInput
            value={content}
            onChangeText={setContent}
            placeholder="내용을 입력하세요"
            placeholderTextColor="#B0B0B5"
            multiline
            textAlignVertical="top"
            className="min-h-[220px] p-4 rounded-xl bg-white border border-suaza-border text-[15px] leading-6 text-suaza-ink"
          />
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}
