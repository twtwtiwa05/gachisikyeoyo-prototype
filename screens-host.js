'use strict';
/* 방장 화면: S4 송금 확인·재계산 · S5 주문·수령·평가 (S5는 참여자도 본다) */

function hostStatus(s, room) {
  const guests = guestsActive(room);
  const okCount = guests.filter((g) => g.status === 'confirmed' && owedDiff(room, g) === 0).length;
  const count = activeCount(room);
  if (room.status === 'recruiting') {
    return statusLine('brand', '모집중', `${hhmm(room.deadline)}에 마감해요 · 지금 ${count}/${room.max}명 · 최소 ${room.min}명이 모이면 주문`);
  }
  if (isShort(room)) {
    return statusLine('hot', '인원 부족', count >= 2
      ? `이탈로 최소 ${room.min}명보다 적어요 · 남은 ${count}명으로 진행할지, 취소하고 환불할지 정해 주세요`
      : '함께할 사람이 남지 않았어요 · 취소해 주세요');
  }
  if (isOrderLate(room, s.now)) {
    return statusLine('hot', '주문 기한 지남', `${hhmm(room.orderDeadline)}까지 주문 화면이 없어 참여자에게 '주문 지연'으로 보여요 · 지금 주문해 주세요`);
  }
  if (readyToOrder(room)) {
    return statusLine('ok', '모두 확인됨', `${hhmm(room.orderDeadline)}까지 가게 앱에서 주문하고 주문 화면을 올려주세요`);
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
  const rest = calcRemainder(fee, count);
  // 방장 몫을 메뉴·배달비 몫·나머지로 나눠 보여 준다 (review-1110 C6)
  const parts = `내 메뉴 ${won(itemsTotal(room.storeId, host.items))} + 배달비 몫 ${won(calcShare(fee, count))}${rest ? ` + 나눠떨어지지 않는 ${won(rest)}` : ''}`;
  return `<section class="block"><h2>금액 <span class="muted">${count}명 · 1인 배달비 ${won(calcShare(fee, count))}</span></h2>
    ${infoRows([
      ['가게 결제 총액', `<b class="num">${won(orderTotal(room))}</b> <small>메뉴 + 배달비 ${won(fee)}</small>`],
      [`받을 돈 (${guests.length}명)`, `<b class="num">${won(toReceive)}</b>`],
      ['확인된 돈', `<b class="num">${won(received)}</b>`],
      ['내 몫 (방장)', `<b class="num">${won(memberDue(room, host))}</b> <small>${parts}</small>`],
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

function hostAction(room) {
  const count = activeCount(room);
  if (isShort(room)) {
    const cancel = btn('cancelRefund', '취소하고 환불', { cls: 'ghost' });
    return count >= 2 ? `<div class="btn-row split">${cancel}${btn('proceedShort', `남은 ${count}명으로 진행`)}</div>` : cancel;
  }
  if (room.status !== 'paying') return btn('home', '홈으로', { cls: 'secondary' });
  const pending = guestsActive(room).filter((g) => !(g.status === 'confirmed' && owedDiff(room, g) === 0)).length;
  return btn('startOrder', readyToOrder(room) ? '주문하기 · 주문 화면 올리기' : `모두 확인되면 주문할 수 있어요 (${pending}명 남음)`,
    { disabled: !readyToOrder(room) });
}

function screenHost(s, room) {
  const me = meOf(s);
  const sentCount = room.members.filter((m) => m.status === 'sent').length;
  const rows = room.members.map((m) => memberLine(room, m, me, hostRowAction(room, m))).join('');
  const all = sentCount >= 2 ? btn('confirmAll', `보낸 ${sentCount}명 모두 확인`, { cls: 'ghost sm' }) : '';
  let note = room.status === 'paying'
    ? '송금 앱에서 입금을 직접 본 뒤 \'확인\'을 눌러 주세요' : '마감되면 여기서 송금을 확인해요';
  if (isShort(room)) note = `취소하면 ${mins(REFUND_WINDOW)} 안에 받은 돈을 모두 돌려보내요`;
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
  ${cta(hostAction(room), note)}`;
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
  const line = isOrderLate(room, s.now)
    ? statusLine('hot', '주문 기한 지남', `${hhmm(room.orderDeadline)}까지였어요 · 지금 바로 주문하고 주문 화면을 올려주세요`)
    : statusLine('brand', '주문 대기', `${hhmm(room.orderDeadline)}까지 가게 앱에서 주문하고 주문 화면을 올려주세요`);
  return `${appbar('주문하기', 'S5')}
  <div class="pad">
    ${tracker(room)}
    ${line}
    ${orderSheet(room)}
    <button class="upload" data-act="upload">
      ${icon('upload', 24)}<b>주문 화면 올리기</b><span>배달앱 주문 완료 화면을 캡처해 올려 주세요</span>
    </button>
    ${lt('L7 p13 · 주문은 사람(방장)이, 기록은 화면이')}
  </div>`;
}

/* ---------- 수령: 사람마다 '받았어요', 기한이 지나면 '수령 지연' (12/11 결정안) ---------- */
function pickupChip(m) {
  if (m.got) return chipHtml('c-ok', 'check', `받음 ${hhmm(m.got)}${m.late ? ' · 지연' : ''}`);
  if (m.late) return chipHtml('c-drop', 'clock', '수령 지연');
  return chipHtml('c-joined', 'wait', m.notice ? '늦는다고 알림' : '수령 대기');
}

function pickupBlock(room, meId) {
  const people = activeMembers(room);
  const rows = people.map((m) => `<li class="member">
    <div class="m-who"><span class="m-name"><b>${PEOPLE[m.id]}</b>${m.id === meId ? '<em class="me">나</em>' : ''}</span>
      <span class="m-items">${esc(itemsText(room.storeId, m.items))}</span></div>
    <div class="m-state">${pickupChip(m)}</div></li>`).join('');
  return `<section class="block"><h2>수령 현황 <span class="muted">${people.filter((m) => m.got).length}/${people.length}명 받음</span></h2>
    <ul class="members">${rows}</ul>${lt('L8 p7 · 단계별 기록: 수령까지 사람별로')}</section>`;
}

function pickupStatus(s, room, m, isHost) {
  const where = esc(room.pickup);
  const lateNames = lateWaiting(room).filter((x) => x.id !== m.id).map((x) => PEOPLE[x.id]).join(', ');
  if (s.now < room.eta) {
    return statusLine('ok', '주문완료', `${hhmm(room.orderedAt)} 주문 · 도착 예정 ${hhmm(room.eta)}(예시) · ${where}에서 받아요`);
  }
  if (m.late && !m.got) {
    return statusLine('hot', '수령 지연', `${hhmm(room.pickupDeadline)}까지 받지 않아 지연으로 기록됐어요 · 지금 ${where}에서 받아주세요`);
  }
  if (room.pickupExpired && lateNames) {
    return isHost
      ? statusLine('hot', '수령 지연', `${lateNames}가 ${hhmm(room.pickupDeadline)}까지 받지 않았어요 · ${SHELF}에 두고 마감해 주세요`)
      : statusLine('wait', '받았어요', `${lateNames} 수령 지연 · 방장이 보관 위치를 남기면 마무리돼요`);
  }
  if (m.got) return statusLine('ok', '받았어요', `${hhmm(m.got)} 수령 · 모두 받으면 평가를 남겨요 (수령 기한 ${hhmm(room.pickupDeadline)})`);
  return statusLine('wait', '도착', `${hhmm(room.pickupDeadline)}까지 ${where}에서 받아주세요`, countdown(room.pickupDeadline, PICKUP_WINDOW));
}

function pickupAction(s, room, m, isHost) {
  if (s.now < room.eta) return cta(btn('receive', `${hhmm(room.eta)} 도착 예정`, { disabled: true }), '도착하면 \'받았어요\'를 누를 수 있어요');
  const others = lateWaiting(room).filter((x) => x.id !== m.id).length;
  if (isHost && room.pickupExpired && others) return cta(btn('storeLate', `${icon('box', 18)}보관하고 마감`), `${SHELF}에 두고 위치를 알려요`);
  if (m.got) return '';
  if (isHost) return cta(btn('receive', '음식 받았어요'), '배달을 받아 로비에서 나눠 주세요');
  if (m.notice || m.late) return cta(btn('receive', '받았어요'));
  return cta(`<div class="btn-row">${btn('notice', '조금 늦어요', { cls: 'ghost' })}${btn('receive', '받았어요')}</div>`);
}

function screenOrdered(s, room, isHost) {
  const m = findMember(room, meOf(s));
  const arrived = s.now >= room.eta;
  return `${appbar(isHost ? '주문·수령' : '주문 확인', 'S5', { right: roomChip(room) })}
  <div class="pad">${tracker(room)}${pickupStatus(s, room, m, isHost)}
    ${arrived ? pickupBlock(room, m.id) : ''}${receipt(room)}
    ${isHost || arrived ? '' : '<p class="note">내 메뉴가 들어 있는지 확인해 주세요</p>'}
    ${logBlock(room)}
  </div>
  ${pickupAction(s, room, m, isHost)}`;
}

/* ---------- 평가: 이탈·수령 지연은 자동 기록, 나머지는 직접 고른다 (review-1110 C1·C5) ---------- */
const RATE_GUEST = [['ok', '문제 없음'], ['late', '송금 지연'], ['pickup', '수령 지연']];
const RATE_HOST = [['ok', '문제 없음'], ['order', '주문 문제']];

function autoRecord(room, m) {
  if (m.status === 'dropped') return `이탈 · ${hhmm(room.payDeadline)} 미송금`;
  if (m.late) return `수령 지연 · ${hhmm(room.pickupDeadline)}까지 안 받음`;
  return '';
}

/** 내가 직접 평가할 사람 (나·취소한 사람·자동 기록된 사람 제외). */
function rateTargets(room, meId) {
  return room.members.filter((m) => m.id !== meId && m.status !== 'cancelled' && !autoRecord(room, m));
}

function rateRow(s, room, m) {
  const auto = autoRecord(room, m);
  if (auto) return `<li class="rate-row"><b>${PEOPLE[m.id]}</b>${chipHtml('c-drop', 'x', `${auto} (자동 기록)`)}</li>`;
  const cur = s.ratingDraft[m.id];
  const opts = (m.status === 'host' ? RATE_HOST : RATE_GUEST).map(([v, label]) => `<button class="opt ${cur === v ? 'on' : ''}"
    data-act="rate" data-arg="${m.id}:${v}" aria-pressed="${cur === v}">${label}</button>`).join('');
  return `<li class="rate-row"><b>${PEOPLE[m.id]}${m.status === 'host' ? ' <span class="muted">방장</span>' : ''}</b><div class="opts">${opts}</div></li>`;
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
  const targets = rateTargets(room, me);
  const allRated = targets.every((m) => s.ratingDraft[m.id]);
  const rows = room.members.filter((m) => m.id !== me && m.status !== 'cancelled').map((m) => rateRow(s, room, m)).join('');
  const stored = room.stored ? `<p class="note">안 찾아간 몫은 ${room.stored}에 있어요</p>` : '';
  return `${appbar('같이 시킨 사람 평가', 'S5', { right: roomChip(room) })}
  <div class="pad">
    ${tracker(room)}
    ${statusLine('ok', '수령완료', `${hhmm(room.receivedAt)} 마무리 · 같이 시킨 사람을 한 명씩 골라 주세요`)}
    <ul class="rates">${rows}</ul>${stored}
    ${lt('L8 p7 · 단계별 기록: 송금 지연·수령 지연')}
  </div>
  ${cta(`<div class="btn-row split">${btn('rateAllOk', '모두 문제 없음', { cls: 'ghost' })}${btn('rateSubmit', '평가 남기기', { disabled: !allRated })}</div>`,
    allRated ? '' : '한 명씩 골라야 남길 수 있어요')}`;
}

function screenOrder(s, room) {
  const isHost = room.hostId === meOf(s);
  if (room.status === 'paying') return screenOrderStart(s, room);
  if (room.status === 'ordered') return screenOrdered(s, room, isHost);
  return screenRate(s, room);
}
