'use strict';
/* 방장 화면: S4 송금 확인·재계산 · S5 주문·수령·평가 (S5는 참여자도 본다) */

function hostStatus(s, room) {
  const guests = guestsActive(room);
  const okCount = guests.filter((g) => g.status === 'confirmed' && owedDiff(room, g) === 0).length;
  const count = activeCount(room);
  if (room.status === 'recruiting') {
    return statusLine('brand', '모집중', `${hhmm(room.deadline)}에 마감해요 · 지금 ${count}/${room.max}명 · 최소 ${room.min}명이 모이면 주문`);
  }
  if (room.payExpired && count < room.min) {
    return statusLine('hot', '인원 부족', '이탈 후 최소 인원보다 적어요 · 운영자가 처리 방법을 안내해 드려요');
  }
  if (readyToOrder(room)) {
    return statusLine('ok', '모두 확인됨', `지금(${hhmm(s.now)}) 가게 앱에서 주문하고 주문 화면을 올려주세요`);
  }
  if (room.payExpired) {
    return statusLine('wait', '차액 확인중', `${hhmm(room.diffDeadline)}까지 차액을 받아 확인해 주세요 · ${okCount}/${guests.length}명 확인됨`);
  }
  return statusLine('wait', '송금 확인중', `${hhmm(room.payDeadline)}까지 보낸 사람을 확인해 주세요 · ${okCount}/${guests.length}명 확인됨`,
    countdown(room.payDeadline, PAY_WINDOW));
}

function moneySummary(room) {
  const fee = storeOf(room).fee;
  const count = activeCount(room);
  const host = findMember(room, room.hostId);
  const guests = guestsActive(room);
  const toReceive = guests.reduce((sum, g) => sum + memberDue(room, g), 0);
  const received = guests.filter((g) => g.status === 'confirmed').reduce((sum, g) => sum + g.paid, 0);
  return `<section class="block"><h2>금액 <span class="muted">${count}명 · 1인 배달비 ${won(calcShare(fee, count))}</span></h2>
    ${infoRows([
      ['가게 결제 총액', `<b class="num">${won(orderTotal(room))}</b> <small>메뉴 + 배달비 ${won(fee)}</small>`],
      [`받을 돈 (${guests.length}명)`, `<b class="num">${won(toReceive)}</b>`],
      ['확인된 돈', `<b class="num">${won(received)}</b>`],
      ['방장 부담', `<b class="num">${won(memberDue(room, host))}</b> <small>내 메뉴 + 배달비 몫</small>`],
    ])}</section>`;
}

function hostRowAction(room, m) {
  const due = `<span class="num due">${won(memberDue(room, m))}</span>`;
  if (m.status === 'host') return `<span class="num due">${won(memberDue(room, m))}</span>`;
  if (m.status === 'sent') return `${due}<button class="btn sm primary" data-act="confirm" data-arg="${m.id}">${icon('check', 16)}확인</button>`;
  if (m.status === 'joined' && room.status === 'paying') return `${due}<span class="muted wait">${hhmm(room.payDeadline)}까지 대기</span>`;
  if (m.status === 'dropped') return `<span class="muted wait">${hhmm(room.payDeadline)} 미송금 · 주문에서 빠짐</span>`;
  return m.status === 'cancelled' ? '' : due;
}

function screenHost(s, room) {
  const me = meOf(s);
  const sentCount = room.members.filter((m) => m.status === 'sent').length;
  const pending = guestsActive(room).filter((g) => !(g.status === 'confirmed' && owedDiff(room, g) === 0)).length;
  const rows = room.members.map((m) => memberLine(room, m, me, hostRowAction(room, m))).join('');
  const all = sentCount >= 2 ? btn('confirmAll', `보낸 ${sentCount}명 모두 확인`, { cls: 'ghost sm' }) : '';
  let action = btn('home', '홈으로', { cls: 'secondary' });
  if (room.status === 'paying') {
    action = btn('startOrder', readyToOrder(room) ? '주문하기 · 주문 화면 올리기' : `모두 확인되면 주문할 수 있어요 (${pending}명 남음)`,
      { disabled: !readyToOrder(room) });
  }
  const note = room.status === 'paying'
    ? '송금 앱에서 입금을 직접 본 뒤 \'확인\'을 눌러 주세요' : '마감되면 여기서 송금을 확인해요';
  return `${appbar('방장 관리', 'S4', { right: roomChip(room) })}
  <div class="pad">
    <p class="crumb">${storeOf(room).name} · 수령 ${esc(room.pickup)}</p>
    ${tracker(room)}
    ${hostStatus(s, room)}
    ${recalcPanel(room)}
    <section class="block"><div class="block-head"><h2>참여자별 송금 상태</h2>${all}</div>
      <ul class="members host-list">${rows}</ul>
      ${lt('L7 p24–25 · 상태 구분: 미응답을 불가로 뭉뚱그리지 않기')}</section>
    ${moneySummary(room)}
    ${logBlock(room)}
  </div>
  ${cta(action, note)}`;
}

/* ---------- S5 주문·수령·평가 ---------- */
function aggregateItems(room) {
  const sum = {};
  activeMembers(room).forEach((m) => Object.keys(m.items).forEach((id) => { sum[id] = (sum[id] || 0) + m.items[id]; }));
  return STORES[room.storeId].menu.filter((it) => sum[it.id]).map((it) => ({ ...it, qty: sum[it.id] }));
}

