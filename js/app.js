import { getCard } from './cards.js';
import { RimzaGame, teamOfSeat, WIN_SCORE } from './game.js';
import { chooseBotCard } from './bots.js';
import { AudioEngine } from './audio.js';
import {
  AVATARS,
  TABLE_THEMES,
  FACE_DESIGNS,
  BACK_DESIGNS,
  loadProfile,
  saveProfile,
  loadSettings,
  saveSettings,
  loadStats,
  recordLocalMatch
} from './storage.js';
import { FirebaseOnline, firebaseConfigured } from './firebase.js';

const $ = id => document.getElementById(id);
const screens = ['login', 'lobby', 'table', 'settings'];

let profile = loadProfile();
let settings = loadSettings();
let stats = loadStats();
let currentScreen = 'login';
let returnScreen = 'login';
let lobbyMode = 'offline';
let selectedPlayerCount = 2;
let selectedLaw = 'A';
let game = null;
let gameMode = 'offline';
let humanSeat = 0;
let botTimer = null;
let highlight = null;
let highlightTimer = null;
let basiraCount = 0;
let gameOverShown = false;
let currentUser = null;
let onlineStats = null;
let currentRoom = null;
let publicRooms = [];
let deferredInstallPrompt = null;
let toastTimer = null;

const audio = new AudioEngine(settings);
const online = new FirebaseOnline({
  onAuth: handleAuth,
  onRoom: handleRoom,
  onError: handleOnlineError
});

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, character => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[character]);
}

function cardContent(cardId) {
  const card = getCard(cardId);
  if (card.rank === 'joker') {
    return `<div class="card-face"><img class="card-joker-image" src="${card.image}" alt="${card.name}"></div>`;
  }
  const color = card.color === 'red' ? 'red' : '';
  return `<div class="card-face">
    <span class="card-corner top-right ${color}">${card.rank}<span class="card-suit-small">${card.symbol}</span></span>
    <span class="card-center ${color}">${card.symbol}</span>
    <span class="card-corner bottom-left ${color}">${card.rank}<span class="card-suit-small">${card.symbol}</span></span>
  </div>`;
}

function renderCard(cardId, { faceUp = true, extraClass = '', style = '', tag = 'div' } = {}) {
  const content = faceUp ? cardContent(cardId) : '<div class="card-back"></div>';
  const type = tag === 'button' ? 'type="button"' : '';
  return `<${tag} class="playing-card ${faceUp ? 'face-up' : 'face-down'} ${extraClass}" data-card-id="${cardId}" style="${style}" ${type}>${content}</${tag}>`;
}

function applySettings() {
  document.body.dataset.tableTheme = settings.tableTheme;
  document.body.dataset.face = settings.faceDesign;
  document.body.dataset.back = settings.backDesign;
  audio.setEnabled(settings.soundEnabled);
  audio.setVolume(settings.volume);
}

function showScreen(name) {
  if (!screens.includes(name)) return;
  if (name !== 'table') {
    clearTimeout(botTimer);
    botTimer = null;
  }
  currentScreen = name;
  for (const screen of screens) $(`screen-${screen}`).classList.toggle('active', screen === name);
  if (name === 'lobby') renderLobby();
  if (name === 'settings') renderSettings();
  if (name === 'table') {
    renderTable();
    scheduleBot();
  }
}

function openSettings() {
  returnScreen = currentScreen === 'settings' ? returnScreen : currentScreen;
  showScreen('settings');
}

function closeSettings() {
  showScreen(returnScreen || 'lobby');
}

function toast(message) {
  clearTimeout(toastTimer);
  $('toast').textContent = message;
  $('toast').classList.remove('hidden');
  toastTimer = setTimeout(() => $('toast').classList.add('hidden'), 3200);
}

function showModal(title, body) {
  $('modal-title').textContent = title;
  $('modal-body').innerHTML = body;
  $('modal-backdrop').classList.remove('hidden');
}

function closeModal() {
  $('modal-backdrop').classList.add('hidden');
}

