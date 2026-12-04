// ===== Вход через GitHub и синхронизация с облаком (Supabase) =====
//
// Как это устроено:
//  * Сайт, как и раньше, хранит всё в браузере и работает без интернета.
//  * Если ты вошёл, копия уезжает в облако через пару секунд после изменения.
//  * Сторонних библиотек нет: обычные запросы fetch по адресам Supabase.
//  * Если и здесь, и в облаке разные изменения, сайт НЕ выбирает сам, а спрашивает тебя.

const AUTH_KEY = "sozvezdie-auth";          // пропуск вошедшего (токены)
const SYNC_KEY = "sozvezdie-sync";          // что и когда последний раз совпадало с облаком
const VERIFIER_KEY = "sozvezdie-verifier";  // временная "половинка пароля" на время входа
const PUSH_DELAY = 2000;                    // ждём 2 секунды после изменения

function readJson(key) {
  try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
}
function writeJson(key, value) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch (error) {
    console.error("Не получилось записать", key, error);
  }
}

let session = readJson(AUTH_KEY);   // { access, refresh, expires, userId, login }
let syncStatus = "";                // строчка состояния для панели профиля
let conflict = null;                // облачная версия, пока ты не выбрал, какую оставить
let syncing = false, again = false, timer = null, reloading = false;

function setStatus(text) {
  syncStatus = text;
  const line = document.getElementById("sync-status");
  if (line) line.textContent = text;
}

// Перерисовываем профиль, только если он открыт
function redrawAccount() {
  if (openBranch === "profile") renderPanel();
}

