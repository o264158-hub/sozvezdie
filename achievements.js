// ===== Достижения. Сюда можно дописывать свои =====
//
// Каждое достижение: id (уникальное имя латиницей), icon, title, text (за что дают),
// hidden (скрытое: пока не получено, видно только "???") и check — условие.
// check получает сводку s и отвечает true (получено) или false.
//   s.opened  — сколько всего открыто навыков
//   s.manual  — записи "+опыт", сделанные кнопкой
//   s.events  — вообще все записи журнала
// Условия считаются по журналу, поэтому если отменить ошибочную запись,
// достижение, полученное из-за неё, тоже пропадёт.

const ACHIEVEMENTS = [
  { id: "first-star", icon: "⭐", title: "Первая звезда", text: "Открыть первый навык",
    check: s => s.opened >= 1 },
  { id: "five-stars", icon: "✨", title: "Созвездие", text: "Открыть 5 навыков",
    check: s => s.opened >= 5 },
  { id: "twenty-stars", icon: "🌌", title: "Своя галактика", text: "Открыть 20 навыков",
    check: s => s.opened >= 20 },
  { id: "first-xp", icon: "🔋", title: "Заряд пошёл", text: "Первый раз нажать «+опыт»",
    check: s => s.manual.length >= 1 },
  { id: "diary", icon: "📓", title: "Бортовой журнал", text: "10 записей «+опыт»",
    check: s => s.manual.length >= 10 },
  { id: "level-3", icon: "🚀", title: "Разгон", text: "3 уровень в любой ветке",
    check: () => BRANCHES.some(b => branchLevel(b.id) >= 3) },
  { id: "full-branch", icon: "👑", title: "Ветка закрыта", text: "Открыть все навыки ветки (минимум 5)",
    check: () => BRANCHES.some(b => state.skills[b.id].length >= 5 && doneCount(b.id) === state.skills[b.id].length) },
  { id: "all-round", icon: "🧭", title: "Всесторонний", text: "Хотя бы один навык в каждой ветке",
    check: () => BRANCHES.every(b => doneCount(b.id) >= 1) },
  { id: "xp-1000", icon: "💎", title: "Тысячник", text: "Набрать 1000 опыта",
    check: () => totalXp() >= 1000 },
  { id: "player-10", icon: "🏅", title: "Ветеран", text: "10 уровень персонажа",
    check: () => playerLevel() >= 10 },
  { id: "streak-3", icon: "🔥", title: "Разгорелся", text: "Опыт 3 дня подряд",
    check: () => bestStreak() >= 3 },
  { id: "streak-7", icon: "🌋", title: "Неделя без пропусков", text: "Опыт 7 дней подряд",
    check: () => bestStreak() >= 7 },
  { id: "own-branch", icon: "🌱", title: "Первооткрыватель", text: "Открыть навык в своей новой ветке",
    check: () => BRANCHES.some(b => !DEFAULT_BRANCH_IDS.includes(b.id) && doneCount(b.id) >= 1) },

  // ----- Скрытые -----
  { id: "night-owl", icon: "🦉", title: "Ночная сова", text: "Опыт между полуночью и 4 утра", hidden: true,
    check: s => s.events.some(e => new Date(e.time).getHours() < 4) },
  { id: "early-bird", icon: "🐦", title: "Ранняя пташка", text: "Опыт между 5 и 7 утра", hidden: true,
    check: s => s.events.some(e => [5, 6].includes(new Date(e.time).getHours())) },
  { id: "electro-net", icon: "⚡", title: "Электросеть", text: "По 3 навыка в «Сетях» и «Электрике»", hidden: true,
    check: () => doneCount("networks") >= 3 && doneCount("electric") >= 3 },
  { id: "chef", icon: "🍳", title: "Шеф-повар", text: "Три раза записать готовку в «Быте»", hidden: true,
    check: s => s.manual.filter(e => e.branch === "life" && /готов|ужин|обед|завтрак/i.test(e.label)).length >= 3 },
  { id: "boss-login", icon: "🐉", title: "Победил босса «Логин»", text: "Записать опыт про GitHub", hidden: true,
    check: s => s.manual.some(e => /github|гитхаб/i.test(e.label)) },
  { id: "marathon", icon: "🏃", title: "Марафон", text: "3 навыка за один день", hidden: true,
    check: s => {
      const perDay = {};
      s.events.filter(e => e.skillId).forEach(e => {
        const day = new Date(e.time).toDateString();
        perDay[day] = (perDay[day] || 0) + 1;
      });
      return Object.values(perDay).some(count => count >= 3);
    } },
];

// Ветки, которые были с самого начала (чтобы отличать от созданных тобой)
const DEFAULT_BRANCH_IDS = ["networks", "electric", "study", "training", "games",
  "programming", "anime", "life", "friends"];

// Какие достижения выполнены прямо сейчас
function earnedNow() {
  const summary = {
    opened: BRANCHES.reduce((sum, b) => sum + doneCount(b.id), 0),
    manual: state.events.filter(e => !e.skillId),
    events: state.events,
  };
  return ACHIEVEMENTS.filter(a => a.check(summary));
}

// Сверяем с сохранённым и возвращаем только НОВЫЕ достижения (их надо отпраздновать)
function updateAchievements() {
  const before = state.achievements || {};   // { id: когда получено }
  const after = {};
  const fresh = [];
  for (const a of earnedNow()) {
    if (!before[a.id]) fresh.push(a);
    after[a.id] = before[a.id] || new Date().toISOString();
  }
  state.achievements = after;
  saveState();
  return fresh;
}