function rulesHtml() {
  return `<p>الباصرة الملكية بلعب من 54 ورقة بالضبط: 52 ورقة عادية + جوكر أبيض/أسود + جوكر ملوّن.</p>
    <h3>التوزيع والدور</h3>
    <ul>
      <li>لاعبان 1 ضد 1 أو أربعة لاعبين فريقين متقابلين.</li>
      <li>6 أوراق لكل لاعب + 6 في الميدان: 5 مقلوبة تحت ورقة مكشوفة.</li>
      <li>يبدأ الدور من يمين الموزّع ويسير عكس عقارب الساعة، وينتقل الموزّع لليمين في كل حصة.</li>
      <li>عند انتهاء أيدي اللاعبين وبقاء أوراق في الميدان تُوزع 6 جديدة لكل لاعب مع بقاء الميدان.</li>
    </ul>
    <h3>الولدان والجوكر</h3>
    <ul>
      <li><strong>القانون A:</strong> الولد J يأخذ كل الميدان بما فيه الجوكر.</li>
      <li><strong>القانون B:</strong> الولد J يطابق ولدًا آخر فقط، ولا يأخذ الجوكر ولا ميدانًا يحتوي على جوكر؛ يُرمى بدون أخذ مع تنبيه.</li>
    </ul>
    <h3>الباصرة</h3>
    <ul>
      <li>ورقة عادية على ميدان فارغ: +10 نقاط + قيمة الورقة.</li>
      <li>ولد J: +20 نقطة + قيمة الورقة.</li>
      <li>آس A: +10 نقاط + قيمته الأصلية 1.</li>
      <li>جوكر على ميدان فارغ: تنتهي المباراة فورًا ويفوز الخصم.</li>
    </ul>
    <h3>نقاط الدورة — 36 نقطة</h3>
    <ul>
      <li>2_clubs = 2، 3_clubs = 3، 10_diamonds = 3.</li>
      <li>أربعة أولاد J = 4، أربعة آس A = 4، جوكران = 20.</li>
    </ul>
    <p>الأوراق المتبقية بنهاية الحصة تُحسب لآخر آخذ. الفوز عند 110 نقاط، والتعادل عند 110 أو أكثر يفتح جولة فاصلة.</p>`;
}

function firebaseHelpHtml() {
  return `<p>اللعب الأونلاين يحتاج مشروع Firebase web app. أضف مفاتيح مشروعك في ملف <code>firebase-config.js</code>، ثم فعّل Google Sign-In وCloud Firestore من console Firebase.</p>
    <p>بعد ذلك اسمح بنطاق موقعك في Authentication &gt; Settings &gt; Authorized domains. اللعب الأوفلاين لا يحتاج أي إعداد.</p>`;
}

function showRules() {
  showModal('القوانين الرسمية للباصرة', rulesHtml());
}

function showFirebaseHelp() {
  showModal('إعداد اللعب الأونلاين', firebaseHelpHtml());
}

function renderLoginCards() {
  $('login-card-fan').innerHTML = [
    renderCard('A_hearts'),
    renderCard('joker_color'),
    renderCard('K_spades')
  ].join('');
}

function updateProfileUI() {
  const currentStats = currentUser && onlineStats ? onlineStats : stats;
  $('lobby-name').textContent = profile.name || 'لاعب ملكي';
  $('lobby-avatar').textContent = profile.avatar;
  $('lobby-stats').textContent = `${currentStats.wins || 0} فوز · ${currentStats.losses || 0} خسارة · ${currentStats.matches || 0} مباريات`;
}

function renderLobby() {
  updateProfileUI();
  document.querySelectorAll('.mode-tab').forEach(button => {
    button.classList.toggle('active', button.dataset.mode === lobbyMode);
  });
  $('offline-panel').classList.toggle('hidden', lobbyMode !== 'offline');
  $('online-panel').classList.toggle('hidden', lobbyMode !== 'online');
  document.querySelectorAll('#player-count button').forEach(button => {
    button.classList.toggle('active', Number(button.dataset.value) === selectedPlayerCount);
  });
  document.querySelectorAll('#law-choice button').forEach(button => {
    button.classList.toggle('active', button.dataset.value === selectedLaw);
  });
  document.querySelectorAll('#online-player-count button').forEach(button => {
    button.classList.toggle('active', Number(button.dataset.value) === selectedPlayerCount);
  });
  document.querySelectorAll('#online-law-choice button').forEach(button => {
    button.classList.toggle('active', button.dataset.value === selectedLaw);
  });
  if (lobbyMode === 'online') renderOnlinePanel();
}

function renderOnlinePanel() {
  const configured = firebaseConfigured();
  $('firebase-note').textContent = configured
    ? 'أنت متصل بالخدمات السحابية. يمكنك إنشاء غرفة أو الانضمام بكود.'
    : 'اللعب الأوفلاين يعمل دون إنترنت. اللعب الأونلاين يحتاج إعداد Firebase.';
  $('online-signed-out').classList.toggle('hidden', Boolean(currentUser));
  $('online-signed-in').classList.toggle('hidden', !currentUser);
  if (!currentUser) return;
  renderPublicRooms();
  renderWaitingRoom();
}

