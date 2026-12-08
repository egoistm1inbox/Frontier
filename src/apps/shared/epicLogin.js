// Sign-in flows for Frontier Online (Epic Online Services). Each flow is a modal that walks through what the real
// EOS login shows for that credential type, then hands the result to the account service.
import { OS } from '../../os/system.js';
import { h, icon, clear, button } from '../../os/ui.js';
import { LOGIN_METHODS, CONNECT_PLATFORMS } from '../../services/account.js';

const A = () => OS.services.account;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const nameFrom = (email) => cap(email.split('@')[0].replace(/[^a-z0-9_]/gi, '').slice(0, 16) || 'Driver');

/** Modal shell: returns { box, body, close, done } — `done(v)` resolves the flow. */
function modal(title, { wide = false, url = null } = {}) {
  let resolve; const p = new Promise((r) => { resolve = r; });
  let settled = false;
  const { scrim, close } = OS.ui._scrim((v) => { if (!settled) { settled = true; resolve(v ?? null); } });
  const body = h('div', { class: 'ep-body' });
  const box = h('div', { class: `ep-modal ${wide ? 'wide' : ''}` },
    url ? h('div', { class: 'ep-url' }, icon('lock', 16), h('span', null, url), h('button', { class: 'ep-x', title: 'Close', onClick: () => close(null) }, icon('close', 20)))
      : h('div', { class: 'ep-head' }, h('b', null, title), h('button', { class: 'ep-x', title: 'Close', onClick: () => close(null) }, icon('close', 22))),
    body);
  scrim.append(box);
  return { box, body, close, done: (v) => close(v), promise: p };
}
/** Spinner step that names the EOS calls being made. */
async function working(body, lines) {
  const list = h('div', { class: 'ep-steps' });
  clear(body).append(h('div', { class: 'ep-spin' }), list);
  for (const l of lines) { list.append(h('div', { class: 'ep-step' }, icon('check', 18), h('code', null, l))); await wait(420); }
}
const wordmark = () => h('div', { class: 'ep-mark' }, h('span', { class: 'ep-shield' }, 'E'), h('div', null, h('b', null, 'Epic Games'), h('span', null, 'Account')));

// ---------------------------------------------------------------------------------------------------------
export async function signIn(methodId) {
  const flow = { accountPortal, deviceCode, exchangeCode, persistentAuth, connect, developer }[methodId];
  if (!flow) return null;
  try {
    const s = await flow();
    if (s) { OS.ui.toast(`Signed in as ${s.displayName}`); OS.audio?.uiSound?.('unlock'); }
    return s;
  } catch (e) { OS.ui.toast(e.message || 'Sign-in failed'); return null; }
}

async function accountPortal() {
  if (A().liveMode) {
    const m = modal('Epic Games sign-in');
    m.body.append(wordmark(), h('div', { class: 'ep-spin' }), h('p', { class: 'ep-p' }, 'Finish signing in in the Epic Games window…'));
    try { const s = await A().loginWeb(); m.done(true); return s; } catch (e) { m.done(null); throw e; }
  }
  const m = modal('', { url: 'https://www.epicgames.com/id/login' });
  let remember = true, picked = null;
  const providers = [['email', 'Sign in with Epic Games', 'person'], ['google', 'Google', 'globe'], ['apple', 'Apple', 'phone'], ['steam', 'Steam', 'controller'], ['psn', 'PlayStation', 'controller'], ['xbl', 'Xbox', 'controller'], ['nintendo', 'Nintendo', 'controller']];
  const step1 = () => clear(m.body).append(wordmark(), h('h2', { class: 'ep-h' }, 'Sign in'),
    h('div', { class: 'ep-prov' }, ...providers.map(([id, label, ic], i) => h('button', { class: `ep-pbtn ${i ? '' : 'main'}`, onClick: () => (id === 'email' ? step2() : (picked = label, step3(`${OS.settings.get('driverName')}`))) }, icon(ic, 20), h('span', null, i ? label : label)))),
    h('p', { class: 'ep-fine' }, 'Frontier uses Epic Online Services for sign-in, friends, lobbies, cloud saves and stats. This is the Epic Account Portal (EOS_LCT_AccountPortal).'));
  const step2 = () => {
    const email = h('input', { class: 'field', type: 'email', placeholder: 'Email address', value: '' });
    const pw = h('input', { class: 'field', type: 'password', placeholder: 'Password' });
    const err = h('div', { class: 'ep-err' });
    const rem = h('label', { class: 'ep-check' }, h('input', { type: 'checkbox', checked: remember, onchange: (e) => { remember = e.target.checked; } }), 'Remember me');
    const go = () => { if (!/^\S+@\S+\.\S+$/.test(email.value)) { err.textContent = 'Enter a valid email address'; return; } if (pw.value.length < 4) { err.textContent = 'Enter your password'; return; } step3(nameFrom(email.value), email.value); };
    pw.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') go(); });
    email.addEventListener('keydown', (e) => e.stopPropagation());
    clear(m.body).append(wordmark(), h('h2', { class: 'ep-h' }, 'Sign in with Epic Games'), email, pw, err, rem,
      h('div', { class: 'ep-row' }, button('Back', { variant: 'text', onClick: step1 }), button('Sign in', { onClick: go })),
      h('p', { class: 'ep-fine' }, 'Demo mode: any email and password work. Set an EOS client in Developer options for the live Epic page.'));
    setTimeout(() => email.focus(), 60);
  };
  const step3 = (displayName, email = null) => {
    clear(m.body).append(wordmark(), h('h2', { class: 'ep-h' }, 'Frontier OS wants to access your account'),
      h('div', { class: 'ep-who' }, h('span', { class: 'ep-av' }, displayName[0]), h('div', null, h('b', null, displayName), h('span', null, email || `via ${picked}`))),
      h('div', { class: 'ep-scopes' }, ...[['person', 'Basic profile', 'Display name and account ID'], ['users', 'Friends list', 'See which friends play Frontier'], ['globe', 'Online presence', 'Show friends when you are driving'], ['location', 'Country', 'Pick nearby race servers']].map(([ic, t, s]) => h('div', { class: 'ep-scope' }, icon(ic, 20), h('div', null, h('b', null, t), h('span', null, s))))),
      h('div', { class: 'ep-row' }, button('Cancel', { variant: 'text', onClick: () => m.done(null) }), button('Allow', { onClick: () => finish(displayName, email) })));
  };
  const finish = async (displayName, email) => {
    await working(m.body, ['EOS_Auth_Login · EOS_LCT_AccountPortal', 'EOS_Auth_CopyIdToken', 'EOS_Connect_Login · EOS_ECT_EPIC_ID_TOKEN', 'EOS_Presence_SetPresence']);
    m.done(A().completeLogin({ method: 'accountPortal', displayName, email: email || `${displayName.toLowerCase()}@${(picked || 'epic').toLowerCase().replace(/\s/g, '')}.id`, remember, linked: picked ? [picked] : [] }));
  };
  step1();
  return m.promise;
}

