'use strict';
/* 계산·포맷 순수 함수. 규칙 정본: harness/PRODUCT.md '계산 규칙'.
 * - 1인 배달비 = 배달비 ÷ 인원, 원 단위 버림
 * - 1인 결제액 = 내 메뉴 금액 + 1인 배달비
 * - 버림으로 남는 1~2원은 방장 몫에 더한다 (12/11 결정안) */

/** @param {number} fee @param {number} count @returns {number} */
function calcShare(fee, count) {
  return count > 0 ? Math.floor(fee / count) : 0;
}

/** 버림으로 남는 금액. @returns {number} */
function calcRemainder(fee, count) {
  return count > 0 ? fee - calcShare(fee, count) * count : 0;
}

function storeOf(room) { return STORES[room.storeId]; }

function priceOf(storeId, menuId) {
  const found = STORES[storeId].menu.find((m) => m.id === menuId);
  return found ? found.price : 0;
}

/** @param {string} storeId @param {Object<string, number>} items @returns {number} */
function itemsTotal(storeId, items) {
  return Object.keys(items).reduce((sum, id) => sum + priceOf(storeId, id) * items[id], 0);
}

function itemsText(storeId, items) {
  const parts = Object.keys(items).map((id) => {
    const found = STORES[storeId].menu.find((m) => m.id === id);
    return found ? `${found.name} ${items[id]}` : '';
  });
  return parts.filter(Boolean).join(', ') || '메뉴 없음';
}

/** 수량 변경 (새 객체 반환, 0이면 키 제거). */
function setQty(items, id, delta) {
  const qty = Math.max(0, Math.min(MAX_QTY, (items[id] || 0) + delta));
  const rest = Object.fromEntries(Object.entries(items).filter(([key]) => key !== id));
  return qty > 0 ? { ...rest, [id]: qty } : rest;
}

const isActive = (m) => m.status !== 'dropped' && m.status !== 'cancelled';
const activeMembers = (room) => room.members.filter(isActive);
const activeCount = (room) => activeMembers(room).length;
const findMember = (room, id) => room.members.find((m) => m.id === id) || null;
const guestsActive = (room) => activeMembers(room).filter((m) => m.status !== 'host');

function roomShare(room) {
  return calcShare(storeOf(room).fee, activeCount(room));
}

/** 이 사람이 내야 할 돈. 방장은 버림으로 남는 금액까지 낸다. */
function memberDue(room, m) {
  const base = itemsTotal(room.storeId, m.items) + roomShare(room);
  const extra = m.status === 'host' ? calcRemainder(storeOf(room).fee, activeCount(room)) : 0;
  return base + extra;
}

/** 재계산으로 생긴 차액 (이미 보낸 돈보다 내야 할 돈이 커졌을 때). */
function owedDiff(room, m) {
  if (m.status === 'host' || !isActive(m) || m.paid === 0) return 0;
  return Math.max(0, memberDue(room, m) - m.paid);
}

function orderTotal(room) {
  const menus = activeMembers(room).reduce((sum, m) => sum + itemsTotal(room.storeId, m.items), 0);
  return menus + storeOf(room).fee;
}

/** 메뉴 합계 (배달비 제외). 가게 최소주문금액과 비교한다. */
function menuTotal(room) {
  return orderTotal(room) - storeOf(room).fee;
}

function isHotRoom(room) {
  const hot = storeOf(room).hot;
  return Boolean(hot) && room.deadline >= hot.from;
}

function readyToOrder(room) {
  const guests = guestsActive(room);
  return room.status === 'paying'
    && activeCount(room) >= room.min
    && guests.length > 0
    && guests.every((m) => m.status === 'confirmed' && owedDiff(room, m) === 0);
}

/* ---------- 포맷 ---------- */
function won(n) { return `${Math.round(n).toLocaleString('ko-KR')}원`; }

function hhmm(sec) {
  const totalMin = Math.floor(sec / 60);
  const h = Math.floor(totalMin / 60) % 24;
  return `${String(h).padStart(2, '0')}:${String(totalMin % 60).padStart(2, '0')}`;
}

function mmss(sec) {
  const s = Math.max(0, Math.ceil(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function leftText(sec) {
  if (sec <= 0) return '마감 시각 지남';
  const mins = Math.ceil(sec / 60);
  return mins >= 60 ? `${Math.floor(mins / 60)}시간 ${mins % 60}분 남음` : `${mins}분 남음`;
}

function esc(text) {
  return String(text).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}
