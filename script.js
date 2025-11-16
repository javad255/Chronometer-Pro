/* script.js - Chronometer Pro (debugged & optimized)
   Features:
   - Start / Stop / Reset / Lap / Split
   - Lap analytics (best/worst/avg)
   - Progress arc (smooth via requestAnimationFrame)
   - Export CSV
   - Random theme switching (4 polished palettes)
   - Keybinds: Space, L, S, R
*/

/* ---------- Elements ---------- */
const proChrono = document.getElementById('proChrono');
const display = document.getElementById('proTime');
const startStopBtn = document.getElementById('startStop');
const lapBtn = document.getElementById('lap');
const splitBtn = document.getElementById('split');
const resetBtn = document.getElementById('reset');
const lapsList = document.getElementById('laps');
const bestEl = document.getElementById('best');
const worstEl = document.getElementById('worst');
const avgEl = document.getElementById('avg');
const downloadCSV = document.getElementById('downloadCSV');
const themeToggle = document.getElementById('themeToggle');
const arc = document.getElementById('progressArc');
const ctx = arc.getContext('2d', { alpha: true });

/* ---------- State ---------- */
let running = false;
let tStart = 0;          // timestamp when started (Date.now())
let elapsedPaused = 0;   // ms accumulated while paused
let rafId = null;
let laps = [];           // {ms: number, label: string}
let tickInterval = 10;   // UI tick accuracy (ms)

/* ---------- Themes (4 polished palettes) ---------- */
const THEMES = [
  { name:'Nordic Frost',    bg:'#e9f0f7', fg:'#0b1a2b', accent:'#4a90e2', glass:'rgba(255,255,255,0.35)' },
  { name:'Swiss Minimal',   bg:'#ffffff', fg:'#0b0b0b', accent:'#222222', glass:'rgba(0,0,0,0.06)' },
  { name:'Cyber Neon',      bg:'#0b0f1d', fg:'#d0e7ff', accent:'#00eaff', glass:'rgba(0,255,255,0.06)' },
  { name:'Royal Gold',      bg:'#0b0b0b', fg:'#ffe9b7', accent:'#f7c65c', glass:'rgba(255,200,80,0.10)' }
];

/* ---------- Helpers ---------- */
/* Format ms -> HH:MM:SS.mmm (digit-by-digit correctness) */
function formatMs(msTotal) {
  // ensure integer ms
  const ms = Math.floor(msTotal % 1000);
  let totalSec = Math.floor(msTotal / 1000);
  const s = totalSec % 60;
  totalSec = Math.floor(totalSec / 60);
  const m = totalSec % 60;
  const h = Math.floor(totalSec / 60);

  const hh = String(h).padStart(2, '0');
  const mm = String(m).padStart(2, '0');
  const ss = String(s).padStart(2, '0');
  const mss = String(ms).padStart(3, '0');

  return `${hh}:${mm}:${ss}.${mss}`;
}

/* Get total elapsed (ms) at current moment */
function currentElapsed() {
  if (running) {
    return (Date.now() - tStart) + elapsedPaused;
  } else {
    return elapsedPaused;
  }
}

/* ---------- Arc drawing (smooth) ---------- */
function drawArcFromElapsed(ms) {
  // arc shows seconds within current minute (0-60s)
  const sec = (ms / 1000) % 60;
  const fraction = sec / 60; // 0..1
  const angleEnd = (Math.PI * 2 * fraction) - Math.PI / 2;

  const w = arc.width;
  const h = arc.height;
  const cx = w / 2;
  const cy = h / 2;
  const radius = Math.min(w, h) / 2 - 14;

  ctx.clearRect(0, 0, w, h);

  // background track
  ctx.beginPath();
  ctx.strokeStyle = 'rgba(255,255,255,0.06)';
  ctx.lineWidth = 10;
  ctx.lineCap = 'round';
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.stroke();

  // foreground arc (accent)
  ctx.beginPath();
  ctx.lineWidth = 10;
  // use CSS var for accent color
  const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent') || '#4fa3ff';
  ctx.strokeStyle = accent.trim();
  ctx.lineCap = 'round';
  ctx.arc(cx, cy, radius, -Math.PI / 2, angleEnd);
  ctx.stroke();

  // small center glow
  ctx.beginPath();
  ctx.fillStyle = hexWithAlpha(accent.trim(), 0.12);
  ctx.arc(cx, cy, radius * 0.35, 0, Math.PI * 2);
  ctx.fill();
}

/* Convert hex like #rrggbb to rgba with alpha */
function hexWithAlpha(hex, alpha) {
  let h = hex.replace('#','').trim();
  if (h.length === 3) h = h.split('').map(c => c + c).join('');
  const r = parseInt(h.substring(0,2),16);
  const g = parseInt(h.substring(2,4),16);
  const b = parseInt(h.substring(4,6),16);
  return `rgba(${r},${g},${b},${alpha})`;
}

/* ---------- UI update loop ---------- */
function tick() {
  const ms = currentElapsed();
  display.textContent = formatMs(ms);
  drawArcFromElapsed(ms);
  rafId = requestAnimationFrame(tick);
}

/* ---------- Start / Stop / Reset / Lap / Split ---------- */
function startChrono() {
  if (running) return;
  running = true;
  tStart = Date.now();
  startStopBtn.textContent = 'Stop';
  // start RAF
  if (!rafId) rafId = requestAnimationFrame(tick);
}

function stopChrono() {
  if (!running) return;
  running = false;
  // accumulate elapsed
  elapsedPaused += Date.now() - tStart;
  tStart = 0;
  startStopBtn.textContent = 'Start';
  // cancel RAF (we still want static display and arc)
  if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
  // one last draw to ensure arc matches paused time
  drawArcFromElapsed(elapsedPaused);
  display.textContent = formatMs(elapsedPaused);
}

