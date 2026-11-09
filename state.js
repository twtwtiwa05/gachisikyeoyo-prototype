'use strict';
/* 상태 전이 (모두 새 객체를 반환한다). 상태값 정본: PRODUCT.md '상태값'.
 * 모집: recruiting(모집중) → paying(마감·송금확인중) → ordered(주문완료) → received(수령완료) / cancelled(자동취소)
 * 참여자: host · joined(참여함, 송금 전) → sent(보냈어요) → confirmed(확인됨) / dropped(이탈) / cancelled(취소) */

const ROOM_LABEL = {
  recruiting: '모집중', paying: '송금확인중', ordered: '주문완료', received: '수령완료', cancelled: '자동취소',
};

function freshState(scenario, view, showTags) {
  return {
    scenario, view, showTags: Boolean(showTags), paused: false, demoOpen: false,
    now: DEMO_START, screen: 'home', tab: 'home', category: '전체', roomId: null, draft: {}, editing: false,
    rooms: buildRooms(scenario), events: [], ratings: {}, ratingDraft: {}, toast: null,
    form: { storeId: 'chicken', deadline: null, min: 2, max: 4, pickup: 0, items: {} },
  };
}

const meOf = (s) => ME_BY_VIEW[s.view];
const getRoom = (s, id) => s.rooms.find((r) => r.id === id) || null;
const focusId = (s) => `r-${SCENARIOS[s.scenario].focus}`;
const addLog = (room, when, text) => ({ ...room, log: [...room.log, { at: when, text }] });
const mapMember = (room, id, fn) => ({ ...room, members: room.members.map((m) => (m.id === id ? fn(m) : m)) });
const withToast = (s, text) => ({ ...s, toast: { text, until: Date.now() + 2800 } });

/* ---------- 모집 전이 ---------- */
function closeRoom(room, when, reason) {
  const why = reason === 'full'
    ? `최대 ${room.max}명이 모여 바로 마감 → ${hhmm(when + PAY_WINDOW)}까지 송금`
    : `마감 시각, ${activeCount(room)}명으로 마감 → ${hhmm(when + PAY_WINDOW)}까지 송금`;
  const next = { ...room, status: 'paying', closedAt: when, closeReason: reason, payDeadline: when + PAY_WINDOW };
  return addLog(next, when, why);
}

function cancelRoom(room, when) {
  const next = { ...room, status: 'cancelled', closedAt: when, closeReason: 'undermin' };
  return addLog(next, when, `최소 ${room.min}명이 안 돼 자동취소 (${activeCount(room)}명)`);
}

function joinRoom(room, pid, items, when) {
  const member = { id: pid, items, status: 'joined', paid: 0, at: when };
  const exists = findMember(room, pid);
  const members = exists ? room.members.map((m) => (m.id === pid ? member : m)) : [...room.members, member];
  const joined = addLog({ ...room, members }, when, `${PEOPLE[pid]} 참여 (송금 전)`);
  return activeCount(joined) >= joined.max ? closeRoom(joined, when, 'full') : joined;
}

function editItems(room, pid, items, when) {
  const before = memberDue(room, findMember(room, pid));
  const next = mapMember(room, pid, (m) => ({ ...m, items }));
  const after = memberDue(next, findMember(next, pid));
  return addLog(next, when, `${PEOPLE[pid]} 메뉴 수정 (${won(before)} → ${won(after)})`);
}

function leaveRoom(room, pid, when) {
  const next = mapMember(room, pid, (m) => ({ ...m, status: 'cancelled' }));
  return addLog(next, when, `${PEOPLE[pid]} 참여 취소 (마감 전)`);
}

/* ---------- 송금 전이 ---------- */
function canSend(room, pid) {
  const m = findMember(room, pid);
  if (!m || room.status !== 'paying') return false;
  return m.status === 'joined' || owedDiff(room, m) > 0;
}

function sendMoney(room, pid, when) {
  const m = findMember(room, pid);
  const due = memberDue(room, m);
  const text = m.paid > 0
    ? `${PEOPLE[pid]} 차액 ${won(due - m.paid)} 보냈어요`
    : `${PEOPLE[pid]} 보냈어요 (${won(due)})`;
  return addLog(mapMember(room, pid, (x) => ({ ...x, paid: due, status: 'sent' })), when, text);
}

function confirmMember(room, pid, when) {
  return addLog(mapMember(room, pid, (m) => ({ ...m, status: 'confirmed' })), when, `방장 확인: ${PEOPLE[pid]}`);
}

function expirePay(room, when) {
  const late = room.members.filter((m) => m.status === 'joined');
  const members = room.members.map((m) => (m.status === 'joined' ? { ...m, status: 'dropped' } : m));
  const next = { ...room, payExpired: true, members };
  if (late.length === 0) return addLog(next, when, '송금 마감 · 이탈 없음');
  const names = late.map((m) => PEOPLE[m.id]).join(', ');
  const text = `송금 마감 · ${names} 이탈 → ${activeCount(next)}명으로 재계산`;
  return addLog({ ...next, diffDeadline: when + DIFF_WINDOW }, when, text);
}

