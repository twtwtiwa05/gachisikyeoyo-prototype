'use strict';
/* 앱 본체: 상태 하나 + render(), 화면 라우팅, 데모 바(L7 리허설 4케이스 + 수령 지연), 시계. */

let state = freshState('normal', 'participant', false, GUEST);
let frozen = false;   // 스크린샷 모드에서는 시계를 멈춘다
let lastKey = '';
let lastSheet = '';

const TABS = ['home', 'hot', 'mine', 'my'];
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const curRoom = (s) => getRoom(s, s.roomId);
const stepOf = (arg) => Number(String(arg).split(':')[1]);
const leaveRoomView = { roomId: null, editing: false, draft: {}, sheet: null };

/* ---------- 액션 (모두 새 상태를 반환) ---------- */
const ACTIONS = {
  home: (s) => ({ ...s, ...leaveRoomView, screen: 'home', tab: 'home' }),
  back: (s) => ({ ...s, ...leaveRoomView, screen: s.tab || 'home' }),
  go: (s, screen) => ({ ...s, ...leaveRoomView, screen, tab: TABS.includes(screen) ? screen : s.tab }),
  cat: (s, c) => ({ ...s, category: c }),
  open: (s, id) => ({ ...s, screen: 'room', roomId: id, editing: false, draft: {}, ratingDraft: {}, sheet: null }),
  view: (s, v) => ({ ...s, view: v, editing: false, draft: {}, sheet: null, screen: s.screen === 'open' ? 'home' : s.screen }),
  scenario: (s, id) => withToast({ ...freshState(id, 'participant', s.showTags, s.user), autoHost: s.autoHost },
    `${SCENARIOS[id].label} 시작 · ${hhmm(DEMO_START)}`),
  restart: (s) => withToast({ ...freshState(s.scenario, 'participant', s.showTags, s.user), autoHost: s.autoHost }, '처음부터 다시 시작'),
  autoHost: (s) => withToast({ ...s, autoHost: !s.autoHost },
    s.autoHost ? '자동 진행 끔 · 방장 일은 시점을 바꿔 직접 해요' : '자동 진행 켬 · 내가 맡지 않은 방장이 알아서 확인·주문해요'),
  tags: (s) => ({ ...s, showTags: !s.showTags }),
  pause: (s) => ({ ...s, paused: !s.paused }),
  demoToggle: (s) => ({ ...s, demoOpen: !s.demoOpen }),
  sheet: (s, arg) => ({ ...s, sheet: arg }),
  sheetClose: (s) => ({ ...s, sheet: null }),
  ask: (s) => withToast(s, '운영자 오픈채팅으로 연결해요 (데모)'),
  ff: (s) => {
    const t = nextTarget(s);
    return t ? withToast(advanceTo(s, t.at), `⏩ ${t.label}`) : s;
  },
  wait: (s, sec) => advanceTo(s, s.now + Number(sec)),

  /* 인증 (온보딩) */
  authGo: (s, step) => setUser(s, { step }),
  authBack: (s) => setUser(s, { step: AUTH_BACK[s.user.step] || 'welcome' }),
  authFill: (s, arg) => setUser(s, { [String(arg).split('=')[0]]: String(arg).split('=')[1] }),
  authSend: (s) => (validMailId(s.user.email)
    ? withToast(setUser(s, { step: 'code', code: '' }), '인증 메일을 보냈어요 (데모: 숫자 6자리 아무거나)')
    : withToast(s, '학교 메일 아이디를 확인해 주세요')),
  authVerify: (s) => (validCode(s.user.code)
    ? setUser(s, { step: 'dorm', via: 'mail' }) : withToast(s, '숫자 6자리를 입력해 주세요')),
  authCard: (s) => setUser(s, { step: 'review', via: 'card', cardAt: Date.now() }),
  authDorm: (s, i) => (DORMS[Number(i)].open ? setUser(s, { dorm: Number(i) }) : s),
  authDone: (s) => withToast({ ...setUser(s, { verified: true, step: 'done' }), screen: 'home', tab: 'home' },
    `인증 완료 · ${DORMS[s.user.dorm].name}`),
  authSkip: (s) => ({ ...setUser(s, { verified: true, step: 'done', via: s.user.via || 'mail' }), screen: 'home', tab: 'home' }),
  authReset: (s) => ({ ...s, ...leaveRoomView, user: GUEST, screen: 'home', tab: 'home' }),
  hostVerify: (s) => withToast(setUser(s, { hostOk: true }), '학생증·계좌 예금주 확인 완료 (데모)'),

  /* 참여·송금 */
  qty: (s, arg) => ({ ...s, draft: setQty(s.draft, String(arg).split(':')[0], stepOf(arg)) }),
  join: (s) => {
    const room = curRoom(s);
    if (!room || room.status !== 'recruiting' || !itemsTotal(room.storeId, s.draft)) return s;
    const next = commitRoom(s, s.roomId, (r) => joinRoom(r, meOf(s), s.draft, s.now));
    const r = curRoom(next);
    const msg = r.status === 'paying'
      ? `참여했어요 · ${r.max}명이 모여 바로 마감, ${hhmm(r.payDeadline)}까지 송금`
      : `참여했어요 (송금 전) · ${hhmm(r.deadline)} 마감`;
    return withToast({ ...next, draft: {} }, msg);
  },
  editStart: (s) => ({ ...s, editing: true, draft: { ...findMember(curRoom(s), meOf(s)).items } }),
  editCancel: (s) => ({ ...s, editing: false, draft: {} }),
  editSave: (s) => {
    if (curRoom(s).status !== 'recruiting' || !itemsTotal(curRoom(s).storeId, s.draft)) return s;
    const next = commitRoom(s, s.roomId, (r) => editItems(r, meOf(s), s.draft, s.now));
    return withToast({ ...next, editing: false, draft: {} }, '메뉴를 바꿨어요 · 내 결제액을 다시 계산했어요');
  },
  leave: (s) => withToast(commitRoom(s, s.roomId, (r) => leaveRoom(r, meOf(s), s.now)), '참여를 취소했어요 (마감 전)'),
  copy: (s) => withToast(s, '계좌번호를 복사했어요 (데모: 실제로 복사하지 않아요)'),
  copyCode: (s) => withToast(s, `'${HOT_CODE}' 코드를 복사했어요 (데모)`),
  send: (s) => {
    if (!canSend(curRoom(s), meOf(s))) return s;
    return withToast(commitRoom(s, s.roomId, (r) => sendMoney(r, meOf(s), s.now)), '보냈어요 기록 · 방장 확인을 기다려요');
  },

  /* 방장: 확인·인원 부족·주문 */
  confirm: (s, pid) => commitRoom(s, s.roomId, (r) => {
    const m = findMember(r, pid);
    return m && m.status === 'sent' ? confirmMember(r, pid, s.now) : r;
  }),
  confirmAll: (s) => commitRoom(s, s.roomId, (r) => r.members
    .filter((m) => m.status === 'sent').reduce((acc, m) => confirmMember(acc, m.id, s.now), r)),
  proceedShort: (s) => commitRoom(s, s.roomId, (r) => (isShort(r) && activeCount(r) >= 2 ? proceedShort(r, s.now) : r)),
  cancelRefund: (s) => withToast(commitRoom(s, s.roomId, (r) => (isShort(r) ? refundRoom(r, s.now) : r)), '취소했어요 · 받은 돈을 돌려보내 주세요'),
  startOrder: (s) => (readyToOrder(curRoom(s)) ? commitRoom(s, s.roomId, (r) => startOrder(r, s.now)) : s),
  upload: (s) => withToast(commitRoom(s, s.roomId, (r) => (r.ordering && r.status === 'paying' ? placeOrder(r, s.now) : r)),
    '주문 화면을 올렸어요 · 참여자도 볼 수 있어요'),

  /* 수령·평가 */
  receive: (s) => {
    const room = curRoom(s);
    const me = meOf(s);
    if (!room || s.now < room.eta || !canReceive(room, me)) return s;
    const next = commitRoom(s, s.roomId, (r) => receiveMember(r, me, s.now));
    // 데모에서 사용자가 번갈아 맡는 두 사람(참여자A·방장B) 중 다른 한 명도 곧 받는다
    const other = me === 'A' ? 'B' : 'A';
    const follow = canReceive(curRoom(next), other) && !skipPickup(s, s.roomId).includes(other)
      ? [{ at: s.now + 3, type: 'receive', roomId: s.roomId, pid: other }] : [];
    return withToast({ ...next, events: [...next.events, ...follow], ratingDraft: {} }, '받았어요 기록');
  },
  notice: (s) => withToast(commitRoom(s, s.roomId, (r) => (canReceive(r, meOf(s))
    ? addLog(mapMember(r, meOf(s), (m) => ({ ...m, notice: true })), s.now, `${PEOPLE[meOf(s)]}: 조금 늦어요 알림`) : r)),
  '방장에게 알렸어요 · 수령 기한은 그대로예요'),
  storeLate: (s) => ({ ...commitRoom(s, s.roomId, (r) => (r.status === 'ordered' && r.pickupExpired ? storeAndClose(r, s.now) : r)), ratingDraft: {} }),
  rate: (s, arg) => {
    const [pid, v] = String(arg).split(':');
    return { ...s, ratingDraft: { ...s.ratingDraft, [pid]: v } };
  },
  rateAllOk: (s) => ({
    ...s, ratingDraft: Object.fromEntries(rateTargets(curRoom(s), meOf(s)).map((m) => [m.id, 'ok'])),
  }),
  rateSubmit: (s) => {
    if (!rateTargets(curRoom(s), meOf(s)).every((m) => s.ratingDraft[m.id])) return withToast(s, '한 명씩 골라 주세요');
    return withToast({ ...s, ratings: { ...s.ratings, [`${s.roomId}:${meOf(s)}`]: s.ratingDraft }, ratingDraft: {} }, '평가를 기록했어요');
  },

  /* 모집 열기 */
  formStore: (s, id) => ({ ...s, form: { ...s.form, storeId: id, items: {} } }),
  formTime: (s, t) => ({ ...s, form: { ...s.form, deadline: Number(t) } }),
  formMin: (s, arg) => ({ ...s, form: { ...s.form, min: clamp(s.form.min + stepOf(arg), 2, s.form.max) } }),
  formMax: (s, arg) => ({ ...s, form: { ...s.form, max: clamp(s.form.max + stepOf(arg), Math.max(2, s.form.min), MAX_PEOPLE_LIMIT) } }),
  formPickup: (s, i) => ({ ...s, form: { ...s.form, pickup: Number(i) } }),
  formQty: (s, arg) => ({ ...s, form: { ...s.form, items: setQty(s.form.items, String(arg).split(':')[0], stepOf(arg)) } }),
  create: (s) => {
    if (!canHost(s)) return withToast(s, '방장 인증을 먼저 해 주세요');
    const deadline = s.form.deadline || deadlineOptions(s.now)[0];
    if (!itemsTotal(s.form.storeId, s.form.items) || deadline <= s.now) return withToast(s, '내 메뉴와 마감 시각을 확인해 주세요');
    const room = { ...createRoom({ ...s.form, deadline }, meOf(s), s.now), id: `r-new-${s.rooms.length}` };
    const events = s.autoHost ? [...s.events, ...simJoins(room, s.now)] : s.events;
    const next = { ...s, events, rooms: [room, ...s.rooms], screen: 'room', roomId: room.id, form: { ...s.form, items: {}, deadline: null } };
    return withToast(next, `모집을 열었어요 · ${hhmm(deadline)} 마감`);
  },
};