function renderPublicRooms() {
  if (!publicRooms.length) {
    $('public-rooms').innerHTML = '<div class="empty-state">لا توجد غرف عامة متاحة حاليًا</div>';
    return;
  }
  $('public-rooms').innerHTML = publicRooms.map(room => `<div class="room-card">
    <div><strong dir="ltr">${escapeHtml(room.code)}</strong><small>${room.playerCount} لاعبين · القانون ${escapeHtml(room.law)} · ${room.players.length}/${room.playerCount}</small></div>
    <button class="btn btn-outline btn-small join-public" data-code="${escapeHtml(room.code)}" type="button">انضم</button>
  </div>`).join('');
}

function renderWaitingRoom() {
  const waiting = currentRoom && currentRoom.status === 'waiting';
  $('waiting-room').classList.toggle('hidden', !waiting);
  if (!waiting) return;
  $('waiting-code').textContent = currentRoom.code;
  $('waiting-players').innerHTML = currentRoom.players.map((player, index) => `<div class="waiting-player">
    <span class="avatar">${escapeHtml(player.avatar || '👑')}</span>
    <span>${escapeHtml(player.name)}</span>
    ${player.uid === currentRoom.hostId ? '<small>المضيف</small>' : ''}
    ${index >= currentRoom.playerCount ? '<small>زائد</small>' : ''}
  </div>`).join('');
  const isHost = currentUser && currentRoom.hostId === currentUser.uid;
  $('start-room').classList.toggle('hidden', !isHost || currentRoom.players.length !== currentRoom.playerCount);
}

function renderSettings() {
  if (document.activeElement !== $('profile-name')) $('profile-name').value = profile.name;
  $('avatar-options').innerHTML = AVATARS.map(avatar => `<button class="avatar-option ${profile.avatar === avatar ? 'active' : ''}" data-avatar="${avatar}" type="button" aria-label="صورة ${avatar}">${avatar}</button>`).join('');
  $('table-themes').innerHTML = TABLE_THEMES.map(theme => `<button class="theme-option ${settings.tableTheme === theme.id ? 'active' : ''}" data-theme="${theme.id}" type="button">
    <span class="theme-swatch" style="background:linear-gradient(135deg,${theme.colors.join(',')})"></span>${theme.name}
  </button>`).join('');
  $('face-designs').innerHTML = FACE_DESIGNS.map(design => `<button class="design-option ${settings.faceDesign === design.id ? 'active' : ''}" data-face-design="${design.id}" type="button">${design.name}</button>`).join('');
  $('back-designs').innerHTML = BACK_DESIGNS.map(design => `<button class="design-option ${settings.backDesign === design.id ? 'active' : ''}" data-back-design="${design.id}" type="button">${design.name}</button>`).join('');
  $('sound-enabled').checked = settings.soundEnabled;
  $('sound-volume').value = settings.volume;
  $('volume-value').textContent = `${Math.round(settings.volume * 100)}%`;
  $('settings-preview').innerHTML = `${renderCard('A_hearts')}${renderCard('K_spades', { faceUp: false })}${renderCard('joker_color')}`;
  $('settings-logout').classList.toggle('hidden', !currentUser);
  $('settings-install').classList.toggle('hidden', !deferredInstallPrompt);
}

function seatName(seat) {
  return game?.state.seats[seat]?.name || `لاعب ${seat + 1}`;
}

function teamName(team) {
  if (!game) return `الفريق ${team + 1}`;
  if (game.state.playerCount === 2) return seatName(team);
  const partners = game.state.seats.filter((_, seat) => teamOfSeat(seat) === team).map(seat => seat.name);
  return `فريق ${partners.join(' و')}`;
}

function describeAction(action) {
  if (!action) return '';
  const name = action.seat !== undefined ? seatName(action.seat) : '';
  const card = action.cardId ? getCard(action.cardId) : null;
  switch (action.type) {
    case 'play': return `${name} رمى ${card?.name || 'ورقة'}`;
    case 'capture': return `${name} أخذ الميدان${action.points ? ` · +${action.points} نقطة` : ''}`;
    case 'basira': return `${name} باصرة ${card?.name || ''} · +${action.gained} نقطة`;
    case 'blocked': return 'القانون B: الولد لا يأخذ ميدانًا فيه جوكر';
    case 'jokerLoss': return `جوكر على الميدان الفارغ! فاز ${teamName(action.winnerTeam)}`;
    case 'redeal': return `توزيع جديد: 6 أوراق لكل لاعب مع بقاء الميدان`;
    case 'roundStart': return action.tieBreak ? 'جولة فاصلة ملكية!' : `حصة جديدة ${action.round}`;
    case 'roundEnd': return `نهاية الحصة${action.points ? ` · آخر آخذ +${action.points}` : ''}`;
    case 'gameOver': return `فوز ${teamName(action.winnerTeam)} بالمباراة`;
    default: return '';
  }
}

