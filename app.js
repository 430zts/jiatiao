// 假条管理 - 主逻辑
// 数据来源有两种：接了 Supabase 就共用数据库，没接就只存在本机浏览器里。
// 密码不存明文，只存 SHA-256 哈希。管理员初始密码 123456，进后台马上改掉。

const WORK_TYPES = {
  zhixqin: { label: '执勤', amount: 2 },
  paishe: { label: '拍摄出勤', amount: 2 },
  bangmang: { label: '帮忙干活', amount: null } // 申报时自己选 1-5 张
};
const DEFAULT_ADMIN_HASH = '8d969eef6ecad3c29a3a629280e686cf0c3f5d5a86aff3ca12020c923adc6c92'; // 123456

let sb = null;
let useSupabase = false;
let S = { members: [], reports: [], slots: [], grabs: [], ledger: [], adminHash: DEFAULT_ADMIN_HASH };
let view = 'member';
let meId = sessionStorage.getItem('jiatiao_me') || '';
let adminUnlocked = sessionStorage.getItem('jiatiao_admin') === '1';

function uid() {
  // Supabase 的 id 列是 uuid 类型，必须用标准 UUID 格式，本机模式也能用
  if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
    const r = Math.random() * 16 | 0;
    return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16);
  });
}
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function $(id) { return document.getElementById(id); }
function todayStr() { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }

async function hashPw(pw) {
  try {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(pw)));
    return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
  } catch (e) {
    let h = 5381; const s = String(pw);
    for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
    return 'fallback-' + h.toString(16);
  }
}

// ---------- 数据层 ----------
function loadLocal() {
  try {
    const raw = localStorage.getItem('jiatiao_local_v1');
    if (raw) { const d = JSON.parse(raw); S = Object.assign(S, d); }
  } catch (e) {}
}
function saveLocal() {
  try { localStorage.setItem('jiatiao_local_v1', JSON.stringify(S)); } catch (e) {}
}
async function loadAll() {
  const cfg = (window.JIATIAO_CONFIG || {});
  if (cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY && window.supabase) {
    try {
      sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY);
      const [m, r, s, g, l, st] = await Promise.all([
        sb.from('members').select('*').order('created_at'),
        sb.from('work_reports').select('*').order('created_at', { ascending: false }),
        sb.from('slots').select('*').order('created_at', { ascending: false }),
        sb.from('grabs').select('*').order('created_at'),
        sb.from('ledger').select('*').order('created_at', { ascending: false }),
        sb.from('settings').select('*').eq('key', 'admin_password_hash')
      ]);
      if (m.error || r.error || s.error || g.error || l.error) throw new Error('数据库表还没建好，请先在 Supabase 里运行 supabase-schema.sql');
      useSupabase = true;
      S.members = m.data || []; S.reports = r.data || []; S.slots = s.data || [];
      S.grabs = g.data || []; S.ledger = l.data || [];
      S.adminHash = (st.data && st.data[0] && st.data[0].value) || DEFAULT_ADMIN_HASH;
    } catch (e) {
      useSupabase = false; sb = null; loadLocal();
      alert('数据库连接失败，先用本机模式：' + e.message);
    }
  } else {
    loadLocal();
  }
  await cleanOldLedger();
  updateBanner();
}
// 假条流水只保留 7 天：每条流水满 7 天就自动清除。
// 余额存在成员表里，删流水不影响每个人的假条张数。
// 网站没有后台定时任务，所以每次打开网站、每次刷新数据时顺手清一次，
// 只要有人打开网站，满 7 天的流水就会被删掉，页面上也不会再显示。
async function cleanOldLedger() {
  const cutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const old = S.ledger.filter(l => new Date(l.created_at).getTime() <= cutoff);
  if (!old.length) return;
  S.ledger = S.ledger.filter(l => new Date(l.created_at).getTime() > cutoff);
  try {
    if (useSupabase && sb) {
      await sb.from('ledger').delete().in('id', old.map(x => x.id));
    } else {
      saveLocal();
    }
  } catch (e) { /* 这次没删掉也没关系，下次打开网站还会再清，页面上已经不显示了 */ }
}
function updateBanner() {
  const b = $('banner');
  if (useSupabase) { b.textContent = '已接数据库，所有手机共用数据'; b.className = 'banner ok'; }
  else { b.textContent = '未接数据库，仅本机可用 — 按 README 接上 Supabase 后，所有手机才能共用'; b.className = 'banner'; }
}