/* ---------- 라우팅 ---------- */
function routeRoom(s, room) {
  const me = meOf(s);
  const m = findMember(room, me);
  if (room.status === 'cancelled') return screenCancelled(s, room);
  if (room.hostId === me) {
    const orderPhase = room.ordering || (room.status !== 'paying' && room.status !== 'recruiting');
    return orderPhase ? screenOrder(s, room) : screenHost(s, room);
  }
  if (m && m.status === 'dropped') return screenPay(s, room);
  if ((room.status === 'ordered' || room.status === 'received') && m && isActive(m)) return screenOrder(s, room);
  if (room.status === 'paying' && m && isActive(m)) return screenPay(s, room);
  return screenJoin(s, room);
}

function screenHtml(s) {
  if (!s.user.verified) return screenAuth(s);
  if (s.screen === 'open') return screenOpen(s);
  if (s.screen === 'hot') return screenHot(s);
  if (s.screen === 'mine') return screenMine(s);
  if (s.screen === 'my') return screenMy(s);
  const room = s.screen === 'room' ? curRoom(s) : null;
  return room ? routeRoom(s, room) : screenHome(s);
}

function routeKey(s) {
  const room = curRoom(s);
  const m = room ? findMember(room, meOf(s)) : null;
  return [s.user.step, s.screen, s.roomId, s.view, s.editing, room && room.status, room && room.ordering, m && m.status].join('|');
}