function fieldPosition(index) {
  const fixed = [
    [50, 50], [42, 43], [58, 57], [36, 56], [64, 44], [50, 32],
    [50, 68], [31, 42], [69, 58], [40, 66], [60, 34], [50, 50]
  ];
  if (index < fixed.length) return fixed[index];
  const angle = index * 2.399;
  const radius = 18 + (index % 3) * 8;
  return [50 + Math.cos(angle) * radius, 50 + Math.sin(angle) * radius];
}

function renderField() {
  const state = game.state;
  const cards = state.field.map((entry, index) => {
    const [x, y] = fieldPosition(index);
    const rotation = ((index % 5) - 2) * 7;
    return renderCard(entry.id, {
      faceUp: entry.faceUp,
      extraClass: `field-card${entry.faceUp ? ' face-up' : ''}`,
      style: `--x:${x}%;--y:${y}%;--r:${rotation}deg;--z:${index + 1}`
    });
  });
  if (highlight && Date.now() < highlight.until) {
    cards.push(renderCard(highlight.cardId, {
      faceUp: true,
      extraClass: `field-card ${highlight.type === 'basira' ? 'basira-glow' : 'capture-glow'}`,
      style: '--x:50%;--y:50%;--r:0deg;--z:999'
    }));
  }
  $('field-cards').innerHTML = cards.join('');
}

function renderOpponents() {
  const state = game.state;
  const mySeat = gameMode === 'online' ? currentRoom?.players.findIndex(player => player.uid === currentUser?.uid) ?? -1 : humanSeat;
  const containers = [];
  state.seats.forEach((seat, seatIndex) => {
    if (seatIndex === mySeat) return;
    const relative = (seatIndex - mySeat + state.playerCount) % state.playerCount;
    const position = state.playerCount === 2 ? 'opponent-top' : relative === 1 ? 'opponent-right' : relative === 2 ? 'opponent-top' : 'opponent-left';
    const handSize = state.hands[seatIndex]?.length || 0;
    containers.push(`<div class="opponent ${position} ${state.currentTurn === seatIndex && state.status === 'playing' ? 'turn' : ''}">
      <span class="avatar">${escapeHtml(seat.avatar)}</span>
      <span class="opponent-copy"><strong>${escapeHtml(seat.name)}</strong><small>فريق ${teamOfSeat(seatIndex) + 1} · ${state.scores[teamOfSeat(seatIndex)]} نقطة</small></span>
      <span class="mini-cards">${Array.from({ length: Math.min(handSize, 6) }, () => '<span class="mini-card"></span>').join('')}</span>
    </div>`);
  });
  $('opponents').innerHTML = containers.join('');
}

function renderHand() {
  const state = game.state;
  const mySeat = gameMode === 'online' ? currentRoom?.players.findIndex(player => player.uid === currentUser?.uid) ?? -1 : humanSeat;
  const hand = mySeat >= 0 ? state.hands[mySeat] || [] : [];
  const myTurn = state.status === 'playing' && state.currentTurn === mySeat;
  $('hand-info').textContent = mySeat < 0
    ? 'أنت تشاهد الغرفة'
    : `${seatName(mySeat)} · ${hand.length} أوراق · ${myTurn ? 'دورك، اختر ورقة' : `دور ${seatName(state.currentTurn)}`}`;
  $('hand-fan').innerHTML = hand.map((cardId, index) => {
    const action = myTurn ? game.getCardAction(mySeat, cardId) : 'invalid';
    const rotation = (index - (hand.length - 1) / 2) * 4;
    const lift = Math.abs(index - (hand.length - 1) / 2) * 2;
    const classes = [
      'hand-card',
      myTurn ? `action-${action}` : 'not-turn'
    ].join(' ');
    return renderCard(cardId, {
      faceUp: true,
      extraClass: classes,
      style: `--r:${rotation}deg;--y:${lift}px;--z:${index + 1}`,
      tag: 'button'
    });
  }).join('');
}

