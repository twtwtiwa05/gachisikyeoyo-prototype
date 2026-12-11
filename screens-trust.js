'use strict';
/* 신뢰·안전 화면 조각: 방장 신뢰 카드 · 송금 보호 · 처리 기준 · 알림 · 마이 탭 · 아래에서 올라오는 시트.
 * 교수 중간 코멘트 대응: 낯선 방장에게 송금하는 불안, 미송금·수령 지연 처리 기준.
 * 프로필 숫자·예금주는 모두 예시 (data.js PROFILES). */

const VIA_LABEL = { mail: `학교 메일(@${MAIL_DOMAIN})`, card: '모바일 학생증' };
const mins = (sec) => `${sec / MIN}분`;

/** 방장 신뢰 카드: 송금하기 전에 '누구에게 보내는지'를 보여 준다. */
function trustCard(room) {
  const pid = room.hostId;
  const p = PROFILES[pid];
  const first = p.hosted === 0 ? '<small>첫 방장이에요 · 학생증·계좌 예금주 확인됨</small>' : '<small>학생증·계좌 예금주 확인됨</small>';
  return `<section class="block trust">
    <button class="trust-head" data-act="sheet" data-arg="host:${pid}" aria-label="${PEOPLE[pid]} 프로필 보기">
      ${avatar(pid)}<span><b>${PEOPLE[pid]}</b>${vbadge()}${first}</span>${icon('next')}</button>
    <ul class="trust-stats">
      <li><b class="num">${p.hosted}</b><span>방장 완료</span></li>
      <li><b class="num">${p.unordered}</b><span>미주문</span></li>
      <li><b class="num">${p.late + p.noshow}</b><span>송금·수령 지연</span></li>
    </ul>${lt('중간 피드백 · 낯선 방장에게 송금하는 불안')}</section>`;
}

/** 송금 보호: 처음 보는 방장에게 먼저 보낼 때 무엇이 나를 지키는지. */
function protectCard(room) {
  const rows = [
    `${PEOPLE[room.hostId]}는 학생증 확인을 마쳤고, 계좌 예금주가 학생증 이름과 같아요`,
    `모두 확인되면 방장이 ${mins(ORDER_WINDOW)} 안에 주문 화면을 올려요`,
    '주문하지 않으면 운영자가 보낸 돈을 먼저 돌려드려요',
  ].map((t) => `<li>${icon('check', 16)}<span>${t}</span></li>`).join('');
  return `<section class="block protect"><h2>${icon('shield', 16)}송금 보호</h2><ul>${rows}</ul>
    <button class="link" data-act="sheet" data-arg="rules">처리 기준 보기${icon('next', 14)}</button>
    ${lt('L7 p22 · 운영 전 기준 / p34 문의·오류 대응표')}</section>`;
}

/* ---------- 처리 기준 (12/11 결정안. 시각 숫자는 data.js 상수와 같다) ---------- */
const RULES = [
  { ic: 'clock', title: `마감 후 ${mins(PAY_WINDOW)} 안에 송금하지 않으면`,
    body: `'이탈'로 처리하고 주문에서 빠져요. 남은 사람끼리 배달비를 다시 나누고, 차액은 ${mins(DIFF_WINDOW)} 안에 보내요.` },
  { ic: 'users', title: '이탈로 최소 인원보다 적어지면',
    body: `방장이 남은 인원으로 진행할지 취소할지 정해요. 취소하면 방장이 ${mins(REFUND_WINDOW)} 안에 받은 돈을 모두 돌려보내요.` },
  { ic: 'receipt', title: '방장이 주문하지 않으면',
    body: `모두 확인된 뒤 ${mins(ORDER_WINDOW)} 안에 주문 화면이 없으면 '주문 지연'으로 바뀌어요. ${mins(REFUND_WINDOW)}이 더 지나면 운영자가 보낸 돈을 먼저 돌려드리고, 미주문 기록이 방장 프로필에 남아요.` },
  { ic: 'box', title: `도착 후 ${mins(PICKUP_WINDOW)} 안에 받지 않으면`,
    body: `'수령 지연'으로 기록하고, 방장이 로비 보관 위치를 남긴 뒤 마감해요. ${NOSHOW_MIN}분이 지나도 찾아가지 않으면 노쇼로 기록하고 음식값은 돌려드리지 않아요.` },
];

function sheetRules() {
  const rows = RULES.map((r) => `<li><span class="r-ic">${icon(r.ic, 18)}</span><div><b>${r.title}</b><p>${r.body}</p></div></li>`).join('');
  return `<h2 class="bs-title">처리 기준</h2><ul class="rules">${rows}</ul>
    <p class="note">시범 운영 중 운영자 선환불은 분쟁 예비비(2만 원) 안에서 해요. 기록은 프로필에 표시돼요.</p>`;
}

