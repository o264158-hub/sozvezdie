// ===== Праздник: звуки, вспышка звезды, комета и всплывающие сообщения =====

// ----- Звуки -----
// Файлов со звуками нет: браузер сам "играет ноты", как маленький синтезатор.
const SOUND_KEY = "sozvezdie-muted";
let soundOff = false;
try { soundOff = localStorage.getItem(SOUND_KEY) === "1"; } catch {}
let audio = null;

// Играем ноты по очереди. notes — частоты в герцах, gap — пауза между нотами в секундах
function playNotes(notes, gap, wave = "sine") {
  if (soundOff) return;
  try {
    audio = audio || new AudioContext();
    audio.resume();
    notes.forEach((frequency, i) => {
      const start = audio.currentTime + i * gap;
      const tone = audio.createOscillator();     // источник звука
      const volume = audio.createGain();         // регулятор громкости
      tone.type = wave;
      tone.frequency.value = frequency;
      volume.gain.setValueAtTime(0.0001, start);
      volume.gain.exponentialRampToValueAtTime(0.18, start + 0.02);   // быстро нарастает
      volume.gain.exponentialRampToValueAtTime(0.0001, start + 0.6);  // плавно затухает
      tone.connect(volume).connect(audio.destination);
      tone.start(start);
      tone.stop(start + 0.65);
    });
  } catch (error) {
    console.warn("Звук не сыграл", error);       // без звука сайт всё равно работает
  }
}

const soundStar = () => playNotes([660, 990], 0.09);
const soundLevel = () => playNotes([523, 659, 784, 1047], 0.12, "triangle");
const soundAchievement = () => playNotes([784, 1175, 1568], 0.14);

function toggleSound() {
  soundOff = !soundOff;
  try { localStorage.setItem(SOUND_KEY, soundOff ? "1" : "0"); } catch {}
  showSoundButton();
  soundStar();          // если звук включили — сразу слышно
}

function showSoundButton() {
  document.getElementById("sound").textContent = soundOff ? "🔇" : "🔊";
}

// ----- Вспышка на открытой звезде -----
function flashStar(skillId) {
  const dot = world.querySelector(`[data-skill="${CSS.escape(skillId)}"] .dot`);
  if (!dot) return;
  const cx = dot.getAttribute("cx");
  const cy = dot.getAttribute("cy");
  const color = dot.closest(".branch").style.getPropertyValue("--color");
  // два расходящихся кольца и яркое пятно
  const flash = make("g", { class: "flash" }, world);
  flash.style.setProperty("--color", color);
  make("circle", { cx, cy, r: 16, class: "flash-core" }, flash);
  make("circle", { cx, cy, r: 16, class: "flash-ring" }, flash);
  make("circle", { cx, cy, r: 16, class: "flash-ring late" }, flash);
  setTimeout(() => flash.remove(), 1500);
}

// ----- Комета через весь экран -----
function launchComet(color) {
  const comet = document.createElement("div");
  comet.className = "comet";
  comet.style.setProperty("--color", color);
  document.body.append(comet);
  setTimeout(() => comet.remove(), 2200);
}

// ----- Всплывающее сообщение сверху -----
function toast(icon, title, text, color = "#ffd966") {
  const box = document.createElement("div");
  box.className = "toast";
  box.style.setProperty("--color", color);
  const heading = document.createElement("strong");
  heading.textContent = `${icon} ${title}`;
  const small = document.createElement("span");
  small.textContent = text;
  box.append(heading, small);
  document.getElementById("toasts").append(box);
  setTimeout(() => box.remove(), 4500);
}

// ----- Что праздновать после действия -----
const allLevels = () => Object.fromEntries(BRANCHES.map(b => [b.id, branchLevel(b.id)]));
let knownLevels = allLevels();
let knownPlayerLevel = playerLevel();

function celebrate() {
  // Новый уровень всего персонажа
  if (playerLevel() > knownPlayerLevel) {
    launchComet("#ffd966");
    toast("🌟", `Уровень персонажа: ${playerLevel()}`, MY_NAME);
  }
  knownPlayerLevel = playerLevel();

  // Новый уровень? Запускаем комету
  const levels = allLevels();
  for (const branch of BRANCHES) {
    if (levels[branch.id] > knownLevels[branch.id]) {
      launchComet(branch.color);
      toast("☄️", `Новый уровень: ${levels[branch.id]}`, branch.title, branch.color);
      soundLevel();
    }
  }
  knownLevels = levels;

  // Новые достижения (звук чуть позже, чтобы не слипался с остальными)
  const fresh = updateAchievements();
  fresh.forEach(a => toast(a.icon, a.title, (a.hidden ? "Секретное достижение! " : "Достижение: ") + a.text));
  if (fresh.length) setTimeout(soundAchievement, 600);
}
