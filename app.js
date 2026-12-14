import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword, signOut, sendPasswordResetEmail } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { getFirestore, collection, addDoc, deleteDoc, updateDoc, doc, setDoc, onSnapshot, serverTimestamp, writeBatch } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { schedule, isNew, isMastered, isDue, levelOf, streak, dailyCounts, addedToday, reviewedToday, createdAtOf, buildQueue, NEW_PER_SESSION, LAST_STAGE } from "./srs.js";

/* ====== تنظیمات Firebase ====== */
const firebaseConfig = {
  apiKey: "AIzaSyBgQ3p8wjpDMqdC8Ztun5N4bHVzVlstVX0",
  authDomain: "vocab-a29ca.firebaseapp.com",
  projectId: "vocab-a29ca",
  storageBucket: "vocab-a29ca.firebasestorage.app",
  messagingSenderId: "1083932983720",
  appId: "1:1083932983720:web:a78931c50a1d74973c5d9d"
};
/* ============================== */

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

const $ = id => document.getElementById(id);
const fmt = n => (Number(n) || 0).toLocaleString('fa-IR');
const FAKE = '@lughat.app';
const PAGE = 60;

let user = null, words = [], unsub = null, mode = 'login', loaded = false;
let sortMode = 'new', studyMode = false, filterMode = 'all', shown = PAGE;

