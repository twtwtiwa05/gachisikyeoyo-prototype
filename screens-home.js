'use strict';
/* S0 홈 · 내 모집 탭 · S1 모집 열기 · S6 HOT 구간 */

const CATEGORIES = ['전체', ...Object.values(STORES).map((st) => st.kind)];

/** 내 모집 한 줄 상태 + 색. 진행 중 바·카드에서 같이 쓴다. */
function myStatus(s, room) {
  const m = findMember(room, meOf(s));
  if (room.status === 'cancelled') {
    return room.closeReason === 'refund'
      ? ['hot', '취소·환불', `${hhmm(room.refundDeadline)}까지 받은 돈을 돌려보내요`]
      : ['hot', '자동취소', `${hhmm(room.closedAt)} 최소 ${room.min}명 미달`];
  }
  if (m && m.status === 'dropped') return ['hot', '이탈', `${hhmm(room.payDeadline)}까지 송금하지 않음`];
  if (m && m.status === 'cancelled') return ['muted', '취소함', '마감 전 본인 취소'];
  if (room.status === 'received') return ['ok', '수령완료', s.ratings[`${room.id}:${meOf(s)}`] ? '평가까지 끝났어요' : '평가를 남겨 주세요'];
  if (room.status === 'ordered') {
    if (s.now < room.eta) return ['ok', '주문완료', `도착 예정 ${hhmm(room.eta)}(예시)`];
    if (m && m.late && !m.got) return ['hot', '수령 지연', `${hhmm(room.pickupDeadline)}까지 받지 않았어요`];
    return m && m.got ? ['ok', '받았어요', '모두 받으면 평가를 남겨요'] : ['wait', '도착', `${hhmm(room.pickupDeadline)}까지 받아주세요`];
  }
  if (isOrderLate(room, s.now)) return ['hot', '주문 지연', `${hhmm(room.orderDeadline)}까지 주문 화면이 없어요`];
  if (m && m.status === 'host') {
    if (room.status === 'recruiting') return ['brand', '모집중', `${hhmm(room.deadline)} 마감 · ${activeCount(room)}/${room.max}명`];
    if (isShort(room)) return ['hot', '인원 부족', '진행할지 취소할지 정해 주세요'];
    return readyToOrder(room)
      ? ['ok', '모두 확인됨', `${hhmm(room.orderDeadline)}까지 주문해 주세요`]
      : ['wait', '송금 확인중', `${hhmm(room.payDeadline)}까지 확인해 주세요`];
  }
  if (!m) return ['muted', ROOM_LABEL[room.status], ''];
  if (room.status === 'recruiting') return ['brand', '참여함(송금 전)', `${hhmm(room.deadline)} 마감 후 5분 안에 송금`];
  if (owedDiff(room, m) > 0) return ['wait', '차액 송금 대기', `${hhmm(room.diffDeadline)}까지 ${won(owedDiff(room, m))}`];
  if (m.status === 'joined') return ['wait', '송금 대기', `${hhmm(room.payDeadline)}까지 방장 계좌로`];
  if (m.status === 'sent') return ['wait', '보냈어요', '방장 확인을 기다려요'];
  return ['ok', '확인됨', room.orderDeadline ? `방장이 ${hhmm(room.orderDeadline)}까지 주문 화면을 올려요` : '모두 확인되면 방장이 주문해요'];
}

const isLive = (s, r) => {
  const m = findMember(r, meOf(s));
  return Boolean(m) && isActive(m) && ['recruiting', 'paying', 'ordered'].includes(r.status);
};

function thumb(store) {
  return `<span class="thumb t-${store.art}" aria-hidden="true">${foodArt(store.art, 40)}</span>`;
}

function roomCard(s, room) {
  const store = storeOf(room);
  const count = activeCount(room);
  const joinCount = Math.min(count + 1, room.max);
  const host = PROFILES[room.hostId];
  return `<button class="room-card" data-act="open" data-arg="${room.id}">
    ${thumb(store)}
    <span class="rc-body">
      <span class="rc-top"><b class="rc-name">${store.name}</b>${isHotRoom(room) ? hotTag() : ''}</span>
      <span class="rc-meta">${icon('clock', 14)}<b class="num">${hhmm(room.deadline)}</b> 마감 · <span data-left="${room.deadline}">${leftText(room.deadline - s.now)}</span></span>
      ${seatLine(room)}
      <span class="rc-price">1인 배달비 <b class="num">${won(calcShare(store.fee, count))}</b>
        <span class="muted">참여하면 <b class="num">${won(calcShare(store.fee, joinCount))}</b></span></span>
      <span class="rc-host">${vmark()}${PEOPLE[room.hostId]} · 방장 <span class="num">${host.hosted}회</span> · 최소주문 <span class="num">${won(store.minOrder)}</span></span>
    </span>
  </button>`;
}