/* ---------- 데모 바 ---------- */
function hintPickup(s, room, toB) {
  const me = findMember(room, meOf(s));
  if (s.now < room.eta) return `⏩ 버튼으로 도착 시각 ${hhmm(room.eta)}까지 넘기세요.`;
  if (room.pickupExpired) return `${toB}'보관하고 마감'을 누르세요. 수령 지연이 자동으로 기록돼요.`;
  if (me && !me.got) return `'받았어요'를 누르세요.${s.scenario === 'late' ? ' 참여자D는 끝까지 받으러 오지 않아요.' : ''}`;
  return s.scenario === 'late'
    ? `⏩ 버튼으로 수령 기한 ${hhmm(room.pickupDeadline)}까지 넘기세요.` : '다른 사람이 받는 중이에요. 몇 초 기다리면 평가로 넘어가요.';
}

function hintFor(s) {
  if (!s.user.verified) return '학교 메일 아이디와 숫자 6자리를 아무거나 넣어 보세요. 실제 메일은 보내지 않아요.';
  const room = getRoom(s, focusId(s));
  const a = findMember(room, 'A');
  const toA = s.view === 'host' ? '시점을 [참여자A]로 바꾼 뒤 ' : '';
  const toB = s.view === 'host' ? '' : '시점을 [방장B]로 바꾼 뒤 ';
  const target = storeOf(room).name;
  if (room.status === 'recruiting') {
    if (!a || !isActive(a)) {
      const here = s.view === 'participant' && s.screen === 'room' && s.roomId === room.id;
      return here
        ? '메뉴를 담아 보세요. 인원·1인 배달비가 바로 바뀌어요. 그다음 \'참여하기\'.'
        : `${toA}홈에서 ${withObj(target)} 눌러 메뉴를 담아 보세요. 인원·1인 배달비가 바로 바뀌어요.`;
    }
    if (s.scenario === 'edit' && !room.log.some((l) => l.text.includes('메뉴 수정'))) {
      return `${toA}'메뉴 수정'으로 메뉴를 바꿔 보세요. ${hhmm(room.deadline)} 마감 전이라 바꿀 수 있어요.`;
    }
    return `⏩ 버튼으로 ${hhmm(room.deadline)} 마감까지 시간을 넘기세요.`;
  }
  if (room.status === 'cancelled') return '자동취소 확인 끝. 송금 전이라 환불할 돈이 없어요. 다른 시나리오를 골라 보세요.';
  if (room.status === 'paying') {
    if (a && a.status === 'joined') {
      return `${toA}'보냈어요'를 누르세요. ${s.scenario === 'unpaid' ? '참여자D는 끝까지 보내지 않아요.' : '다른 참여자는 몇 초 뒤 자동으로 보내요.'}`;
    }
    if (a && owedDiff(room, a) > 0) return `${toA}차액을 보내세요. 참여자C는 몇 초 뒤 자동으로 보내요.`;
    if (s.autoHost && s.view === 'participant') {
      return room.payExpired || s.scenario !== 'unpaid'
        ? '자동 진행 중: 방장이 몇 초 뒤 확인하고 주문해요.' : '⏩ 버튼으로 송금 마감까지 넘기면 참여자D가 이탈해요.';
    }
    if (s.scenario === 'unpaid' && !room.payExpired) return `${toB}보낸 사람을 '확인'하고, ⏩로 송금 마감까지 넘겨 참여자D를 이탈시키세요.`;
    if (room.ordering) return `${toB}'주문 화면 올리기'를 누르세요.`;
    if (!readyToOrder(room)) return `${toB}보낸 사람을 '확인'하세요.`;
    return `${toB}'주문하기'를 누르세요.`;
  }
  if (room.status === 'ordered') return hintPickup(s, room, toB);
  return s.ratings[`${room.id}:${meOf(s)}`] ? '이 시나리오 끝. 다른 시나리오를 골라 보세요' : '평가를 남기면 이 시나리오가 끝나요.';
}

