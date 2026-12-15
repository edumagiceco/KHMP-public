'use strict';
const $ = (id) => document.getElementById(id);
function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined && text !== null) node.textContent = text;
  if (className) node.className = className;
  return node;
}
function clear(node) {
  node.replaceChildren();
  return node;
}
async function api(path, body) {
  const response = await siteRequest(
    path,
    body === undefined
      ? {}
      : {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-KHMP-Request': '1' },
          body: JSON.stringify(body),
        },
  );
  const data = await response.json();
  if (!response.ok) throw new Error(data.message || `요청 실패 (${response.status})`);
  return data;
}
function formatTime(value) {
  return new Date(value).toLocaleString('ko-KR', {
    timeZone: 'Asia/Seoul',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

// The official Codex CLI owns sign-in. No account identifiers or credentials enter the page.
function subscriptionAccess(initial, changed, endpoint = '/api/mvp/terra/') {
  const box = el('div', null, 'terra-access');
  const label = el('span');
  label.role = 'status';
  const login = el('button', 'ChatGPT 로그인');
  const refresh = el('button', '인증 다시 확인');
  login.type = refresh.type = 'button';
  box.append(label, login, refresh);
  function set(state) {
    label.textContent = state;
    login.hidden = state !== 'ChatGPT 로그인 필요';
    refresh.hidden = ![
      'ChatGPT 로그인 필요',
      '로그인 진행 중',
      'ChatGPT 인증으로 변경 필요',
      'Codex 상태 확인 실패',
      'Codex 설치 필요',
      'Terra 지원 CLI 필요',
    ].includes(state);
    if (state === '로그인 진행 중') label.textContent = '열린 브라우저에서 로그인한 뒤 인증을 다시 확인하세요.';
    if (state === 'ChatGPT 인증으로 변경 필요')
      label.textContent = '현재 인증 방식은 구독이 아닙니다. Codex에서 ChatGPT 계정으로 로그인하세요.';
  }
  async function check(action) {
    login.disabled = refresh.disabled = true;
    try {
      const info = await api(endpoint + action, {});
      set(info.status);
      changed(info.status);
    } catch (e) {
      label.textContent = e.message;
      refresh.hidden = false;
    } finally {
      login.disabled = refresh.disabled = false;
    }
  }
  login.onclick = () => check('login');
  refresh.onclick = () => check('status');
  set(initial);
  return box;
}