function receipt(room) {
  const lines = aggregateItems(room)
    .map((it) => `<li><span>${esc(it.name)} × ${it.qty}</span><b class="num">${won(it.price * it.qty)}</b></li>`).join('');
  const memo = isHotRoom(room) ? HOT_CODE : '로비에서 받을게요(예시)';
  return `<figure class="receipt" aria-label="주문 화면 예시">
    <figcaption>주문 화면 <span>예시</span></figcaption>
    <p class="r-store">${storeOf(room).name}</p><ul>${lines}</ul>
    <div class="r-row"><span>배달비</span><b class="num">${won(storeOf(room).fee)}</b></div>
    <div class="r-row total"><span>총 결제</span><b class="num">${won(orderTotal(room))}</b></div>
    <div class="r-row"><span>요청사항</span><b>${memo}</b></div>
  </figure>`;
}

function orderSheet(room) {
  const rows = activeMembers(room).map((m) => `<li><b>${PEOPLE[m.id]}</b><span>${esc(itemsText(room.storeId, m.items))}</span>
    <em class="num">${won(itemsTotal(room.storeId, m.items))}</em></li>`).join('');
  const hot = isHotRoom(room)
    ? `<p class="note hot">HOT 구간 · 요청사항에 <b>${HOT_CODE}</b>를 꼭 적어 주세요.</p>` : '';
  return `<section class="block"><h2>가게 앱에 넣을 메뉴</h2><ul class="sheet">${rows}</ul>
    ${infoRows([['배달비', won(storeOf(room).fee)], ['총 결제', `<b class="num">${won(orderTotal(room))}</b>`]])}${hot}</section>`;
}

function screenOrderStart(s, room) {
  // 모집 상태 칩(송금확인중)은 본문 '주문 대기'와 말이 갈려 이 화면에서는 뺀다 (review-1110 B4)
  return `${appbar('주문하기', 'S5')}
  <div class="pad">
    ${tracker(room)}
    ${statusLine('brand', '주문 대기', `지금(${hhmm(s.now)}) 가게 앱에서 주문하고 주문 화면을 올려주세요`)}
    ${orderSheet(room)}
    <button class="upload" data-act="upload">
      ${icon('upload', 24)}<b>주문 화면 올리기</b><span>배달앱 주문 완료 화면을 캡처해 올려 주세요</span>
    </button>
    ${lt('L7 p13 · 주문은 사람(방장)이, 기록은 화면이')}
  </div>`;
}

function screenOrdered(s, room, isHost) {
  const arrived = s.now >= room.eta;
  const line = arrived
    ? statusLine('ok', '도착', `${esc(room.pickup)}에서 받아주세요 · 받으면 아래 버튼을 눌러요`)
    : statusLine('ok', '주문완료', `${hhmm(room.orderedAt)} 주문 · 도착 예정 ${hhmm(room.eta)}(예시) · ${esc(room.pickup)}에서 받아요`);
  return `${appbar(isHost ? '주문·수령' : '주문 확인', 'S5', { right: roomChip(room) })}
  <div class="pad">${tracker(room)}${line}${receipt(room)}
    ${isHost ? '' : `<p class="note">내 메뉴가 들어 있는지 확인해 주세요</p>`}
    ${logBlock(room)}
  </div>
  ${cta(btn('receive', isHost ? '수령 완료' : '받았어요'))}`;
}

const RATE_OPTS = [['ok', '문제 없음'], ['late', '송금 지연'], ['noshow', '노쇼(안 받아감)']];

function rateRow(s, room, m) {
  if (m.status === 'dropped') {
    return `<li class="rate-row"><b>${PEOPLE[m.id]}</b>${chipHtml('c-drop', 'x', `이탈 · ${hhmm(room.payDeadline)} 미송금 (자동 기록)`)}</li>`;
  }
  const cur = s.ratingDraft[m.id] || 'ok';
  const opts = RATE_OPTS.map(([v, label]) => `<button class="opt ${cur === v ? 'on' : ''}" data-act="rate" data-arg="${m.id}:${v}"
    aria-pressed="${cur === v}">${label}</button>`).join('');
  return `<li class="rate-row"><b>${PEOPLE[m.id]}</b><div class="opts">${opts}</div></li>`;
}

function screenRate(s, room) {
  const me = meOf(s);
  const done = s.ratings[`${room.id}:${me}`];
  const fee = storeOf(room).fee;
  const count = activeCount(room);
  if (done) {
    return `${appbar('평가 완료', 'S5', { right: roomChip(room) })}
    <div class="pad">${statusLine('ok', '평가 완료', `오늘 주문 끝 (${hhmm(s.now)}) · 다음 모집은 홈에서 찾아요`)}
      <section class="big-state ok"><b>배달비 ${won(fee)}을 ${count}명이 나눴어요</b>
        <p>1인 배달비 <span class="num">${won(calcShare(fee, count))}</span> · 혼자 시켰다면 ${won(fee)}</p></section>
    </div>${cta(btn('home', '홈으로'))}`;
  }
  const rows = room.members.filter((m) => m.id !== me && m.status !== 'cancelled').map((m) => rateRow(s, room, m)).join('');
  return `${appbar('같이 시킨 사람 평가', 'S5', { right: roomChip(room) })}
  <div class="pad">
    ${tracker(room)}
    ${statusLine('ok', '수령완료', `${hhmm(room.receivedAt)} 받음 · 같이 시킨 사람을 평가해 주세요 (송금 지연·노쇼만 기록)`)}
    <ul class="rates">${rows}</ul>
    ${lt('L8 p7 · 단계별 기록: 송금 지연·노쇼')}
  </div>
  ${cta(btn('rateSubmit', '평가 남기기'))}`;
}

function screenOrder(s, room) {
  const isHost = room.hostId === meOf(s);
  if (room.status === 'paying') return screenOrderStart(s, room);
  if (room.status === 'ordered') return screenOrdered(s, room, isHost);
  return screenRate(s, room);
}