/* ---------- ابزارها ---------- */
const norm = s => (s || '').replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/[\u064B-\u065F\u0670\u0640]/g, '').trim().toLowerCase();
const akey = s => (s || '').replace(/[\u064B-\u065F\u0670\u0640]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي').trim();

function toast(text, type = 'ok', action = null) {
  const t = document.createElement('div');
  t.className = 'toast ' + type;
  t.innerHTML = `<i class="fas fa-${type === 'ok' ? 'circle-check' : type === 'warn' ? 'circle-exclamation' : 'circle-xmark'}"></i><span></span>`;
  t.querySelector('span').textContent = text;
  if (action) {
    const b = document.createElement('button');
    b.className = 't-act'; b.type = 'button'; b.textContent = action.label;
    b.onclick = () => { action.fn(); t.remove(); };
    t.appendChild(b);
  }
  $('toasts').appendChild(t);
  setTimeout(() => t.remove(), action ? 6000 : 3200);
}

const errFa = e => ({
  'auth/invalid-credential': 'ایمیل/نام کاربری یا رمز اشتباه است.',
  'auth/wrong-password': 'رمز عبور اشتباه است.',
  'auth/user-not-found': 'کاربری با این ایمیل پیدا نشد.',
  'auth/invalid-email': 'ایمیل یا نام کاربری معتبر نیست.',
  'auth/email-already-in-use': 'این حساب قبلاً ساخته شده است.',
  'auth/weak-password': 'رمز باید حداقل ۶ نویسه باشد.',
  'auth/too-many-requests': 'تلاش‌های زیاد. کمی بعد دوباره امتحان کنید.',
  'auth/network-request-failed': 'اتصال اینترنت را بررسی کنید.',
  'auth/missing-email': 'ایمیل را وارد کنید.',
  'auth/invalid-login-credentials': 'ایمیل/نام کاربری یا رمز اشتباه است.',
  'permission-denied': 'اجازه دسترسی ندارید (قوانین Firestore را بررسی کنید).',
  'unavailable': 'سرور در دسترس نیست؛ نگاه کنید اتصال برقرار شود.'
}[e && e.code] || 'خطا: ' + ((e && (e.code || e.message)) || 'نامشخص'));

const toEmail = v => { v = v.trim(); return v.includes('@') ? v : v.toLowerCase() + FAKE; };
function authErr(text) { const b = $('auth-err'); b.textContent = text || ''; b.style.display = text ? 'block' : 'none'; }

/* ---------- تم ---------- */
function setTheme(t) {
  document.documentElement.dataset.theme = t;
  const meta = document.querySelector('meta[name=theme-color]');
  if (meta) meta.content = t === 'dark' ? '#0a0f20' : '#17234f';
  $('theme').innerHTML = `<i class="fas fa-${t === 'dark' ? 'sun' : 'moon'}"></i>`;
  try { localStorage.setItem('theme', t); } catch (e) { }
}
let savedTheme = null; try { savedTheme = localStorage.getItem('theme'); } catch (e) { }
setTheme(savedTheme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
$('theme').onclick = () => setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');

/* ---------- مسیرها ---------- */
const ROUTES = ['home', 'list', 'review'];
function currentRoute() {
  const h = (location.hash || '').replace('#', '');
  return ROUTES.includes(h) ? h : 'home';
}
let lastRoute = null;
function route() {
  const r = user ? currentRoute() : 'auth';
  $('auth').classList.toggle('hide', r !== 'auth');
  $('home').classList.toggle('hide', r !== 'home');
  $('listview').classList.toggle('hide', r !== 'list');
  $('reviewview').classList.toggle('hide', r !== 'review');
  $('tabbar').classList.toggle('hide', !user || r === 'review');
  [...$('tabbar').children].forEach(b => b.classList.toggle('on', b.dataset.route === r));
  $('brand').onclick = () => { if (user) location.hash = '#home'; };
  if (r === 'review') {
    if (session.finished) resetSession();
    if (!session.active) startSession(); else paintCard();
  }
  if (r !== lastRoute) { window.scrollTo(0, 0); lastRoute = r; }
  render();
}
addEventListener('hashchange', route);
[...$('tabbar').children].forEach(b => b.onclick = () => { location.hash = '#' + b.dataset.route; });
$('enter').onclick = () => { location.hash = '#list'; };
$('back').onclick = () => { location.hash = '#home'; };
$('r-back').onclick = () => { location.hash = '#home'; };
$('review-cta').onclick = () => { location.hash = '#review'; };

/* ---------- احراز هویت ---------- */
function setMode(m) {
  mode = m; const reg = m === 'register';
  $('auth-title').textContent = reg ? 'ساخت حساب جدید' : 'ورود به حساب';
  $('auth-btn').innerHTML = `<i class="fas fa-${reg ? 'user-plus' : 'right-to-bracket'}"></i><span>${reg ? 'ساخت حساب' : 'ورود'}</span>`;
  $('switch').textContent = reg ? 'حساب دارید؟ وارد شوید' : 'حساب ندارید؟ ثبت‌نام کنید';
  $('pw').autocomplete = reg ? 'new-password' : 'current-password';
  authErr('');
}
$('switch').onclick = () => setMode(mode === 'login' ? 'register' : 'login');
$('auth-form').onsubmit = async e => {
  e.preventDefault();
  const b = $('auth-btn'); b.disabled = true; authErr('');
  try {
    const email = toEmail($('id').value), pw = $('pw').value;
    if (mode === 'register') await createUserWithEmailAndPassword(auth, email, pw);
    else await signInWithEmailAndPassword(auth, email, pw);
  } catch (err) { authErr(errFa(err)); }
  b.disabled = false;
};
$('reset').onclick = async () => {
  const v = $('id').value.trim();
  if (!v.includes('@')) return authErr('برای بازیابی رمز، ایمیل خود را در کادر بنویسید.');
  try { await sendPasswordResetEmail(auth, v); authErr(''); toast('لینک بازیابی به ایمیل ارسال شد.'); }
  catch (err) { authErr(errFa(err)); }
};
$('logout').onclick = () => { location.hash = ''; resetSession(); signOut(auth); };

onAuthStateChanged(auth, u => {
  user = u;
  if (unsub) { unsub(); unsub = null; }
  words = []; loaded = false; shown = PAGE; resetSession();
  $('logout').classList.toggle('hide', !u);
  $('who').classList.toggle('hide', !u);
  if (u) {
    $('who-t').textContent = u.email.endsWith(FAKE) ? u.email.replace(FAKE, '') : u.email;
    unsub = onSnapshot(collection(db, 'users', u.uid, 'words'), snap => {
      const next = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      next.sort((a, b) => createdAtOf(b) - createdAtOf(a));
      words = next; loaded = true;
      hideBoot();
      if (!location.hash || location.hash === '#') location.hash = '#home';
      else route();
    }, err => {
      loaded = true; hideBoot(); render();
      toast(errFa(err), 'err');
    });
  } else {
    hideBoot(); route();
  }
});

/* ---------- راه‌اندازی ---------- */
let booted = false;
function hideBoot() {
  if (booted) return; booted = true;
  const b = $('boot'); b.classList.add('off');
  setTimeout(() => b.remove(), 400);
}
setTimeout(hideBoot, 4000); // اگر شبکه کند بود، صفحه گیر نکند

/* ---------- وضعیت اتصال ---------- */
function netState() {
  const off = !navigator.onLine;
  $('banner').classList.toggle('on', off);
  document.body.classList.toggle('offline', off);
}
addEventListener('online', () => { netState(); toast('اتصال برقرار شد.'); });
addEventListener('offline', netState);
netState();

/* ---------- رندر ---------- */
function render() {
  if (!user) return;
  renderHome();
  if (!$('listview').classList.contains('hide')) renderList();
  if (!$('reviewview').classList.contains('hide')) paintCard();
}

function renderHome() {
  const now = Date.now();
  const due = words.filter(w => isDue(w, now)).length;
  const fresh = words.filter(isNew).length;
  const mastered = words.filter(isMastered).length;
  const learning = words.length - fresh - mastered;
  const reviews = words.filter(w => reviewedToday(w, now)).length;

  $('s-total').textContent = fmt(words.length);
  $('s-today').textContent = fmt(words.filter(w => addedToday(w, now)).length);
  $('s-due').textContent = fmt(due);
  $('s-streak').textContent = fmt(streak(words));

  $('cta-sub').textContent = !words.length
    ? 'ابتدا چند لغت ثبت کنید'
    : due ? `${fmt(due)} لغت سررسیده${fresh ? ' + ' + fmt(Math.min(fresh, NEW_PER_SESSION)) + ' لغت تازه' : ''}`
      : fresh ? `${fmt(Math.min(fresh, NEW_PER_SESSION))} لغت تازه برای شروع` : 'همه مرورها انجام شده؛ فردا برگردید';

  $('enter-sub').textContent = words.length
    ? `${fmt(words.length)} لغت ثبت‌شده؛ برای مطالعه و مرور وارد شوید`
    : 'هنوز لغتی ندارید؛ از فرم زیر شروع کنید';

  const r = $('recent'); r.innerHTML = '';
  words.slice(0, 4).forEach(w => {
    const s = document.createElement('span'); s.textContent = w.ar; r.appendChild(s);
  });

  // پیشرفت
  $('p-mastered').textContent = fmt(mastered) + ' از ' + fmt(words.length);
  $('p-fill').style.width = words.length ? Math.round(mastered / words.length * 100) + '%' : '0%';
  $('p-learning').textContent = fmt(learning);
  $('p-fresh').textContent = fmt(fresh);
  $('p-reviews').textContent = fmt(reviews);

  // نمودار ۱۴ روزه
  const data = dailyCounts(words, 14, now);
  const max = Math.max(1, ...data.map(d => d.count));
  const chart = $('chart'); chart.innerHTML = '';
  data.forEach(d => {
    const col = document.createElement('div');
    col.className = 'b' + (d.today ? ' today' : '');
    col.title = `${d.key}: ${fmt(d.count)} لغت`;
    const bar = document.createElement('i');
    bar.style.height = d.count ? Math.max(8, Math.round(d.count / max * 100)) + '%' : '3px';
    if (!d.count) bar.className = 'zero';
    const em = document.createElement('em'); em.textContent = fmt(d.label);
    col.append(bar, em); chart.appendChild(col);
  });
  $('p-note').textContent = `لغات ثبت‌شده در ۱۴ روز گذشته · بیشترین روز: ${fmt(max)}`;
}

function filtered() {
  const t = norm($('search').value);
  const now = Date.now();
  let rows = words.filter(w => !t || norm(w.ar).includes(t) || norm(w.fa).includes(t));
  if (filterMode === 'due') rows = rows.filter(w => isDue(w, now));
  else if (filterMode === 'learning') rows = rows.filter(w => !isNew(w) && !isMastered(w));
  else if (filterMode === 'done') rows = rows.filter(isMastered);
  if (sortMode === 'alpha') rows = rows.slice().sort((a, b) => akey(a.ar).localeCompare(akey(b.ar), 'ar'));
  return rows;
}

function renderList() {
  const host = $('list'); host.innerHTML = '';
  if (!loaded) {
    host.innerHTML = '<div class="list"><div class="skel"></div><div class="skel"></div><div class="skel"></div></div>';
    $('empty').classList.add('hide'); $('more').classList.add('hide');
    return;
  }
  const t = norm($('search').value);
  const rows = filtered();
  const page = rows.slice(0, shown);
  host.classList.toggle('study', studyMode);
  let box = null, last = '', i = 0;

  if (sortMode !== 'alpha') {
    box = document.createElement('div');
    box.className = 'list';
    host.appendChild(box);
  }

  page.forEach(w => {
    if (sortMode === 'alpha') {
      const L = akey(w.ar).charAt(0) || '؟';
      if (L !== last) {
        last = L;
        const cnt = rows.filter(x => (akey(x.ar).charAt(0) || '؟') === L).length;
        const h = document.createElement('div'); h.className = 'g-h';
        h.innerHTML = '<div class="l ar"></div><div class="ln"></div><small></small>';
        h.querySelector('.l').textContent = L;
        h.querySelector('small').textContent = fmt(cnt) + ' لغت';
        host.appendChild(h);
        box = document.createElement('div'); box.className = 'list'; host.appendChild(box);
      }
    }
    box.appendChild(wordRow(w, i++));
  });

  $('empty').classList.toggle('hide', rows.length > 0);
  $('empty-t').textContent = words.length ? 'لغتی با این جستجو پیدا نشد' : 'هنوز لغتی ثبت نشده است';
  $('empty-p').textContent = words.length ? 'عبارت دیگری را امتحان کنید یا فیلترها را بردارید.' : 'از صفحه اصلی اولین لغت خود را ثبت کنید.';
  $('more').classList.toggle('hide', rows.length <= shown);
  $('more').textContent = `نمایش بیشتر (${fmt(rows.length - shown)} لغت دیگر)`;

  $('l-count').textContent = `${fmt(words.length)} لغت` +
    (t ? ` · ${fmt(rows.length)} نتیجه` : filterMode !== 'all' ? ` · ${fmt(rows.length)} در این فیلتر` : '');
}

function wordRow(w, i) {
  const el = document.createElement('div');
  el.className = 'w' + (isMastered(w) ? ' mastered' : '');
  el.style.setProperty('--c', `var(--c${(i % 5) + 1})`);
  const lvl = levelOf(w);
  el.innerHTML = `<span class="n"></span>
    <div class="wd"><div class="ar" lang="ar"></div><div class="mean"></div></div>
    <div class="act"><button class="e" title="ویرایش" aria-label="ویرایش"><i class="fas fa-pen"></i></button>
    <button class="d" title="حذف" aria-label="حذف"><i class="fas fa-trash"></i></button></div>`;
  el.querySelector('.n').textContent = fmt(i + 1);
  el.querySelector('.ar').textContent = w.ar;
  const mean = el.querySelector('.mean');
  mean.textContent = w.fa;
  if (w.reps) {
    const dots = document.createElement('span');
    dots.className = 'dots' + (isMastered(w) ? ' full' : '');
    const filled = Math.min(5, Math.ceil(lvl / (LAST_STAGE + 1) * 5));
    dots.innerHTML = Array.from({ length: 5 }, (_, k) => `<i style="opacity:${k < filled ? 1 : .18}"></i>`).join('');
    dots.title = `مرحله ${lvl} از ${LAST_STAGE + 1} · ${fmt(w.reps)} مرور`;
    mean.appendChild(dots);
  }
  el.onclick = ev => { if (studyMode && !ev.target.closest('.act')) el.classList.toggle('on'); };
  el.querySelector('.e').onclick = ev => { ev.stopPropagation(); openEdit(w); };
  el.querySelector('.d').onclick = ev => { ev.stopPropagation(); askRemove(w); };
  return el;
}

let searchTimer;
$('search').oninput = () => { clearTimeout(searchTimer); searchTimer = setTimeout(() => { shown = PAGE; renderList(); }, 180); };
$('seg').onclick = e => {
  const b = e.target.closest('button'); if (!b) return;
  sortMode = b.dataset.s;
  [...$('seg').children].forEach(x => x.classList.toggle('on', x === b));
  shown = PAGE; renderList();
};
$('filters').onclick = e => {
  const b = e.target.closest('button'); if (!b) return;
  filterMode = b.dataset.f;
  [...$('filters').children].forEach(x => x.classList.toggle('on', x === b));
  shown = PAGE; renderList();
};
$('study').onclick = () => {
  studyMode = !studyMode;
  $('study').classList.toggle('on', studyMode);
  $('study').innerHTML = `<i class="fas fa-${studyMode ? 'eye' : 'eye-slash'}"></i> حالت مطالعه`;
  renderList();
  if (studyMode) toast('روی هر لغت بزنید تا معنی آن نمایان شود.');
};
$('more').onclick = () => { shown += PAGE; renderList(); };


/* ---------- افزودن / ویرایش / حذف ---------- */
const col = () => collection(db, 'users', user.uid, 'words');
const docOf = id => doc(db, 'users', user.uid, 'words', id);

$('add-form').onsubmit = async e => {
  e.preventDefault();
  const ar = $('ar').value.trim(), fa = $('fa').value.trim();
  if (!ar || !fa) return;
  if (words.some(w => norm(w.ar) === norm(ar) && norm(w.fa) === norm(fa)))
    return toast('این لغت با همین معنی قبلاً ثبت شده است.', 'err');
  const b = $('add-btn'); b.disabled = true;
  try {
    await addDoc(col(), { ar, fa, createdAt: serverTimestamp() });
    e.target.reset(); $('ar').focus();
    toast('لغت ذخیره شد.');
  } catch (err) { toast(errFa(err), 'err'); }
  b.disabled = false;
};

/* Tab از لغت عربی به معنی فارسی */
$('ar').addEventListener('keydown', ev => { if (ev.key === 'Enter') { ev.preventDefault(); $('fa').focus(); } });

let editing = null;
function openEdit(w) { editing = w; $('e-ar').value = w.ar; $('e-fa').value = w.fa; $('dlg').showModal(); $('e-ar').focus(); }
$('e-cancel').onclick = () => $('dlg').close();
$('edit-form').onsubmit = async () => {
  const ar = $('e-ar').value.trim(), fa = $('e-fa').value.trim();
  if (!ar || !fa || !editing) return;
  const old = { ar: editing.ar, fa: editing.fa };
  try {
    await updateDoc(docOf(editing.id), { ar, fa });
    toast('تغییرات ذخیره شد.', 'ok', {
      label: 'بازگردانی',
      fn: () => updateDoc(docOf(editing.id), old).then(() => toast('به حالت قبل برگشت.'))
    });
  } catch (err) { toast(errFa(err), 'err'); }
};

let pending = null;
function askRemove(w) {
  pending = w;
  $('c-text').textContent = `لغت «${w.ar}» برای همیشه حذف شود؟`;
  $('cdlg').showModal();
}
$('c-no').onclick = () => $('cdlg').close();
$('c-yes').onclick = async () => {
  $('cdlg').close();
  const w = pending; pending = null;
  if (!w) return;
  try {
    await deleteDoc(docOf(w.id));
    toast('لغت حذف شد.', 'warn', { label: 'بازگردانی', fn: () => restore(w) });
  } catch (err) { toast(errFa(err), 'err'); }
};
function restore(w) {
  try {
    const { id, ...data } = w;
    return setDoc(docOf(id), data).then(() => toast('لغت بازگردانده شد.'));
  } catch (err) { toast(errFa(err), 'err'); }
}

/* ---------- خروجی ---------- */
const stamp = () => new Date().toISOString().slice(0, 10);
const rowsOut = () => words.slice().reverse().map(w => [w.ar, w.fa]);
function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

$('x-csv').onclick = () => {
  if (!words.length) return toast('لغتی برای خروجی نیست.', 'err');
  const escC = s => `"${String(s).replace(/"/g, '""')}"`;
  const csv = '\uFEFF' + [['Arabic', 'Persian'], ...rowsOut()].map(r => r.map(escC).join(',')).join('\r\n');
  download(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `lughat-${stamp()}.csv`);
};

$('x-xlsx').onclick = () => {
  if (!words.length) return toast('لغتی برای خروجی نیست.', 'err');
  if (!window.XLSX) return toast('کتابخانه Excel بارگذاری نشد؛ از CSV استفاده کنید.', 'err');
  const aoa = [['لغت عربی', 'معنی فارسی', 'مرحله', 'مرورها', 'سررسید'],
    ...words.slice().reverse().map(w => [
      w.ar, w.fa, levelOf(w), w.reps || 0,
      w.due ? new Date(Number(w.due)).toISOString().slice(0, 10) : '-'
    ])];
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!cols'] = [{ wch: 28 }, { wch: 40 }, { wch: 8 }, { wch: 8 }, { wch: 12 }];
  const wb = XLSX.utils.book_new();
  wb.Workbook = { Views: [{ RTL: true }] };
  XLSX.utils.book_append_sheet(wb, ws, 'لغات');
  XLSX.writeFile(wb, `lughat-${stamp()}.xlsx`);
};

$('x-json').onclick = () => {
  if (!words.length) return toast('لغتی برای خروجی نیست.', 'err');
  const data = {
    app: 'lughat', version: 2, exported: new Date().toISOString(),
    words: words.map(w => ({
      ar: w.ar, fa: w.fa,
      createdAt: w.createdAt && w.createdAt.toMillis ? w.createdAt.toMillis() : Number(w.createdAt) || null,
      stage: w.stage === undefined ? null : w.stage,
      due: w.due || null, reps: w.reps || 0,
      lapses: w.lapses || 0, correct: w.correct || 0,
      introduced: w.introduced || null, lastReview: w.lastReview || null
    }))
  };
  download(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }), `lughat-backup-${stamp()}.json`);
  toast('پشتیبان گرفته شد.');
};