// Supabase 写入后重新拉一遍；本机模式直接保存
async function persist() { if (useSupabase) { await loadAll(); } else { saveLocal(); } renderAll(); }
async function dbInsert(table, row) {
  if (useSupabase) { const { error } = await sb.from(table).insert(row); if (error) throw error; }
  else { S[table === 'work_reports' ? 'reports' : table].push(row); saveLocal(); }
}
async function dbUpdate(table, id, patch) {
  if (useSupabase) { const { error } = await sb.from(table).update(patch).eq('id', id); if (error) throw error; }
  else {
    const arr = S[table === 'work_reports' ? 'reports' : table];
    const it = arr.find(x => x.id === id); if (it) Object.assign(it, patch); saveLocal();
  }
}
async function dbDelete(table, id) {
  if (useSupabase) { const { error } = await sb.from(table).delete().eq('id', id); if (error) throw error; }
  else {
    const key = table === 'work_reports' ? 'reports' : table;
    S[key] = S[key].filter(x => x.id !== id); saveLocal();
  }
}
async function setAdminHash(hash) {
  S.adminHash = hash;
  if (useSupabase) { await sb.from('settings').upsert({ key: 'admin_password_hash', value: hash }); }
  else saveLocal();
}

function me() { return S.members.find(m => m.id === meId) || null; }
function typeLabel(t) { return (WORK_TYPES[t] || { label: t + '（旧）' }).label; }
function slotOpenAt(slot) { return new Date(slot.date + 'T' + slot.open_time + ':00'); }
function slotIsOpen(slot) { return slot.status !== 'closed' && new Date() >= slotOpenAt(slot); }
function activeGrabs(slotId) { return S.grabs.filter(g => g.slot_id === slotId && !g.cancelled); }

// ---------- 切换端 ----------
function switchView(v) {
  view = v;
  $('view-member').style.display = v === 'member' ? '' : 'none';
  $('view-grab').style.display = v === 'grab' ? '' : 'none';
  $('view-admin').style.display = v === 'admin' ? '' : 'none';
  $('tab-member').classList.toggle('active', v === 'member');
  $('tab-grab').classList.toggle('active', v === 'grab');
  $('tab-admin').classList.toggle('active', v === 'admin');
  renderAll();
}

