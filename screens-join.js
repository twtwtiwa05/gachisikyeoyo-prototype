'use strict';
/* 참여자 화면: S2 모집 상세·참여(메뉴 수정 포함) · S3 송금 확정 · 자동취소 */

function storeHead(s, room) {
  const store = storeOf(room);
  const total = menuTotal(room);
  const minState = total >= store.minOrder
    ? '<b class="ok-text">충족</b>' : `<b class="warn-text">${won(store.minOrder - total)} 더</b>`;
  return `<section class="store-head">
    <div class="sh-title">${thumb(store)}<div><h2>${store.name}${isHotRoom(room) ? hotTag() : ''}</h2>
      <p class="muted">최소주문 <span class="num">${won(store.minOrder)}</span> · 배달비 <span class="num">${won(store.fee)}</span></p></div></div>
    <dl class="sh-meta">
      <div>${icon('clock', 16)}<dt>마감</dt><dd><b class="num">${hhmm(room.deadline)}</b> · <span data-left="${room.deadline}">${leftText(room.deadline - s.now)}</span></dd></div>
      <div>${icon('pin', 16)}<dt>수령</dt><dd>${esc(room.pickup)}</dd></div>
      <div>${icon('bag', 16)}<dt>주문</dt><dd>지금 <span class="num">${won(total)}</span> · 최소주문 ${minState}</dd></div>
      <div>${icon('host', 16)}<dt>방장</dt><dd><button class="host-link" data-act="sheet" data-arg="host:${room.hostId}">
        ${PEOPLE[room.hostId]}${vbadge()}<span class="muted">방장 ${PROFILES[room.hostId].hosted}회</span>${icon('next', 16)}</button></dd></div>
    </dl>
    ${seatLine(room)}${lt('L8 p34 · 배민 최소주문금액 사례')}
  </section>`;
}

function payBreakdown(storeId, items, share, count) {
  const menu = itemsTotal(storeId, items);
  return `<dl class="bill">
    <div><dt>메뉴</dt><dd class="num">${won(menu)}</dd></div>
    <div><dt>1인 배달비 <small>${count}명 기준</small></dt><dd class="num">${won(share)}</dd></div>
    <div class="total"><dt>내 결제 예상</dt><dd class="num">${won(menu + share)}</dd></div>
  </dl>`;
}

/** 핵심 장면: 메뉴를 담는 순간 '내가 참여하면' 줄이 강조된다 (3명 1,333원 → 4명 1,000원). */
function livePanel(room, draft) {
  const fee = storeOf(room).fee;
  const count = activeCount(room);
  const has = itemsTotal(room.storeId, draft) > 0;
  const after = count + 1;
  const from = Math.max(1, Math.min(count, room.min));
  const fullNote = after >= room.max
    ? `<p class="note warn-note">내가 참여하면 ${room.max}/${room.max}명이 되어 바로 마감, 그때부터 5분 안에 송금해요</p>` : '';
  return `<section class="block moment" aria-live="polite">
    <h2>인원별 1인 배달비</h2>
    ${priceLadder(fee, from, room.max, count, has ? after : 0, room.min)}
    ${has ? payBreakdown(room.storeId, draft, calcShare(fee, after), after) : '<p class="note">메뉴를 담으면 내 결제 예상액이 계산돼요</p>'}
    ${fullNote}${lt('L7 p13 · 시트 계산 → 실시간 1인 배달비')}
  </section>`;
}

function editPanel(room, orig, draft) {
  const count = activeCount(room);
  const share = calcShare(storeOf(room).fee, count);
  const before = itemsTotal(room.storeId, orig) + share;
  const after = itemsTotal(room.storeId, draft) + share;
  return `<section class="block moment" aria-live="polite">
    <h2>내 결제액만 다시 계산돼요 <span class="muted">1인 배달비 ${won(share)} 그대로</span></h2>
    <div class="compare"><div><span>지금</span><b class="num ${before !== after ? 'old' : ''}">${won(before)}</b></div>
      ${icon('next', 20)}<div class="${before !== after ? 'on' : ''}"><span>수정하면</span><b class="num">${won(after)}</b></div></div>
    ${payBreakdown(room.storeId, draft, share, count)}
    ${lt('L7 p37 · 리허설 ② 수정: 마감 전 메뉴 변경')}
  </section>`;
}