/* ---------- ورود از فایل ---------- */
function parseCSV(t) {
  t = t.replace(/^\uFEFF/, '');
  const out = []; let r = [], f = '', q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) {
      if (c === '"') { if (t[i + 1] === '"') { f += '"'; i++; } else q = false; }
      else f += c;
    }
    else if (c === '"') q = true;
    else if (c === ',') { r.push(f); f = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && t[i + 1] === '\n') i++;
      r.push(f); out.push(r); r = []; f = '';
    }
    else f += c;
  }
  if (f || r.length) { r.push(f); out.push(r); }
  return out.map(r => r.map(x => x.trim())).filter(r => r[0] && r[1]);
}

function parseJSON(text) {
  const j = JSON.parse(text);
  const arr = Array.isArray(j) ? j : (j && Array.isArray(j.words) ? j.words : null);
  if (!arr) throw new Error('bad');
  return arr
    .map(w => ({
      ar: String(w.ar || '').trim(), fa: String(w.fa || '').trim(),
      createdAt: Number(w.createdAt) || null,
      stage: w.stage === null || w.stage === undefined ? null : Number(w.stage),
      due: Number(w.due) || null, reps: Number(w.reps) || 0,
      lapses: Number(w.lapses) || 0, correct: Number(w.correct) || 0,
      introduced: Number(w.introduced) || null, lastReview: Number(w.lastReview) || null
    }))
    .filter(w => w.ar && w.fa);
}

