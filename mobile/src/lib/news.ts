import { supabase } from "./supabase";

/** 인앱 알림함 한 건. 웹 notifications 테이블(0043)과 같다. */
export type Notification = {
  id: string;
  type: string;
  title: string;
  body: string | null;
  url: string | null;
  created_at: string;
  read_at: string | null;
};

export const TYPE_LABEL: Record<string, string> = {
  new_post: "새 글",
  notice: "공지",
  comment: "댓글",
  like: "좋아요",
  match_schedule: "경기",
  team_change: "팀",
};

/**
 * 내 알림 목록.
 * RLS 가 user_id = auth.uid() 로 제한하므로 남의 알림은 애초에 조회되지 않는다.
 */
export async function getNotifications(limit = 50): Promise<Notification[]> {
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return [];

  const { data, error } = await supabase
    .from("notifications")
    .select("id, type, title, body, url, created_at, read_at")
    .eq("user_id", auth.user.id)
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) throw error;
  return (data ?? []) as Notification[];
}

export async function getUnreadCount(): Promise<number> {
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return 0;

  const { count, error } = await supabase
    .from("notifications")
    .select("*", { count: "exact", head: true })
    .eq("user_id", auth.user.id)
    .is("read_at", null);

  if (error) throw error;
  return count ?? 0;
}

export async function markRead(id: string): Promise<void> {
  const { error } = await supabase
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("id", id);
  if (error) throw error;
}

export async function markAllRead(): Promise<void> {
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return;

  const { error } = await supabase
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("user_id", auth.user.id)
    .is("read_at", null);
  if (error) throw error;
}
