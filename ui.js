'use strict';
/* 공통 화면 조각. 상태 색은 의미로만: 확인됨=ok, 송금 대기=warn, 이탈·HOT=hot (/proto 스킬).
 * 시그니처 = '자리 칸'(seatBar): 인원이 찰수록 칸이 채워지고, 최소 인원까지는 점선 칸. */

const MEMBER_CHIP = {
  host: { label: '방장', cls: 'c-host', icon: 'host' },
  joined: { label: '참여함(송금 전)', cls: 'c-joined', icon: 'wait' },
  sent: { label: '보냈어요', cls: 'c-sent', icon: 'sent' },
  confirmed: { label: '확인됨', cls: 'c-ok', icon: 'check' },
  dropped: { label: '이탈', cls: 'c-drop', icon: 'x' },
  cancelled: { label: '취소', cls: 'c-cancel', icon: 'minus' },
};

const ROOM_CHIP_CLS = {
  recruiting: 'c-brand', paying: 'c-sent', ordered: 'c-ok', received: 'c-ok', cancelled: 'c-drop',
};

/** 강의 태그: 데모 바에서 켜면 보인다 (발표 가산점 설명용). */
const lt = (text) => `<span class="ltag">${esc(text)}</span>`;

const chipHtml = (cls, iconName, label) => `<span class="chip ${cls}">${icon(iconName, 14)}${label}</span>`;
const chip = (status) => chipHtml(MEMBER_CHIP[status].cls, MEMBER_CHIP[status].icon, MEMBER_CHIP[status].label);
const roomChip = (room) => `<span class="chip ${ROOM_CHIP_CLS[room.status]}">${roomLabel(room)}</span>`;
const hotTag = () => `<span class="tag-hot">${icon('flame', 12)}HOT</span>`;

/* 인증 표시: 배지(글자 포함)와 이름 옆 작은 표시. 이 앱의 모든 참여자는 가천대 인증을 마친 사람이다. */
const vbadge = () => `<span class="vbadge">${icon('shield', 12)}가천대 인증</span>`;
const vmark = () => `<span class="vmark" role="img" aria-label="가천대 인증">${icon('shield', 14)}</span>`;
const avatar = (pid, size) => `<span class="avatar ${size || ''}" aria-hidden="true">${PEOPLE[pid].slice(-1)}</span>`;

function appbar(title, sid, opts) {
  const o = opts || {};
  const back = o.noBack ? '' : `<button class="icon-btn" data-act="${o.backAct || 'back'}" aria-label="뒤로">${icon('back', 24)}</button>`;
  return `<header class="appbar">${back}<h1>${title}</h1>${o.right || ''}${lt(sid)}</header>`;
}

/** 상태 문구 = 현재 상태 + 다음 행동 + 시각 (PRODUCT, L7 p32). */
function statusLine(tone, state, action, extra) {
  return `<div class="status s-${tone}" role="status">
    <b class="status-state"><i class="sdot"></i>${state}</b>
    <p class="status-action">${action}</p>${extra || ''}
  </div>`;
}

/** 시그니처: 자리 칸. 채워진 칸 = 참여 인원, 점선 칸 = 최소 인원까지 남은 자리. */
function seatBar(count, max, min) {
  const seats = Array.from({ length: max }, (_, i) => {
    const cls = i < count ? 'on' : (i < min ? 'need' : '');
    return `<i class="seat ${cls}"></i>`;
  }).join('');
  return `<span class="seats" role="img" aria-label="${count}명 참여, 최대 ${max}명, 최소 ${min}명">${seats}</span>`;
}

function seatLine(room) {
  const count = activeCount(room);
  const need = Math.max(0, room.min - count);
  const meta = need > 0 ? `최소 ${room.min}명까지 ${need}명 더` : `최대 ${room.max}명`;
  return `<div class="seat-line">${seatBar(count, room.max, room.min)}
    <span><b class="num">${count}/${room.max}명</b> · ${meta}</span></div>`;
}

/** 핵심 장면: 인원이 늘수록 1인 배달비가 내려가는 막대. now·mine = 강조할 인원 수. */
function priceLadder(fee, from, to, now, mine, min) {
  const top = calcShare(fee, from);
  const rows = [];
  for (let n = from; n <= to; n += 1) {
    const share = calcShare(fee, n);
    const cls = n === mine ? 'is-mine' : (n === now ? 'is-now' : '');
    const note = n === mine ? '내가 참여하면' : (n === now ? '지금' : (n < min ? `최소 ${min}명 미달` : ''));
    rows.push(`<li class="${cls}"><span class="l-n num">${n}명</span>
      <span class="l-bar"><i style="width:${Math.round((share / top) * 100)}%"></i></span>
      <b class="num">${won(share)}</b><em>${note}</em></li>`);
  }
  return `<ul class="ladder">${rows.join('')}</ul>`;
}

