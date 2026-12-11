'use strict';
/* 상태 전이 (모두 새 객체를 반환한다). 상태값 정본: PRODUCT.md '상태값'.
 * 모집: recruiting(모집중) → paying(마감·송금확인중) → ordered(주문완료) → received(수령완료) / cancelled(자동취소·환불 취소)
 * 참여자: host · joined(참여함, 송금 전) → sent(보냈어요) → confirmed(확인됨) / dropped(이탈) / cancelled(취소)
 * 수령: got(받은 시각) · late(수령 기한을 넘김) · notice(늦는다고 알림) */

const ROOM_LABEL = {
  recruiting: '모집중', paying: '송금확인중', ordered: '주문완료', received: '수령완료', cancelled: '자동취소',
};
const roomLabel = (room) => (room.status === 'cancelled' && room.closeReason === 'refund' ? '취소·환불' : ROOM_LABEL[room.status]);

/* 인증 상태. GUEST = 인증 전(앱 첫 화면), VERIFIED = 인증을 마친 상태(바로가기·스크린샷 기본값). */
const GUEST = { verified: false, step: 'welcome', via: null, email: '', code: '', dorm: 0, cardAt: 0, hostOk: false };
const VERIFIED = { ...GUEST, verified: true, step: 'done', via: 'mail' };

function freshState(scenario, view, showTags, user) {
  return {
    scenario, view, showTags: Boolean(showTags), paused: false, demoOpen: false,
    now: DEMO_START, screen: 'home', tab: 'home', category: '전체', roomId: null, draft: {}, editing: false,
    rooms: buildRooms(scenario), events: [], ratings: {}, ratingDraft: {}, toast: null, sheet: null,
    user: user || VERIFIED,
    autoHost: false, // 혼자 눌러 볼 때: 내가 맡지 않은 방장·다른 사람이 알아서 움직인다 (사용성 테스트용)
    form: { storeId: 'chicken', deadline: null, min: 2, max: 4, pickup: 0, items: {} },
  };
}

const meOf = (s) => ME_BY_VIEW[s.view];
const getRoom = (s, id) => s.rooms.find((r) => r.id === id) || null;
const focusId = (s) => `r-${SCENARIOS[s.scenario].focus}`;
const addLog = (room, when, text) => ({ ...room, log: [...room.log, { at: when, text }] });
const mapMember = (room, id, fn) => ({ ...room, members: room.members.map((m) => (m.id === id ? fn(m) : m)) });
const withToast = (s, text) => ({ ...s, toast: { text, until: Date.now() + 2800 } });
const setUser = (s, patch) => ({ ...s, user: { ...s.user, ...patch } });
/** 방장(돈을 받는 사람)은 학생증 + 계좌 예금주 확인까지 마쳐야 모집을 열 수 있다. 데모의 '나'는 참여자A. */
const canHost = (s) => (meOf(s) === 'A' ? s.user.hostOk : PROFILES[meOf(s)].hostOk);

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
  return addLog(mapMember(room, pid, (x) => ({ ...x, paid: due, status: 'sent', sentAt: when })), when, text);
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

/* ---------- 이탈 뒤 최소 인원 미달: 방장이 진행·취소를 정한다 (12/11 결정안) ---------- */
const isShort = (room) => room.status === 'paying' && room.payExpired && activeCount(room) < room.min;

function proceedShort(room, when) {
  return addLog({ ...room, min: activeCount(room) }, when, `방장: 남은 ${activeCount(room)}명으로 진행`);
}

function refundRoom(room, when) {
  const next = { ...room, status: 'cancelled', closedAt: when, closeReason: 'refund', refundDeadline: when + REFUND_WINDOW };
  return addLog(next, when, `인원 부족으로 취소 · 방장이 ${hhmm(when + REFUND_WINDOW)}까지 받은 돈을 돌려보내요`);
}

/* ---------- 주문·수령 ---------- */
const startOrder = (room, when) => addLog({ ...room, ordering: true }, when, '방장이 가게 앱에서 주문 시작');

function placeOrder(room, when) {
  const eta = when + ETA_MIN * MIN;
  const next = { ...room, status: 'ordered', orderedAt: when, eta, pickupDeadline: eta + PICKUP_WINDOW };
  return addLog(next, when, `주문 화면 올림 · 도착 예정 ${hhmm(eta)}(예시)`);
}

const isOrderLate = (room, now) => room.status === 'paying' && Boolean(room.orderDeadline) && now > room.orderDeadline;
const closePickup = (room, when) => addLog({ ...room, status: 'received', receivedAt: when }, when, '수령 완료');

function canReceive(room, pid) {
  const m = findMember(room, pid);
  return room.status === 'ordered' && Boolean(m) && isActive(m) && !m.got;
}