$('imp').onclick = () => $('file').click();
$('file').onchange = async e => {
  const file = e.target.files[0]; e.target.value = '';
  if (!file) return;
  try {
    const isJSON = /\.json$/i.test(file.name) || file.type === 'application/json';
    const text = await file.text();
    let data;
    if (isJSON) data = parseJSON(text);
    else {
      data = parseCSV(text);
      if (!data.length) throw new Error('bad');
      if (/arabic|لغت|عرب/i.test(data[0][0])) {
        // سرسطر را حذف کن
        data.shift();
      }
      data = data.map(r => ({ ar: r[0].slice(0, 80), fa: r[1].slice(0, 200), createdAt: null, stage: null }));
    }
    const have = new Set(words.map(w => norm(w.ar) + '|' + norm(w.fa)));
    data = data.filter(r => {
      const k = norm(r.ar) + '|' + norm(r.fa);
      if (have.has(k)) return false;
      have.add(k); return true;
    });
    if (!data.length) return toast('لغت جدیدی برای وارد کردن پیدا نشد.', 'err');

    const base = Date.now();
    let n = 0;
    for (let i = 0; i < data.length; i += 400) {
      const batch = writeBatch(db);
      data.slice(i, i + 400).forEach((r, j) => {
        const payload = {
          ar: r.ar.slice(0, 80), fa: r.fa.slice(0, 200),
          createdAt: r.createdAt || new Date(base + i + j)
        };
        if (r.stage !== null && r.stage !== undefined) {
          payload.stage = Math.max(0, Math.min(LAST_STAGE, r.stage | 0));
          payload.due = r.due || Date.now();
          payload.reps = r.reps | 0; payload.lapses = r.lapses | 0; payload.correct = r.correct | 0;
          payload.introduced = r.introduced || payload.createdAt;
          if (r.lastReview) payload.lastReview = r.lastReview;
        }
        batch.set(doc(col()), payload);
        n++;
      });
      await batch.commit();
    }
    toast(`${fmt(n)} لغت وارد شد.`);
  } catch (err) {
    toast(err instanceof SyntaxError || (err && err.message === 'bad')
      ? 'فایل خوانده نشد؛ باید CSV دوستونی یا پشتیبان JSON باشد.'
      : errFa(err), 'err');
  }
};

