'use strict';
/* 화면 바로가기 (스크린샷·리허설용).
 * index.html#preset=S3 → 그 장면에서 시작 (데모 바 있음, 시계 흐름)
 * index.html#shot=S3   → 폰 화면만, 시계 멈춤 (app/shots/ 캡처용)
 * index.html#auth=0    → 인증 화면을 건너뛰고 홈에서 시작
 * guest: true 인 바로가기는 인증 전 상태에서 시작한다. */

const JOIN_CHICKEN = [['open', 'r-chicken'], ['qty', 'fried:1'], ['join']];
const PAID_ALL = [...JOIN_CHICKEN, ['send'], ['wait', 15], ['view', 'host'], ['confirmAll']];
const UNPAID_EXPIRED = [...JOIN_CHICKEN, ['send'], ['wait', 10], ['view', 'host'], ['confirm', 'A'], ['confirm', 'C'], ['ff']];
const ORDERED = [...PAID_ALL, ['startOrder'], ['upload']];
// 방장B가 받고(참여자A·C는 곧 따라 받음) 수령 기한까지 넘긴 장면: 참여자D만 남는다
const LATE_PICKUP = [...ORDERED, ['ff'], ['receive'], ['wait', 60], ['ff']];
const AUTH_MAIL = [['authGo', 'mail'], ['authFill', 'email=gachon2026']];

const PRESETS = {
  S0: { scenario: 'normal', steps: [] },
  'S0-live': { scenario: 'normal', steps: [...JOIN_CHICKEN, ['wait', 20], ['home']] },
  mine: { scenario: 'unpaid', steps: [...JOIN_CHICKEN, ['send'], ['wait', 20], ['go', 'mine']] },
  S1: { scenario: 'normal', steps: [['view', 'host'], ['go', 'open'], ['formQty', 'yang:1']] },
  'S1-gate': { scenario: 'normal', steps: [['go', 'open']] },
  S2: { scenario: 'normal', steps: [['open', 'r-chicken'], ['qty', 'fried:1']] },
  'S2-joined': { scenario: 'edit', steps: [['open', 'r-chicken'], ['qty', 'fried:1'], ['join']] },
  'S2-edit': { scenario: 'edit', steps: [['open', 'r-chicken'], ['qty', 'fried:1'], ['join'], ['editStart'], ['qty', 'cola:1']] },
  'S2-host': { scenario: 'normal', steps: [['open', 'r-chicken'], ['sheet', 'host:B']] },
  S3: { scenario: 'normal', steps: [...JOIN_CHICKEN, ['wait', 40]] },
  S4: { scenario: 'unpaid', steps: [...JOIN_CHICKEN, ['send'], ['wait', 20], ['view', 'host'], ['confirm', 'C']] },
  'S4-recalc': { scenario: 'unpaid', steps: UNPAID_EXPIRED },
  'S3-recalc': { scenario: 'unpaid', steps: [...UNPAID_EXPIRED, ['view', 'participant']] },
  'S3-ready': { scenario: 'normal', steps: [...PAID_ALL, ['view', 'participant']] },
  'S5-order': { scenario: 'normal', steps: [...PAID_ALL, ['startOrder']] },
  S5: { scenario: 'normal', steps: [...ORDERED, ['view', 'participant']] },
  'S5-arrived': { scenario: 'normal', steps: [...ORDERED, ['view', 'participant'], ['ff']] },
  'S5-rate': { scenario: 'normal', steps: [...ORDERED, ['view', 'participant'], ['ff'], ['receive'], ['wait', 60]] },
  'S5-late': { scenario: 'late', steps: LATE_PICKUP },
  'S5-late-rate': { scenario: 'late', steps: [...LATE_PICKUP, ['storeLate'], ['view', 'participant']] },
  S6: { scenario: 'normal', steps: [['go', 'hot']] },
  X: { scenario: 'undermin', steps: [['open', 'r-pizza'], ['qty', 'pep:1'], ['join'], ['ff']] },
  my: { scenario: 'normal', steps: [['go', 'my']] },
  rules: { scenario: 'normal', steps: [['go', 'my'], ['sheet', 'rules']] },
  // 가천대 학생 인증 (온보딩)
  auth: { scenario: 'normal', guest: true, steps: [] },
  'auth-method': { scenario: 'normal', guest: true, steps: [['authGo', 'method']] },
  'auth-mail': { scenario: 'normal', guest: true, steps: AUTH_MAIL },
  'auth-code': { scenario: 'normal', guest: true, steps: [...AUTH_MAIL, ['authSend'], ['authFill', 'code=482915']] },
  'auth-card': { scenario: 'normal', guest: true, steps: [['authGo', 'card']] },
  'auth-dorm': { scenario: 'normal', guest: true, steps: [...AUTH_MAIL, ['authSend'], ['authFill', 'code=482915'], ['authVerify']] },
  // L7 리허설 4케이스 대표 장면 (deck 요청: 케이스별 1장) + 수령 지연
  case1: { scenario: 'normal', steps: PAID_ALL },
  case2: { scenario: 'edit', steps: [['open', 'r-chicken'], ['qty', 'fried:1'], ['join'], ['editStart'], ['qty', 'cola:1']] },
  case3: { scenario: 'unpaid', steps: UNPAID_EXPIRED },
  case4: { scenario: 'undermin', steps: [['open', 'r-pizza'], ['qty', 'pep:1'], ['join'], ['ff']] },
  case5: { scenario: 'late', steps: LATE_PICKUP },
};

function runPreset(name) {
  const preset = PRESETS[name];
  const start = freshState(preset.scenario, 'participant', false, preset.guest ? GUEST : VERIFIED);
  const end = preset.steps.reduce((s, [act, arg]) => ACTIONS[act](s, arg), start);
  return { ...end, toast: null };
}