/** 배달앱식 진행 단계: 모집 → 송금 확인 → 주문 → 수령. */
function tracker(room) {
  if (room.status === 'cancelled') {
    const why = room.closeReason === 'refund' ? `환불 ~${hhmm(room.refundDeadline)}` : `최소 ${room.min}명 미달`;
    return `<ol class="tracker is-cancel"><li class="done"><i></i><b>모집</b><span class="num">${hhmm(room.closedAt)}</span></li>
      <li class="cancel"><i>${icon('x', 12)}</i><b>${roomLabel(room)}</b><span class="num">${why}</span></li></ol>`;
  }
  // 도착한 뒤에는 '수령' 단계가 진행 중이다 (사람마다 받았어요를 누르는 동안)
  const finished = room.status === 'received';
  const arrived = room.status === 'ordered' && state.now >= room.eta;
  const at = finished || arrived ? 3 : ['recruiting', 'paying', 'ordered'].indexOf(room.status);
  const steps = [
    ['모집', at === 0 ? `~${hhmm(room.deadline)}` : hhmm(room.closedAt)],
    ['송금 확인', at === 1 ? `~${hhmm(room.payExpired && room.diffDeadline ? room.diffDeadline : room.payDeadline)}` : (at > 1 ? hhmm(room.orderedAt) : '')],
    ['주문', at >= 2 ? `도착 ${hhmm(room.eta)}` : ''],
    ['수령', finished ? hhmm(room.receivedAt) : (at === 3 ? `~${hhmm(room.pickupDeadline)}` : '')],
  ];
  return `<ol class="tracker">${steps.map(([label, time], i) => {
    const cls = i < at || (finished && i === 3) ? 'done' : (i === at ? 'now' : '');
    return `<li class="${cls}"><i>${cls === 'done' ? icon('check', 12) : ''}</i><b>${label}</b><span class="num">${time}</span></li>`;
  }).join('')}</ol>`;
}

function stepper(act, id, qty, label) {
  return `<div class="stepper" role="group" aria-label="${esc(label)} 수량">
    <button class="step" data-act="${act}" data-arg="${id}:-1" aria-label="${esc(label)} 빼기">${icon('minus', 16)}</button>
    <b class="qty num" aria-live="polite">${qty}</b>
    <button class="step" data-act="${act}" data-arg="${id}:1" aria-label="${esc(label)} 더하기">${icon('plus', 16)}</button>
  </div>`;
}

function menuList(storeId, items, act) {
  return `<ul class="menu">${STORES[storeId].menu.map((m) => {
    const qty = items[m.id] || 0;
    const control = qty
      ? stepper(act, m.id, qty, m.name)
      : `<button class="add" data-act="${act}" data-arg="${m.id}:1" aria-label="${esc(m.name)} 담기">${icon('plus', 16)}담기</button>`;
    return `<li class="menu-row ${qty ? 'picked' : ''}"><div><b>${esc(m.name)}</b><span class="num">${won(m.price)}</span></div>${control}</li>`;
  }).join('')}</ul>`;
}

/** 사람 한 줄의 상태 칩. 차액이 남은 '확인됨'·자동취소된 '참여함'은 따로 표시한다 (review-1110 B1·B2). */
function memberChips(room, m) {
  const owe = owedDiff(room, m);
  if (room.status === 'cancelled' && m.status === 'joined') return chipHtml('c-cancel', 'minus', '자동취소 (송금 전)');
  if (owe > 0 && m.status === 'confirmed') {
    return `${chipHtml('c-sent', 'wait', `차액 ${won(owe)} 대기`)}<span class="muted wait">이전 금액 확인됨</span>`;
  }
  return chip(m.status) + (owe > 0 ? chipHtml('c-sent', 'wait', `차액 ${won(owe)} 대기`) : '');
}

function memberLine(room, m, meId, right) {
  const isMe = m.id === meId ? '<em class="me">나</em>' : '';
  return `<li class="member ${m.status}">
    <div class="m-who"><span class="m-name"><b>${PEOPLE[m.id]}</b>${vmark()}${isMe}</span><span class="m-items">${esc(itemsText(room.storeId, m.items))}</span></div>
    <div class="m-state">${memberChips(room, m)}${right || ''}</div>
  </li>`;
}

function membersBlock(room, meId, title) {
  return `<section class="block"><h2>${title || `함께하는 사람 ${activeCount(room)}명`}</h2>
    <ul class="members">${room.members.map((m) => memberLine(room, m, meId)).join('')}</ul></section>`;
}

function logBlock(room) {
  const rows = room.log.slice(-6).reverse()
    .map((l) => `<li><time class="num">${hhmm(l.at)}</time>${esc(l.text)}</li>`).join('');
  return `<details class="block log"><summary>송금 확인 기록</summary><ol>${rows}</ol></details>`;
}

function infoRows(rows) {
  return `<dl class="info">${rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>`;
}

function countdown(until, total) {
  const ratio = Math.max(0, Math.min(1, (until - state.now) / total));
  return `<div class="countdown"><b class="num" data-countdown="${until}">${mmss(until - state.now)}</b>
    <div class="bar"><i data-progress="${until}" data-total="${total}" style="transform:scaleX(${ratio})"></i></div></div>`;
}

function cta(inner, note) {
  return `<div class="cta">${note ? `<p class="cta-note">${note}</p>` : ''}${inner}</div>`;
}

/** 배달앱식 장바구니 바: 왼쪽 담은 개수·금액, 오른쪽 행동 버튼. */
function cartBar(count, total, actionHtml, note) {
  const left = count
    ? `<div class="cart-sum"><span>${count}개 담음</span><b class="num">${won(total)}</b></div>`
    : '<div class="cart-sum is-empty"><span>담은 메뉴 없음</span></div>';
  return `<div class="cta">${note ? `<p class="cta-note">${note}</p>` : ''}<div class="cart">${left}${actionHtml}</div></div>`;
}

const btn = (act, label, opt) => {
  const o = opt || {};
  return `<button class="btn ${o.cls || 'primary'}" data-act="${act}" ${o.arg ? `data-arg="${o.arg}"` : ''} ${o.disabled ? 'disabled' : ''}>${label}</button>`;
};

/** 받침에 따라 을/를. 괄호 설명은 빼고 앞 낱말 기준 ("OO치킨(예시)을", "OO피자(예시)를"). */
function withObj(word) {
  const base = String(word).replace(/\([^)]*\)$/, '');
  const code = base.charCodeAt(base.length - 1) - 0xac00;
  const hasBatchim = code >= 0 && code <= 11171 && code % 28 !== 0;
  return `${word}${hasBatchim ? '을' : '를'}`;
}
