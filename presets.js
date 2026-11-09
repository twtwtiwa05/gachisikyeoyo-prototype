'use strict';
/* 화면 바로가기 (스크린샷·리허설용).
 * index.html#preset=S3 → 그 장면에서 시작 (데모 바 있음, 시계 흐름)
 * index.html#shot=S3   → 폰 화면만, 시계 멈춤 (app/shots/ 캡처용) */

const JOIN_CHICKEN = [['open', 'r-chicken'], ['qty', 'fried:1'], ['join']];
const PAID_ALL = [...JOIN_CHICKEN, ['send'], ['wait', 15], ['view', 'host'], ['confirmAll']];
const UNPAID_EXPIRED = [...JOIN_CHICKEN, ['send'], ['wait', 10], ['view', 'host'], ['confirm', 'A'], ['confirm', 'C'], ['ff']];

const PRESETS = {
  S0: { scenario: 'normal', steps: [] },
  'S0-live': { scenario: 'normal', steps: [...JOIN_CHICKEN, ['wait', 20], ['home']] },
  mine: { scenario: 'unpaid', steps: [...JOIN_CHICKEN, ['send'], ['wait', 20], ['go', 'mine']] },
  S1: { scenario: 'normal', steps: [['view', 'host'], ['go', 'open'], ['formQty', 'yang:1']] },
  S2: { scenario: 'normal', steps: [['open', 'r-chicken'], ['qty', 'fried:1']] },
  'S2-joined': { scenario: 'edit', steps: [['open', 'r-chicken'], ['qty', 'fried:1'], ['join']] },
  'S2-edit': { scenario: 'edit', steps: [['open', 'r-chicken'], ['qty', 'fried:1'], ['join'], ['editStart'], ['qty', 'cola:1']] },
  S3: { scenario: 'normal', steps: [...JOIN_CHICKEN, ['wait', 40]] },
  S4: { scenario: 'unpaid', steps: [...JOIN_CHICKEN, ['send'], ['wait', 20], ['view', 'host'], ['confirm', 'C']] },
  'S4-recalc': { scenario: 'unpaid', steps: UNPAID_EXPIRED },
  'S3-recalc': { scenario: 'unpaid', steps: [...UNPAID_EXPIRED, ['view', 'participant']] },
  'S5-order': { scenario: 'normal', steps: [...PAID_ALL, ['startOrder']] },
  S5: { scenario: 'normal', steps: [...PAID_ALL, ['startOrder'], ['upload'], ['view', 'participant']] },
  'S5-rate': { scenario: 'normal', steps: [...PAID_ALL, ['startOrder'], ['upload'], ['view', 'participant'], ['receive']] },
  S6: { scenario: 'normal', steps: [['go', 'hot']] },
  X: { scenario: 'undermin', steps: [['open', 'r-pizza'], ['qty', 'pep:1'], ['join'], ['ff']] },
  // L7 리허설 4케이스 대표 장면 (deck 요청: 케이스별 1장)
  case1: { scenario: 'normal', steps: PAID_ALL },
  case2: { scenario: 'edit', steps: [['open', 'r-chicken'], ['qty', 'fried:1'], ['join'], ['editStart'], ['qty', 'cola:1']] },
  case3: { scenario: 'unpaid', steps: UNPAID_EXPIRED },
  case4: { scenario: 'undermin', steps: [['open', 'r-pizza'], ['qty', 'pep:1'], ['join'], ['ff']] },
};

function runPreset(name) {
  const preset = PRESETS[name];
  const start = freshState(preset.scenario, 'participant', false);
  const end = preset.steps.reduce((s, [act, arg]) => ACTIONS[act](s, arg), start);
  return { ...end, toast: null };
}