/** 한 사람이 받았어요. 모두 받으면 수령완료. */
function receiveMember(room, pid, when) {
  const m = findMember(room, pid);
  const text = `${PEOPLE[pid]} 받았어요${m.late ? ' (수령 지연)' : ''}`;
  const next = addLog(mapMember(room, pid, (x) => ({ ...x, got: when })), when, text);
  return activeMembers(next).every((x) => x.got) ? closePickup(next, when) : next;
}

/** 수령 기한이 지나면 아직 안 받은 사람을 '수령 지연'으로 기록한다. */
function expirePickup(room, when) {
  const lateIds = activeMembers(room).filter((m) => !m.got).map((m) => m.id);
  const members = room.members.map((m) => (lateIds.includes(m.id) ? { ...m, late: true } : m));
  const names = lateIds.map((id) => PEOPLE[id]).join(', ');
  return addLog({ ...room, pickupExpired: true, members }, when, `수령 기한 지남 · ${names} 수령 지연 기록`);
}

const lateWaiting = (room) => activeMembers(room).filter((m) => m.late && !m.got && m.status !== 'host');

/** 방장이 안 찾아간 몫을 보관 장소에 두고 마감한다. */
function storeAndClose(room, when) {
  const names = lateWaiting(room).map((m) => PEOPLE[m.id]).join(', ');
  const members = room.members.map((m) => (m.status === 'host' && !m.got ? { ...m, got: when } : m));
  const next = addLog({ ...room, members, stored: SHELF }, when, `${names} 몫을 ${SHELF}에 보관`);
  return closePickup(next, when);
}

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

/** 이 시나리오에서 끝까지 받으러 오지 않는 사람 (⑤ 수령 지연). */
const skipPickup = (s, roomId) => (roomId === focusId(s) && SCENARIOS[s.scenario].noPickup) || [];

function pickupEvents(s, room) {
  const skip = skipPickup(s, room.id);
  return activeMembers(room)
    .filter((m) => SIMULATED.includes(m.id) && !skip.includes(m.id))
    .map((m, i) => ({ at: room.eta + 20 + i * 15, type: 'receive', roomId: room.id, pid: m.id }));
}

/** 자동 진행 모드: 시나리오 밖의 모집에서도 예시 참여자가 마감 뒤 몇 초 안에 송금한다. */
function simSends(room) {
  return guestsActive(room).filter((m) => SIMULATED.includes(m.id))
    .map((m, i) => ({ at: room.closedAt + 6 + i * 5, type: 'send', roomId: room.id, pid: m.id }));
}

/** 자동 진행 모드: 내가 연 모집에 예시 참여자 두 명이 들어온다. */
function simJoins(room, now) {
  return ['H', 'I'].map((pid, i) => ({ at: now + 6 + i * 7, type: 'join', roomId: room.id, pid }));
}

/** 모집 하나를 바꾸고, 주문 기한과 데모 시나리오의 자동 이벤트를 예약한다. */
function commitRoom(s, roomId, fn) {
  const prev = getRoom(s, roomId);
  if (!prev) return s;
  const changed = fn(prev);
  const next = readyToOrder(changed) && !changed.orderDeadline
    ? { ...changed, orderDeadline: s.now + ORDER_WINDOW } : changed;
  let events = s.events;
  if (prev.status === 'recruiting' && next.status === 'paying') {
    if (roomId === focusId(s)) events = [...events, ...delayEvents(SCENARIOS[s.scenario].autoSend, next.closedAt, roomId)];
    else if (s.autoHost) events = [...events, ...simSends(next)];
  }
  if (!prev.payExpired && next.payExpired) {
    events = [...events, ...diffEvents(next, next.payDeadline)];
  }
  if (prev.status !== 'ordered' && next.status === 'ordered') {
    events = [...events, ...pickupEvents(s, next)];
  }
  return { ...s, events, rooms: s.rooms.map((r) => (r.id === roomId ? next : r)) };
}

/** 자동 진행 모드에서 '내가 맡지 않은 방장'이 할 일. 상태에서 매번 계산하므로 예약이 낡지 않는다. */
function autoHostItems(s) {
  if (!s.autoHost) return [];
  const items = [];
  s.rooms.filter((r) => r.hostId !== meOf(s)).forEach((r) => {
    if (r.status === 'paying') {
      r.members.filter((m) => m.status === 'sent')
        .forEach((m) => items.push({ at: m.sentAt + 4, kind: 'hostConfirm', roomId: r.id, pid: m.id }));
      if (isShort(r)) items.push({ at: r.payDeadline + 5, kind: 'hostShort', roomId: r.id });
      else if (readyToOrder(r)) items.push({ at: r.orderDeadline - ORDER_WINDOW + 6, kind: 'hostOrder', roomId: r.id });
    }
    if (r.status === 'ordered') {
      if (!findMember(r, r.hostId).got) items.push({ at: r.eta + 5, kind: 'hostGot', roomId: r.id });
      else if (r.pickupExpired && lateWaiting(r).length) items.push({ at: r.pickupDeadline + 5, kind: 'hostStore', roomId: r.id });
    }
  });
  return items;
}