function renderScoreboard() {
  const state = game.state;
  $('scoreboard').innerHTML = [0, 1].map(team => {
    const score = state.scores[team];
    const turn = state.status === 'playing' && teamOfSeat(state.currentTurn) === team;
    const winner = state.status === 'gameOver' && state.winnerTeam === team;
    return `<div class="score-card ${turn ? 'turn' : ''} ${winner ? 'winner' : ''}">
      <div class="score-card-top"><span class="score-name">${escapeHtml(teamName(team))}</span><strong class="score-value">${score}</strong></div>
      <div class="score-progress"><span style="width:${Math.min(100, score / WIN_SCORE * 100)}%"></span></div>
      <span class="score-sub">من ${WIN_SCORE} نقطة${state.tieBreak ? ' · جولة فاصلة' : ''}</span>
    </div>`;
  }).join('');
  $('round-counter').textContent = `الحصة ${state.round}`;
  $('deck-counter').textContent = `المخزون ${state.deck.length}`;
}

function renderStatus() {
  const state = game.state;
  const status = $('table-status');
  status.className = 'status-bar';
  let message;
  if (state.status === 'gameOver') {
    message = `فوز ${teamName(state.winnerTeam)} بالمباراة · ${state.scores[0]} — ${state.scores[1]}`;
    status.classList.add(state.winnerTeam === teamOfSeat(humanSeat) ? 'success' : 'alert');
  } else {
    message = describeAction(state.lastAction) || `${seatName(state.currentTurn)} دوره`;
    if (state.status === 'playing') message += ` · دور ${seatName(state.currentTurn)}`;
    if (state.lastAction?.type === 'blocked' || state.lastAction?.type === 'jokerLoss') status.classList.add('alert');
    if (state.lastAction?.type === 'capture' || state.lastAction?.type === 'basira') status.classList.add('success');
  }
  status.textContent = message;
}

function renderTable() {
  if (!game) return;
  renderScoreboard();
  renderStatus();
  renderField();
  renderOpponents();
  renderHand();
}

function scheduleBot() {
  clearTimeout(botTimer);
  botTimer = null;
  if (gameMode !== 'offline' || !game || currentScreen !== 'table' || game.state.status !== 'playing') return;
  const seat = game.state.currentTurn;
  if (seat === humanSeat) return;
  botTimer = setTimeout(() => {
    if (!game || game.state.status !== 'playing' || game.state.currentTurn !== seat) return;
    const cardId = chooseBotCard(game, seat);
    if (cardId) makeMove(seat, cardId);
  }, 850);
}

function highlightAction(action) {
  if (!action || !['capture', 'basira'].includes(action.type)) return;
  clearTimeout(highlightTimer);
  highlight = { cardId: action.cardId, type: action.type, until: Date.now() + 1000 };
  highlightTimer = setTimeout(() => {
    highlight = null;
    if (currentScreen === 'table') renderTable();
  }, 1000);
}

function playActionSound(action) {
  if (!action) return;
  if (action.type === 'capture') audio.play('capture');
  else if (action.type === 'basira') audio.play('basira');
  else if (action.type === 'blocked') audio.play('alert');
  else if (action.type === 'jokerLoss') audio.play('lose');
  else if (action.type === 'redeal' || action.type === 'roundStart') audio.play('deal');
  else if (action.type === 'gameOver') audio.play('win');
  else audio.play('throw');
  if (action.type === 'basira' && action.seat === humanSeat) basiraCount += 1;
}

function makeMove(seat, cardId) {
  if (!game || gameMode !== 'offline') return;
  try {
    const result = game.playCard(seat, cardId);
    playActionSound(result.action);
    highlightAction(result.action);
    renderTable();
    if (game.state.status === 'gameOver') handleGameOver();
    else scheduleBot();
  } catch (error) {
    toast(error.message);
  }
}

function handleGameOver() {
  if (!game || gameOverShown) return;
  gameOverShown = true;
  const won = teamOfSeat(humanSeat) === game.state.winnerTeam;
  if (gameMode === 'offline') {
    stats = recordLocalMatch({ won, basiras: basiraCount });
  } else if (currentUser) {
    const onlineBasiras = game.state.log.filter(action => action.type === 'basira' && action.seat === humanSeat).length;
    online.recordResult(currentUser.uid, { won, basiras: onlineBasiras })
      .then(() => online.getStats(currentUser.uid))
      .then(userStats => {
        onlineStats = userStats;
        updateProfileUI();
      })
      .catch(handleOnlineError);
    stats = recordLocalMatch({ won, basiras: onlineBasiras });
  }
  audio.play(won ? 'win' : 'lose');
  updateProfileUI();
  showModal(won ? 'فوز ملكي!' : 'انتهت المباراة', `<p>${won ? 'تفوقك على الطاولة ملكي بامتياز.' : 'حظ أوفر في الحصة القادمة.'}</p>
    <p><strong>النتيجة:</strong> ${game.state.scores[0]} — ${game.state.scores[1]}</p>
    <div class="online-actions"><button id="play-again" class="btn btn-gold" type="button">${gameMode === 'offline' ? 'العب مجددًا' : 'العودة للغرف'}</button><button id="back-lobby" class="btn btn-outline" type="button">اللوبي</button></div>`);
}