function resetChrono() {
  running = false;
  tStart = 0;
  elapsedPaused = 0;
  laps = [];
  startStopBtn.textContent = 'Start';
  if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
  display.textContent = '00:00:00.000';
  lapsList.innerHTML = '';
  updateStats();
  ctx.clearRect(0,0,arc.width, arc.height);
}

function addLap(label = null) {
  if (!running) return;
  const ms = currentElapsed();
  const lapLabel = label || `Lap ${laps.length + 1}`;
  laps.unshift({ ms, label: lapLabel }); // newest first
  renderLaps();
  updateStats();
}

/* split: just record the current formatted time without treating as lap for analytics */
function addSplit() {
  if (!running) return;
  const ms = currentElapsed();
  const li = document.createElement('li');
  li.innerHTML = `<span>Split</span><span>${formatMs(ms)}</span>`;
  lapsList.prepend(li);
}

/* ---------- Render laps list ---------- */
function renderLaps() {
  lapsList.innerHTML = '';
  laps.forEach((lp, idx) => {
    const li = document.createElement('li');
    const n = laps.length - idx; // show ordinal (1..N)
    li.innerHTML = `<span>${lp.label}</span><span>${formatMs(lp.ms)}</span>`;
    lapsList.appendChild(li);
  });
}

/* ---------- Stats ---------- */
function updateStats() {
  if (laps.length === 0) {
    bestEl.textContent = '—';
    worstEl.textContent = '—';
    avgEl.textContent = '—';
    return;
  }
  const arr = laps.map(x => x.ms);
  const best = Math.min(...arr);
  const worst = Math.max(...arr);
  const avg = Math.round(arr.reduce((a,b)=>a+b,0) / arr.length);

  bestEl.textContent = formatMs(best);
  worstEl.textContent = formatMs(worst);
  avgEl.textContent = formatMs(avg);
}

/* ---------- CSV Export ---------- */
function exportCSV() {
  const header = 'Index,Label,Time(ms),Formatted\n';
  const rows = laps.slice().reverse().map((lp, i) => {
    // reverse so exported from first lap to last (chronological)
    return `${i+1},"${lp.label.replace(/"/g,'""')}",${lp.ms},"${formatMs(lp.ms)}"`;
  }).join('\n');

  const csv = header + rows;
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `chronometer_laps_${Date.now()}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/* ---------- Theme randomizer (applies CSS variables) ---------- */
function applyThemeRandom() {
  const t = THEMES[Math.floor(Math.random() * THEMES.length)];
  // set CSS variables
  document.documentElement.style.setProperty('--bg', t.bg);
  document.documentElement.style.setProperty('--fg', t.fg);
  document.documentElement.style.setProperty('--accent', t.accent);
  document.documentElement.style.setProperty('--glass', t.glass);

  // also adjust body background for visual
  document.body.style.background = t.bg;

  // tweak panel border/text colors by updating proChrono inline styles if needed
  // set accent-aware styles for primary button
  startStopBtn.style.background = `linear-gradient(90deg, ${t.accent}, ${shadeColor(t.accent,20)})`;
  startStopBtn.style.color = '#00101a';
  // update export button subtle tint
  downloadCSV.style.background = hexWithAlpha(t.accent, 0.12);
}

/* Utility: shade color (lighten/darken) - percent can be positive or negative */
function shadeColor(hex, percent) {
  let h = hex.replace('#','');
  if (h.length === 3) h = h.split('').map(c=>c+c).join('');
  const num = parseInt(h,16);
  let r = (num >> 16) + Math.round(255 * (percent/100));
  let g = ((num >> 8) & 0x00FF) + Math.round(255 * (percent/100));
  let b = (num & 0x0000FF) + Math.round(255 * (percent/100));
  r = Math.max(0, Math.min(255, r));
  g = Math.max(0, Math.min(255, g));
  b = Math.max(0, Math.min(255, b));
  return `#${(r<<16 | g<<8 | b).toString(16).padStart(6,'0')}`;
}

/* ---------- Keybinds ---------- */
document.addEventListener('keydown', (e) => {
  // prevent default for space to avoid page scroll
  if (e.code === 'Space') { e.preventDefault(); startStopBtn.click(); }
  if (e.key.toLowerCase() === 'l') lapBtn.click();
  if (e.key.toLowerCase() === 's') splitBtn.click();
  if (e.key.toLowerCase() === 'r') resetBtn.click();
});

/* ---------- Attach listeners ---------- */
startStopBtn.addEventListener('click', () => {
  if (!running) startChrono();
  else stopChrono();
});
lapBtn.addEventListener('click', () => addLap());
splitBtn.addEventListener('click', () => addSplit());
resetBtn.addEventListener('click', () => resetChrono());
downloadCSV.addEventListener('click', exportCSV);
themeToggle.addEventListener('click', () => {
  applyThemeRandom();
  // small flash animation
  proChrono.animate([{ opacity: 0.6 }, { opacity: 1 }], { duration: 350, easing: 'ease-out' });
});

/* ---------- Initialize ---------- */
function init() {
  // draw empty arc and default theme
  applyThemeRandom();
  display.textContent = '00:00:00.000';
  ctx.clearRect(0,0,arc.width,arc.height);
  // ensure high-DPI canvas looks crisp
  const dpr = window.devicePixelRatio || 1;
  arc.width = 260 * dpr;
  arc.height = 260 * dpr;
  arc.style.width = '200px';
  arc.style.height = '200px';
  ctx.scale(dpr, dpr);
}
init();

/* ---------- Debug notes (console) ---------- */
console.log('Chronometer Pro initialized. Keybinds: Space Start/Stop · L Lap · S Split · R Reset');

/* End of script.js */