// ---------- 登录 / 注册切换 ----------
function switchAuth(mode) {
  $('login-box').style.display = mode === 'login' ? '' : 'none';
  $('self-add-box').style.display = mode === 'register' ? '' : 'none';
  $('auth-tab-login').classList.toggle('active', mode === 'login');
  $('auth-tab-register').classList.toggle('active', mode === 'register');
  if (mode === 'register') $('auth-tab-register').classList.remove('secondary');
  else $('auth-tab-register').classList.add('secondary');
}
// ---------- 成员身份 ----------
function renderIdentity() {
  const box = $('identity-box');
  const m = me();
  if (!m) {
    box.innerHTML = '<p>还没选身份。先在下面加名字，或者选一个已有的名字，输密码进入。</p>' +
      '<label>选名字</label><select id="identity-select">' +
      S.members.map(x => '<option value="' + x.id + '">' + esc(x.name) + '</option>').join('') +
      '</select>' +
      '<label>这个人的密码</label><input id="identity-password" type="password" placeholder="输这个人的密码">' +
      '<button onclick="selectIdentity()">进入这个身份</button>' +
      '<p class="muted">第一次用的老成员（还没设密码），先输一个新密码给自己设上，以后就用它。</p>';
  } else {
    box.innerHTML = '<p>现在是：<b>' + esc(m.name) + '</b></p>';
  }
  const show = !!m;
  $('my-balance-card').style.display = show ? '' : 'none';
  $('report-card').style.display = show ? '' : 'none';
  $('my-reports-card').style.display = show ? '' : 'none';
  $('my-ledger-card').style.display = show ? '' : 'none';
  if (show) {
    $('my-balance').textContent = m.balance;
    $('my-reports').innerHTML = S.reports.filter(r => r.member_id === m.id).map(r =>
      '<div class="item">' + esc(typeLabel(r.type)) + ' ' + r.amount + ' 张 — ' +
      (r.status === 'pending' ? '<span class="status-pending">待审批</span>' :
       r.status === 'approved' ? '<span class="status-approved">已同意</span>' :
       '<span class="status-rejected">已驳回' + (r.reason ? '：' + esc(r.reason) : '') + '</span>') +
      ' <span class="muted">' + esc(fmtDate(r.created_at)) + '</span>' +
      (r.note ? '<br><span class="muted">理由：' + esc(r.note) + '</span>' : '') + '</div>').join('') || '<p class="muted">还没有申报。</p>';
    $('my-ledger').innerHTML = S.ledger.filter(l => l.member_id === m.id).map(l =>
      '<div class="item">' + (l.change > 0 ? '+' : '') + l.change + ' 张 — ' + esc(l.reason) +
      ' <span class="muted">' + esc(fmtTime(l.created_at)) + '</span></div>').join('') || '<p class="muted">还没有流水。</p>';
  }
}
async function selectIdentity() {
  const id = $('identity-select').value;
  const pw = $('identity-password').value;
  const m = S.members.find(x => x.id === id);
  if (!m) return alert('先加名字');
  if (!pw) return alert('要输密码');
  const h = await hashPw(pw);
  if (!m.password_hash) { // 老成员第一次用，先设密码
    await dbUpdate('members', m.id, { password_hash: h });
    alert('已经给你设好密码了，以后选这个名字都要输这个密码。');
  } else if (m.password_hash !== h) {
    return alert('密码不对，进不去');
  }
  meId = m.id; sessionStorage.setItem('jiatiao_me', meId);
  await persist();
}
function logoutIdentity() { meId = ''; sessionStorage.removeItem('jiatiao_me'); renderAll(); }
async function selfAddMember() {
  if (window.__adding) return;
  const name = $('new-name').value.trim();
  const p1 = $('new-password').value, p2 = $('new-password2').value;
  if (!name) return alert('先写名字');
  if (!/\d/.test(name)) return alert('没有添加班级，请在名字里加上班级才能注册，比如：集电25101朱天硕');
  if (S.members.some(m => m.name === name)) return alert('这个名字已经有了，换一个');
  if (p1.length < 4) return alert('密码至少 4 位');
  if (p1 !== p2) return alert('两次密码不一样');
  window.__adding = true;
  try {
    if (useSupabase && sb) {
      const { data } = await sb.from('members').select('id').eq('name', name);
      if (data && data.length) { alert('这个名字已经有了，换一个'); await loadAll(); renderAll(); return; }
    }
    const row = { id: uid(), name, password_hash: await hashPw(p1), balance: 0, created_at: new Date().toISOString() };
    try {
      await dbInsert('members', row);
    } catch (e) {
      alert('这个名字已经有了，换一个');
      await loadAll(); renderAll(); return;
    }
    S.members.push(row); renderAll();
  meId = row.id; sessionStorage.setItem('jiatiao_me', meId);
  alert('加好了，现在就是 ' + name);
  await persist();
  switchAuth('login');
  } finally { window.__adding = false; }
}
async function changeMyPassword() {
  const m = me(); if (!m) return;
  const oldPw = prompt('输现在的密码：'); if (oldPw == null) return;
  if (m.password_hash && await hashPw(oldPw) !== m.password_hash) return alert('现在的密码不对');
  const np = prompt('输新密码（至少 4 位）：'); if (!np || np.length < 4) return alert('新密码至少 4 位');
  const np2 = prompt('再输一次新密码：'); if (np !== np2) return alert('两次不一样');
  await dbUpdate('members', m.id, { password_hash: await hashPw(np) });
  alert('密码改好了'); await persist();
}