async function startOffline() {
  gameMode = 'offline';
  humanSeat = 0;
  basiraCount = 0;
  gameOverShown = false;
  currentRoom = null;
  const names = [profile.name, 'بوت الوزير', 'بوت الأميرة', 'بوت الصقر'];
  const avatars = [profile.avatar, '🤴', '👸', '🦅'];
  game = new RimzaGame({ playerCount: selectedPlayerCount, law: selectedLaw, names, avatars });
  game.state.seats[0].name = profile.name;
  game.state.seats[0].avatar = profile.avatar;
  audio.play('deal');
  showScreen('table');
}

async function signInWithGoogle() {
  if (!firebaseConfigured()) {
    showFirebaseHelp();
    return;
  }
  try {
    await online.signIn();
    lobbyMode = 'online';
    showScreen('lobby');
  } catch (error) {
    handleOnlineError(error);
  }
}

function handleAuth(user, userStats) {
  currentUser = user;
  onlineStats = userStats;
  if (!user) {
    currentRoom = null;
    onlineStats = null;
  }
  updateProfileUI();
  if (currentScreen === 'lobby') renderOnlinePanel();
  if (currentScreen === 'settings') renderSettings();
}

function handleRoom(room) {
  if (!room) return;
  if (!currentRoom || currentRoom.code !== room.code) {
    if (room.status !== 'waiting') return;
    currentRoom = room;
  }
  currentRoom = room;
  if (room.status === 'closed') {
    currentRoom = null;
    game = null;
    toast('أُغلقت الغرفة');
    showScreen('lobby');
    return;
  }
  if (room.status === 'waiting') {
    lobbyMode = 'online';
    if (currentScreen !== 'lobby') showScreen('lobby');
    renderLobby();
    return;
  }
  if (!room.game) return;
  gameMode = 'online';
  game = RimzaGame.fromJSON(room.game);
  humanSeat = room.players.findIndex(player => player.uid === currentUser?.uid);
  if (currentScreen !== 'table') showScreen('table');
  renderTable();
  if (room.status === 'finished' || game.state.status === 'gameOver') handleGameOver();
}

function handleOnlineError(error) {
  const messages = {
    'Room not found': 'الغرفة غير موجودة',
    'Room is not waiting': 'الغرفة ليست في انتظار اللاعبين',
    'Room is full': 'الغرفة مكتملة',
    'Already in room': 'أنت داخل الغرفة بالفعل',
    'Sign in required': 'سجّل دخولك أولًا',
    'Only the host can start': 'المضيف فقط يمكنه بدء اللعب',
    'Waiting for players': 'بانتظار اكتمال اللاعبين',
    'Only the host can apply moves': 'المضيف فقط يطبّق الحركات'
  };
  toast(messages[error.message] || 'تعذرت العملية الأونلاين. تحقق من الاتصال وإعداد Firebase.');
}

async function createRoom(isPublic) {
  if (!firebaseConfigured()) {
    showFirebaseHelp();
    return;
  }
  if (!currentUser) {
    toast('سجّل دخولك بـ Google أولًا');
    return;
  }
  try {
    const room = await online.createRoom({ isPublic, playerCount: selectedPlayerCount, law: selectedLaw, profile });
    currentRoom = room;
    gameOverShown = false;
    renderOnlinePanel();
    toast(`تم إنشاء الغرفة ${room.code}`);
  } catch (error) {
    handleOnlineError(error);
  }
}

async function quickMatch() {
  if (!firebaseConfigured()) {
    showFirebaseHelp();
    return;
  }
  if (!currentUser) {
    toast('سجّل دخولك بـ Google أولًا');
    return;
  }
  try {
    const rooms = await online.listPublicRooms();
    const candidates = rooms.filter(room => room.playerCount === selectedPlayerCount && room.law === selectedLaw && room.players.length < room.playerCount);
    if (candidates.length) {
      const room = candidates[Math.floor(Math.random() * candidates.length)];
      await joinRoom(room.code);
    } else {
      await createRoom(true);
    }
  } catch (error) {
    handleOnlineError(error);
  }
}