function sheetHost(s, pid) {
  const p = PROFILES[pid];
  const isMe = pid === 'A';
  const hostOk = isMe ? s.user.hostOk : p.hostOk;
  const via = isMe ? (s.user.via || 'mail') : p.via;
  return `<div class="bs-prof">${avatar(pid, 'lg')}<div><h2>${PEOPLE[pid]}</h2>${vbadge()}</div></div>
    ${infoRows([
      ['생활관', DORMS[0].name],
      ['학생 인증', `${VIA_LABEL[via]} · ${p.since}`],
      ['방장 인증', hostOk ? `학생증 확인 · 예금주 ${p.holder} 일치` : '아직 안 했어요'],
      ['방장', `<b class="num">${p.hosted}회</b> 완료 · 미주문 <b class="num">${p.unordered}회</b>`],
      ['참여', `<b class="num">${p.joined}회</b> 완료`],
      ['지연 기록', `송금 <b class="num">${p.late}회</b> · 수령 <b class="num">${p.noshow}회</b>`],
    ])}
    <p class="note lock">${icon('lock', 14)}이름·학번·연락처는 다른 사람에게 보이지 않아요</p>`;
}

function sheetNoti(s) {
  const me = meOf(s);
  const rows = s.rooms.filter((r) => findMember(r, me))
    .flatMap((r) => r.log.map((l) => ({ at: l.at, text: l.text, store: storeOf(r).name, id: r.id })))
    .sort((a, b) => b.at - a.at).slice(0, 12)
    .map((l) => `<li><button data-act="open" data-arg="${l.id}"><time class="num">${hhmm(l.at)}</time>
      <span><b>${l.store}</b>${esc(l.text)}</span></button></li>`).join('');
  const body = rows ? `<ul class="noti">${rows}</ul>`
    : '<p class="empty">아직 알림이 없어요. 모집에 참여하면 진행 상황이 여기에 쌓여요</p>';
  return `<h2 class="bs-title">알림</h2>${body}`;
}

/** 아래에서 올라오는 시트. s.sheet = 'host:B' | 'rules' | 'noti'. */
function renderSheet(s) {
  if (!s.sheet) return '';
  const [type, arg] = s.sheet.split(':');
  const body = type === 'host' ? sheetHost(s, arg) : (type === 'rules' ? sheetRules() : sheetNoti(s));
  return `<div class="bs-back" data-act="sheetClose"></div>
    <section class="bs" role="dialog" aria-modal="true">
      <button class="bs-close icon-btn" data-act="sheetClose" aria-label="닫기">${icon('x', 20)}</button>${body}</section>`;
}

/* ---------- 마이 탭 ---------- */
function myRow(ic, title, desc, act, arg) {
  return `<li><button class="my-row" data-act="${act}" ${arg ? `data-arg="${arg}"` : ''}>${icon(ic, 20)}
    <span><b>${title}</b><small>${desc}</small></span>${icon('next', 16)}</button></li>`;
}

function screenMy(s) {
  const me = meOf(s);
  const p = PROFILES[me];
  const via = me === 'A' ? (s.user.via || 'mail') : p.via;
  const hostRow = canHost(s)
    ? myRow('card', '방장 인증·받을 계좌', `예금주 ${p.holder} · 학생증 이름과 일치`, 'sheet', `host:${me}`)
    : myRow('card', '방장 인증·받을 계좌', '모집을 열려면 학생증과 계좌를 확인해요', 'hostVerify');
  return `${appbar('마이', 'MY', { noBack: true })}
  <div class="pad">
    <section class="block my-prof">${avatar(me, 'lg')}<div><h2>${PEOPLE[me]}</h2>
      <p>${vbadge()}<span class="muted">${DORMS[s.user.dorm].name}</span></p></div></section>
    <ul class="trust-stats wide">
      <li><b class="num">${p.joined}</b><span>참여</span></li><li><b class="num">${p.hosted}</b><span>방장</span></li>
      <li><b class="num">${p.late}</b><span>송금 지연</span></li><li><b class="num">${p.noshow}</b><span>수령 지연</span></li>
    </ul>
    <ul class="my-list">
      ${myRow('mail', '학생 인증', `${VIA_LABEL[via]} · 인증 완료`, 'sheet', `host:${me}`)}
      ${hostRow}
      ${myRow('shield', '처리 기준', '미송금 · 방장 미주문 · 수령 지연', 'sheet', 'rules')}
      ${myRow('bell', '알림', '마감 · 송금 · 도착', 'sheet', 'noti')}
      ${myRow('help', '문의하기', '운영자 오픈채팅으로 연결', 'ask')}
    </ul>
    <button class="link center" data-act="authReset">인증 다시 하기</button>
  </div>`;
}