function renderDemo(s) {
  const t = nextTarget(s);
  const scn = SCENARIO_ORDER.map((id) => `<button class="scn ${s.scenario === id ? 'on' : ''}" data-act="scenario" data-arg="${id}"
    aria-pressed="${s.scenario === id}"><b>${SCENARIOS[id].label}</b><span>${SCENARIOS[id].desc}</span></button>`).join('');
  const seg = (v, label) => `<button class="${s.view === v ? 'on' : ''}" data-act="view" data-arg="${v}" aria-pressed="${s.view === v}">${label}</button>`;
  const head = `<div class="demo-head"><b>같이시켜요</b><span>클릭 프로토타입 · 데모 (실제 앱 아님)</span>
      <button class="demo-close" data-act="demoToggle" aria-label="데모 바 닫기">${icon('x', 20)}</button></div>`;
  if (!s.user.verified) {
    return `${head}<p class="demo-hint"><b>다음</b>${hintFor(s)}</p>
      <div class="demo-row"><button data-act="authSkip">인증 건너뛰고 홈으로</button></div>`;
  }
  return `${head}
    <div class="demo-sec"><h3>시점 전환</h3><div class="seg">${seg('participant', '참여자A')}${seg('host', '방장B')}</div>
      <div class="demo-row auto-row"><button class="${s.autoHost ? 'on' : ''}" data-act="autoHost" aria-pressed="${s.autoHost}">자동 진행 ${s.autoHost ? 'ON' : 'OFF'}</button></div>
      <p class="demo-tip">${s.autoHost ? '내가 맡지 않은 방장·다른 사람이 알아서 움직여요 (혼자 눌러 볼 때).' : '방장 일은 시점을 바꿔 직접 해요 (발표 시연용).'}</p></div>
    <div class="demo-sec"><h3>리허설 4케이스 <em>L7 p37–38</em> + 수령 지연</h3><div class="scns">${scn}</div></div>
    <div class="demo-sec"><h3>시간 <b class="num" data-clock>${hhmm(s.now)}</b></h3>
      <div class="demo-row">
        <button class="ff" data-act="ff" ${t ? '' : 'disabled'}>${icon('ff', 16)}${t ? `${t.label}로` : '넘길 시각 없음'}</button>
        <button data-act="pause">${s.paused ? `${icon('play', 16)}재생` : `${icon('pause', 16)}멈춤`}</button>
      </div>
      <p class="demo-tip">${s.paused ? '시계 멈춤 · 마감·송금 기한도 멈춰 있어요.' : '시계가 실제로 흘러요. 말로 설명할 때는 ⏸ 멈춤 (5분이 지나면 송금 안 한 사람은 이탈)'}</p></div>
    <p class="demo-hint"><b>다음</b>${hintFor(s)}</p>
    <div class="demo-row">
      <button data-act="restart">${icon('reset', 16)}처음부터</button>
      <button class="${s.showTags ? 'on' : ''}" data-act="tags" aria-pressed="${s.showTags}">강의 태그 ${s.showTags ? 'ON' : 'OFF'}</button>
    </div>
    <div class="demo-row"><button data-act="authReset">${icon('shield', 16)}인증 화면부터 보기</button></div>`;
}