async function joinRoom(code) {
  if (!firebaseConfigured()) {
    showFirebaseHelp();
    return;
  }
  if (!currentUser) {
    toast('سجّل دخولك بـ Google أولًا');
    return;
  }
  const normalized = code.trim().toUpperCase();
  if (normalized.length !== 6) {
    toast('كود الغرفة من 6 أحرف أو أرقام');
    return;
  }
  try {
    await online.joinRoom(normalized, profile);
    currentRoom = { code: normalized, status: 'waiting', players: [] };
    gameOverShown = false;
    renderOnlinePanel();
  } catch (error) {
    handleOnlineError(error);
  }
}

async function refreshPublicRooms() {
  if (!firebaseConfigured()) {
    showFirebaseHelp();
    return;
  }
  if (!currentUser) {
    toast('سجّل دخولك لعرض الغرف');
    return;
  }
  try {
    publicRooms = await online.listPublicRooms();
    renderPublicRooms();
  } catch (error) {
    handleOnlineError(error);
  }
}

async function makeOnlineMove(cardId) {
  if (!currentRoom || !game || game.state.status !== 'playing') return;
  const mySeat = currentRoom.players.findIndex(player => player.uid === currentUser?.uid);
  if (mySeat < 0 || game.state.currentTurn !== mySeat) return;
  try {
    await online.requestMove(currentRoom, cardId);
  } catch (error) {
    handleOnlineError(error);
  }
}

function handleHandActivation(cardId) {
  if (!game || game.state.status !== 'playing') return;
  if (gameMode === 'offline') {
    if (game.state.currentTurn === humanSeat) makeMove(humanSeat, cardId);
  } else {
    makeOnlineMove(cardId);
  }
}

function showInstallInstructions() {
  showModal('تثبيت RIMZA', '<p>على iPhone وiPad: افتح Safari ثم زر المشاركة ← إضافة إلى الشاشة الرئيسية. على Android: قائمة المتصفح ← تثبيت التطبيق أو إضافة إلى الشاشة الرئيسية.</p>');
}

async function installApp() {
  if (!deferredInstallPrompt) {
    showInstallInstructions();
    return;
  }
  deferredInstallPrompt.prompt();
  const choice = await deferredInstallPrompt.userChoice;
  if (choice.outcome === 'accepted') toast('تم تثبيت RIMZA');
  deferredInstallPrompt = null;
  renderSettings();
}

