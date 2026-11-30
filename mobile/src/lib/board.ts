import { supabase } from "./supabase";

export type Notice = {
  id: string;
  title: string;
  content: string;
  created_at: string;
};

/**
 * 홈에 노출되는 팀 공지 최신 3건. 웹 홈과 같은 쿼리다.
 * 웹은 작성자를 조인하지만 홈에도 모달에도 표시하지 않으므로 생략한다.
 */
export async function getNotices(teamId: string): Promise<Notice[]> {
  const { data, error } = await supabase
    .from("posts")
    .select("id, title, content, created_at")
    .eq("team_id", teamId)
    .eq("is_notice", true)
    .order("created_at", { ascending: false })
    .limit(3);

  if (error) throw error;
  return (data ?? []) as Notice[];
}