/* ---------- جلسه مرور ---------- */
const session = { active: false, finished: false, queue: [], idx: 0, dir: 'ar', revealed: false, right: 0, wrong: 0 };

function resetSession() {
  session.active = false; session.finished = false; session.queue = [];
  session.idx = 0; session.revealed = false; session.right = 0; session.wrong = 0;
}

function startSession() {
  const q = buildQueue(words.map(w => ({ ...w })), Date.now());
  resetSession();
  session.queue = q;
  session.active = q.length > 0;
  paintCard();
}

function showPane(which) {
  $('rc-empty').style.display = which === 'empty' ? 'block' : 'none';
  $('rc-study').style.display = which === 'study' ? 'block' : 'none';
  $('rc-done').style.display = which === 'done' ? 'block' : 'none';
}

function paintCard() {
  const now = Date.now();
  const dueNow = words.filter(w => isDue(w, now)).length;
  const fresh = words.filter(isNew).length;
  $('r-sub').textContent = words.length
    ? `${fmt(dueNow)} سررسیده · ${fmt(fresh)} تازه · ${fmt(words.length)} کل`
    : '';

  if (!loaded) return;

  if (!words.length) {
    $('r-empty-p').textContent = 'اول چند لغت ثبت کنید تا بتوانید مرور را شروع کنید.';
    return showPane('empty');
  }

  if (session.finished) {
    const done = session.right + session.wrong;
    $('r-result').textContent = done
      ? `${fmt(session.right)} درست · ${fmt(session.wrong)} نادرست · ${fmt(Math.round(session.right / done * 100))}٪ پاسخ درست`
      : 'جلسه‌ای برگزار نشد.';
    return showPane('done');
  }

  if (!session.active) {
    const q = buildQueue(words, now);
    if (!q.length) {
      $('r-empty-p').textContent = 'همه لغات امروز مرور شده‌اند. لغت تازه اضافه کنید یا فردا برگردید.';
      return showPane('empty');
    }
    session.queue = q.map(w => ({ ...w }));
    session.idx = 0; session.revealed = false; session.right = 0; session.wrong = 0;
    session.active = true;
  }

  if (session.idx >= session.queue.length) {
    session.finished = true; session.active = false;
    return paintCard();
  }

  showPane('study');
  const w = session.queue[session.idx];
  const arFirst = session.dir === 'ar';
  const qEl = $('f-q'), aEl = $('f-a');

  qEl.textContent = arFirst ? w.ar : w.fa;
  aEl.textContent = session.revealed ? (arFirst ? w.fa : w.ar) : '•••••';
  qEl.className = 'flash-word' + (arFirst ? ' ar' : '');
  aEl.className = 'flash-ans' + (!arFirst ? ' ar' : '');
  $('flash').classList.toggle('revealed', session.revealed);
  $('reveal').classList.toggle('hide', session.revealed);
  $('r-btns').classList.toggle('hide', !session.revealed);
  $('r-kbd').classList.toggle('hide', !session.revealed);
  $('f-speak').classList.toggle('hide', !arFirst);
  $('r-count').textContent = `${fmt(session.idx + 1)} از ${fmt(session.queue.length)}`;
  $('r-bar').style.width = Math.round(session.idx / Math.max(1, session.queue.length) * 100) + '%';
}