function itemCount(items) { return Object.values(items).reduce((a, b) => a + b, 0); }

function screenJoin(s, room) {
  const m = findMember(room, meOf(s));
  if (room.status !== 'recruiting') return screenClosed(s, room);
  if (m && m.status === 'joined' && !s.editing) return screenJoined(s, room, m);
  const editing = Boolean(m && m.status === 'joined' && s.editing);
  const draftTotal = itemsTotal(room.storeId, s.draft);
  const share = calcShare(storeOf(room).fee, editing ? activeCount(room) : activeCount(room) + 1);
  const cancelledNote = m && m.status === 'cancelled'
    ? statusLine('muted', '취소함', `${hhmm(room.deadline)} 마감 전이라 다시 참여할 수 있어요`) : '';
  const action = editing
    ? `${btn('editCancel', '그만두기', { cls: 'ghost' })}${btn('editSave', '수정 저장', { disabled: !draftTotal })}`
    : btn('join', '참여하기', { disabled: !draftTotal });
  const note = editing
    ? `${hhmm(room.deadline)} 마감 전까지 바꿀 수 있어요`
    : `마감 후 5분 안에 송금해야 참여가 확정돼요 ${lt('L5 p30 · 신청 ≠ 확정')}`;
  return `${appbar(editing ? '메뉴 수정' : '모집 상세', editing ? 'S2 · 수정' : 'S2', { right: roomChip(room) })}
  ${editing ? '' : storeHead(s, room)}
  <div class="pad">
    ${cancelledNote}
    ${editing ? editPanel(room, m.items, s.draft) : livePanel(room, s.draft)}
    <section class="block"><h2>${editing ? '메뉴' : '메뉴 담기'}</h2>${menuList(room.storeId, s.draft, 'qty')}</section>
    ${editing ? '' : trustCard(room) + membersBlock(room, meOf(s))}
  </div>
  ${cartBar(itemCount(s.draft), draftTotal ? draftTotal + share : 0, action, note)}`;
}

function screenJoined(s, room, m) {
  const fee = storeOf(room).fee;
  const count = activeCount(room);
  return `${appbar('모집 상세', 'S2 · 참여함', { right: roomChip(room) })}
  ${storeHead(s, room)}
  <div class="pad">
    ${tracker(room)}
    ${statusLine('brand', '참여함(송금 전)', `${hhmm(room.deadline)} 마감 후 5분 안에 방장 계좌로 송금해요. 마감 전에는 메뉴를 바꿀 수 있어요`)}
    <section class="block"><h2>내 주문 <span class="muted">지금 인원 기준</span></h2>
      <p class="my-items">${esc(itemsText(room.storeId, m.items))}</p>
      ${payBreakdown(room.storeId, m.items, calcShare(fee, count), count)}
      ${count < room.max ? `<p class="note">1명 더 오면 1인 배달비가 ${won(calcShare(fee, count + 1))}으로 내려가요</p>` : ''}
    </section>
    ${trustCard(room)}${membersBlock(room, meOf(s))}${logBlock(room)}
  </div>
  ${cta(`<div class="btn-row">${btn('leave', '참여 취소', { cls: 'ghost' })}${btn('editStart', '메뉴 수정', { cls: 'secondary' })}</div>`)}`;
}

function screenClosed(s, room) {
  return `${appbar('모집 상세', 'S2', { right: roomChip(room) })}
  <div class="pad">${statusLine('muted', '마감', `${hhmm(room.closedAt)}에 마감돼 참여할 수 없어요. 다른 모집을 찾아보세요`)}</div>
  ${cta(btn('home', '다른 모집 보기'))}`;
}