function mineCard(s, room) {
  const [tone, label, detail] = myStatus(s, room);
  return `<button class="mine-card" data-act="open" data-arg="${room.id}">
    <span class="mc-top">${thumb(storeOf(room))}<span><b>${storeOf(room).name}</b>
      <span class="mc-status s-${tone}"><i class="sdot"></i>${label}<span class="muted">${detail}</span></span></span>${icon('next')}</span>
    ${tracker(room)}
  </button>`;
}

function screenHome(s) {
  const open = s.rooms
    .filter((r) => r.status === 'recruiting' && !findMember(r, meOf(s)))
    .filter((r) => s.category === '전체' || storeOf(r).kind === s.category)
    .sort((a, b) => a.deadline - b.deadline);
  const cats = CATEGORIES.map((c) => `<button class="cat ${s.category === c ? 'on' : ''}" data-act="cat" data-arg="${c}"
    aria-pressed="${s.category === c}">${c}</button>`).join('');
  const list = open.length ? open.map((r) => roomCard(s, r)).join('')
    : `<p class="empty">지금 ${s.category === '전체' ? '' : `${s.category} `}모집이 없어요. 직접 모집을 열어 보세요</p>`;
  return `<div class="home">
    <header class="home-top">
      <div class="place-row"><p class="place">${icon('pin', 16)}${DORMS[s.user.dorm].name}${vbadge()}${lt('S0')}</p>
        <button class="icon-btn" data-act="sheet" data-arg="noti" aria-label="알림">${icon('bell', 22)}</button></div>
      <h1 class="home-title">같이 시킬 사람 모집 <b class="num">${open.length}</b>곳</h1>${lt('L7 p7 · 처음 제공 범위')}
    </header>
    <div class="cats" role="group" aria-label="음식 종류">${cats}</div>
    <button class="hot-banner" data-act="go" data-arg="hot">
      <span class="tag-hot">${icon('flame', 12)}HOT</span>
      <span>22:00 이후 OO족발(예시) 묶음 주문 시 막국수 서비스(예시)</span>${icon('next')}
    </button>
    ${lt('L4 · Too Good To Go식: 가게의 한가한 시간 × 기숙사 수요')}
    <section class="list"><h2>마감 임박순</h2>${list}</section>
  </div>`;
}

function screenMine(s) {
  const mine = s.rooms.filter((r) => findMember(r, meOf(s)));
  const body = mine.length ? mine.map((r) => mineCard(s, r)).join('')
    : '<p class="empty">아직 참여한 모집이 없어요. 홈에서 모집을 골라 메뉴를 담아 보세요</p>';
  return `${appbar('내 모집', 'S0 · 내 모집', { noBack: true })}
    <div class="pad">${body}${lt('L8 p7 · 단계별 기록: 모집 → 송금 확인 → 주문 → 수령')}</div>`;
}

/* ---------- S1 모집 열기 ---------- */
function deadlineOptions(now) {
  const first = Math.ceil((now + 10 * MIN) / (30 * MIN)) * 30 * MIN;
  return [0, 1, 2, 3].map((i) => first + i * 30 * MIN);
}

function optionChips(act, options, current) {
  return `<div class="opts">${options.map(([value, label]) => `
    <button class="opt ${String(value) === String(current) ? 'on' : ''}" data-act="${act}" data-arg="${value}"
      aria-pressed="${String(value) === String(current)}">${label}</button>`).join('')}</div>`;
}