async function deviceCode() {
  const m = modal('Sign in with your phone');
  const code = Array.from({ length: 8 }, () => 'BCDFGHJKLMNPQRSTVWXZ23456789'[Math.floor(Math.random() * 28)]).join('').replace(/(.{4})/, '$1-');
  // QR-style block pattern (decorative; a native build renders the verification URI as a real QR code)
  let seed = [...code].reduce((a, c) => a * 31 + c.charCodeAt(0), 7) >>> 0; const R = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const cells = []; const n = 25;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const finder = (x < 7 && y < 7) || (x > n - 8 && y < 7) || (x < 7 && y > n - 8); if (finder) continue; if (R() < 0.47) cells.push(`<rect x="${x}" y="${y}" width="1" height="1"/>`); }
  const fnd = (x, y) => `<rect x="${x}" y="${y}" width="7" height="7"/><rect x="${x + 1}" y="${y + 1}" width="5" height="5" fill="#fff"/><rect x="${x + 2}" y="${y + 2}" width="3" height="3"/>`;
  const qr = `<svg viewBox="-2 -2 ${n + 4} ${n + 4}" shape-rendering="crispEdges"><rect x="-2" y="-2" width="${n + 4}" height="${n + 4}" fill="#fff"/><g fill="#111">${cells.join('')}${fnd(0, 0)}${fnd(n - 7, 0)}${fnd(0, n - 7)}</g></svg>`;
  let left = 600; const timer = h('b', null, '10:00'), bar = h('i');
  const iv = setInterval(() => { left--; timer.textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`; bar.style.width = (left / 600 * 100) + '%'; if (left <= 0) { clearInterval(iv); m.done(null); OS.ui.toast('The code expired'); } }, 1000);
  const approve = async () => {
    clearInterval(iv); clearTimeout(auto);
    await working(m.body, ['EOS_Auth_Login · EOS_LCT_DeviceCode (approved)', 'EOS_Connect_Login · EOS_ECT_EPIC_ID_TOKEN']);
    const name = OS.settings.get('driverName');
    m.done(A().completeLogin({ method: 'deviceCode', displayName: name, email: `${name.toLowerCase()}@epicgames.id`, remember: true }));
  };
  m.body.append(h('div', { class: 'ep-dev' },
    h('div', { class: 'ep-qr', html: qr }),
    h('div', { class: 'ep-devtxt' },
      h('p', { class: 'ep-p' }, 'On your phone or computer go to'), h('div', { class: 'ep-big-url' }, 'epicgames.com/activate'),
      h('p', { class: 'ep-p' }, 'and enter this code'), h('div', { class: 'ep-code' }, code),
      h('div', { class: 'ep-timer' }, h('span', null, 'Expires in '), timer, h('div', { class: 'ep-bar' }, bar)),
      h('div', { class: 'ep-waiting' }, h('span', { class: 'ep-dot' }), 'Waiting for you to approve…'))),
    h('div', { class: 'ep-row' }, button('Cancel', { variant: 'text', onClick: () => m.done(null) }), button('Simulate approval (demo)', { variant: 'tonal', onClick: approve })));
  const auto = setTimeout(approve, 14000);
  const r = await m.promise; clearInterval(iv); clearTimeout(auto); return r;
}

async function exchangeCode() {
  const m = modal('Epic Games Launcher');
  const q = new URLSearchParams(location.search), pre = q.get('AUTH_PASSWORD') || q.get('exchange_code') || '';
  const input = h('input', { class: 'field ep-mono', placeholder: 'Exchange code', value: pre });
  input.addEventListener('keydown', (e) => e.stopPropagation());
  const go = async () => {
    if (input.value.trim().length < 6) { OS.ui.toast('Paste the exchange code from the launcher'); return; }
    await working(m.body, ['EOS_Auth_Login · EOS_LCT_ExchangeCode', 'EOS_Connect_Login · EOS_ECT_EPIC_ID_TOKEN']);
    const name = OS.settings.get('driverName');
    m.done(A().completeLogin({ method: 'exchangeCode', displayName: name, email: `${name.toLowerCase()}@epicgames.id`, remember: false }));
  };
  m.body.append(h('p', { class: 'ep-p' }, 'When the Epic Games Launcher starts Frontier it passes a one-time code (-AUTH_TYPE=exchangecode -AUTH_PASSWORD=<code>). It is read automatically; you can also paste one here.'),
    input, h('div', { class: 'ep-row' }, button('Cancel', { variant: 'text', onClick: () => m.done(null) }), button('Use a demo code', { variant: 'text', onClick: () => { input.value = Math.random().toString(16).slice(2, 18); } }), button('Sign in', { onClick: go })));
  return m.promise;
}

async function persistentAuth() {
  if (!A().hasRemembered) throw new Error('No remembered sign-in on this device yet');
  const m = modal('Remembered sign-in');
  await working(m.body, ['EOS_Auth_Login · EOS_LCT_PersistentAuth (refresh token)', 'EOS_Connect_Login · EOS_ECT_EPIC_ID_TOKEN']);
  const s = A().loginPersistent(); m.done(s); return s;
}

async function connect() {
  const m = modal('Platform account only');
  m.body.append(h('p', { class: 'ep-p' }, 'Signs in through the EOS Connect interface with your platform account and creates a Product User ID. Progress, lobbies, cloud saves and stats work; Epic friends and presence need an Epic account.'),
    h('div', { class: 'ep-plat' }, ...CONNECT_PLATFORMS.map((p) => h('button', { class: 'ep-pbtn', onClick: async () => {
      await working(m.body, [`Platform token · ${p.ect}`, `EOS_Connect_Login · ${p.ect}`, p.id === 'device' ? 'EOS_Connect_CreateDeviceId' : 'EOS_Connect_CreateUser (first sign-in)']);
      m.done(A().completeLogin({ method: 'connect', displayName: `${OS.settings.get('driverName')}`, epic: false, platform: p.id, remember: true }));
    } }, icon(p.id === 'device' ? 'car' : 'controller', 20), h('span', null, p.name), h('code', null, p.ect.replace('EOS_ECT_', ''))))),
    h('div', { class: 'ep-row' }, button('Cancel', { variant: 'text', onClick: () => m.done(null) })));
  return m.promise;
}

async function developer() {
  const m = modal('Developer Authentication Tool');
  const host = h('input', { class: 'field ep-mono', value: 'localhost:6547', placeholder: 'host:port' });
  const cred = h('input', { class: 'field ep-mono', value: 'dev-driver', placeholder: 'Credential name' });
  [host, cred].forEach((i) => i.addEventListener('keydown', (e) => e.stopPropagation()));
  m.body.append(h('p', { class: 'ep-p' }, 'Run the EOS DevAuthTool from the SDK, sign in there, and give the credential a name. Development builds only.'),
    h('label', { class: 'ep-lab' }, 'Host', host), h('label', { class: 'ep-lab' }, 'Credential name', cred),
    h('div', { class: 'ep-row' }, button('Cancel', { variant: 'text', onClick: () => m.done(null) }), button('Sign in', { onClick: async () => {
      await working(m.body, [`EOS_Auth_Login · EOS_LCT_Developer (${host.value})`, 'EOS_Connect_Login · EOS_ECT_EPIC_ID_TOKEN']);
      m.done(A().completeLogin({ method: 'developer', displayName: cred.value || 'dev', email: `${(cred.value || 'dev').toLowerCase()}@dev.local`, remember: false }));
    } })));
  return m.promise;
}

export { LOGIN_METHODS };