/* ---------- 하단 독: 모집 열기 버튼 + 진행 중 바 + 탭 (배달앱의 '주문 진행 중' 바와 하단 탭 관행) ---------- */
function renderDock(s) {
  if (!s.user.verified || !TABS.includes(s.screen)) return '';
  const order = ['paying', 'ordered', 'recruiting'];
  const live = s.rooms.filter((r) => isLive(s, r)).sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status))[0];
  let bar = '';
  if (live) {
    const [tone, label, detail] = myStatus(s, live);
    const timer = live.status === 'paying' && !live.payExpired
      ? `<b class="num" data-countdown="${live.payDeadline}">${mmss(live.payDeadline - s.now)}</b>` : '';
    bar = `<button class="live-bar s-${tone}" data-act="open" data-arg="${live.id}">
      <i class="sdot"></i><span><b>${label}</b> ${storeOf(live).name} · ${detail}</span>${timer}${icon('next')}</button>`;
  }
  const fab = s.screen === 'home' ? `<button class="fab" data-act="go" data-arg="open">${icon('plus', 18)}모집 열기</button>` : '';
  const tab = (id, ic, label) => `<button class="tab ${s.screen === id ? 'on' : ''}" data-act="go" data-arg="${id}"
    aria-current="${s.screen === id ? 'page' : 'false'}">${icon(ic, 22)}<span>${label}</span></button>`;
  return `${fab}${bar}<div class="tabs">${tab('home', 'home', '홈')}${tab('hot', 'flame', 'HOT')}${tab('mine', 'receipt', '내 모집')}${tab('my', 'user', '마이')}</div>`;
}

