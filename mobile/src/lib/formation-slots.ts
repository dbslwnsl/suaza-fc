// ============================================================
// 포메이션 좌표 — 웹 src/lib/formations/helpers.ts 의 CUSTOM_SLOT_LAYOUT 을
// 그대로 옮긴 것이다(이름만 SLOT_LAYOUT). 좌표를 손으로 옮기면 어긋나므로
// 스크립트로 추출했다. 웹에서 좌표가 바뀌면 여기도 다시 맞출 것.
//
// x, y 는 0~1 정규화 좌표.
//   x: 0 = 좌, 1 = 우
//   y: 0 = 상대 골대(상단), 1 = 우리 골대(하단)
// 실제 픽셀은 화면 크기에 곱해 구한다. 기기 해상도에 독립적이다.
// ============================================================

export type Slot = { x: number; y: number; label: string };

export const SLOT_LAYOUT: Record<
  string,
  { x: number; y: number; label: string }[]
> = {
  // 4-2-3-1: CDM 2명 중앙, 공격형 3명 넓게. 세부 포지션 라벨 적용.
  "4-2-3-1": [
    { x: 0.5, y: 0.95, label: "GK" },
    { x: 0.12, y: 0.8, label: "RB" },
    { x: 0.38, y: 0.8, label: "RCB" },
    { x: 0.62, y: 0.8, label: "LCB" },
    { x: 0.88, y: 0.8, label: "LB" },
    { x: 0.35, y: 0.60, label: "CDM" },
    { x: 0.65, y: 0.60, label: "CDM" },
    { x: 0.12, y: 0.35, label: "RW" },
    { x: 0.5, y: 0.35, label: "AM" },
    { x: 0.88, y: 0.35, label: "LW" },
    { x: 0.5, y: 0.17, label: "ST" },
  ],
  // 4-1-4-1: DF4 / CDM1 / MF4 / ST1 (이미지 기준, 좌측 L → 우측 R)
  "4-1-4-1": [
    { x: 0.5, y: 0.95, label: "GK" },
    { x: 0.12, y: 0.8, label: "LB" },
    { x: 0.37, y: 0.8, label: "LCB" },
    { x: 0.63, y: 0.8, label: "RCB" },
    { x: 0.88, y: 0.8, label: "RB" },
    { x: 0.5, y: 0.65, label: "CDM" },
    { x: 0.12, y: 0.38, label: "LM" },
    { x: 0.37, y: 0.40, label: "LCM" },
    { x: 0.63, y: 0.40, label: "RCM" },
    { x: 0.88, y: 0.38, label: "RM" },
    { x: 0.5, y: 0.17, label: "ST" },
  ],
  // 4-4-2: DF4 / MF4(측면 LM·RM 앞, 중앙 LCM·RCM 뒤) / ST2 (좌측 R → 우측 L)
  "4-4-2": [
    { x: 0.5, y: 0.95, label: "GK" },
    { x: 0.12, y: 0.8, label: "RB" },
    { x: 0.38, y: 0.8, label: "RCB" },
    { x: 0.62, y: 0.8, label: "LCB" },
    { x: 0.88, y: 0.8, label: "LB" },
    { x: 0.12, y: 0.5, label: "RM" },
    { x: 0.38, y: 0.58, label: "RCM" },
    { x: 0.62, y: 0.58, label: "LCM" },
    { x: 0.88, y: 0.5, label: "LM" },
    { x: 0.37, y: 0.25, label: "ST" },
    { x: 0.63, y: 0.25, label: "ST" },
  ],
  // 4-4-1-1: DF4 / MF4(측면 앞, 중앙 뒤) / AM1 / ST1 (좌측 R → 우측 L)
  "4-4-1-1": [
    { x: 0.5, y: 0.95, label: "GK" },
    { x: 0.12, y: 0.8, label: "RB" },
    { x: 0.38, y: 0.8, label: "RCB" },
    { x: 0.62, y: 0.8, label: "LCB" },
    { x: 0.88, y: 0.8, label: "LB" },
    { x: 0.12, y: 0.55, label: "RM" },
    { x: 0.38, y: 0.55, label: "RCM" },
    { x: 0.62, y: 0.55, label: "LCM" },
    { x: 0.88, y: 0.55, label: "LM" },
    { x: 0.5, y: 0.38, label: "AM" },
    { x: 0.5, y: 0.18, label: "ST" },
  ],
  // 4-3-3: DF4 / MF3(RM·CM·LM) / FW3(RW·ST·LW) (좌측 R → 우측 L)
  "4-3-3": [
    { x: 0.5, y: 0.95, label: "GK" },
    { x: 0.12, y: 0.8, label: "RB" },
    { x: 0.38, y: 0.8, label: "RCB" },
    { x: 0.62, y: 0.8, label: "LCB" },
    { x: 0.88, y: 0.8, label: "LB" },
    { x: 0.25, y: 0.55, label: "RM" },
    { x: 0.5, y: 0.55, label: "CM" },
    { x: 0.75, y: 0.55, label: "LM" },
    { x: 0.12, y: 0.25, label: "RW" },
    { x: 0.5, y: 0.22, label: "ST" },
    { x: 0.88, y: 0.25, label: "LW" },
  ],
  // 4-3-2-1 (크리스마스 트리): DF4 / MF3(LDM·CM·RDM) / AM2(LAM·RAM) / ST1 (좌측 L)
  "4-3-2-1": [
    { x: 0.5, y: 0.95, label: "GK" },
    { x: 0.12, y: 0.8, label: "LB" },
    { x: 0.38, y: 0.8, label: "LCB" },
    { x: 0.62, y: 0.8, label: "RCB" },
    { x: 0.88, y: 0.8, label: "RB" },
    { x: 0.25, y: 0.6, label: "LDM" },
    { x: 0.5, y: 0.6, label: "CM" },
    { x: 0.75, y: 0.6, label: "RDM" },
    { x: 0.38, y: 0.4, label: "LAM" },
    { x: 0.62, y: 0.4, label: "RAM" },
    { x: 0.5, y: 0.18, label: "ST" },
  ],
  // 4-5-1: DF4 / MF5(측면 RM·LM 앞, 중앙 CM 3 뒤) / ST1 (좌측 R)
  "4-5-1": [
    { x: 0.5, y: 0.95, label: "GK" },
    { x: 0.12, y: 0.8, label: "RB" },
    { x: 0.38, y: 0.8, label: "RCB" },
    { x: 0.62, y: 0.8, label: "LCB" },
    { x: 0.88, y: 0.8, label: "LB" },
    { x: 0.12, y: 0.40, label: "RM" },
    { x: 0.27, y: 0.55, label: "CM" },
    { x: 0.5, y: 0.58, label: "CM" },
    { x: 0.73, y: 0.55, label: "CM" },
    { x: 0.88, y: 0.40, label: "LM" },
    { x: 0.5, y: 0.2, label: "ST" },
  ],
  // 3-5-2: DF3(LCB·CB·RCB) / MF5(윙백 LWB·RWB + CM·CM + AM) / ST2 (좌측 L)
  "3-5-2": [
    { x: 0.5, y: 0.95, label: "GK" },
    { x: 0.28, y: 0.8, label: "LCB" },
    { x: 0.5, y: 0.8, label: "CB" },
    { x: 0.72, y: 0.8, label: "RCB" },
    { x: 0.1, y: 0.65, label: "LWB" },
    { x: 0.32, y: 0.55, label: "CM" },
    { x: 0.5, y: 0.36, label: "AM" },
    { x: 0.68, y: 0.55, label: "CM" },
    { x: 0.9, y: 0.65, label: "RWB" },
    { x: 0.37, y: 0.2, label: "ST" },
    { x: 0.63, y: 0.2, label: "ST" },
  ],
  // 3-4-1-2: DF3 / MF4(측면 RM·LM 앞, 중앙 CM 뒤) / AM1 / ST2 (이미지 기준)
  "3-4-1-2": [
    { x: 0.5, y: 0.95, label: "GK" },
    { x: 0.28, y: 0.8, label: "LCB" },
    { x: 0.5, y: 0.8, label: "CB" },
    { x: 0.72, y: 0.8, label: "RCB" },
    { x: 0.12, y: 0.55, label: "RM" },
    { x: 0.37, y: 0.62, label: "CM" },
    { x: 0.63, y: 0.62, label: "CM" },
    { x: 0.88, y: 0.55, label: "LM" },
    { x: 0.5, y: 0.42, label: "AM" },
    { x: 0.37, y: 0.2, label: "ST" },
    { x: 0.63, y: 0.2, label: "ST" },
  ],
  // 3-4-3: DF3 / MF4(측면 LM·RM 앞, 중앙 LCM·RCM 뒤) / FW3(LW·ST·RW) (좌측 L)
  "3-4-3": [
    { x: 0.5, y: 0.95, label: "GK" },
    { x: 0.22, y: 0.8, label: "LCB" },
    { x: 0.5, y: 0.8, label: "CB" },
    { x: 0.78, y: 0.8, label: "RCB" },
    { x: 0.12, y: 0.52, label: "LM" },
    { x: 0.37, y: 0.58, label: "LCM" },
    { x: 0.63, y: 0.58, label: "RCM" },
    { x: 0.88, y: 0.52, label: "RM" },
    { x: 0.12, y: 0.22, label: "LW" },
    { x: 0.5, y: 0.22, label: "ST" },
    { x: 0.88, y: 0.22, label: "RW" },
  ],
  // 5-3-2: DF5(윙백 RWB·LWB 앞, 센터백 3 뒤) / MF3 / ST2 (좌측 R)
  "5-3-2": [
    { x: 0.5, y: 0.95, label: "GK" },
    { x: 0.1, y: 0.72, label: "RWB" },
    { x: 0.28, y: 0.8, label: "RCB" },
    { x: 0.5, y: 0.8, label: "CB" },
    { x: 0.72, y: 0.8, label: "LCB" },
    { x: 0.9, y: 0.72, label: "LWB" },
    { x: 0.3, y: 0.52, label: "RCM" },
    { x: 0.5, y: 0.52, label: "CM" },
    { x: 0.7, y: 0.52, label: "LCM" },
    { x: 0.37, y: 0.2, label: "ST" },
    { x: 0.63, y: 0.2, label: "ST" },
  ],
  // 5-4-1: DF5(윙백 앞, 센터백 3 뒤) / MF4(측면 LW·RW 앞, 중앙 LCM·RCM 뒤) / ST1 (좌측 L)
  "5-4-1": [
    { x: 0.5, y: 0.95, label: "GK" },
    { x: 0.12, y: 0.72, label: "LWB" },
    { x: 0.28, y: 0.8, label: "LCB" },
    { x: 0.5, y: 0.8, label: "CB" },
    { x: 0.72, y: 0.8, label: "RCB" },
    { x: 0.88, y: 0.72, label: "RWB" },
    { x: 0.12, y: 0.40, label: "LW" },
    { x: 0.37, y: 0.50, label: "LCM" },
    { x: 0.63, y: 0.50, label: "RCM" },
    { x: 0.88, y: 0.40, label: "RW" },
    { x: 0.5, y: 0.2, label: "ST" },
  ],
};
export const SHAPES = Object.keys(SLOT_LAYOUT);

/** DB(formations.positions)에 저장되는 한 칸. 웹과 같은 모양이다. */
export type FormationPosition = {
  player_id: string | null;
  x: number;
  y: number;
  role: string;
};

export type Formation = {
  id: string;
  match_id: string;
  shape: string;
  positions: FormationPosition[];
};
