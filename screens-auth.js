'use strict';
/* 가천대 학생 인증 (온보딩). 클릭 프로토타입이라 실제 메일 발송·학생증 판독은 하지 않는다.
 * 흐름: 시작 → 인증 방법 → (학교 메일: 아이디 → 숫자 6자리) 또는 (학생증: 올리기 → 운영자 확인) → 생활관 → 홈.
 * 참여자는 여기까지만, 방장(돈을 받는 사람)은 모집 열기에서 학생증·계좌 예금주를 한 번 더 확인한다. */

const AUTH_BACK = { method: 'welcome', mail: 'method', code: 'mail', card: 'method', review: 'card', dorm: 'method' };
const validMailId = (id) => /^[a-z0-9][a-z0-9._-]{2,29}$/i.test(id || '');
const validCode = (code) => /^\d{6}$/.test(code || '');
/** 입력 칸 값에 따라 켜지는 버튼 (data-need). 다시 그리지 않고 disabled만 바꾼다. */
const AUTH_VALID = { email: (u) => validMailId(u.email), code: (u) => validCode(u.code) };

function authSteps(n) {
  const names = ['인증 방법', '확인', '생활관'];
  return `<ol class="a-steps" aria-label="인증 ${n}/3단계">${names.map((t, i) => `<li class="${i < n ? 'on' : ''}">${t}</li>`).join('')}</ol>`;
}

function needBtn(act, label, need, user) {
  return `<button class="btn primary" data-act="${act}" data-need="${need}" ${AUTH_VALID[need](user) ? '' : 'disabled'}>${label}</button>`;
}

function screenWelcome() {
  const fee = 4000;
  const rows = [1, 2, 3, 4].map((n) => `<li class="${n === 4 ? 'on' : ''}"><span class="num">${n}명</span>
    <span class="w-bar"><i style="width:${Math.round((calcShare(fee, n) / fee) * 100)}%"></i></span><b class="num">${won(calcShare(fee, n))}</b></li>`).join('');
  const point = (ic, title, desc) => `<li>${icon(ic, 22)}<div><b>${title}</b><span>${desc}</span></div></li>`;
  return `<div class="auth welcome">
    <div class="w-hero"><p class="w-mark">같이시켜요</p>
      <h1>같은 기숙사 사람과<br>배달비를 나눠요</h1>
      <ul class="w-ladder" aria-label="배달비 ${won(fee)}을 나누는 예시">${rows}</ul>
      <p class="note">배달비 ${won(fee)} 기준 · 인원이 늘수록 1인 배달비가 내려가요</p></div>
    <ul class="w-points">
      ${point('shield', '가천대 인증을 마친 기숙사생만', '모집을 열고 참여할 수 있어요')}
      ${point('users', '송금을 마친 사람만 주문에 참여', `마감 후 ${mins(PAY_WINDOW)} 안에 보내야 자리가 확정돼요`)}
      ${point('receipt', '주문 화면과 송금 기록이 남아요', '방장이 주문하지 않으면 먼저 돌려드려요')}
    </ul>
  </div>
  ${cta(btn('authGo', '가천대 학생 인증하고 시작', { arg: 'method' }))}`;
}

function authPick(arg, ic, title, tag, desc) {
  return `<button class="pick" data-act="authGo" data-arg="${arg}">${icon(ic, 26)}
    <span><b>${title}${tag ? `<em>${tag}</em>` : ''}</b><small>${desc}</small></span>${icon('next')}</button>`;
}

function screenAuthMethod() {
  return `${appbar('가천대 학생 인증', '인증 1/3', { backAct: 'authBack' })}
  <div class="pad auth-pad">${authSteps(1)}
    <h2 class="auth-title">어떤 방법으로 인증할까요?</h2>
    ${authPick('mail', 'mail', '학교 메일로 인증', '추천', '메일로 숫자 6자리를 받아요 · 약 1분')}
    ${authPick('card', 'idcard', '모바일 학생증으로 인증', '', '운영자가 학생증을 확인해요 · 최대 10분')}
    <p class="note lock">${icon('lock', 14)}이름·학번은 다른 사람에게 보이지 않아요. 닉네임과 인증 배지만 보여요</p>
  </div>`;
}