/* ---------- 그리기 ---------- */
function renderToast() {
  const el = document.getElementById('toast');
  const t = state.toast && state.toast.until > Date.now() ? state.toast : null;
  el.textContent = t ? t.text : '';
  el.classList.toggle('on', Boolean(t));
}

function updateLive() {
  const now = state.now;
  document.querySelectorAll('[data-clock]').forEach((el) => { el.textContent = hhmm(now); });
  document.querySelectorAll('[data-left]').forEach((el) => { el.textContent = leftText(Number(el.dataset.left) - now); });
  document.querySelectorAll('[data-countdown]').forEach((el) => { el.textContent = mmss(Number(el.dataset.countdown) - now); });
  document.querySelectorAll('[data-progress]').forEach((el) => {
    const ratio = (Number(el.dataset.progress) - now) / Number(el.dataset.total);
    el.style.transform = `scaleX(${clamp(ratio, 0, 1)})`;
  });
}

/** 입력 칸 값에 따라 버튼을 켜고 끈다 (다시 그리면 입력 포커스가 사라지므로 disabled만 바꾼다). */
function syncNeeds() {
  document.querySelectorAll('[data-need]').forEach((el) => { el.disabled = !AUTH_VALID[el.dataset.need](state.user); });
}

function render() {
  const screenEl = document.getElementById('screen');
  const key = routeKey(state);
  const moved = key !== lastKey;
  const keep = moved ? 0 : screenEl.scrollTop;
  screenEl.innerHTML = screenHtml(state);
  screenEl.scrollTop = keep;
  lastKey = key;
  const sheetHtml = renderSheet(state);
  if (sheetHtml !== lastSheet) {
    document.getElementById('overlay').innerHTML = sheetHtml;
    lastSheet = sheetHtml;
  }
  document.getElementById('demo').innerHTML = renderDemo(state);
  document.getElementById('dock').innerHTML = renderDock(state);
  // 폰에서는 데모 바가 접혀 있으므로, 기다릴 시각이 있으면 상태 바에 ⏩ 버튼을 보여 준다
  const target = state.user.verified ? nextTarget(state) : null;
  document.getElementById('ffpill').innerHTML = target
    ? `<button class="ff-pill" data-act="ff" aria-label="${target.label}로 시간 넘기기">${icon('ff', 12)}<span class="num">${hhmm(target.at)}</span></button>` : '';
  document.body.classList.toggle('tags-on', state.showTags);
  document.body.classList.toggle('demo-open', state.demoOpen);
  renderToast();
  updateLive();
  const focusEl = moved && !frozen ? screenEl.querySelector('[data-autofocus]') : null;
  if (focusEl) focusEl.focus();
}

function dispatch(act, arg) {
  const fn = ACTIONS[act];
  if (!fn) {
    console.error(`[같이시켜요] 알 수 없는 동작: ${act}`);
    return;
  }
  try {
    state = fn(state, arg);
  } catch (err) {
    console.error(`[같이시켜요] '${act}' 처리 중 오류`, err);
    state = withToast(state, '데모 오류가 났어요 · 데모 바의 ↺ 처음부터를 눌러 주세요');
  }
  render();
}