function reveal() {
  if (!session.active || session.revealed) return;
  session.revealed = true;
  paintCard();
}

async function grade(knew) {
  if (!session.active || !session.revealed) return;
  const w = session.queue[session.idx];
  if (!w) return;
  const patch = schedule(w, knew, Date.now());
  Object.assign(w, patch);
  knew ? session.right++ : session.wrong++;

  // کارت نادرست یک بار دیگر در همین جلسه تکرار می‌شود
  if (!knew && session.queue.length < 120) session.queue.push({ ...w });

  const live = words.find(x => x.id === w.id);
  if (live) Object.assign(live, patch);

  session.idx++;
  session.revealed = false;
  paintCard();
  render();

  try { await updateDoc(docOf(w.id), patch); }
  catch (err) { toast(errFa(err), 'err'); }
}

$('reveal').onclick = reveal;
$('flash').onclick = e => { if (!e.target.closest('button')) reveal(); };
$('r-ok').onclick = () => grade(true);
$('r-bad').onclick = () => grade(false);
$('rdir').onclick = e => {
  const b = e.target.closest('button'); if (!b) return;
  session.dir = b.dataset.d;
  [...$('rdir').children].forEach(x => x.classList.toggle('on', x === b));
  paintCard();
};
$('r-end').onclick = () => { session.finished = true; session.active = false; paintCard(); };
$('r-again').onclick = startSession;
$('r-home').onclick = () => { resetSession(); location.hash = '#home'; };

/* تلفظ لغت */
$('f-speak').onclick = e => {
  e.stopPropagation();
  const w = session.queue[session.idx];
  if (!w || !window.speechSynthesis) return toast('تلفظ در این مرورگر پشتیبانی نمی‌شود.', 'err');
  try {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(w.ar);
    u.lang = 'ar-SA'; u.rate = .85;
    speechSynthesis.speak(u);
  } catch (err) { toast('تلفظ در این مرورگر پشتیبانی نمی‌شود.', 'err'); }
};

/* کلیدهای میان‌بر */
addEventListener('keydown', ev => {
  if ($('reviewview').classList.contains('hide')) return;
  if (/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)) return;
  if (ev.key === ' ' || ev.key === 'Enter') {
    ev.preventDefault();
    session.revealed ? grade(true) : reveal();
  } else if (ev.key === 'ArrowLeft') { ev.preventDefault(); grade(true); }
  else if (ev.key === 'ArrowRight') { ev.preventDefault(); grade(false); }
  else if (ev.key === 'Escape') { session.finished = true; session.active = false; paintCard(); }
});

setMode('login');
