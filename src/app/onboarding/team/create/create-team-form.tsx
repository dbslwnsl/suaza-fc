"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { EMBLEM_ACCEPT, checkEmblemFile } from "@/lib/teams/emblem-rules";
import { createTeam } from "@/lib/teams/onboarding-actions";

export default function CreateTeamForm({
  backHref,
  backLabel,
}: {
  /** 하단 돌아가기 버튼 — 기존 회원은 홈, 무소속 신규 가입자는 팀 선택 */
  backHref: string;
  backLabel: string;
}) {
  const [name, setName] = useState("");
  const [region, setRegion] = useState("");
  const [description, setDescription] = useState("");
  const [emblem, setEmblem] = useState<File | null>(null);
  const [emblemPreview, setEmblemPreview] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  // 미리보기용 blob URL 은 바꿀 때와 화면을 떠날 때 해제한다.
  const previewRef = useRef<string | null>(null);
  const setPreview = (url: string | null) => {
    if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    previewRef.current = url;
    setEmblemPreview(url);
  };
  useEffect(
    () => () => {
      if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    },
    [],
  );

  const clearEmblem = () => {
    setEmblem(null);
    setPreview(null);
    if (fileRef.current) fileRef.current.value = "";
  };

  const onPickEmblem = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    if (!file) return;
    const invalid = checkEmblemFile(file);
    if (invalid) {
      setError(invalid);
      clearEmblem();
      return;
    }
    setError(null);
    setEmblem(file);
    setPreview(URL.createObjectURL(file));
  };

  const submit = () => {
    if (!emblem) return;
    setError(null);
    setMessage(null);
    startTransition(async () => {
      try {
        const fd = new FormData();
        fd.append("name", name);
        fd.append("region", region);
        fd.append("description", description);
        fd.append("emblem", emblem);
        const res = await createTeam(fd);
        if (res && !res.ok) {
          setError(res.error ?? "처리에 실패했습니다");
          return;
        }
        // 기존 회원(다른 소속 있음) — 접수 안내. 신규 가입자는 액션이 승인 대기로 리다이렉트.
        setMessage(
          "팀 생성 신청이 접수되었습니다. 승인되면 알림으로 알려드리고, 홈 상단 팀 전환에 나타납니다.",
        );
        setName("");
        setRegion("");
        setDescription("");
        clearEmblem();
      } catch (e) {
        if (
          e instanceof Error &&
          /NEXT_REDIRECT/.test(String((e as Error).message))
        ) {
          return; // 정상 리다이렉트 (신규 가입자 → 승인 대기 화면)
        }
        setError("처리에 실패했습니다. 잠시 후 다시 시도해 주세요.");
      }
    });
  };

  return (
    <div className="flex flex-col gap-4">
      {error && (
        <p className="p-3 bg-red-50 text-red-700 rounded-lg text-sm">{error}</p>
      )}
      {message && (
        <p className="p-3 bg-green-50 text-green-700 rounded-lg text-sm">
          {message}
        </p>
      )}

      <div className="flex flex-col gap-1">
        <span className="text-xs text-suaza-ink-muted">팀 이미지 (필수)</span>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            aria-label="팀 이미지 선택"
            className="w-[72px] h-[72px] rounded-2xl overflow-hidden bg-suaza-bg border border-suaza-border flex items-center justify-center shrink-0 text-[28px] text-suaza-ink-faint"
          >
            {emblemPreview ? (
              // 방금 고른 로컬 파일(blob URL)이라 next/image 최적화 대상이 아니다.
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={emblemPreview}
                alt="선택한 팀 이미지"
                className="w-full h-full object-cover"
              />
            ) : (
              "＋"
            )}
          </button>
          <div className="flex flex-col gap-2">
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="px-3 py-2 rounded-lg border border-suaza-border text-[13px] text-suaza-ink hover:bg-gray-50 transition"
              >
                {emblem ? "다른 이미지" : "이미지 선택"}
              </button>
              {emblem && (
                <button
                  type="button"
                  onClick={clearEmblem}
                  className="px-3 py-2 rounded-lg border border-suaza-border text-[13px] text-suaza-accent hover:bg-gray-50 transition"
                >
                  삭제
                </button>
              )}
            </div>
            <span className="text-[11px] text-suaza-ink-faint">
              JPG · PNG · WEBP, 5MB 이하
            </span>
          </div>
          <input
            ref={fileRef}
            type="file"
            accept={EMBLEM_ACCEPT}
            onChange={onPickEmblem}
            className="hidden"
          />
        </div>
      </div>

      <label className="flex flex-col gap-1">
        <span className="text-xs text-suaza-ink-muted">팀 이름 (필수)</span>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="예: 수원삼성"
          maxLength={20}
          className="w-full px-3 py-2 rounded-lg border border-suaza-border text-sm focus:outline-none focus:border-suaza-button"
        />
      </label>

      <label className="flex flex-col gap-1">
        <span className="text-xs text-suaza-ink-muted">활동 지역 (선택)</span>
        <input
          value={region}
          onChange={(e) => setRegion(e.target.value)}
          placeholder="예: 서울 강서구"
          maxLength={30}
          className="w-full px-3 py-2 rounded-lg border border-suaza-border text-sm focus:outline-none focus:border-suaza-button"
        />
      </label>

      <label className="flex flex-col gap-1">
        <span className="text-xs text-suaza-ink-muted">팀 소개 (선택)</span>
        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="어떤 팀인지 간단히 소개해 주세요 (100자 이내)"
          maxLength={100}
          rows={3}
          className="w-full px-3 py-2 rounded-lg border border-suaza-border text-sm focus:outline-none focus:border-suaza-button resize-none"
        />
      </label>

      <div className="flex items-center justify-end gap-2">
        <Link
          href={backHref}
          className="px-4 py-2 rounded-lg border border-suaza-border text-suaza-ink text-sm font-medium hover:bg-gray-50 transition"
        >
          {backLabel}
        </Link>
        <button
          type="button"
          disabled={!name.trim() || !emblem || isPending}
          onClick={submit}
          className="px-4 py-2 rounded-lg bg-suaza-accent text-white text-sm font-medium hover:opacity-90 transition disabled:opacity-40 disabled:cursor-not-allowed"
        >
          팀 생성 신청
        </button>
      </div>
    </div>
  );
}