function bindEvents() {
  $('play-offline').addEventListener('click', () => { lobbyMode = 'offline'; showScreen('lobby'); });
  $('google-login').addEventListener('click', signInWithGoogle);
  $('online-google').addEventListener('click', signInWithGoogle);
  $('login-settings').addEventListener('click', openSettings);
  $('lobby-settings').addEventListener('click', openSettings);
  $('table-settings').addEventListener('click', openSettings);
  $('settings-back').addEventListener('click', closeSettings);
  $('lobby-back').addEventListener('click', () => showScreen('login'));
  ['lobby-rules', 'table-rules', 'show-rules'].forEach(id => $(id).addEventListener('click', showRules));
  $('modal-close').addEventListener('click', closeModal);
  $('modal-backdrop').addEventListener('click', event => { if (event.target === $('modal-backdrop')) closeModal(); });
  $('modal-body').addEventListener('click', event => {
    if (event.target.id === 'play-again') {
      closeModal();
      if (gameMode === 'offline') startOffline();
      else showScreen('lobby');
    }
    if (event.target.id === 'back-lobby') {
      closeModal();
      showScreen('lobby');
    }
  });

  document.querySelectorAll('.mode-tab').forEach(button => button.addEventListener('click', () => {
    lobbyMode = button.dataset.mode;
    if (lobbyMode === 'online') refreshPublicRooms();
    renderLobby();
  }));
  document.querySelectorAll('#player-count button, #online-player-count button').forEach(button => button.addEventListener('click', () => {
    selectedPlayerCount = Number(button.dataset.value);
    renderLobby();
  }));
  document.querySelectorAll('#law-choice button, #online-law-choice button').forEach(button => button.addEventListener('click', () => {
    selectedLaw = button.dataset.value;
    renderLobby();
  }));
  $('start-offline').addEventListener('click', startOffline);
  $('create-private').addEventListener('click', () => createRoom(false));
  $('create-public').addEventListener('click', quickMatch);
  $('join-room').addEventListener('click', () => joinRoom($('join-code').value));
  $('join-code').addEventListener('keydown', event => { if (event.key === 'Enter') joinRoom(event.target.value); });
  $('refresh-rooms').addEventListener('click', refreshPublicRooms);
  $('public-rooms').addEventListener('click', event => {
    const button = event.target.closest('.join-public');
    if (button) joinRoom(button.dataset.code);
  });
  $('start-room').addEventListener('click', async () => {
    try {
      gameOverShown = false;
      await online.startRoom(currentRoom);
    } catch (error) {
      handleOnlineError(error);
    }
  });
  $('leave-room').addEventListener('click', async () => {
    try {
      await online.leaveRoom(currentRoom);
      currentRoom = null;
      game = null;
      renderOnlinePanel();
    } catch (error) {
      handleOnlineError(error);
    }
  });

  $('hand-fan').addEventListener('click', event => {
    const card = event.target.closest('.hand-card');
    if (card) handleHandActivation(card.dataset.cardId);
  });
  $('hand-fan').addEventListener('keydown', event => {
    const card = event.target.closest('.hand-card');
    if (card && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault();
      handleHandActivation(card.dataset.cardId);
    }
  });

  $('profile-name').addEventListener('input', event => {
    profile.name = event.target.value;
    saveProfile(profile);
    updateProfileUI();
  });
  $('profile-name').addEventListener('blur', event => {
    if (!event.target.value.trim()) {
      profile.name = 'لاعب ملكي';
      event.target.value = profile.name;
      saveProfile(profile);
      updateProfileUI();
    }
  });
  $('avatar-options').addEventListener('click', event => {
    const button = event.target.closest('[data-avatar]');
    if (!button) return;
    profile.avatar = button.dataset.avatar;
    saveProfile(profile);
    renderSettings();
    updateProfileUI();
  });
  $('sound-enabled').addEventListener('change', event => {
    settings.soundEnabled = event.target.checked;
    saveSettings(settings);
    audio.setEnabled(settings.soundEnabled);
    audio.unlock().then(() => audio.play('click'));
  });
  $('sound-volume').addEventListener('input', event => {
    settings.volume = Number(event.target.value);
    saveSettings(settings);
    audio.setVolume(settings.volume);
    $('volume-value').textContent = `${Math.round(settings.volume * 100)}%`;
  });
  $('table-themes').addEventListener('click', event => {
    const button = event.target.closest('[data-theme]');
    if (!button) return;
    settings.tableTheme = button.dataset.theme;
    saveSettings(settings);
    applySettings();
    renderSettings();
  });
  $('face-designs').addEventListener('click', event => {
    const button = event.target.closest('[data-face-design]');
    if (!button) return;
    settings.faceDesign = button.dataset.faceDesign;
    saveSettings(settings);
    applySettings();
    renderSettings();
  });
  $('back-designs').addEventListener('click', event => {
    const button = event.target.closest('[data-back-design]');
    if (!button) return;
    settings.backDesign = button.dataset.backDesign;
    saveSettings(settings);
    applySettings();
    renderSettings();
  });
  $('settings-logout').addEventListener('click', async () => {
    try {
      await online.signOut();
      currentUser = null;
      onlineStats = null;
      updateProfileUI();
      showScreen('login');
      toast('تم تسجيل الخروج');
    } catch (error) {
      handleOnlineError(error);
    }
  });
  $('install-app').addEventListener('click', installApp);
  $('settings-install').addEventListener('click', installApp);

  document.addEventListener('pointerdown', () => audio.unlock(), { once: true });
  document.addEventListener('touchstart', () => audio.unlock(), { once: true });
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    deferredInstallPrompt = event;
    $('install-app').classList.remove('hidden');
    $('settings-install').classList.remove('hidden');
  });
  window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    $('install-app').classList.add('hidden');
    $('settings-install').classList.add('hidden');
    toast('تم تثبيت RIMZA بنجاح');
  });
}

function registerServiceWorker() {
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
}

function init() {
  applySettings();
  renderLoginCards();
  renderSettings();
  updateProfileUI();
  bindEvents();
  showScreen('login');
  registerServiceWorker();
  if (firebaseConfigured()) {
    online.init().then(configured => {
      if (!configured) renderOnlinePanel();
    }).catch(error => {
      $('firebase-note').textContent = 'تعذر الاتصال بإعداد Firebase. اللعب الأوفلاين متاح.';
      handleOnlineError(error);
    });
  } else {
    $('firebase-note').textContent = 'اللعب الأوفلاين يعمل دون إنترنت. أضف إعدادات Firebase لتفعيل Google والأونلاين.';
  }
}

init();