// ===== Запросы к Supabase =====
async function api(path, body, token) {
  const headers = { apikey: SUPABASE_KEY, "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(SUPABASE_URL + path, { method: "POST", headers, body: JSON.stringify(body || {}) });
  const text = await response.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch {}
  if (!response.ok) {
    const error = new Error(data?.message || data?.error_description || data?.msg || `ошибка ${response.status}`);
    error.status = response.status;
    error.code = data?.code;
    throw error;
  }
  return data;
}

// ===== Вход и выход =====
// Адрес этой страницы без хвостов: сюда GitHub вернёт нас после входа
const pageUrl = () => location.origin + location.pathname.replace(/index\.html$/, "");

const base64url = bytes => btoa(String.fromCharCode(...bytes))
  .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

// PKCE: придумываем случайный секрет, а наружу отдаём только его "отпечаток".
// Даже если кто-то перехватит код из адресной строки, без секрета он бесполезен.
async function signIn() {
  const verifier = base64url(crypto.getRandomValues(new Uint8Array(48)));
  localStorage.setItem(VERIFIER_KEY, verifier);
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  const query = new URLSearchParams({
    provider: "github",
    redirect_to: pageUrl(),
    code_challenge: base64url(new Uint8Array(hash)),
    code_challenge_method: "s256",
  });
  location.assign(`${SUPABASE_URL}/auth/v1/authorize?${query}`);
}

function storeSession(data) {
  const meta = data.user?.user_metadata || {};
  session = {
    access: data.access_token,
    refresh: data.refresh_token,
    expires: Date.now() + data.expires_in * 1000,
    userId: data.user.id,
    login: meta.user_name || meta.preferred_username || data.user.email || "GitHub",
  };
  writeJson(AUTH_KEY, session);
}

// Если вернулись с GitHub, в адресе есть ?code=... — меняем его на пропуск
async function finishSignIn() {
  const query = new URLSearchParams(location.search);
  const code = query.get("code");
  const failure = query.get("error_description") || query.get("error");
  if (!code && !failure) return;
  history.replaceState(null, "", location.pathname);    // убираем код из адресной строки
  const verifier = localStorage.getItem(VERIFIER_KEY);
  localStorage.removeItem(VERIFIER_KEY);
  if (failure) { toast("⚠️", "Вход не получился", failure, "#ff6b6b"); return; }
  if (!verifier) return;
  try {
    storeSession(await api("/auth/v1/token?grant_type=pkce", { auth_code: code, code_verifier: verifier }));
    toast("🔓", "Вход выполнен", session.login);
  } catch (error) {
    toast("⚠️", "Вход не получился", error.message, "#ff6b6b");
  }
}

function forgetSession() {
  session = null;
  conflict = null;
  writeJson(AUTH_KEY, null);
  redrawAccount();
}

async function signOut() {
  const token = session?.access;
  forgetSession();
  setStatus("");
  try { await api("/auth/v1/logout?scope=local", {}, token); } catch {}
}

// Пропуск живёт около часа. Перед окончанием меняем его на свежий
async function freshToken() {
  if (session.expires - Date.now() > 60000) return session.access;
  try {
    storeSession(await api("/auth/v1/token?grant_type=refresh_token", { refresh_token: session.refresh }));
  } catch (error) {
    // 400/401 = пропуск больше не годится. Остальное (нет сети) — просто попробуем позже
    if (error.status === 400 || error.status === 401) { forgetSession(); error.expired = true; }
    throw error;
  }
  return session.access;
}

// ===== Перевод между "как в браузере" и "как в базе" =====
const cut = (text, length) => String(text).slice(0, length) || "—";

// Из состояния сайта делаем посылку для базы. Порядок полей всегда одинаковый,
// чтобы две одинаковые версии давали одинаковый "отпечаток"
function toCloud(data) {
  const ids = new Set(data.branches.map(b => b.id));
  const achievements = data.achievements || {};
  return {
    name: MY_NAME,
    achievements: Object.fromEntries(Object.keys(achievements).sort().map(k => [k, achievements[k]])),
    branches: data.branches.map(b => ({ id: b.id, title: cut(b.title, 40), color: b.color })),
    skills: data.branches.flatMap(b => (data.skills[b.id] || []).map(s =>
      ({ id: s.id, branch_id: b.id, name: cut(s.name, 80), done: !!s.done }))),
    events: data.events.filter(e => ids.has(e.branch)).map(e => ({
      id: e.id,
      branch_id: e.branch,
      skill_id: e.skillId || null,
      xp: Math.min(10000, Math.max(0, Math.round(e.xp))),
      label: cut(e.label, 100),
      source: e.source || "manual",
      time: new Date(e.time).toISOString(),
    })).sort((a, b) => a.time.localeCompare(b.time) || a.id.localeCompare(b.id)),
  };
}

// Обратно: из ответа базы собираем состояние сайта
function fromCloud(cloud) {
  const skills = {};
  cloud.branches.forEach(b => skills[b.id] = []);
  cloud.skills.forEach(s => skills[s.branch_id]?.push({ id: s.id, name: s.name, done: s.done }));
  return {
    branches: cloud.branches.map(b => ({ id: b.id, title: b.title, color: b.color })),
    skills,
    events: cloud.events.map(e => ({
      id: e.id, time: new Date(e.time).toISOString(), branch: e.branch_id,
      xp: e.xp, label: e.label, source: e.source, skillId: e.skill_id,
    })),
    achievements: cloud.achievements || {},
  };
}

// Короткий "отпечаток" версии: по нему видно, менялось ли что-то
function fingerprint(payload) {
  const { branches, skills, events, achievements } = payload;
  const text = JSON.stringify([branches, skills, events, achievements]);
  let hash = 5381;
  for (let i = 0; i < text.length; i++) hash = (hash * 33 ^ text.charCodeAt(i)) >>> 0;
  return `${text.length}-${hash}`;
}

const localFingerprint = () => fingerprint(toCloud(state));

// Чистый ли это браузер: ничего не отмечено и стартовое дерево не меняли
function isUntouched() {
  return !state.events.length
    && state.branches.length === START_PLAN.length
    && START_PLAN.every((start, i) => {
      const b = state.branches[i];
      const list = state.skills[b.id] || [];
      return b.id === start.id && b.title === start.title && b.color === start.color
        && list.length === start.skills.length
        && list.every((s, j) => !s.done && s.name === start.skills[j]);
    });
}

const remember = (rev, hash) => writeJson(SYNC_KEY, { userId: session.userId, rev, hash });
const synced = () => setStatus(`✓ Сохранено в облаке в ${new Date().toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" })}`);

// ===== Отправить и получить =====
async function push(token, expected) {
  const payload = toCloud(state);
  const rev = await api("/rest/v1/rpc/save_all", { payload, expected }, token);
  remember(rev, fingerprint(payload));
  synced();
  if (localFingerprint() !== fingerprint(payload)) again = true;   // пока отправляли, что-то поменялось
}

// Берём облачную версию: прежнюю здешнюю откладываем в запасную копию
function pull(cloud) {
  const data = fromCloud(cloud);
  if (!isValidSave(data) || !data.branches.length) throw new Error("в облаке испорченные данные");
  localStorage.setItem(SAVE_KEY + "-before-sync", JSON.stringify(state));
  localStorage.setItem(SAVE_KEY, JSON.stringify(data));
  remember(cloud.updated_at, fingerprint(toCloud(data)));
  reloading = true;
  location.reload();
}

// Главное решение: кто новее и что делать
async function syncOnce() {
  const token = await freshToken();
  const before = localFingerprint();
  const cloud = await api("/rest/v1/rpc/load_all", {}, token);   // null = в облаке пусто
  if (!session) return;                                          // успели нажать "Выйти"
  const meta = readJson(SYNC_KEY);
  const known = meta?.userId === session.userId;
  const local = localFingerprint();
  if (local !== before) { again = true; return; }
  conflict = null;

  if (!cloud) return push(token, null);                          // первый вход: переносим прогресс
  const remote = fingerprint(toCloud(fromCloud(cloud)));
  if (local === remote) { remember(cloud.updated_at, local); synced(); return; }
  const changedHere = !known || local !== meta.hash;
  const changedThere = !known || cloud.updated_at !== meta.rev;
  if (!changedThere) return push(token, cloud.updated_at);
  if (!changedHere || (!known && isUntouched())) return pull(cloud);

  conflict = cloud;
  setStatus("⚠️ Здесь и в облаке разный прогресс. Выбери, какой оставить.");
  toast("⚠️", "Нужен твой выбор", "Открой профиль (счётчик в углу)", "#ffa24d");
  redrawAccount();
}

async function sync() {
  if (!session || reloading) return;
  if (syncing) { again = true; return; }
  syncing = true;
  try {
    do { again = false; await syncOnce(); } while (again && session && !reloading);
  } catch (error) {
    console.warn("Синхронизация:", error.message);
    if (error.expired) setStatus("Вход устарел, войди заново. Прогресс в браузере цел.");
    else if (error.status === 409 || error.code === "PT409") scheduleSync();   // другое устройство успело раньше
    else if (error.status) setStatus(`⚠️ Облако ответило ошибкой: ${error.message}`);
    else setStatus("Нет связи с облаком. Всё сохранено в браузере, отправлю позже.");
  } finally {
    syncing = false;
  }
}

function scheduleSync() {
  if (!session) return;
  clearTimeout(timer);
  timer = setTimeout(sync, PUSH_DELAY);
}

// Ты выбрал, какую из двух версий оставить
async function resolveConflict(keepCloud) {
  if (!conflict) return;
  const question = keepCloud
    ? "Заменить прогресс в этом браузере облачным?"
    : "Заменить облачный прогресс здешним?";
  if (!confirm(question + " Прежняя версия останется запасной копией в этом браузере.")) return;
  const cloud = conflict;
  conflict = null;
  try {
    if (keepCloud) { pull(cloud); return; }
    writeJson(SAVE_KEY + "-cloud-before-overwrite", fromCloud(cloud));
    await push(await freshToken(), cloud.updated_at);
  } catch (error) {
    setStatus(`⚠️ Не получилось: ${error.message}`);
    scheduleSync();
  }
  redrawAccount();
}

// ===== Блок "Облако" в профиле =====
function accountBlock() {
  const box = el("div", {}, el("h3", { textContent: "Облако" }));
  if (location.protocol === "file:") {
    box.append(muted("Вход работает только на опубликованном сайте."));
    return box;
  }
  if (!session) {
    box.append(muted("Войди, чтобы прогресс был одинаковым на телефоне и ноутбуке."),
      el("button", { className: "wide", textContent: "Войти через GitHub", onclick: signIn }));
    if (syncStatus) box.append(muted(syncStatus));
    return box;
  }
  const status = muted(syncStatus || "Проверяю облако…");
  status.id = "sync-status";
  box.append(muted(`Ты вошёл как ${session.login}`), status);
  if (conflict) {
    box.append(el("div", { className: "row" },
      el("button", { textContent: "⬇ Взять из облака", onclick: () => resolveConflict(true) }),
      el("button", { textContent: "⬆ Оставить здешний", onclick: () => resolveConflict(false) }),
    ));
  }
  box.append(el("button", { className: "wide", textContent: "Выйти", onclick: signOut }));
  return box;
}

// ===== Когда синхронизировать =====
window.addEventListener("online", sync);                          // вернулся интернет
document.addEventListener("visibilitychange", () => {             // вернулся на вкладку или уходит с неё
  if (document.visibilityState === "visible") sync();
});
setInterval(() => { if (document.visibilityState === "visible") sync(); }, 60000);
onSaved = scheduleSync;                                           // после каждого сохранения

finishSignIn().then(() => { redrawAccount(); return sync(); });