// ---------- 申报干活 ----------
function onReportTypeChange() {
  const isBangmang = $('report-type').value === 'bangmang';
  $('bangmang-amount-box').style.display = isBangmang ? '' : 'none';
  $('report-note-box').style.display = isBangmang ? '' : 'none';
}
async function submitReport() {
  const m = me(); if (!m) return alert('先选身份');
  const type = $('report-type').value;
  const amount = type === 'bangmang' ? parseInt($('bangmang-amount').value, 10) : WORK_TYPES[type].amount;
  const note = type === 'bangmang' ? $('report-note').value.trim() : '';
  if (type === 'bangmang' && !note) return alert('申报理由必须写，干了什么写清楚');
  const row = { id: uid(), member_id: m.id, member_name: m.name, type, amount, status: 'pending', reason: '', note, created_at: new Date().toISOString() };
  await dbInsert('work_reports', row);
  $('report-note').value = '';
  alert('申报好了，等管理员同意才到账'); await persist();
}

// ---------- 班级：从名字里取，名字里有数字就是班级，没数字就是没加班级 ----------
function classOf(name) {
  const m = (name || '').match(/^(.*?\d+)/);
  return m ? m[1] : '没有添加班级';
}
// ---------- 弹窗 ----------
function showPopup(text) {
  $('popup-text').textContent = text;
  $('popup').style.display = 'flex';
}
function closePopup() { $('popup').style.display = 'none'; }
// ---------- 时间：数据库存的是世界时间，显示要改成北京时间（+8 小时） ----------
function fmtTime(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).replace(/\//g, '-');
}
function fmtDate(iso) { return fmtTime(iso).slice(0, 10); }
// ---------- 复制接龙名单 ----------
async function copyGrabList(slotId) {
  const slot = S.slots.find(s => s.id === slotId); if (!slot) return;
  const grabs = activeGrabs(slotId);
  const text = slot.date + ' ' + slot.open_time + ' 抢假条\n名额 ' + slot.quota + ' 张，已抢 ' + grabs.length + ' 张\n' +
    grabs.map((g, i) => (i + 1) + '. ' + g.member_name).join('\n');
  try {
    await navigator.clipboard.writeText(text);
  } catch (e) {
    const ta = document.createElement('textarea');
    ta.value = text; document.body.appendChild(ta); ta.select();
    document.execCommand('copy'); document.body.removeChild(ta);
  }
  alert('复制好了，去群里粘贴就行');
}
// ---------- 抢假条 ----------
function renderSlots() {
  const box = $('slots-list');
  const m = me();
  if (!S.slots.length) { box.innerHTML = '<p class="muted">今天还没开抢，等管理员开场次。</p>'; return; }
  box.innerHTML = S.slots.map(slot => {
    const grabs = activeGrabs(slot.id);
    const left = Math.max(0, slot.quota - grabs.length);
    const open = slotIsOpen(slot);
    const myGrab = m ? grabs.find(g => g.member_id === m.id) : null;
    const cd = open ? '' : '<div class="countdown" data-open="' + esc(slot.date + 'T' + slot.open_time) + '">倒计时…</div>';
    let btn = '';
    if (myGrab) btn = '<button class="secondary" onclick="cancelGrab(\'' + myGrab.id + '\',\'' + slot.id + '\')">取消，退回 1 张</button>';
    else if (!open) btn = '<button disabled>还没到点</button>';
    else if (slot.status === 'closed') btn = '<button disabled>已结束</button>';
    else if (left <= 0) btn = '<button disabled>抢完了</button>';
    else btn = '<button onclick="grabSlot(\'' + slot.id + '\')">接龙·抢一张</button>';
    return '<div class="item"><b>' + esc(slot.date) + ' ' + esc(slot.open_time) + ' 开放</b> · 名额 ' + slot.quota +
      ' 张 · 还剩 ' + left + ' 张' + cd + '<br>' + btn +
      '<br><span class="muted">已抢到（按顺序）：' + (grabs.map(g => esc(g.member_name)).join('、') || '还没有人') + '</span>' +
      ' <button class="small secondary" onclick="copyGrabList(\'' + slot.id + '\')">复制接龙名单</button></div>';
  }).join('');
  updateCountdowns();
}
function updateCountdowns() {
  document.querySelectorAll('.countdown').forEach(el => {
    const diff = new Date(el.dataset.open) - new Date();
    if (diff <= 0) { el.textContent = '已开放'; return; }
    const h = Math.floor(diff / 3600000), mi = Math.floor(diff % 3600000 / 60000), s = Math.floor(diff % 60000 / 1000);
    el.textContent = '倒计时 ' + String(h).padStart(2, '0') + ':' + String(mi).padStart(2, '0') + ':' + String(s).padStart(2, '0');
  });
}
async function grabSlot(slotId) {
  if (window.__grabbing) return;
  const m = me(); if (!m) return alert('先选身份，输密码进入');
  const slot = S.slots.find(s => s.id === slotId); if (!slot) return;
  if (!slotIsOpen(slot)) return alert('还没到点');
  if (m.balance <= 0) return alert('你没有存假条，抢不了');
  if (activeGrabs(slotId).some(g => g.member_id === m.id)) return showPopup('今日运气欠佳');
  if (activeGrabs(slotId).length >= slot.quota) return showPopup('今日运气欠佳');
  window.__grabbing = true;
  try {
    // 抢之前先去数据库拿最新的抢到名单再查一次，不然用的是 30 秒前的旧名单，连续点就会重复抢
    if (useSupabase && sb) {
      const { data: fresh } = await sb.from('grabs').select('*').eq('slot_id', slotId).eq('cancelled', false);
      const list = fresh || [];
      if (list.some(g => g.member_id === m.id)) { showPopup('今日运气欠佳'); await loadAll(); renderAll(); return; }
      if (list.length >= slot.quota) { showPopup('今日运气欠佳'); await loadAll(); renderAll(); return; }
    }
    const grab = { id: uid(), slot_id: slotId, member_id: m.id, member_name: m.name, cancelled: false, created_at: new Date().toISOString() };
    await dbInsert('grabs', grab);
    // 马上在本地先记上，按钮立刻变成“取消”，再点也不会重复抢
    S.grabs.push(grab); m.balance = m.balance - 1; renderAll();
    // 抢到马上弹，不等余额和流水写完
    showPopup('恭喜抢到今日假条！');
    await dbUpdate('members', m.id, { balance: m.balance });
    await dbInsert('ledger', { id: uid(), member_id: m.id, member_name: m.name, change: -1, reason: '抢到 ' + slot.date + ' ' + slot.open_time + ' 假条', kind: 'use', created_at: new Date().toISOString() });
    await persist();
  } catch (e) {
    showPopup('今日运气欠佳');
    await loadAll(); renderAll();
  } finally {
    window.__grabbing = false;
  }
}
async function cancelGrab(grabId, slotId) {
  const m = me(); if (!m) return;
  await dbUpdate('grabs', grabId, { cancelled: true });
  await dbUpdate('members', m.id, { balance: m.balance + 1 });
  await dbInsert('ledger', { id: uid(), member_id: m.id, member_name: m.name, change: 1, reason: '取消抢假条，退回', kind: 'cancel', created_at: new Date().toISOString() });
  alert('取消了，1 张假条退回来了'); await persist();
}

