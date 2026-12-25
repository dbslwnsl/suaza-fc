import * as ImagePicker from "expo-image-picker";

import { supabase } from "./supabase";

// 웹 uploadTeamEmblem(src/lib/teams/team-settings-actions.ts)과 같은 제한.
const MAX_BYTES = 5 * 1024 * 1024;
const EXT_BY_MIME: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

export type PickedImage = { uri: string; mimeType: string };

/**
 * 사진 보관함에서 팀 이미지를 고른다. 취소하면 null.
 * 형식이 맞지 않으면 에러를 던진다 — 고른 직후에 알려 주기 위해서다.
 */
export async function pickTeamEmblem(): Promise<PickedImage | null> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: "images",
    // 엠블럼은 정사각형으로 보인다. 웹에서는 자르기가 지원되지 않아 원본이 온다.
    allowsEditing: true,
    aspect: [1, 1],
    quality: 0.8,
  });
  if (result.canceled) return null;

  const asset = result.assets[0];
  const mimeType = asset.mimeType ?? asset.file?.type ?? "";
  if (!EXT_BY_MIME[mimeType]) {
    throw new Error("JPG/PNG/WEBP 이미지만 사용할 수 있습니다.");
  }
  if ((asset.fileSize ?? asset.file?.size ?? 0) > MAX_BYTES) {
    throw new Error("5MB 이하 이미지만 사용할 수 있습니다.");
  }
  return { uri: asset.uri, mimeType };
}

/**
 * 팀 이미지를 스토리지에 올리고 공개 URL 을 돌려준다.
 *
 * 저장 위치는 웹과 같다 — avatars 버킷의 본인 폴더. 스토리지 정책이 본인(uid)
 * 폴더에만 쓰기를 허용하므로 경로의 파일 이름으로만 팀 엠블럼임을 구분한다.
 *
 * 팀을 만들기 전에 부를 수 있다. 팀 이미지는 필수라, 업로드가 실패하면
 * 팀 신청 자체를 하지 않도록 먼저 올린다.
 */
export async function uploadTeamEmblemFile(image: PickedImage): Promise<string> {
  const { data } = await supabase.auth.getSession();
  const uid = data.session?.user.id;
  if (!uid) throw new Error("로그인이 필요합니다.");

  // 파일 URI(네이티브)와 blob URI(웹) 모두 fetch 로 읽을 수 있다.
  const bytes = await (await fetch(image.uri)).arrayBuffer();
  if (bytes.byteLength === 0) throw new Error("이미지를 읽지 못했습니다.");
  if (bytes.byteLength > MAX_BYTES) {
    throw new Error("5MB 이하 이미지만 사용할 수 있습니다.");
  }

  const ext = EXT_BY_MIME[image.mimeType] ?? "jpg";
  const path = `${uid}/team-emblem-${Date.now()}.${ext}`;
  const { error } = await supabase.storage
    .from("avatars")
    .upload(path, bytes, { contentType: image.mimeType, upsert: false });
  if (error) throw error;

  return supabase.storage.from("avatars").getPublicUrl(path).data.publicUrl;
}

/**
 * 올려 둔 이미지를 팀에 연결한다.
 * teams 수정은 그 팀 매니저만 할 수 있다(teams_update). 팀을 만든 사람은
 * 생성 직후부터 매니저(회장)라 승인 전에도 통과한다.
 */
export async function setTeamEmblem(teamId: string, url: string): Promise<void> {
  const { error } = await supabase
    .from("teams")
    .update({ emblem_url: url })
    .eq("id", teamId);
  if (error) throw error;
}