function pendingItems(s) {
  const items = s.events.map((e, idx) => ({ at: e.at, kind: 'event', idx }));
  s.rooms.forEach((r) => {
    if (r.status === 'recruiting') items.push({ at: r.deadline, kind: 'deadline', roomId: r.id });
    if (r.status === 'paying' && !r.payExpired) items.push({ at: r.payDeadline, kind: 'pay', roomId: r.id });
    if (r.status === 'ordered' && !r.pickupExpired) items.push({ at: r.pickupDeadline, kind: 'pickup', roomId: r.id });
  });
  return [...items, ...autoHostItems(s)];
}

function applyEvent(s, ev) {
  if (ev.type === 'receive') {
    return commitRoom(s, ev.roomId, (r) => (canReceive(r, ev.pid) && ev.at >= r.eta ? receiveMember(r, ev.pid, ev.at) : r));
  }
  if (ev.type === 'join') {
    return commitRoom(s, ev.roomId, (r) => {
      const menu = STORES[r.storeId].menu;
      const pick = menu[ev.pid.charCodeAt(0) % Math.min(2, menu.length)].id; // 앞쪽의 주 메뉴 중에서 고른다
      return r.status === 'recruiting' && !findMember(r, ev.pid) ? joinRoom(r, ev.pid, { [pick]: 1 }, ev.at) : r;
    });
  }
  return commitRoom(s, ev.roomId, (r) => (canSend(r, ev.pid) ? sendMoney(r, ev.pid, ev.at) : r));
}

/** 자동 진행 모드의 방장 행동 (확인 · 인원 부족 결정 · 주문 · 수령 · 보관). */
function applyHost(s, it) {
  const act = {
    hostConfirm: (r) => (findMember(r, it.pid).status === 'sent' ? confirmMember(r, it.pid, s.now) : r),
    hostShort: (r) => (activeCount(r) >= 2 ? proceedShort(r, s.now) : refundRoom(r, s.now)),
    hostOrder: (r) => placeOrder(startOrder(r, s.now), s.now),
    hostGot: (r) => receiveMember(r, r.hostId, s.now),
    hostStore: (r) => storeAndClose(r, s.now),
  }[it.kind];
  return commitRoom(s, it.roomId, act);
}

function applyItem(s, it) {
  if (it.kind.startsWith('host')) return applyHost(s, it);
  if (it.kind === 'event') {
    const ev = s.events[it.idx];
    return applyEvent({ ...s, events: s.events.filter((_, i) => i !== it.idx) }, ev);
  }
  if (it.kind === 'deadline') {
    return commitRoom(s, it.roomId, (r) => (activeCount(r) >= r.min ? closeRoom(r, r.deadline, 'time') : cancelRoom(r, r.deadline)));
  }
  if (it.kind === 'pickup') return commitRoom(s, it.roomId, (r) => expirePickup(r, r.pickupDeadline));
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

/** ⏩가 볼 모집: 내가 참여 중인 모집이 있으면 그것만, 없으면 이 시나리오의 대표 모집. */
function watchedRooms(s) {
  const mine = s.rooms.filter((r) => {
    const m = findMember(r, meOf(s));
    return Boolean(m) && isActive(m) && r.status !== 'received' && r.status !== 'cancelled';
  });
  return mine.length ? mine : s.rooms.filter((r) => r.id === focusId(s));
}

/** ⏩ 버튼의 다음 목표 시각. */
function nextTarget(s) {
  const cands = [];
  watchedRooms(s).forEach((r) => {
    if (r.status === 'recruiting') cands.push({ at: r.deadline, label: `${hhmm(r.deadline)} 모집 마감` });
    if (r.status === 'paying' && !r.payExpired) cands.push({ at: r.payDeadline, label: `${hhmm(r.payDeadline)} 송금 마감` });
    if (r.status === 'ordered' && r.eta > s.now) cands.push({ at: r.eta, label: `${hhmm(r.eta)} 도착(예시)` });
    if (r.status === 'ordered' && !r.pickupExpired) cands.push({ at: r.pickupDeadline, label: `${hhmm(r.pickupDeadline)} 수령 기한` });
  });
  return cands.filter((c) => c.at > s.now).sort((a, b) => a.at - b.at)[0] || null;
}
