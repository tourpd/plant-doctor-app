// app/v2/lib/mafraHealth.ts  (서버에서만 쓴다)
// 농식품 빅데이터 클라우드(ax.mafra.go.kr)는 PSIS(농약안전정보시스템)에 없는 이름을 찾을 때 쓰는 보조 자료다.
// 이 서버가 멈추거나 느리면 8초를 기다린 끝에 502로 끝나던 것을, 한 번 실패한 뒤 잠시 건너뛰게 한다.
// 그래야 제품 검색이 장애 화면이 아니라 "자료에 없는 이름"으로 돌아가 화면이 '뒷면을 찍어 주세요'를 안내한다.
const DOWN_MS = 2 * 60 * 1000; // 2분: 이 동안은 보조 자료를 부르지 않는다
let downUntil = 0;

/** 지금은 보조 자료를 건너뛰는 중인가 */
export const isMafraDown = (): boolean => Date.now() < downUntil;

/** 보조 자료가 응답하지 않았다: 잠시 건너뛴다 */
export function markMafraDown(): void {
  downUntil = Date.now() + DOWN_MS;
}

/** 보조 자료가 답했다: 다시 부른다 */
export function markMafraUp(): void {
  downUntil = 0;
}

/** 시험용: 상태를 처음으로 되돌린다 */
export function resetMafraHealth(): void {
  downUntil = 0;
}
