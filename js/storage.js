export const AVATARS = ['👑', '🤴', '👸', '🦅', '🐎', '🌙', '⭐', '🧿'];

export const TABLE_THEMES = [
  { id: 'emerald', name: 'الزمرد الملكي', colors: ['#062018', '#0B3B2D', '#D8AF56'] },
  { id: 'maroon', name: 'العنابي الفاخر', colors: ['#21090F', '#6B1F32', '#D8AF56'] },
  { id: 'lapis', name: 'اللازوردي الليلي', colors: ['#071426', '#13335C', '#F3DC9B'] },
  { id: 'ebony', name: 'الأبنوس والذهب', colors: ['#090909', '#2E2E2E', '#D8AF56'] }
];

export const FACE_DESIGNS = [
  { id: 'classic', name: 'كلاسيك بايسكل' },
  { id: 'royal', name: 'ذهبي ملكي' },
  { id: 'modern', name: 'داكن عصري' }
];

export const BACK_DESIGNS = [
  { id: 'arabesque', name: 'أرابيسك الزمرد' },
  { id: 'ruby', name: 'ياقوت الملوك' },
  { id: 'lapis', name: 'نجم اللازوردي' },
  { id: 'copper', name: 'نحاسي عتيق' }
];

export const DEFAULT_PROFILE = Object.freeze({
  name: 'لاعب ملكي',
  avatar: '👑'
});

export const DEFAULT_SETTINGS = Object.freeze({
  tableTheme: 'emerald',
  faceDesign: 'classic',
  backDesign: 'arabesque',
  soundEnabled: true,
  volume: 0.6
});

const KEYS = Object.freeze({
  profile: 'rimza.profile.v1',
  settings: 'rimza.settings.v1',
  stats: 'rimza.stats.v1'
});

function read(key, fallback) {
  try {
    const value = localStorage.getItem(key);
    return value ? { ...fallback, ...JSON.parse(value) } : { ...fallback };
  } catch {
    return { ...fallback };
  }
}

function write(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    return false;
  }
  return true;
}

export function loadProfile() {
  return read(KEYS.profile, DEFAULT_PROFILE);
}

export function saveProfile(profile) {
  return write(KEYS.profile, profile);
}

export function loadSettings() {
  return read(KEYS.settings, DEFAULT_SETTINGS);
}

export function saveSettings(settings) {
  return write(KEYS.settings, settings);
}

export function loadStats() {
  return read(KEYS.stats, { wins: 0, losses: 0, matches: 0, basiras: 0 });
}

export function saveStats(stats) {
  return write(KEYS.stats, stats);
}

export function recordLocalMatch({ won = false, basiras = 0 } = {}) {
  const stats = loadStats();
  stats.matches += 1;
  if (won) stats.wins += 1;
  else stats.losses += 1;
  stats.basiras += basiras;
  saveStats(stats);
  return stats;
}