/** 시각이 바뀌어 문구가 달라지는 순간(도착·주문 기한)을 넘었는지. */
function crossed(prevNow, now) {
  const hit = (t) => Boolean(t) && t > prevNow && t <= now;
  return state.rooms.some((r) => (r.status === 'ordered' && hit(r.eta)) || (r.status === 'paying' && hit(r.orderDeadline)));
}

function tick() {
  if (frozen) return;
  const prev = state;
  if (state.user.step === 'review' && Date.now() - state.user.cardAt > 2600) {
    state = withToast(setUser(state, { step: 'dorm' }), '학생증 확인이 끝났어요 (데모)');
    render();
    return;
  }
  if (!state.paused && state.user.verified) state = advanceTo(state, state.now + 1);
  if (state.rooms !== prev.rooms || state.events !== prev.events || crossed(prev.now, state.now)) render();
  else updateLive();
  if (prev.toast && prev.toast.until <= Date.now()) {
    state = { ...state, toast: null };
    renderToast();
  }
}

function onInput(e) {
  const field = e.target.dataset ? e.target.dataset.field : '';
  if (!field) return;
  const value = field === 'code' ? e.target.value.replace(/\D/g, '').slice(0, 6) : e.target.value.trim();
  if (e.target.value !== value) e.target.value = value;
  state = setUser(state, { [field]: value });
  syncNeeds();
}

function boot() {
  const params = new URLSearchParams(decodeURIComponent(location.hash.slice(1)));
  const shot = params.get('shot');
  const preset = shot || params.get('preset');
  if (preset && PRESETS[preset]) state = runPreset(preset);
  if (shot) {
    frozen = true;
    document.body.classList.add('shot');
  }
  if (params.get('tags') === '1') state = { ...state, showTags: true };
  if (params.get('paused') === '1') state = { ...state, paused: true };
  if (params.get('auth') === '0') state = ACTIONS.authSkip(state);
  // 폰으로 혼자 눌러 볼 때는 자동 진행을 기본으로 켠다 (#auto=1·0으로 바꿀 수 있다)
  const small = Boolean(window.matchMedia) && window.matchMedia('(max-width: 560px)').matches;
  state = { ...state, autoHost: params.has('auto') ? params.get('auto') === '1' : (small && !preset) };
  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-act]');
    if (el && !el.disabled) dispatch(el.dataset.act, el.dataset.arg);
  });
  document.addEventListener('input', onInput);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.dataset && e.target.dataset.enter) dispatch(e.target.dataset.enter);
  });
  render();
  setInterval(tick, 1000);
  runSelfChecks();
}

/* ---------- 계산 확인 (PRODUCT 계산 규칙, CLAUDE.md 예외: console.assert) ---------- */
function runSelfChecks() {
  console.assert(calcShare(4000, 3) === 1333, 'calcShare(4000, 3) === 1333');
  console.assert(calcShare(4000, 4) === 1000, 'calcShare(4000, 4) === 1000');
  console.assert(calcRemainder(4000, 3) === 1, '버림으로 남는 금액 1원');
  const recalc = getRoom(runPreset('S4-recalc'), 'r-chicken');
  console.assert(activeCount(recalc) === 3 && roomShare(recalc) === 1333, '이탈 후 3명 1,333원으로 재계산');
  console.assert(owedDiff(recalc, findMember(recalc, 'A')) === 333, '이탈 후 참여자A 차액 333원');
  console.assert(getRoom(runPreset('X'), 'r-pizza').status === 'cancelled', '최소 인원 미달 → 자동취소');
  const paid = getRoom(runPreset('case1'), 'r-chicken');
  console.assert(paid.orderDeadline === paid.closedAt + 15 + ORDER_WINDOW, '모두 확인된 시각 + 10분 = 주문 기한');
  const late = getRoom(runPreset('S5-late'), 'r-chicken');
  console.assert(late.status === 'ordered' && findMember(late, 'D').late && !findMember(late, 'D').got, '수령 기한 뒤 참여자D 수령 지연');
  console.assert(getRoom(runPreset('S5-rate'), 'r-chicken').status === 'received', '모두 받으면 수령완료');
}

window.addEventListener('DOMContentLoaded', boot);