// ---------- 管理员 ----------
async function enterAdmin() {
  const pw = $('admin-password').value;
  if (!pw) return alert('先输管理员密码');
  if (await hashPw(pw) !== S.adminHash) return alert('密码不对，进不去');
  adminUnlocked = true; sessionStorage.setItem('jiatiao_admin', '1');
  renderAll();
}
function lockAdmin() { adminUnlocked = false; sessionStorage.removeItem('jiatiao_admin'); renderAll(); }
async function changeAdminPassword() {
  const oldPw = $('admin-old').value, np = $('admin-new').value, np2 = $('admin-new2').value;
  if (await hashPw(oldPw) !== S.adminHash) return alert('现在的密码不对');
  if (np.length < 4) return alert('新密码至少 4 位');
  if (np !== np2) return alert('两次新密码不一样');
  await setAdminHash(await hashPw(np));
  alert('管理员密码改好了，旧密码失效了'); await persist();
}
async function deleteReport(id) {
  if (!confirm('确定删掉这条申报吗？删了就看不到了。')) return;
  await dbDelete('work_reports', id);
  await persist();
}
async function approveReport(id) {
  const r = S.reports.find(x => x.id === id); if (!r) return;
  const m = S.members.find(x => x.id === r.member_id);
  if (!m) {
    if (confirm('这个成员已经删掉了，没法给他加假条。要直接删掉这条申报吗？')) {
      await dbDelete('work_reports', id);
      await persist();
    }
    return;
  }
  await dbUpdate('work_reports', id, { status: 'approved' });
  await dbUpdate('members', m.id, { balance: m.balance + r.amount });
  await dbInsert('ledger', { id: uid(), member_id: m.id, member_name: m.name, change: r.amount, reason: typeLabel(r.type) + '（管理员同意）' + (r.note ? '：' + r.note : ''), kind: 'earn', created_at: new Date().toISOString() });
  await persist();
}
async function rejectReport(id) {
  const reason = prompt('驳回原因（会告诉这个人）：'); if (reason == null) return;
  await dbUpdate('work_reports', id, { status: 'rejected', reason: reason || '不同意' });
  await persist();
}
async function createSlot() {
  const date = $('slot-date').value || todayStr();
  const quota = parseInt($('slot-quota').value, 10);
  const time = $('slot-time').value || '12:00';
  if (!quota || quota < 1) return alert('名额至少 1 张');
  await dbInsert('slots', { id: uid(), date, quota, open_time: time, status: 'open', created_at: new Date().toISOString() });
  alert('开好了：' + date + ' ' + time + '，' + quota + ' 个名额'); await persist();
}
async function endSlot(id) { await dbUpdate('slots', id, { status: 'closed' }); await persist(); }
async function deleteSlot(id) { if (!confirm('确定删掉这一场吗？')) return; await dbDelete('slots', id); await persist(); }
async function adminAddMember() {
  if (window.__adding) return;
  const name = $('admin-new-name').value.trim();
  const pw = $('admin-new-password').value;
  if (!name) return alert('先写名字');
  if (!/\d/.test(name)) return alert('没有添加班级，请在名字里加上班级才能注册，比如：集电25101朱天硕');
  if (S.members.some(m => m.name === name)) return alert('这个名字已经有了');
  if (pw.length < 4) return alert('初始密码至少 4 位');
  window.__adding = true;
  try {
    if (useSupabase && sb) {
      const { data } = await sb.from('members').select('id').eq('name', name);
      if (data && data.length) { alert('这个名字已经有了'); await loadAll(); renderAll(); return; }
    }
    try {
      await dbInsert('members', { id: uid(), name, password_hash: await hashPw(pw), balance: 0, created_at: new Date().toISOString() });
    } catch (e) {
      alert('这个名字已经有了'); await loadAll(); renderAll(); return;
    }
    alert('加好了：' + name); await persist();
  } finally { window.__adding = false; }
}
async function resetMemberPassword(id) {
  const np = prompt('给这个人设一个新密码（至少 4 位），旧密码马上作废：'); if (!np || np.length < 4) return alert('新密码至少 4 位');
  await dbUpdate('members', id, { password_hash: await hashPw(np) });
  alert('重置好了，告诉他新密码'); await persist();
}
async function deleteMember(id) {
  const m = S.members.find(x => x.id === id); if (!m) return;
  if (!confirm('确定删掉 ' + m.name + ' 吗？他的流水和申报也会一起删。')) return;
  // 先删掉这个人的申报、流水和抢到的记录，再删人，不然申报会留下来，批不了也驳不掉
  for (const r of S.reports.filter(x => x.member_id === id)) await dbDelete('work_reports', r.id);
  for (const l of S.ledger.filter(x => x.member_id === id)) await dbDelete('ledger', l.id);
  for (const g of S.grabs.filter(x => x.member_id === id)) await dbDelete('grabs', g.id);
  await dbDelete('members', id); await persist();
}
async function adjustBalance() {
  const id = $('adjust-member').value;
  const amount = parseInt($('adjust-amount').value, 10);
  const reason = $('adjust-reason').value.trim();
  const m = S.members.find(x => x.id === id);
  if (!m) return alert('先选成员');
  if (!amount) return alert('调几张要写数字');
  if (!reason) return alert('原因必须写，留痕');
  if (m.balance + amount < 0) return alert('余额不够，不能减这么多');
  await dbUpdate('members', id, { balance: m.balance + amount });
  await dbInsert('ledger', { id: uid(), member_id: id, member_name: m.name, change: amount, reason: '手动调整：' + reason, kind: 'adjust', created_at: new Date().toISOString() });
  alert('调好了'); await persist();
}
function renderAdmin() {
  $('admin-gate').style.display = adminUnlocked ? 'none' : '';
  $('admin-panel').style.display = adminUnlocked ? '' : 'none';
  if (!adminUnlocked) return;
  const pending = S.reports.filter(r => r.status === 'pending');
  $('pending-count').textContent = pending.length ? '（' + pending.length + ' 条待审批）' : '';
  const badge = $('pending-badge');
  badge.style.display = pending.length ? '' : 'none'; badge.textContent = pending.length;
  $('pending-list').innerHTML = pending.map(r =>
    '<div class="item"><b>' + esc(r.member_name) + '</b>：' + esc(typeLabel(r.type)) + ' ' + r.amount + ' 张 ' +
    '<span class="muted">' + esc(fmtTime(r.created_at)) + '</span>' +
    '<br>理由：' + esc(r.note || '（没写理由）') + '<br>' +
    '<button class="small" onclick="approveReport(\'' + r.id + '\')">同意</button>' +
    '<button class="small danger" onclick="rejectReport(\'' + r.id + '\')">不同意</button>' +
    '<button class="small secondary" onclick="deleteReport(\'' + r.id + '\')">删除</button></div>').join('') || '<p class="muted">没有待审批的。</p>';
  $('admin-slots').innerHTML = S.slots.map(s => {
    const grabs = activeGrabs(s.id);
    return '<div class="item"><b>' + esc(s.date) + ' ' + esc(s.open_time) + '</b> · 名额 ' + s.quota + ' · 已抢 ' + grabs.length +
      ' · ' + (s.status === 'closed' ? '已结束' : (slotIsOpen(s) ? '已开放' : '未开放')) +
      ' <button class="small secondary" onclick="endSlot(\'' + s.id + '\')">结束</button>' +
      ' <button class="small danger" onclick="deleteSlot(\'' + s.id + '\')">删除</button>' +
      ' <button class="small secondary" onclick="copyGrabList(\'' + s.id + '\')">复制接龙名单</button>' +
      '<br><span class="muted">接龙：' + (grabs.map(g => esc(g.member_name)).join('、') || '没有人') + '</span></div>';
  }).join('') || '<p class="muted">还没开过场次。</p>';
  $('admin-members').innerHTML = S.members.map(m =>
    '<div class="item"><b>' + esc(m.name) + '</b> · ' + m.balance + ' 张 · 班级：' + esc(classOf(m.name)) +
    ' <button class="small secondary" onclick="resetMemberPassword(\'' + m.id + '\')">重置密码</button>' +
    ' <button class="small danger" onclick="deleteMember(\'' + m.id + '\')">删除</button></div>').join('') || '<p class="muted">还没有成员。</p>';
  $('adjust-member').innerHTML = S.members.map(m => '<option value="' + m.id + '">' + esc(m.name) + '（' + m.balance + ' 张）</option>').join('');
  $('all-balances').innerHTML = S.members.map(m =>
    '<div class="item">' + esc(m.name) + '（' + esc(classOf(m.name)) + '）：<b>' + m.balance + ' 张</b></div>').join('') || '<p class="muted">还没有成员。</p>';
  $('all-ledger').innerHTML = S.ledger.slice(0, 100).map(l =>
    '<div class="item">' + esc(l.member_name) + ' ' + (l.change > 0 ? '+' : '') + l.change + ' 张 — ' + esc(l.reason) +
    ' <span class="muted">' + esc(fmtTime(l.created_at)) + '</span></div>').join('') || '<p class="muted">还没有流水。</p>';
}

// ---------- 渲染 ----------
function renderAll() {
  renderIdentity();
  renderSlots();
  renderAdmin();
  if (!$('slot-date').value) $('slot-date').value = todayStr();
}

window.addEventListener('DOMContentLoaded', async () => {
  $('tab-member').classList.add('active');
  onReportTypeChange();
  await loadAll();
  renderAll();
  setInterval(updateCountdowns, 1000);
  setInterval(() => { if (useSupabase) loadAll().then(renderAll); }, 30000);
});