function screenOpen(s) {
  const f = s.form;
  const deadline = f.deadline || deadlineOptions(s.now)[0];
  const store = STORES[f.storeId];
  const myTotal = itemsTotal(f.storeId, f.items);
  const itemCount = Object.values(f.items).reduce((a, b) => a + b, 0);
  const hotNote = store.hot && deadline >= store.hot.from
    ? `<p class="note hot">HOT 구간(${store.hot.label}) · ${store.hot.perk}</p>` : '';
  const storeOpts = Object.keys(STORES).map((id) => [id, `${STORES[id].name}<small>배달비 ${won(STORES[id].fee)}</small>`]);
  const timeOpts = deadlineOptions(s.now).map((t) => [t, hhmm(t)]);
  const hostOk = canHost(s);
  const openLabel = myTotal ? `${hhmm(deadline)} 마감으로 열기` : '내 메뉴를 담아 주세요';
  const action = btn('create', hostOk ? openLabel : '방장 인증 필요', { disabled: !myTotal || !hostOk });
  // 돈을 받는 방장은 학생증 + 계좌 예금주를 한 번 더 확인한다 (참여자는 학교 메일 인증만)
  const hostBlock = hostOk
    ? `<section class="block account"><h2>받을 계좌 ${vbadge()}</h2>
        <div class="acc-row"><span class="num">${ACCOUNT}</span><span class="muted">예금주 ${PROFILES[meOf(s)].holder}</span></div>
        <p class="note">학생증 이름과 예금주가 같은 계좌로만 받을 수 있어요. 참여자에게는 송금할 때만 보여요</p></section>`
    : `<section class="block gate"><h2>${icon('shield', 16)}방장 인증이 필요해요</h2>
        <p class="note">돈을 받는 방장은 학생증과 계좌 예금주를 한 번 더 확인해요. 참여만 할 때는 필요 없어요</p>
        ${btn('hostVerify', '학생증·계좌 확인하기', { cls: 'secondary' })}${lt('중간 피드백 · 낯선 방장에게 송금하는 불안')}</section>`;
  return `${appbar('모집 열기', 'S1')}
  <div class="pad">
    ${hostBlock}
    <section class="block"><h2>가게 <span class="muted">예시</span></h2>${optionChips('formStore', storeOpts, f.storeId)}${hotNote}
      <p class="note">최소주문 <span class="num">${won(store.minOrder)}</span> · 배달비 <span class="num">${won(store.fee)}</span></p></section>
    <section class="block"><h2>마감 시각</h2>${optionChips('formTime', timeOpts, deadline)}
      <p class="note">마감되면 참여자는 5분 안에 방장 계좌로 송금해요</p></section>
    <section class="block"><h2>인원 범위</h2>
      <div class="range">
        <div><span>최소</span>${stepper('formMin', 'min', f.min, '최소 인원')}</div>
        <div><span>최대</span>${stepper('formMax', 'max', f.max, '최대 인원')}</div>
      </div>
      <p class="note">${hhmm(deadline)}까지 ${f.min}명이 안 되면 자동취소, ${f.max}명이 차면 바로 마감</p>
      ${lt('L7 p22 · 운영 전 기준: 응답 마감·인원·장소')}
    </section>
    <section class="block"><h2>수령 장소</h2>${optionChips('formPickup', PICKUPS.map((p, i) => [i, p]), f.pickup)}</section>
    <section class="block moment"><h2>모이는 인원별 1인 배달비 <span class="muted">배달비 ${won(store.fee)} ÷ 인원, 원 단위 버림</span></h2>
      ${priceLadder(store.fee, f.min, f.max, 0, 0, f.min)}
      ${lt('L7 p13 · 시트 계산 → 화면이 자동 계산')}</section>
    <section class="block"><h2>내 메뉴 <span class="muted">방장도 같이 먹어요</span></h2>${menuList(f.storeId, f.items, 'formQty')}</section>
  </div>
  ${cartBar(itemCount, myTotal, action)}`;
}

/* ---------- S6 HOT 구간 ---------- */
function screenHot(s) {
  const hotRooms = s.rooms.filter((r) => isHotRoom(r) && r.status === 'recruiting');
  const slots = HOT_SLOTS.map((h) => `<li><b class="num">${h.time}</b><span>${h.store}</span><em>${h.perk}</em></li>`).join('');
  return `${appbar('HOT 구간', 'S6', { noBack: true })}
  <div class="pad">
    <section class="block"><h2>오늘의 HOT 시간대 <span class="muted">예시</span></h2><ul class="slots">${slots}</ul>
      ${lt('L4 · Too Good To Go: 남는 시간과 수요 연결')}${lt('L6 · 비용 부담자=가게 (가설)')}</section>
    <section class="list flush"><h2>지금 HOT 모집</h2>${hotRooms.map((r) => roomCard(s, r)).join('') || '<p class="empty">지금은 없어요</p>'}</section>
    <section class="block"><h2>혜택 받는 법</h2>
      <p class="note">방장이 주문 요청사항에 아래 코드를 적어 주세요</p>
      <div class="code"><b>${HOT_CODE}</b><button class="btn ghost sm" data-act="copyCode">${icon('copy', 16)}복사</button></div>
    </section>
  </div>`;
}