function screenCancelled(s, room) {
  const count = activeCount(room);
  const isHost = room.hostId === meOf(s);
  const refund = room.closeReason === 'refund';
  const line = refund
    ? statusLine('hot', '취소·환불', isHost
      ? `${hhmm(room.refundDeadline)}까지 받은 돈을 모두 돌려보내 주세요. 늦어지면 운영자가 먼저 환불하고 기록이 남아요`
      : `인원이 부족해 취소됐어요. 보낸 돈은 ${PEOPLE[room.hostId]}가 ${hhmm(room.refundDeadline)}까지 돌려보내요. 안 오면 운영자가 먼저 돌려드려요`)
    : statusLine('hot', '자동취소', `${hhmm(room.closedAt)} 마감 때 ${count}명이 모였어요 (최소 ${room.min}명). 송금 전에 취소돼서 보낼 돈도, 돌려받을 돈도 없어요`);
  return `${appbar('모집 상세', refund ? 'S4 · 취소·환불' : 'S2 · 자동취소', { right: roomChip(room) })}
  <div class="pad">
    ${tracker(room)}
    ${line}
    <p class="next-step">다른 모집에 참여하거나 직접 모집을 열어 보세요</p>
    ${lt(refund ? 'L7 p22 · 운영 전 기준: 이탈 뒤 인원 부족' : 'L7 p37 · 리허설 ④ 불가: 최소 인원 미달')}
    ${membersBlock(room, meOf(s), '참여했던 사람')}${logBlock(room)}
  </div>
  ${cta(btn('home', '다른 모집 보기'))}`;
}

/* ---------- S3 송금 확정 ---------- */
function recalcPanel(room) {
  const dropped = room.members.filter((m) => m.status === 'dropped');
  if (!dropped.length) return '';
  const fee = storeOf(room).fee;
  const count = activeCount(room);
  const before = count + dropped.length;
  return `<section class="block recalc">
    <h2>${icon('users', 16)}재계산 <span class="muted num">${hhmm(room.payDeadline)}</span></h2>
    <p>${dropped.map((m) => PEOPLE[m.id]).join(', ')} 이탈 (5분 안에 미송금) → <b>${count}명</b>으로 다시 나눠요</p>
    <div class="compare"><div><span>${before}명</span><b class="num old">${won(calcShare(fee, before))}</b></div>
      ${icon('next', 20)}<div class="on hot"><span>${count}명</span><b class="num">${won(calcShare(fee, count))}</b></div></div>
    ${lt('L7 p37 · 리허설 ③ 미응답 → 이탈·재계산')}
  </section>`;
}

function payStatus(room, m, now) {
  const host = PEOPLE[room.hostId];
  const owe = owedDiff(room, m);
  const od = room.orderDeadline;
  if (m.status === 'dropped') {
    return statusLine('hot', '이탈', `${hhmm(room.payDeadline)}까지 송금하지 않아 이번 주문에서 빠졌어요. 보낸 돈이 없어 환불도 없어요`);
  }
  if (owe > 0) return statusLine('wait', '차액 송금 대기', `${hhmm(room.diffDeadline)}까지 ${won(owe)}을 방장 계좌로 더 보내주세요`);
  if (m.status === 'joined') {
    return statusLine('wait', '송금 대기', `${hhmm(room.payDeadline)}까지 방장 계좌로 보내주세요`, countdown(room.payDeadline, PAY_WINDOW));
  }
  if (m.status === 'sent') return statusLine('wait', '보냈어요', `${host}가 확인하면 '확인됨'으로 바뀌어요 · 송금 마감 ${hhmm(room.payDeadline)}`);
  if (isOrderLate(room, now)) {
    return statusLine('hot', '주문 지연', `${hhmm(od)}까지 주문 화면이 올라오지 않았어요. 운영자가 확인하고 있어요 · ${hhmm(od + REFUND_WINDOW)}까지 주문이 없으면 보낸 돈을 먼저 돌려드려요`);
  }
  if (room.ordering) return statusLine('ok', '확인됨', `${host}가 가게 앱에서 주문하는 중이에요 · ${hhmm(od)}까지 주문 화면이 올라와요`);
  if (od) return statusLine('ok', '확인됨', `모두 확인됐어요 · ${host}가 ${hhmm(od)}까지 주문 화면을 올려요`);
  return statusLine('ok', '확인됨', `내 자리 확정 · 모두 확인되면 ${host}가 ${mins(ORDER_WINDOW)} 안에 주문해요 (송금 마감 ${hhmm(room.payDeadline)})`);
}