function screenAuthMail(s) {
  return `${appbar('학교 메일 인증', '인증 2/3', { backAct: 'authBack' })}
  <div class="pad auth-pad">${authSteps(2)}
    <h2 class="auth-title">학교 메일 주소를 알려 주세요</h2>
    <label class="field"><span>학교 메일</span>
      <div class="mail-in"><input name="email" data-field="email" data-enter="authSend" data-autofocus type="text" inputmode="email"
        autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="아이디" value="${esc(s.user.email)}" aria-label="학교 메일 아이디">
        <b>@${MAIL_DOMAIN}</b></div></label>
    <p class="note">가천대 메일로만 인증할 수 있어요. 메일 주소는 인증에만 써요</p>
  </div>
  ${cta(needBtn('authSend', '인증 메일 보내기', 'email', s.user))}`;
}

function screenAuthCode(s) {
  return `${appbar('학교 메일 인증', '인증 2/3', { backAct: 'authBack' })}
  <div class="pad auth-pad">${authSteps(2)}
    <h2 class="auth-title">메일로 받은 숫자 6자리</h2>
    <p class="auth-sub"><b>${esc(s.user.email)}@${MAIL_DOMAIN}</b>로 보냈어요</p>
    <label class="field"><span>인증 숫자</span>
      <input name="code" class="code-in num" data-field="code" data-enter="authVerify" data-autofocus type="text" inputmode="numeric"
        autocomplete="one-time-code" maxlength="6" placeholder="000000" value="${esc(s.user.code)}" aria-label="인증 숫자 6자리"></label>
    <button class="link" data-act="authSend">메일 다시 보내기</button>
  </div>
  ${cta(needBtn('authVerify', '확인', 'code', s.user))}`;
}

function screenAuthCard(s) {
  const reviewing = s.user.step === 'review';
  const body = reviewing
    ? statusLine('wait', '확인 중', '운영자가 학생증을 확인하고 있어요 · 끝나면 알림을 보내드려요')
    : `<button class="upload" data-act="authCard">${icon('upload', 24)}<b>모바일 학생증 화면 올리기</b>
        <span>이름·학과·학번이 보이게 캡처해 주세요</span></button>`;
  return `${appbar('학생증 인증', '인증 2/3', { backAct: 'authBack' })}
  <div class="pad auth-pad">${authSteps(2)}
    <h2 class="auth-title">${reviewing ? '학생증을 받았어요' : '모바일 학생증을 올려 주세요'}</h2>
    ${body}
    <p class="note lock">${icon('lock', 14)}확인이 끝나면 사진은 바로 지워요. 이름은 방장 계좌의 예금주 확인에만 써요</p>
  </div>`;
}

function screenAuthDorm(s) {
  const dorms = DORMS.map((d, i) => `<button class="opt ${s.user.dorm === i ? 'on' : ''}" data-act="authDorm" data-arg="${i}"
    aria-pressed="${s.user.dorm === i}" ${d.open ? '' : 'disabled'}>${d.name}<small>${d.note}</small></button>`).join('');
  return `${appbar('생활관 선택', '인증 3/3', { backAct: 'authBack' })}
  <div class="pad auth-pad">${authSteps(3)}
    <h2 class="auth-title">어느 생활관에 사나요?</h2>
    <p class="auth-sub">같은 생활관 모집만 보여요. 수령 장소도 그 생활관 로비예요</p>
    <div class="opts col">${dorms}</div>
    <div class="nick">${avatar('A')}<div><b>${PEOPLE.A}</b><small>닉네임이에요. 이름 대신 이것만 보여요</small></div>${vbadge()}</div>
  </div>
  ${cta(btn('authDone', '시작하기'))}`;
}

function screenAuth(s) {
  const step = s.user.step;
  if (step === 'method') return screenAuthMethod();
  if (step === 'mail') return screenAuthMail(s);
  if (step === 'code') return screenAuthCode(s);
  if (step === 'card' || step === 'review') return screenAuthCard(s);
  if (step === 'dorm') return screenAuthDorm(s);
  return screenWelcome();
}
