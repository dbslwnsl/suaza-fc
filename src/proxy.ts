import { type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";

export async function proxy(request: NextRequest) {
  return await updateSession(request);
}

export const config = {
  matcher: [
    /*
     * 다음을 제외한 모든 경로에서 실행:
     * - api (Route Handler 는 자체 인증을 한다 — 아래 설명)
     * - _next/static, _next/image
     * - favicon.ico, manifest.webmanifest (PWA 매니페스트)
     * - 이미지 확장자
     *
     * api 를 제외하는 이유:
     * 이 미들웨어는 쿠키 세션이 없으면 /login 으로 리다이렉트한다. 모바일 앱은
     * 쿠키가 없고 Authorization: Bearer 로 오기 때문에, 제외하지 않으면 API 요청이
     * 항상 307 로 로그인 페이지에 튕긴다.
     *
     * 대신 /api 아래 핸들러는 **반드시 스스로 인증한다**.
     * 모바일용은 src/lib/api/auth.ts 의 requireUser 를 쓴다.
     */
    "/((?!api|_next/static|_next/image|favicon.ico|manifest.webmanifest|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