function amountCard(room, m) {
  const owe = owedDiff(room, m);
  const paidRow = m.paid > 0 ? `<div><dt>이미 보낸 돈</dt><dd class="num">${won(m.paid)}</dd></div>` : '';
  return `<section class="block amount">
    <p class="amount-label">${owe > 0 ? '더 보낼 돈 (차액)' : (m.paid > 0 ? '보낸 돈' : '보낼 돈')}</p>
    <b class="amount-num num">${won(owe > 0 ? owe : memberDue(room, m))}</b>
    <dl class="bill">
      <div><dt>내 메뉴</dt><dd class="num">${won(itemsTotal(room.storeId, m.items))}</dd></div>
      <div><dt>1인 배달비 <small>${activeCount(room)}명 기준</small></dt><dd class="num">${won(roomShare(room))}</dd></div>
      <div class="total"><dt>합계</dt><dd class="num">${won(memberDue(room, m))}</dd></div>${paidRow}
    </dl>
  </section>`;
}

function accountCard(room) {
  return `<section class="block account">
    <div class="acc-who"><span class="muted">받는 사람</span>
      <button class="host-link" data-act="sheet" data-arg="host:${room.hostId}"><b>${PEOPLE[room.hostId]}</b>${vbadge()}${icon('next', 16)}</button></div>
    <div class="acc-row"><span class="num">${ACCOUNT}</span>${btn('copy', `${icon('copy', 16)}복사`, { cls: 'ghost sm' })}</div>
    <p class="acc-holder">예금주 <b>${PROFILES[room.hostId].holder}</b>${chipHtml('c-ok', 'check', '학생증 이름과 일치')}</p>
    <p class="note">토스·카카오페이·계좌이체 모두 가능해요 ${lt('L6 p33 · 결제 기능 없이 송금 링크로 시작')}</p>
  </section>`;
}

function screenPay(s, room) {
  const m = findMember(room, meOf(s));
  const guests = guestsActive(room);
  const okCount = guests.filter((g) => g.status === 'confirmed' && owedDiff(room, g) === 0).length;
  const owe = owedDiff(room, m);
  let action = '';
  if (m.status === 'joined') action = btn('send', `보냈어요 · ${won(memberDue(room, m))}`);
  else if (owe > 0) action = btn('send', `차액 ${won(owe)} 보냈어요`);
  else if (m.status === 'dropped') action = btn('home', '다른 모집 보기');
  const reason = room.closeReason === 'full' ? '최대 인원 도달' : '마감 시각';
  return `${appbar('송금 확정', 'S3', { right: roomChip(room) })}
  <div class="pad">
    <p class="crumb">${storeOf(room).name} · <span class="num">${hhmm(room.closedAt)}</span> 마감(${reason}) · ${activeCount(room)}명</p>
    ${tracker(room)}
    ${payStatus(room, m, s.now)}${lt('L5 p33 · "빠르게" 대신 구체 시각')}
    ${recalcPanel(room)}
    ${isActive(m) ? amountCard(room, m) + accountCard(room) + protectCard(room) : ''}
    ${membersBlock(room, meOf(s), `송금 현황 · ${okCount}/${guests.length}명 확인됨`)}${logBlock(room)}
  </div>
  ${action ? cta(action, m.status === 'joined' ? '송금한 뒤에 눌러 주세요. 방장이 확인하면 확정돼요' : '') : ''}`;
}
