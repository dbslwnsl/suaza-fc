import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, Text, TextInput, View } from "react-native";

import { useAuth } from "@/lib/auth";
import { getLikes, toggleLike, type LikeState } from "@/lib/likes";
import {
  addMatchComment,
  allIds,
  deleteMatchComment,
  getMatchComments,
  type MatchComment,
} from "@/lib/match-comments";
import { formatRelative } from "@/lib/posts";

const EMPTY: LikeState = { counts: {}, mine: new Set() };

/**
 * 경기 댓글 + 답글 + 좋아요.
 * 답글은 한 단계만 쓴다 — 웹도 그렇다.
 */
export function MatchComments({ matchId }: { matchId: string }) {
  const { session } = useAuth();
  const myId = session?.user.id;

  const [comments, setComments] = useState<MatchComment[]>([]);
  const [likes, setLikes] = useState<LikeState>(EMPTY);
  const [draft, setDraft] = useState("");
  const [replyTo, setReplyTo] = useState<MatchComment | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setError(null);
      const list = await getMatchComments(matchId);
      setComments(list);
      // 댓글마다 쿼리하면 N+1 이 된다. 한 번에 읽는다.
      setLikes(await getLikes("match_comment", allIds(list)));
    } catch (e) {
      setError(e instanceof Error ? e.message : "댓글을 불러오지 못했습니다.");
    }
  }, [matchId]);

  useEffect(() => {
    load();
  }, [load]);

  async function onSend() {
    if (busy || !draft.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await addMatchComment(matchId, draft, replyTo?.id ?? null);
      setDraft("");
      setReplyTo(null);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "등록하지 못했습니다.");
    } finally {
      setBusy(false);
    }
  }

  async function onDelete(id: string) {
    setError(null);
    try {
      await deleteMatchComment(id);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "삭제하지 못했습니다.");
    }
  }

  async function onLike(id: string) {
    const liked = likes.mine.has(id);
    // 반응은 즉시 보여주고 서버 응답으로 확정한다.
    setLikes((cur) => {
      const mine = new Set(cur.mine);
      if (liked) mine.delete(id);
      else mine.add(id);
      return {
        counts: { ...cur.counts, [id]: (cur.counts[id] ?? 0) + (liked ? -1 : 1) },
        mine,
      };
    });
    try {
      await toggleLike("match_comment", id, liked);
    } catch {
      await load();
    }
  }

  const total = comments.reduce((n, c) => n + 1 + c.replies.length, 0);

  return (
    <View className="bg-white rounded-2xl border border-suaza-border p-4 gap-3">
      <Text className="text-[15px] font-bold text-suaza-ink">댓글 {total}</Text>

      {error && <Text className="text-[13px] text-suaza-accent">{error}</Text>}

      {comments.length === 0 ? (
        <Text className="text-[14px] text-suaza-ink-faint">
          첫 댓글을 남겨보세요.
        </Text>
      ) : (
        <View className="gap-3">
          {comments.map((c) => (
            <View key={c.id} className="gap-2">
              <CommentRow
                c={c}
                myId={myId}
                likes={likes}
                onLike={onLike}
                onDelete={onDelete}
                onReply={() => setReplyTo(c)}
              />
              {c.replies.map((r) => (
                <View key={r.id} className="pl-6">
                  <CommentRow
                    c={r}
                    myId={myId}
                    likes={likes}
                    onLike={onLike}
                    onDelete={onDelete}
                  />
                </View>
              ))}
            </View>
          ))}
        </View>
      )}

      {replyTo && (
        <View className="flex-row items-center justify-between bg-suaza-bg rounded-xl px-3 py-2">
          <Text className="text-[12px] text-suaza-ink-muted flex-1" numberOfLines={1}>
            {replyTo.author?.name ?? "?"} 님에게 답글
          </Text>
          <Pressable onPress={() => setReplyTo(null)} hitSlop={8}>
            <Text className="text-[12px] text-suaza-ink-faint">취소</Text>
          </Pressable>
        </View>
      )}

      <View className="flex-row items-end gap-2">
        <TextInput
          value={draft}
          onChangeText={setDraft}
          placeholder={replyTo ? "답글을 입력하세요" : "댓글을 입력하세요"}
          placeholderTextColor="#B0B0B5"
          multiline
          className="flex-1 max-h-24 min-h-[42px] px-3 py-2.5 rounded-xl bg-suaza-bg border border-suaza-border text-[14px] text-suaza-ink"
        />
        <Pressable
          onPress={onSend}
          disabled={busy || !draft.trim()}
          className={
            "h-[42px] px-4 rounded-xl items-center justify-center " +
            (draft.trim() && !busy ? "bg-suaza-button" : "bg-suaza-border")
          }
        >
          {busy ? (
            <ActivityIndicator color="#ffffff" size="small" />
          ) : (
            <Text className="text-[13px] font-bold text-white">등록</Text>
          )}
        </Pressable>
      </View>
    </View>
  );
}

function CommentRow({
  c,
  myId,
  likes,
  onLike,
  onDelete,
  onReply,
}: {
  c: MatchComment;
  myId?: string;
  likes: LikeState;
  onLike: (id: string) => void;
  onDelete: (id: string) => void;
  onReply?: () => void;
}) {
  const liked = likes.mine.has(c.id);
  const count = likes.counts[c.id] ?? 0;

  return (
    <View className="gap-1">
      <View className="flex-row items-center justify-between">
        <Text className="text-[13px] font-bold text-suaza-ink">
          {c.author?.name ?? "?"}
        </Text>
        <Text className="text-[12px] text-suaza-ink-faint">
          {formatRelative(c.created_at)}
        </Text>
      </View>

      <Text className="text-[14px] leading-5 text-suaza-ink">{c.content}</Text>

      <View className="flex-row items-center gap-4 mt-0.5">
        <Pressable onPress={() => onLike(c.id)} hitSlop={6} className="flex-row items-center gap-1">
          <Text className="text-[12px]">{liked ? "♥" : "♡"}</Text>
          <Text
            className={
              "text-[12px] " + (liked ? "text-suaza-accent font-bold" : "text-suaza-ink-faint")
            }
          >
            {count}
          </Text>
        </Pressable>

        {onReply && (
          <Pressable onPress={onReply} hitSlop={6}>
            <Text className="text-[12px] text-suaza-ink-muted">답글</Text>
          </Pressable>
        )}

        {c.author_id === myId && (
          <Pressable onPress={() => onDelete(c.id)} hitSlop={6}>
            <Text className="text-[12px] text-suaza-accent">삭제</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}