/* ---------- 주문·수령 ---------- */
const startOrder = (room, when) => addLog({ ...room, ordering: true }, when, '방장이 가게 앱에서 주문 시작');
function placeOrder(room, when) {
  const next = { ...room, status: 'ordered', orderedAt: when, eta: when + ETA_MIN * MIN };
  return addLog(next, when, `주문 화면 올림 · 도착 예정 ${hhmm(when + ETA_MIN * MIN)}(예시)`);
}
const receiveRoom = (room, when) => addLog({ ...room, status: 'received', receivedAt: when }, when, '수령 완료');

function createRoom(form, hostId, when) {
  const base = makeRoom(`r-new-${when}`, form.storeId, hostId, [], {
    min: form.min, max: form.max, deadline: form.deadline,
  });
  const host = { id: hostId, items: form.items, status: 'host', paid: 0, at: when };
  return {
    ...base, pickup: PICKUPS[form.pickup], members: [host],
    log: [{ at: when, text: `${PEOPLE[hostId]}가 모집을 열었어요` }],
  };
}

/* ---------- 상태 + 자동 이벤트 (데모 시뮬레이션) ---------- */
function delayEvents(delays, base, roomId) {
  return Object.keys(delays || {}).map((pid) => ({ at: base + delays[pid], type: 'send', roomId, pid }));
}

function diffEvents(room, base) {
  return guestsActive(room)
    .filter((m) => SIMULATED.includes(m.id) && owedDiff(room, m) > 0)
    .map((m, i) => ({ at: base + 8 + i * 4, type: 'send', roomId: room.id, pid: m.id }));
}

/** 모집 하나를 바꾸고, 데모 시나리오의 자동 송금 이벤트를 예약한다. */
function commitRoom(s, roomId, fn) {
  const prev = getRoom(s, roomId);
  if (!prev) return s;
  const next = fn(prev);
  let events = s.events;
  if (roomId === focusId(s) && prev.status === 'recruiting' && next.status === 'paying') {
    events = [...events, ...delayEvents(SCENARIOS[s.scenario].autoSend, next.closedAt, roomId)];
  }
  if (!prev.payExpired && next.payExpired) {
    events = [...events, ...diffEvents(next, next.payDeadline)];
  }
  return { ...s, events, rooms: s.rooms.map((r) => (r.id === roomId ? next : r)) };
}

function pendingItems(s) {
  const items = s.events.map((e, idx) => ({ at: e.at, kind: 'event', idx }));
  s.rooms.forEach((r) => {
    if (r.status === 'recruiting') items.push({ at: r.deadline, kind: 'deadline', roomId: r.id });
    if (r.status === 'paying' && !r.payExpired) items.push({ at: r.payDeadline, kind: 'pay', roomId: r.id });
  });
  return items;
}

function applyItem(s, it) {
  if (it.kind === 'event') {
    const ev = s.events[it.idx];
    const rest = { ...s, events: s.events.filter((_, i) => i !== it.idx) };
    return commitRoom(rest, ev.roomId, (r) => (canSend(r, ev.pid) ? sendMoney(r, ev.pid, ev.at) : r));
  }
  if (it.kind === 'deadline') {
    return commitRoom(s, it.roomId, (r) => (activeCount(r) >= r.min ? closeRoom(r, r.deadline, 'time') : cancelRoom(r, r.deadline)));
  }
  return commitRoom(s, it.roomId, (r) => expirePay(r, r.payDeadline));
}

/** 시간을 target까지 진행하며, 그 사이의 마감·이벤트를 시각 순서대로 처리한다. */
function advanceTo(s, target) {
  let cur = s;
  for (let guard = 0; guard < 200; guard += 1) {
    const due = pendingItems(cur).filter((it) => it.at <= target).sort((a, b) => a.at - b.at)[0];
    if (!due) break;
    cur = applyItem({ ...cur, now: Math.max(cur.now, due.at) }, due);
  }
  return { ...cur, now: Math.max(cur.now, target) };
}

const isMine = (s, room) => room.id === focusId(s) || Boolean(findMember(room, meOf(s)));

/** ⏩ 버튼의 다음 목표 시각. */
function nextTarget(s) {
  const cands = [];
  s.rooms.filter((r) => isMine(s, r)).forEach((r) => {
    if (r.status === 'recruiting') cands.push({ at: r.deadline, label: `${hhmm(r.deadline)} 모집 마감` });
    if (r.status === 'paying' && !r.payExpired) cands.push({ at: r.payDeadline, label: `${hhmm(r.payDeadline)} 송금 마감` });
    if (r.status === 'ordered' && r.eta > s.now) cands.push({ at: r.eta, label: `${hhmm(r.eta)} 도착(예시)` });
  });
  return cands.filter((c) => c.at > s.now).sort((a, b) => a.at - b.at)[0] || null;
}
