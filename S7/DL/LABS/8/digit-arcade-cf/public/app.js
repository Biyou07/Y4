(() => {
  'use strict';

  // Players arriving from the old address bring their identity in the URL hash
  // (#pid=...&nick=...&nickset=1), so they stay the same contributor (same split) and keep their name.
  // Only adopted on a browser that has no ID here yet.
  (function adoptIdentityFromOldSite() {
    const h = new URLSearchParams(location.hash.slice(1));
    const pid = h.get('pid') || '';
    if (!/^p_[a-z0-9]{1,16}$/.test(pid)) return;
    try {
      if (!localStorage.getItem('arcade_pid')) {
        localStorage.setItem('arcade_pid', pid);
        const nick = (h.get('nick') || '').replace(/[^a-zA-Z0-9 _-]/g, '').trim().slice(0, 16);
        if (nick) localStorage.setItem('arcade_nick', nick);
        if (h.get('nickset') === '1') localStorage.setItem('arcade_nick_set', '1');
      }
    } catch (_) {}
    history.replaceState(null, '', location.pathname + location.search);
  })();

  function getAnonymousPlayerId() {
    try {
      let pid = localStorage.getItem('arcade_pid');
      if (!pid) {
        pid = 'p_' + Math.random().toString(36).slice(2, 8);
        localStorage.setItem('arcade_pid', pid);
      }
      return pid;
    } catch (_) {
      return 'p_' + Math.random().toString(36).slice(2, 8);
    }
  }

  function getNickname(pid) {
    try {
      let nick = localStorage.getItem('arcade_nick');
      if (!nick) {
        nick = 'ENSIA_' + pid.slice(-4).toUpperCase();
        localStorage.setItem('arcade_nick', nick);
      }
      return nick;
    } catch (_) {
      return 'ENSIA_' + pid.slice(-4).toUpperCase();
    }
  }

  function detectDevice() {
    return window.innerWidth <= 860 || navigator.maxTouchPoints > 0 ? 'mobile' : 'desktop';
  }

  const playerId = getAnonymousPlayerId();

  const state = {
    activeGame: 'drop',
    soundEnabled: true,
    playerId,
    nickname: getNickname(playerId),
    targetQueue: [],
    pendingQueue: [],
    sendingQueue: false,
    rivals: { digit_drop: null, mystery_ensia: null, bomb_defusal: null },
    lbTab: 'digit_drop',

    hasInk: false,
    isDrawing: false,
    lastPt: null,
    currentStrokeWidth: 18,
    autoTimer: null,
    autoAnimFrame: null,

    // Game 1: Digit Drop
    drop: {
      running: false,
      score: 0,
      hits: 0,
      wave: 1,
      combo: 1,
      streak: 0,
      lives: 3,
      meteors: [],
      lasers: [],
      particles: [],
      floatingTexts: [],
      bannerText: '',
      bannerTimer: 0,
      nextSpawnIn: 0,
      lastTime: 0,
      rafId: null,
      nextId: 1,
      shake: 0,
    },

    // Game 2: Mystery ENSIA
    mystery: {
      running: false,
      faculty: [],
      bag: [],
      currentFaculty: null,
      tiles: [],
      revealOrder: [],
      revealCursor: 0,
      activeIdx: -1,
      unlockedCount: 0,
      score: 0,
      lives: 3,
      totalTime: 42,
      timeLeft: 42,
      timerStarted: false,
      lastTick: 0,
      rafId: null,
      nextTimeout: null,
      guessed: false,
      streakMult: 1,
      lastRevealAt: 0,
    },

    // Game 3: Bomb Defusal
    bomb: {
      running: false,
      level: 0,
      score: 0,
      code: [],
      cursor: 0,
      totalTime: 18,
      timeLeft: 18,
      lastTick: 0,
      lastDigitAt: 0,
      chainMult: 1,
      isGold: false,
      rafId: null,
      nextRoundTimeout: null,
    },
  };

  const els = {
    leaderboardBtn: document.getElementById('leaderboardBtn'),
    soundToggleBtn: document.getElementById('soundToggleBtn'),
    settingsBtn: document.getElementById('settingsBtn'),
    settingsPopover: document.getElementById('settingsPopover'),
    nicknameInput: document.getElementById('nicknameInput'),
    autoSubmitSelect: document.getElementById('autoSubmitSelect'),

    gameTabs: Array.from(document.querySelectorAll('.game-tab')),
    views: {
      drop: document.getElementById('view-drop'),
      mystery: document.getElementById('view-mystery'),
      bomb: document.getElementById('view-bomb'),
    },

    // Digit Drop
    dropScore: document.getElementById('dropScore'),
    dropWave: document.getElementById('dropWave'),
    dropCombo: document.getElementById('dropCombo'),
    dropComboPill: document.getElementById('dropComboPill'),
    dropLives: document.getElementById('dropLives'),
    dropRivalChip: document.getElementById('dropRivalChip'),
    dropStartBtn: document.getElementById('dropStartBtn'),
    dropCanvas: document.getElementById('dropCanvas'),
    dropOverlay: document.getElementById('dropOverlay'),
    dropOverlayTitle: document.getElementById('dropOverlayTitle'),
    dropOverlayDesc: document.getElementById('dropOverlayDesc'),
    dropOverlayBtn: document.getElementById('dropOverlayBtn'),

    // Mystery ENSIA
    mysteryScore: document.getElementById('mysteryScore'),
    mysteryUnlocked: document.getElementById('mysteryUnlocked'),
    mysteryTimer: document.getElementById('mysteryTimer'),
    mysteryTimerPill: document.getElementById('mysteryTimerPill'),
    mysteryLives: document.getElementById('mysteryLives'),
    mysteryRivalChip: document.getElementById('mysteryRivalChip'),
    mysteryRestartBtn: document.getElementById('mysteryRestartBtn'),
    facultyImg: document.getElementById('facultyImg'),
    mysteryGrid: document.getElementById('mysteryGrid'),
    mysteryBanner: document.getElementById('mysteryBanner'),
    mysteryGameOver: document.getElementById('mysteryGameOver'),
    mysteryOverTitle: document.getElementById('mysteryOverTitle'),
    mysteryOverDesc: document.getElementById('mysteryOverDesc'),
    mysteryPlayAgainBtn: document.getElementById('mysteryPlayAgainBtn'),
    mysteryBonusBadge: document.getElementById('mysteryBonusBadge'),
    guessHint: document.getElementById('guessHint'),
    facultyGuessOptions: document.getElementById('facultyGuessOptions'),
    mysteryProgress: document.getElementById('mysteryProgress'),

    // Bomb Defusal
    bombScore: document.getElementById('bombScore'),
    bombLevel: document.getElementById('bombLevel'),
    bombMult: document.getElementById('bombMult'),
    bombRivalChip: document.getElementById('bombRivalChip'),
    bombStartBtn: document.getElementById('bombStartBtn'),
    bombChassis: document.getElementById('bombChassis'),
    bombLed: document.getElementById('bombLed'),
    bombBulb: document.getElementById('bombBulb'),
    bombTimerText: document.getElementById('bombTimerText'),
    bombTimerBar: document.getElementById('bombTimerBar'),
    bombCodeSlots: document.getElementById('bombCodeSlots'),
    wireSvg: document.getElementById('wireSvg'),
    bombMessage: document.getElementById('bombMessage'),

    // Pad
    targetDigitDisplay: document.getElementById('targetDigitDisplay'),
    drawCanvas: document.getElementById('drawCanvas'),
    padIdleOverlay: document.getElementById('padIdleOverlay'),
    autoProgressFill: document.getElementById('autoProgressFill'),
    clearPadBtn: document.getElementById('clearPadBtn'),
    submitPadBtn: document.getElementById('submitPadBtn'),
    padFeedback: document.getElementById('padFeedback'),

    // Leaderboard Modal
    lbModal: document.getElementById('lbModal'),
    lbCloseBtn: document.getElementById('lbCloseBtn'),
    lbNicknameInput: document.getElementById('lbNicknameInput'),
    lbSaveNickBtn: document.getElementById('lbSaveNickBtn'),
    lbTabs: Array.from(document.querySelectorAll('.lb-tab')),
    lbMyRank: document.getElementById('lbMyRank'),
    lbTableBody: document.getElementById('lbTableBody'),
  };

  const drawCtx = els.drawCanvas.getContext('2d', { willReadFrequently: true });
  const dropCtx = els.dropCanvas.getContext('2d');

  // Preload CC0 Kenney Space Shooter & Explosion Sprites
  const sprites = {};
  const expFrames = [];
  function loadSprite(key, src) {
    const img = new Image();
    img.src = src;
    sprites[key] = img;
  }
  loadSprite('bg', 'assets/sprites/bg_space.png');
  loadSprite('shipBlue', 'assets/sprites/ship_blue.png');
  loadSprite('shipOver', 'assets/sprites/ship_overdrive.png');
  loadSprite('thruster1', 'assets/sprites/thruster1.png');
  loadSprite('thruster2', 'assets/sprites/thruster2.png');
  loadSprite('shield', 'assets/sprites/shield.png');
  loadSprite('meteor1', 'assets/sprites/meteor1.png');
  loadSprite('meteor2', 'assets/sprites/meteor2.png');
  loadSprite('meteor3', 'assets/sprites/meteor3.png');
  loadSprite('boss', 'assets/sprites/boss_ship.png');
  loadSprite('ufoGold', 'assets/sprites/ufo_gold.png');
  loadSprite('healPod', 'assets/sprites/heal_pod.png');
  loadSprite('laserBlue', 'assets/sprites/laser_blue.png');
  loadSprite('laserOver', 'assets/sprites/laser_overdrive.png');
  for (let i = 0; i < 9; i++) {
    const f = new Image();
    f.src = `assets/sprites/exp/regularExplosion0${i}.png`;
    expFrames.push(f);
  }

  const stars = Array.from({ length: 42 }, () => ({
    x: Math.random() * 520,
    y: Math.random() * 340,
    r: Math.random() * 1.4 + 0.6,
    sp: 14 + Math.random() * 28,
    a: 0.35 + Math.random() * 0.6,
  }));
  state.drop.bgOffset = 0;
  state.drop.explosions = [];
  state.drop.shipTilt = 0;
  state.drop.muzzleFlash = 0;

  const normCanvas = document.createElement('canvas');
  normCanvas.width = 28;
  normCanvas.height = 28;
  const normCtx = normCanvas.getContext('2d', { willReadFrequently: true });

  // ---------- Web Audio SFX ----------
  let audioCtx = null;
  function playTone(freq, duration = 0.09, type = 'sine', vol = 0.08, slideTo = null) {
    if (!state.soundEnabled) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!audioCtx) audioCtx = new AC();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, audioCtx.currentTime + duration);
      gain.gain.setValueAtTime(vol, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + duration);
    } catch (_) {
      // Ignore
    }
  }

  const sfx = {
    laser: () => playTone(760, 0.11, 'sawtooth', 0.06, 220),
    overdrive: () => playTone(980, 0.14, 'sawtooth', 0.07, 420),
    tile: () => playTone(520, 0.08, 'triangle', 0.08, 780),
    slot: () => playTone(640, 0.07, 'square', 0.05, 880),
    hit: () => playTone(160, 0.22, 'sawtooth', 0.09, 55),
    heal: () => {
      playTone(440, 0.09, 'sine', 0.08);
      setTimeout(() => playTone(660, 0.12, 'sine', 0.08), 80);
    },
    fanfare: () => {
      playTone(523, 0.1, 'triangle', 0.08);
      setTimeout(() => playTone(659, 0.1, 'triangle', 0.08), 90);
      setTimeout(() => playTone(784, 0.18, 'triangle', 0.09), 180);
    },
  };

  // ---------- Helpers, Leaderboard & Silent Vault Sync ----------
  function shuffle(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  function saveNickname(val) {
    const clean = val.replace(/[^a-zA-Z0-9 _-]/g, '').trim().slice(0, 16);
    if (!clean) return false;
    try { localStorage.setItem('arcade_nick_set', '1'); } catch (_) {}
    state.nickname = clean;
    els.nicknameInput.value = clean;
    els.lbNicknameInput.value = clean;
    try { localStorage.setItem('arcade_nick', clean); } catch (_) {}
    // Sync updated nickname to existing scores on server
    fetch('/api/score', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        game: state.lbTab,
        player_id: state.playerId,
        nickname: state.nickname,
        score: 0,
      }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) renderLeaderboardData(d);
        refreshAllRivals();
      })
      .catch(() => {});
    return true;
  }

  async function refreshAllRivals() {
    for (const game of ['digit_drop', 'mystery_ensia', 'bomb_defusal']) {
      try {
        const res = await fetch(`/api/leaderboard?game=${game}&player_id=${encodeURIComponent(state.playerId)}`);
        if (!res.ok) continue;
        const data = await res.json();
        const top = data.entries?.[0] || null;
        state.rivals[game] = top;
        const txt = top ? `\u{1F451} #1: ${top.nickname} (${top.score})` : '\u{1F451} Be #1!';
        if (game === 'digit_drop') els.dropRivalChip.textContent = txt;
        if (game === 'mystery_ensia') els.mysteryRivalChip.textContent = txt;
        if (game === 'bomb_defusal') els.bombRivalChip.textContent = txt;
      } catch (_) {}
    }
  }

  // Each run posts its score exactly once: on game over, restart, game switch or tab close.
  function accuracyPct(g) {
    const total = (g.good || 0) + (g.misses || 0);
    return total ? Math.round((100 * (g.good || 0)) / total) : 100;
  }
  const RUNS = {
    drop: { game: 'digit_drop', metric: () => `Wave ${state.drop.wave} · ${accuracyPct(state.drop)}% acc` },
    mystery: { game: 'mystery_ensia', metric: () => `${state.mystery.unlockedCount} profs · ${accuracyPct(state.mystery)}% acc` },
    bomb: { game: 'bomb_defusal', metric: () => `Defused ${state.bomb.level} · ${accuracyPct(state.bomb)}% acc` },
  };
  function takeRun(key) {
    const g = state[key];
    if (g.scoreSent || !(g.score > 0)) return null;
    g.scoreSent = true;
    return { game: RUNS[key].game, score: g.score, metric: RUNS[key].metric() };
  }
  function bankRun(key) {
    const r = takeRun(key);
    if (r) submitRunScore(r.game, r.score, r.metric);
  }
  window.addEventListener('pagehide', () => {
    for (const key of Object.keys(RUNS)) {
      const r = takeRun(key);
      if (!r) continue;
      const body = JSON.stringify({ ...r, player_id: state.playerId, nickname: state.nickname });
      navigator.sendBeacon('/api/score', new Blob([body], { type: 'application/json' }));
    }
  });

  async function submitRunScore(game, score, metric) {
    if (score <= 0) return null;
    try {
      const res = await fetch('/api/score', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          game,
          player_id: state.playerId,
          nickname: state.nickname,
          score,
          metric,
        }),
      });
      if (!res.ok) return null;
      const data = await res.json();
      await refreshAllRivals();
      return data;
    } catch (_) {
      return null;
    }
  }

  async function openLeaderboard(game = null) {
    state.lbTab = game || (
      state.activeGame === 'drop'
        ? 'digit_drop'
        : state.activeGame === 'mystery'
          ? 'mystery_ensia'
          : 'bomb_defusal'
    );
    els.lbNicknameInput.value = state.nickname;
    els.lbTabs.forEach((b) => b.classList.toggle('active', b.dataset.lb === state.lbTab));
    els.lbModal.classList.remove('hidden');
    await loadLeaderboardTab(state.lbTab);
  }

  async function loadLeaderboardTab(game) {
    state.lbTab = game;
    els.lbTabs.forEach((b) => b.classList.toggle('active', b.dataset.lb === game));
    els.lbTableBody.innerHTML = '<tr><td colspan="4" style="text-align:center;color:#94a3b8;">Loading...</td></tr>';
    try {
      const res = await fetch(`/api/leaderboard?game=${game}&player_id=${encodeURIComponent(state.playerId)}`);
      if (!res.ok) throw new Error();
      const data = await res.json();
      renderLeaderboardData(data);
    } catch (_) {
      els.lbTableBody.innerHTML = '<tr><td colspan="4" style="text-align:center;color:#fca5a5;">Could not load leaderboard.</td></tr>';
    }
  }

  function renderLeaderboardData(data) {
    els.lbMyRank.textContent = data.my_rank
      ? `Your Rank: #${data.my_rank} of ${data.total_players} · Personal Best: ${data.my_best} pts`
      : 'No score posted yet in this game — play a round!';

    els.lbTableBody.innerHTML = '';
    if (!data.entries || data.entries.length === 0) {
      els.lbTableBody.innerHTML = '<tr><td colspan="4" style="text-align:center;color:#94a3b8;padding:16px;">No scores yet — claim #1!</td></tr>';
      return;
    }
    for (const row of data.entries) {
      const tr = document.createElement('tr');
      if (row.is_me) tr.className = 'me';
      const medal = row.rank === 1 ? '&#x1F947;' : row.rank === 2 ? '&#x1F948;' : row.rank === 3 ? '&#x1F949;' : `#${row.rank}`;
      tr.innerHTML = `
        <td><strong>${medal}</strong></td>
        <td><strong>${row.nickname}</strong>${row.is_me ? ' (You)' : ''}</td>
        <td><strong>${row.score}</strong></td>
        <td style="color:#94a3b8;">${row.metric || '-'}</td>
      `;
      els.lbTableBody.appendChild(tr);
    }
  }

  async function refreshTargetQueue() {
    try {
      const res = await fetch('/api/targets');
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.targets) && data.targets.length > 0) {
        state.targetQueue.push(...data.targets);
      }
    } catch (_) {}
  }

  function pickNextDigit() {
    if (state.targetQueue.length > 0) {
      if (state.targetQueue.length < 4) refreshTargetQueue();
      return state.targetQueue.shift();
    }
    refreshTargetQueue();
    return Math.floor(Math.random() * 10);
  }

  function enqueueCollect(payload) {
    state.pendingQueue.push(payload);
    flushCollectQueue();
  }

  async function flushCollectQueue() {
    if (state.sendingQueue || state.pendingQueue.length === 0) return;
    state.sendingQueue = true;
    while (state.pendingQueue.length > 0) {
      const item = state.pendingQueue[0];
      try {
        const res = await fetch('/api/drawing', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(item),
        });
        if (!res.ok) {
          // Server/limit trouble: retry later. A bad payload (4xx) is dropped so it can't block the drawings behind it.
          if (res.status >= 500 || res.status === 429) {
            setTimeout(() => flushCollectQueue(), 5000);
            break;
          }
          state.pendingQueue.shift();
          continue;
        }
        const data = await res.json();
        if (typeof data.next_hint === 'number') state.targetQueue.push(data.next_hint);
        state.pendingQueue.shift();
      } catch (_) {
        setTimeout(() => flushCollectQueue(), 3000);
        break;
      }
    }
    state.sendingQueue = false;
  }

  function setFeedback(msg, kind = '') {
    els.padFeedback.textContent = msg;
    els.padFeedback.className = 'pad-feedback-inline' + (kind ? ` ${kind}` : '');
  }

  function getActiveTargetDigit() {
    if (state.activeGame === 'drop') {
      if (!state.drop.running) return null;
      const target = getLockedMeteor();
      return target ? target.digits[0] : null;
    }
    if (state.activeGame === 'mystery') {
      if (!state.mystery.running || state.mystery.activeIdx < 0 || state.mystery.activeIdx >= state.mystery.tiles.length) {
        return null;
      }
      return state.mystery.tiles[state.mystery.activeIdx].digit;
    }
    if (state.activeGame === 'bomb') {
      if (!state.bomb.running || state.bomb.cursor >= state.bomb.code.length) return null;
      return state.bomb.code[state.bomb.cursor];
    }
    return null;
  }

  function syncTargetUI() {
    const target = getActiveTargetDigit();
    if (target === null) {
      els.targetDigitDisplay.textContent = '—';
      els.padIdleOverlay.classList.remove('hidden');
      els.submitPadBtn.disabled = true;
    } else {
      els.targetDigitDisplay.textContent = String(target);
      els.padIdleOverlay.classList.add('hidden');
      els.submitPadBtn.disabled = false;
    }
  }

  // ---------- Embedded Part-I LeNet-5 CNN Verifier ----------
  const lenet = { ready: false, slices: null };
  (async function loadLeNet5() {
    try {
      const [metaResp, binResp] = await Promise.all([
        fetch('assets/lenet5v2_meta.json'),
        fetch('assets/lenet5v2_weights.bin'),
      ]);
      if (!metaResp.ok || !binResp.ok) return;
      const meta = await metaResp.json();
      const buf = await binResp.arrayBuffer();
      const all = new Float32Array(buf);
      lenet.slices = meta.map((m) => all.subarray(m.offset, m.offset + m.length));
      lenet.ready = lenet.slices.length === 10;
    } catch (_) {
      // Fallback gracefully if weights unavailable
    }
  })();

  function predictDigitLeNet5(img28) {
    if (!lenet.ready) return null;
    const [c1w, c1b, c2w, c2b, d1w, d1b, d2w, d2b, d3w, d3b] = lenet.slices;

    // Conv2D(6, 5x5, valid) + ReLU -> (24,24,6)
    const c1 = new Float32Array(24 * 24 * 6);
    for (let y = 0; y < 24; y++) {
      for (let x = 0; x < 24; x++) {
        for (let f = 0; f < 6; f++) {
          let sum = c1b[f];
          for (let ky = 0; ky < 5; ky++) {
            const rowBase = (y + ky) * 28 + x;
            const wRow = ky * 5;
            for (let kx = 0; kx < 5; kx++) {
              sum += img28[rowBase + kx] * c1w[(wRow + kx) * 6 + f];
            }
          }
          c1[(y * 24 + x) * 6 + f] = sum > 0 ? sum : 0;
        }
      }
    }

    // MaxPool2D(2,2) -> (12,12,6)
    const p1 = new Float32Array(12 * 12 * 6);
    for (let y = 0; y < 12; y++) {
      for (let x = 0; x < 12; x++) {
        const y0 = y * 2, x0 = x * 2;
        for (let f = 0; f < 6; f++) {
          const a = c1[(y0 * 24 + x0) * 6 + f];
          const b = c1[(y0 * 24 + x0 + 1) * 6 + f];
          const c = c1[((y0 + 1) * 24 + x0) * 6 + f];
          const d = c1[((y0 + 1) * 24 + x0 + 1) * 6 + f];
          p1[(y * 12 + x) * 6 + f] = Math.max(a, b, c, d);
        }
      }
    }

    // Conv2D(16, 5x5, valid) + ReLU -> (8,8,16)
    const c2 = new Float32Array(8 * 8 * 16);
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) {
        for (let f = 0; f < 16; f++) {
          let sum = c2b[f];
          for (let ky = 0; ky < 5; ky++) {
            for (let kx = 0; kx < 5; kx++) {
              const pBase = ((y + ky) * 12 + (x + kx)) * 6;
              const wBase = (ky * 5 + kx) * 6 * 16 + f;
              for (let cin = 0; cin < 6; cin++) {
                sum += p1[pBase + cin] * c2w[wBase + cin * 16];
              }
            }
          }
          c2[(y * 8 + x) * 16 + f] = sum > 0 ? sum : 0;
        }
      }
    }

    // MaxPool2D(2,2) -> (4,4,16) = 256
    const p2 = new Float32Array(256);
    for (let y = 0; y < 4; y++) {
      for (let x = 0; x < 4; x++) {
        const y0 = y * 2, x0 = x * 2;
        for (let f = 0; f < 16; f++) {
          const a = c2[(y0 * 8 + x0) * 16 + f];
          const b = c2[(y0 * 8 + x0 + 1) * 16 + f];
          const c = c2[((y0 + 1) * 8 + x0) * 16 + f];
          const d = c2[((y0 + 1) * 8 + x0 + 1) * 16 + f];
          p2[(y * 4 + x) * 16 + f] = Math.max(a, b, c, d);
        }
      }
    }

    const dense = (inp, w, b, outLen, relu) => {
      const out = new Float32Array(outLen);
      for (let j = 0; j < outLen; j++) {
        let sum = b[j];
        for (let i = 0; i < inp.length; i++) sum += inp[i] * w[i * outLen + j];
        out[j] = relu && sum < 0 ? 0 : sum;
      }
      return out;
    };

    const h1 = dense(p2, d1w, d1b, 120, true);
    const h2 = dense(h1, d2w, d2b, 84, true);
    const logits = dense(h2, d3w, d3b, 10, false);
    const maxL = Math.max(...logits);
    const exps = Array.from(logits, (v) => Math.exp(v - maxL));
    const sumE = exps.reduce((a, b) => a + b, 0);
    return exps.map((v) => v / sumE);
  }

  function verifyDrawnDigit(target, extracted) {
    if (!lenet.ready || !extracted.pixels28) {
      return { ok: true, hardCase: false, top1: target };
    }
    const probs = predictDigitLeNet5(extracted.pixels28);
    const ranked = probs
      .map((p, d) => ({ d, p }))
      .sort((a, b) => b.p - a.p);
    const top1 = ranked[0];

    // Single rule (same bar as the server's MIN_TARGET_PROB): accept iff P(target) >= 8%, else ask to rewrite.
    // Generous on purpose: unusual handwriting passes; a clean wrong digit gives the target ~0%.
    if (probs[target] >= 0.08) {
      return { ok: true, hardCase: top1.d !== target, top1: top1.d, probs };
    }
    return {
      ok: false,
      top1: top1.d,
      maxProb: top1.p,
      probs,
    };
  }

  // ---------- Drawing Pad & Offscreen 28x28 Normalization ----------
  function pickStrokeWidth() {
    const choices = [15, 18, 21];
    return choices[Math.floor(Math.random() * choices.length)];
  }

  function getEffectiveAutoDelay() {
    const base = Number(els.autoSubmitSelect.value);
    if (base <= 0) return 0;

    let factor = 1;
    if (state.activeGame === 'drop') {
      factor = Math.max(0.45, 1 - (state.drop.wave - 1) * 0.1);
    } else if (state.activeGame === 'bomb') {
      factor = Math.max(0.45, 1 - state.bomb.level * 0.08);
      if (state.bomb.running && state.bomb.timeLeft <= 5.0) {
        factor = Math.min(factor, 0.45);
      }
    } else {
      factor = Math.max(0.6, 1 - state.mystery.unlockedCount * 0.05);
    }

    // Same floor for every digit: 450ms leaves time to start the 2nd stroke of 4/5/7 (never slower than the chosen base)
    return Math.max(Math.min(base, 450), Math.round(base * factor));
  }

  function cancelAutoSubmit() {
    if (state.autoTimer) {
      clearTimeout(state.autoTimer);
      state.autoTimer = null;
    }
    if (state.autoAnimFrame) {
      cancelAnimationFrame(state.autoAnimFrame);
      state.autoAnimFrame = null;
    }
    els.autoProgressFill.style.width = '0%';
  }

  function clearPad() {
    cancelAutoSubmit();
    drawCtx.fillStyle = '#ffffff';
    drawCtx.fillRect(0, 0, 280, 280);
    state.hasInk = false;
    state.currentStrokeWidth = pickStrokeWidth();
    state.drop.lockId = null;
  }

  function getCanvasPos(e) {
    const rect = els.drawCanvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) * els.drawCanvas.width) / rect.width,
      y: ((e.clientY - rect.top) * els.drawCanvas.height) / rect.height,
    };
  }

  function startStroke(e) {
    if (getActiveTargetDigit() === null) return;
    e.preventDefault();
    cancelAutoSubmit();
    els.drawCanvas.setPointerCapture(e.pointerId);
    state.isDrawing = true;
    if (state.activeGame === 'drop' && !state.hasInk) {
      state.drop.lockId = null;
      const m = getLockedMeteor();
      state.drop.lockId = m ? m.id : null;
      if (m && m.digits.length > 1) setFeedback(`Boss: draw only ${m.digits[0]} — one digit at a time`, '');
    }
    if (state.activeGame === 'mystery' && state.mystery.running && !state.mystery.timerStarted) {
      state.mystery.timerStarted = true;
      state.mystery.lastTick = performance.now();
      state.mystery.tileShownAt = state.mystery.lastTick;
    }
    const pt = getCanvasPos(e);
    state.lastPt = pt;

    drawCtx.fillStyle = '#000000';
    drawCtx.beginPath();
    drawCtx.arc(pt.x, pt.y, state.currentStrokeWidth / 2, 0, Math.PI * 2);
    drawCtx.fill();
    state.hasInk = true;
  }

  function moveStroke(e) {
    if (!state.isDrawing) return;
    e.preventDefault();
    const pt = getCanvasPos(e);
    drawCtx.strokeStyle = '#000000';
    drawCtx.lineWidth = state.currentStrokeWidth;
    drawCtx.lineCap = 'round';
    drawCtx.lineJoin = 'round';
    drawCtx.beginPath();
    drawCtx.moveTo(state.lastPt.x, state.lastPt.y);
    drawCtx.lineTo(pt.x, pt.y);
    drawCtx.stroke();
    state.lastPt = pt;
    state.hasInk = true;
  }

  function endStroke() {
    if (!state.isDrawing) return;
    state.isDrawing = false;
    state.lastPt = null;

    const delay = getEffectiveAutoDelay();
    if (delay > 0 && state.hasInk && getActiveTargetDigit() !== null) {
      const started = performance.now();
      const tick = (now) => {
        const pct = Math.min(100, ((now - started) / delay) * 100);
        els.autoProgressFill.style.width = `${pct}%`;
        if (pct < 100) state.autoAnimFrame = requestAnimationFrame(tick);
      };
      state.autoAnimFrame = requestAnimationFrame(tick);

      state.autoTimer = setTimeout(() => {
        cancelAutoSubmit();
        submitActiveDrawing();
      }, delay);
    }
  }

  function extractDigitImages() {
    const w = 280;
    const h = 280;
    const imgData = drawCtx.getImageData(0, 0, w, h).data;

    let minX = w, minY = h, maxX = -1, maxY = -1;
    let inkPixels = 0;

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = (y * w + x) * 4;
        const gray = (imgData[idx] + imgData[idx + 1] + imgData[idx + 2]) / 3;
        if (255 - gray > 25) {
          inkPixels++;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }

    const boxW = maxX - minX + 1;
    const boxH = maxY - minY + 1;
    if (maxX < 0 || inkPixels < 55 || boxH < 36) {
      return { valid: false, reason: 'Draw a full-sized digit!' };
    }

    const invCanvas = document.createElement('canvas');
    invCanvas.width = w;
    invCanvas.height = h;
    const invCtx = invCanvas.getContext('2d');
    const invData = invCtx.createImageData(w, h);
    for (let i = 0; i < imgData.length; i += 4) {
      const gray = Math.round((imgData[i] + imgData[i + 1] + imgData[i + 2]) / 3);
      const val = 255 - gray;
      invData.data[i] = val;
      invData.data[i + 1] = val;
      invData.data[i + 2] = val;
      invData.data[i + 3] = 255;
    }
    invCtx.putImageData(invData, 0, 0);

    const scale = 20 / Math.max(boxW, boxH);
    const drawW = Math.max(1, boxW * scale);
    const drawH = Math.max(1, boxH * scale);
    const offsetX = (28 - drawW) / 2;
    const offsetY = (28 - drawH) / 2;

    normCtx.fillStyle = '#000000';
    normCtx.fillRect(0, 0, 28, 28);
    normCtx.imageSmoothingEnabled = true;
    normCtx.imageSmoothingQuality = 'high';
    normCtx.drawImage(invCanvas, minX, minY, boxW, boxH, offsetX, offsetY, drawW, drawH);

    const pData = normCtx.getImageData(0, 0, 28, 28);
    let mass = 0, sumX = 0, sumY = 0;
    for (let y = 0; y < 28; y++) {
      for (let x = 0; x < 28; x++) {
        const v = pData.data[(y * 28 + x) * 4];
        if (v > 10) {
          mass += v;
          sumX += x * v;
          sumY += y * v;
        }
      }
    }
    if (mass > 0) {
      const sx = Math.max(-4, Math.min(4, Math.round(13.5 - sumX / mass)));
      const sy = Math.max(-4, Math.min(4, Math.round(13.5 - sumY / mass)));
      if (sx !== 0 || sy !== 0) {
        const tmp = document.createElement('canvas');
        tmp.width = 28;
        tmp.height = 28;
        tmp.getContext('2d').drawImage(normCanvas, 0, 0);
        normCtx.fillStyle = '#000000';
        normCtx.fillRect(0, 0, 28, 28);
        normCtx.drawImage(tmp, sx, sy);
      }
    }

    const finalData = normCtx.getImageData(0, 0, 28, 28).data;
    const pixels28 = new Float32Array(784);
    let totalIntensity = 0;
    let activePixels = 0;
    for (let i = 0; i < 784; i++) {
      const v = finalData[i * 4];
      pixels28[i] = v / 255.0;
      totalIntensity += v;
      if (v > 25) activePixels++;
    }
    const meanIntensity = Number((totalIntensity / 784).toFixed(2));
    const activePct = Number(((activePixels / 784) * 100).toFixed(2));

    return {
      valid: true,
      pixels28,
      mean_intensity: meanIntensity,
      active_pct: activePct,
      mnist28: normCanvas.toDataURL('image/png'),
      raw280: els.drawCanvas.toDataURL('image/png'),
    };
  }

  function sendSampleToVault(label, game, detail, extracted, check, rejected = false) {
    enqueueCollect({
      label,
      game,
      detail,
      player_id: state.playerId,
      nickname: state.nickname,
      device: detectDevice(),
      stroke_width: state.currentStrokeWidth,
      mean_intensity: extracted.mean_intensity,
      active_pct: extracted.active_pct,
      mnist28: extracted.mnist28,
      raw280: extracted.raw280,
      ai_probs: check && check.probs ? Array.from(check.probs, (v) => Number(v.toFixed(4))) : null,
      status: rejected ? 'rejected' : 'accepted',
    });
  }

  function submitActiveDrawing() {
    if (state.activeGame === 'drop' && state.drop.lockId != null
        && !state.drop.meteors.some((m) => m.id === state.drop.lockId)) {
      setFeedback('Too late — that meteor is gone. Draw the new target!', 'warn');
      clearPad();
      syncTargetUI();
      return;
    }
    const target = getActiveTargetDigit();
    if (target === null) return;

    const extracted = extractDigitImages();
    if (!extracted.valid) {
      setFeedback(extracted.reason || 'Draw bigger!', 'warn');
      clearPad();
      return;
    }

    const check = verifyDrawnDigit(target, extracted);
    const run = state[state.activeGame];
    if (!check.ok) {
      sfx.hit();
      run.misses = (run.misses || 0) + 1;
      // Keep the attempt for hand review (excluded from the dataset unless kept in /admin).
      sendSampleToVault(target, RUNS[state.activeGame].game, `rejected|ai_${check.top1}`, extracted, check, true);
      if (state.activeGame === 'drop') {
        state.drop.combo = 1;
        state.drop.streak = 0;
        state.drop.waveClean = false;
        updateDropHud();
      } else if (state.activeGame === 'mystery') {
        state.mystery.streakMult = 1;
        state.mystery.profClean = false;
      } else {
        state.bomb.chainMult = 1;
        state.bomb.moduleClean = false;
        els.bombMult.textContent = 'x1';
      }
      const msg =
        check.maxProb >= 0.35
          ? `Misfire! Looked like ${check.top1} — draw ${target}!`
          : `Not clear enough — draw ${target}!`;
      setFeedback(msg, 'err');
      clearPad();
      return;
    }

    run.good = (run.good || 0) + 1;
    if (state.activeGame === 'drop') handleDropSuccess(extracted, check);
    else if (state.activeGame === 'mystery') handleMysterySuccess(extracted, check);
    else if (state.activeGame === 'bomb') handleBombSuccess(extracted, check);

    clearPad();
    syncTargetUI();
  }

  // ---------- GAME 1: DIGIT DROP (WAVES, SPECIAL METEORS & OVERDRIVE) ----------
  // The target is locked when the player starts drawing (state.drop.lockId), so a meteor that
  // overtakes it or a meteor hitting the shield can't change what the drawing is judged against.
  function getLockedMeteor() {
    if (state.drop.meteors.length === 0) return null;
    if (state.drop.lockId != null) {
      const held = state.drop.meteors.find((m) => m.id === state.drop.lockId);
      if (held) return held;
    }
    let best = state.drop.meteors[0];
    for (const m of state.drop.meteors) {
      if (m.y > best.y) best = m;
    }
    return best;
  }

  function spawnMeteor() {
    const w = state.drop.wave;
    const baseSpeed = 24 + (w - 1) * 4.5;
    const d1 = pickNextDigit();

    let kind = 'normal';
    const roll = Math.random();
    if (state.drop.lives < 3 && roll < 0.14) {
      kind = 'heal';
    } else if (w >= 2 && roll < 0.28) {
      kind = 'boss';
    } else if (roll > 0.78) {
      kind = 'gold';
    }

    const digits = kind === 'boss' ? [d1, pickNextDigit()] : [d1];
    const vy =
      kind === 'gold'
        ? (baseSpeed + 18)
        : kind === 'boss'
          ? Math.max(20, baseSpeed - 6)
          : baseSpeed + Math.random() * 10;

    const meteorVariants = ['meteor1', 'meteor2', 'meteor3'];
    const spriteKey =
      kind === 'gold'
        ? 'ufoGold'
        : kind === 'heal'
          ? 'healPod'
          : kind === 'boss'
            ? 'boss'
            : meteorVariants[Math.floor(Math.random() * meteorVariants.length)];

    state.drop.meteors.push({
      id: state.drop.nextId++,
      kind,
      spriteKey,
      digits,
      x: 56 + Math.random() * (els.dropCanvas.width - 112),
      y: -28,
      vy,
      rot: Math.random() * Math.PI * 2,
      rotSpeed: kind === 'normal' ? (Math.random() - 0.5) * 2.2 : 0,
      radius: kind === 'boss' ? 30 : 24,
    });
  }

  let dropLabelScale = 1; // bigger meteor labels on phones so they stay readable at the wider FOV
  function syncDropCanvasSize() {
    const bezel = els.dropCanvas.parentElement;
    let changed = false;
    if (window.innerWidth <= 860 && bezel && bezel.clientWidth > 100 && bezel.clientHeight > 100) {
      const cssW = Math.min(480, Math.max(240, Math.round(bezel.clientWidth)));
      const cssH = Math.min(460, Math.max(220, Math.round(bezel.clientHeight)));
      // 1.8x logical coordinate space gives phones a much wider/taller FOV inside the same screen box
      const targetW = Math.round(cssW * 1.8);
      const targetH = Math.round(cssH * 1.8);
      dropLabelScale = 1.25;
      if (els.dropCanvas.width !== targetW || els.dropCanvas.height !== targetH) {
        els.dropCanvas.width = targetW;
        els.dropCanvas.height = targetH;
        changed = true;
      }
    } else if ((dropLabelScale = 1) && (els.dropCanvas.width !== 720 || els.dropCanvas.height !== 492)) {
      els.dropCanvas.width = 720;
      els.dropCanvas.height = 492;
      changed = true;
    }
    if (changed) {
      for (const st of stars) {
        st.x = Math.random() * els.dropCanvas.width;
        st.y = Math.random() * els.dropCanvas.height;
      }
    }
  }

  function startDropGame() {
    bankRun('drop');
    state.drop.scoreSent = false;
    state.drop.good = 0;
    state.drop.misses = 0;
    state.drop.waveClean = true;
    stopDropLoop();
    syncDropCanvasSize();
    state.drop.running = true;
    state.drop.score = 0;
    state.drop.hits = 0;
    state.drop.wave = 1;
    state.drop.combo = 1;
    state.drop.streak = 0;
    state.drop.lives = 3;
    state.drop.meteors = [];
    state.drop.lasers = [];
    state.drop.particles = [];
    state.drop.explosions = [];
    state.drop.floatingTexts = [];
    state.drop.bannerText = 'WAVE 1';
    state.drop.bannerTimer = 1.4;
    state.drop.shake = 0;
    state.drop.shipTilt = 0;
    state.drop.muzzleFlash = 0;
    state.drop.nextSpawnIn = 0.25;
    els.dropOverlay.classList.add('hidden');
    els.dropStartBtn.textContent = 'Restart';

    spawnMeteor();
    updateDropHud();
    syncTargetUI();
    clearPad();
    setFeedback('Wave 1 — Zap the cyan meteor!', 'ok');

    state.drop.lastTime = performance.now();
    state.drop.rafId = requestAnimationFrame(dropLoop);
  }

  function stopDropLoop() {
    state.drop.running = false;
    if (state.drop.rafId) {
      cancelAnimationFrame(state.drop.rafId);
      state.drop.rafId = null;
    }
  }

  function updateDropHud() {
    const overdrive = state.drop.streak >= 10;
    els.dropScore.textContent = String(state.drop.score);
    els.dropWave.textContent = String(state.drop.wave);
    els.dropCombo.textContent = overdrive ? `x${state.drop.combo} 2X!` : `x${state.drop.combo}`;
    els.dropComboPill.classList.toggle('overdrive', overdrive);
    els.dropLives.innerHTML =
      '&hearts;'.repeat(Math.max(0, state.drop.lives)) +
      '<span style="opacity:0.25">' +
      '&hearts;'.repeat(Math.max(0, 3 - state.drop.lives)) +
      '</span>';
  }

  function addDropFloating(x, y, text, color) {
    state.drop.floatingTexts.push({ x, y, text, color, life: 0.75 });
  }

  function handleDropSuccess(extracted, check) {
    const target = getLockedMeteor();
    if (!target) return;

    const hitDigit = target.digits.shift();
    const overdrive = state.drop.streak >= 10;
    const ovMult = overdrive ? 2 : 1;

    const shipX = els.dropCanvas.width / 2;
    const shipY = els.dropCanvas.height - 30;
    state.drop.shipTilt = Math.max(-0.45, Math.min(0.45, ((target.x - shipX) / 260) * 0.45));
    state.drop.muzzleFlash = 0.14;

    state.drop.lasers.push({
      x1: shipX,
      y1: shipY - 14,
      x2: target.x,
      y2: target.y,
      life: 0.16,
      color: overdrive ? '#f472b6' : target.kind === 'gold' ? '#facc15' : '#38bdf8',
    });

    const detail = check && check.hardCase
      ? `w${state.drop.wave}_${target.kind}|ai_${check.top1}`
      : `w${state.drop.wave}_${target.kind}`;
    sendSampleToVault(hitDigit, 'digit_drop', detail, extracted, check);

    if (target.digits.length > 0) {
      target.y = Math.max(10, target.y - 18);
      state.drop.explosions.push({ x: target.x, y: target.y + 8, frame: 0, timer: 0, size: 40 });
      sfx.slot();
      addDropFloating(target.x, target.y - 28, 'ARMOR HIT!', '#f0abfc');
      setFeedback(`Boss hit! Now draw ${target.digits[0]}!`, 'ok');
      return;
    }

    state.drop.explosions.push({
      x: target.x,
      y: target.y,
      frame: 0,
      timer: 0,
      size: target.kind === 'boss' ? 84 : 62,
    });

    // Meteor destroyed
    for (let i = 0; i < 16; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 45 + Math.random() * 120;
      state.drop.particles.push({
        x: target.x,
        y: target.y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        life: 0.45,
        color: target.kind === 'gold' ? '#facc15' : target.kind === 'heal' ? '#4ade80' : '#38bdf8',
      });
    }

    state.drop.meteors = state.drop.meteors.filter((m) => m.id !== target.id);
    state.drop.hits++;
    state.drop.streak++;

    // Deeper waves are worth more; killing a meteor high up (fast reaction) is worth up to 2x.
    const waveMult = 1 + 0.25 * (state.drop.wave - 1);
    const shieldLine = els.dropCanvas.height - 38;
    const height = Math.max(0, Math.min(1, 1 - target.y / shieldLine));
    const quickMult = 1 + height;
    const scoreOf = (base) => Math.round(base * waveMult * quickMult) * state.drop.combo * ovMult;
    let pts = scoreOf(10);
    if (height >= 0.6 && target.kind === 'normal') {
      addDropFloating(target.x, target.y - 26, 'QUICK DRAW!', '#a5f3fc');
    }
    if (target.kind === 'gold') {
      pts = scoreOf(30);
      state.drop.combo = Math.min(8, state.drop.combo + 2);
      sfx.overdrive();
      addDropFloating(target.x, target.y, `GOLD +${pts}!`, '#facc15');
    } else if (target.kind === 'boss') {
      pts = scoreOf(60);
      state.drop.combo = Math.min(8, state.drop.combo + 1);
      sfx.fanfare();
      addDropFloating(target.x, target.y, `BOSS +${pts}!`, '#e879f9');
    } else if (target.kind === 'heal') {
      state.drop.lives = Math.min(3, state.drop.lives + 1);
      pts = 0;
      state.drop.combo = Math.min(8, state.drop.combo + 1);
      sfx.heal();
      addDropFloating(target.x, target.y, `+1 SHIELD!`, '#4ade80');
    } else {
      state.drop.combo = Math.min(8, state.drop.combo + 1);
      sfx.laser();
      addDropFloating(target.x, target.y, `+${pts}`, '#38bdf8');
    }

    state.drop.score += pts;

    if (state.drop.streak === 10) {
      state.drop.bannerText = 'OVERDRIVE 2X!';
      state.drop.bannerTimer = 1.5;
      sfx.fanfare();
    }

    // Wave escalation every 8 kills
    const nextWave = 1 + Math.floor(state.drop.hits / 8);
    if (nextWave > state.drop.wave) {
      let perfect = 0;
      if (state.drop.waveClean) {
        perfect = 100 * state.drop.wave;
        state.drop.score += perfect;
      }
      state.drop.waveClean = true;
      state.drop.wave = nextWave;
      state.drop.bannerText = perfect ? `PERFECT WAVE +${perfect}!` : `WAVE ${nextWave}!`;
      state.drop.bannerTimer = 1.5;
      sfx.fanfare();
    }

    if (state.drop.meteors.length === 0) {
      spawnMeteor();
      state.drop.nextSpawnIn = Math.max(0.75, 1.85 - (state.drop.wave - 1) * 0.14);
    }
    updateDropHud();
    setFeedback(`+${pts}${overdrive ? ' (2X OVERDRIVE!)' : ''}`, 'ok');
  }

  async function finishDropRun() {
    stopDropLoop();
    const finalScore = state.drop.score;
    const wave = state.drop.wave;
    els.dropOverlayTitle.textContent = 'Shields Down!';
    els.dropOverlayDesc.textContent = `Score: ${finalScore} · Reached Wave ${wave}`;
    els.dropOverlayBtn.textContent = 'Play Again';
    els.dropOverlay.classList.remove('hidden');
    syncTargetUI();
    renderDropFrame();

    state.drop.scoreSent = true;
    const lb = await submitRunScore('digit_drop', finalScore, RUNS.drop.metric());
    if (lb && lb.my_rank) {
      els.dropOverlayDesc.textContent = `Score: ${finalScore} (Wave ${wave}) · Rank #${lb.my_rank}!`;
    }
    setFeedback(`Game Over — ${finalScore} pts`, 'err');
  }

  function dropLoop(now) {
    if (!state.drop.running) return;
    const dt = Math.min(0.05, (now - state.drop.lastTime) / 1000);
    state.drop.lastTime = now;

    const maxSimul = Math.min(6, 3 + Math.floor(state.drop.wave / 2));
    const spawnInterval = Math.max(0.75, 1.85 - (state.drop.wave - 1) * 0.14);
    state.drop.nextSpawnIn -= dt;
    if (state.drop.nextSpawnIn <= 0 && state.drop.meteors.length < maxSimul) {
      spawnMeteor();
      state.drop.nextSpawnIn = spawnInterval;
    }

    const shieldY = els.dropCanvas.height - 38;
    let shieldHit = false;
    for (let i = state.drop.meteors.length - 1; i >= 0; i--) {
      const m = state.drop.meteors[i];
      m.y += m.vy * dt;
      m.rot += m.rotSpeed * dt;
      if (m.y + m.radius >= shieldY) {
        state.drop.meteors.splice(i, 1);
        state.drop.lives--;
        state.drop.waveClean = false;
        state.drop.combo = 1;
        state.drop.streak = 0;
        state.drop.shake = 0.25;
        state.drop.explosions.push({ x: m.x, y: shieldY - 10, frame: 0, timer: 0, size: 60 });
        shieldHit = true;
        sfx.hit();
      }
    }

    if (shieldHit) {
      updateDropHud();
      if (state.drop.lives <= 0) {
        finishDropRun();
        return;
      }
      if (state.drop.meteors.length === 0) spawnMeteor();
      syncTargetUI();
    } else if (state.drop.meteors.length > 0) {
      const locked = getLockedMeteor();
      if (locked && els.targetDigitDisplay.textContent !== String(locked.digits[0])) syncTargetUI();
    }

    state.drop.bgOffset = (state.drop.bgOffset + 22 * dt) % 256;
    for (const st of stars) {
      st.y += st.sp * dt;
      if (st.y > els.dropCanvas.height) {
        st.y = -4;
        st.x = Math.random() * els.dropCanvas.width;
      }
    }

    for (let i = state.drop.explosions.length - 1; i >= 0; i--) {
      const ex = state.drop.explosions[i];
      ex.timer += dt;
      if (ex.timer >= 0.042) {
        ex.timer = 0;
        ex.frame++;
        if (ex.frame >= expFrames.length) state.drop.explosions.splice(i, 1);
      }
    }

    if (state.drop.muzzleFlash > 0) state.drop.muzzleFlash = Math.max(0, state.drop.muzzleFlash - dt);
    state.drop.shipTilt *= Math.pow(0.05, dt);

    for (let i = state.drop.lasers.length - 1; i >= 0; i--) {
      state.drop.lasers[i].life -= dt;
      if (state.drop.lasers[i].life <= 0) state.drop.lasers.splice(i, 1);
    }
    for (let i = state.drop.particles.length - 1; i >= 0; i--) {
      const p = state.drop.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      if (p.life <= 0) state.drop.particles.splice(i, 1);
    }
    for (let i = state.drop.floatingTexts.length - 1; i >= 0; i--) {
      const ft = state.drop.floatingTexts[i];
      ft.y -= 32 * dt;
      ft.life -= dt;
      if (ft.life <= 0) state.drop.floatingTexts.splice(i, 1);
    }
    if (state.drop.bannerTimer > 0) state.drop.bannerTimer = Math.max(0, state.drop.bannerTimer - dt);
    if (state.drop.shake > 0) state.drop.shake = Math.max(0, state.drop.shake - dt);

    renderDropFrame();
    state.drop.rafId = requestAnimationFrame(dropLoop);
  }

  function renderDropFrame() {
    const ctx = dropCtx;
    const W = els.dropCanvas.width;
    const H = els.dropCanvas.height;
    const overdrive = state.drop.streak >= 10;

    ctx.save();
    if (state.drop.shake > 0) {
      ctx.translate((Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8);
    }

    // Tiled Deep-Space Nebula Background
    ctx.fillStyle = '#090612';
    ctx.fillRect(0, 0, W, H);
    if (sprites.bg && sprites.bg.complete && sprites.bg.naturalWidth > 0) {
      const tw = 256;
      const th = 256;
      const startY = Math.floor(state.drop.bgOffset) - th;
      for (let y = startY; y < H; y += th) {
        for (let x = 0; x < W; x += tw) {
          ctx.drawImage(sprites.bg, x, y, tw, th);
        }
      }
      if (overdrive) {
        ctx.fillStyle = 'rgba(168, 85, 247, 0.14)';
        ctx.fillRect(0, 0, W, H);
      }
    }

    // Parallax stars
    for (const st of stars) {
      ctx.fillStyle = `rgba(255, 255, 255, ${st.a})`;
      ctx.fillRect(st.x, st.y, st.r * 1.4, st.r * 1.4);
    }

    // Shield Barrier
    const shieldY = H - 40;
    ctx.strokeStyle = state.drop.shake > 0 ? '#ef4444' : overdrive ? 'rgba(232, 121, 249, 0.7)' : 'rgba(56, 189, 248, 0.45)';
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 6]);
    ctx.beginPath(); ctx.moveTo(0, shieldY); ctx.lineTo(W, shieldY); ctx.stroke();
    ctx.setLineDash([]);

    // Laser Bolts (real sprite stretched along vector + glow streak)
    for (const l of state.drop.lasers) {
      const alpha = Math.max(0, l.life / 0.16);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = l.color;
      ctx.lineWidth = 5;
      ctx.shadowColor = l.color;
      ctx.shadowBlur = 12;
      ctx.beginPath(); ctx.moveTo(l.x1, l.y1); ctx.lineTo(l.x2, l.y2); ctx.stroke();

      const dx = l.x2 - l.x1;
      const dy = l.y2 - l.y1;
      const len = Math.hypot(dx, dy);
      const ang = Math.atan2(dy, dx) + Math.PI / 2;
      const boltImg = overdrive ? sprites.laserOver : sprites.laserBlue;
      if (boltImg && boltImg.complete && boltImg.naturalWidth > 0) {
        ctx.translate(l.x1 + dx * 0.5, l.y1 + dy * 0.5);
        ctx.rotate(ang);
        ctx.drawImage(boltImg, -6, -len * 0.42, 12, len * 0.84);
      }
      ctx.restore();
    }

    // Player Starfighter + Animated Thruster + Shield Aura
    const shipX = W / 2;
    const shipY = H - 24;
    ctx.save();
    ctx.translate(shipX, shipY);
    ctx.rotate(state.drop.shipTilt);
    const thrImg = Math.floor(performance.now() / 80) % 2 === 0 ? sprites.thruster1 : sprites.thruster2;
    if (thrImg && thrImg.complete && thrImg.naturalWidth > 0) {
      ctx.drawImage(thrImg, -8, 12, 16, 20);
    }
    const shipImg = overdrive ? sprites.shipOver : sprites.shipBlue;
    if (shipImg && shipImg.complete && shipImg.naturalWidth > 0) {
      ctx.drawImage(shipImg, -23, -20, 46, 38);
    }
    if (state.drop.muzzleFlash > 0) {
      ctx.fillStyle = overdrive ? 'rgba(244, 114, 182, 0.85)' : 'rgba(125, 211, 252, 0.85)';
      ctx.beginPath();
      ctx.arc(0, -22, 9 * (state.drop.muzzleFlash / 0.14), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Meteors, UFOs, Bosses & Target Brackets
    const locked = getLockedMeteor();
    for (const m of state.drop.meteors) {
      const isLocked = locked && locked.id === m.id;
      const sp = sprites[m.spriteKey];
      const sz = m.kind === 'boss' ? 58 : m.kind === 'heal' ? 38 : 48;

      ctx.save();
      ctx.translate(m.x, m.y);
      ctx.rotate(m.rot);
      if (sp && sp.complete && sp.naturalWidth > 0) {
        ctx.drawImage(sp, -sz / 2, -sz / 2, sz, sz);
      } else {
        ctx.fillStyle = '#334155';
        ctx.beginPath(); ctx.arc(0, 0, m.radius, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();

      // Target Reticle Corners around locked threat
      if (isLocked) {
        const b = m.radius + 7;
        const cl = 8;
        ctx.strokeStyle = m.kind === 'gold' ? '#facc15' : m.kind === 'heal' ? '#4ade80' : '#fbbf24';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(m.x - b, m.y - b + cl); ctx.lineTo(m.x - b, m.y - b); ctx.lineTo(m.x - b + cl, m.y - b);
        ctx.moveTo(m.x + b - cl, m.y - b); ctx.lineTo(m.x + b, m.y - b); ctx.lineTo(m.x + b, m.y - b + cl);
        ctx.moveTo(m.x - b, m.y + b - cl); ctx.lineTo(m.x - b, m.y + b); ctx.lineTo(m.x - b + cl, m.y + b);
        ctx.moveTo(m.x + b - cl, m.y + b); ctx.lineTo(m.x + b, m.y + b); ctx.lineTo(m.x + b, m.y + b - cl);
        ctx.stroke();
      }

      // High-Contrast Digit Pill Badge
      const labelTxt = m.kind === 'heal' ? `+♥ ${m.digits[0]}` : String(m.digits[0]);
      const pillW = m.digits.length > 1 || m.kind === 'heal' ? 52 * dropLabelScale : 32 * dropLabelScale;
      ctx.fillStyle = isLocked ? '#f59e0b' : 'rgba(10, 11, 16, 0.88)';
      ctx.strokeStyle = isLocked ? '#fef3c7' : '#64748b';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      const pillH = 30 * dropLabelScale;
      ctx.roundRect(m.x - pillW / 2, m.y - pillH / 2, pillW, pillH, 7);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = isLocked ? '#1c1002' : '#f8fafc';
      ctx.font = `900 ${Math.round(20 * dropLabelScale)}px ui-monospace, SFMono-Regular, Menlo, monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      if (m.digits.length > 1 && m.kind !== 'heal') {
        // Boss: draw the big digit now; the small dimmed one comes next (never "4.7" in one go).
        ctx.fillText(labelTxt, m.x - 9 * dropLabelScale, m.y + 1);
        ctx.globalAlpha = 0.5;
        ctx.font = `700 ${Math.round(12 * dropLabelScale)}px ui-monospace, SFMono-Regular, Menlo, monospace`;
        ctx.fillText(`›${m.digits[1]}`, m.x + 13 * dropLabelScale, m.y + 2);
        ctx.globalAlpha = 1;
      } else {
        ctx.fillText(labelTxt, m.x, m.y + 1);
      }
    }

    // Animated Explosion Sprite Frames
    for (const ex of state.drop.explosions) {
      const f = expFrames[ex.frame];
      if (f && f.complete && f.naturalWidth > 0) {
        ctx.drawImage(f, ex.x - ex.size / 2, ex.y - ex.size / 2, ex.size, ex.size);
      }
    }

    for (const p of state.drop.particles) {
      ctx.globalAlpha = Math.max(0, p.life / 0.45);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - 2.5, p.y - 2.5, 5, 5);
    }
    ctx.globalAlpha = 1;

    for (const ft of state.drop.floatingTexts) {
      ctx.globalAlpha = Math.max(0, ft.life / 0.75);
      ctx.fillStyle = ft.color;
      ctx.font = 'bold 14px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(ft.text, ft.x, ft.y);
    }
    ctx.globalAlpha = 1;

    if (state.drop.bannerTimer > 0 && state.drop.bannerText) {
      ctx.fillStyle = 'rgba(12, 13, 18, 0.86)';
      ctx.fillRect(W / 2 - 110, 14, 220, 34);
      ctx.strokeStyle = overdrive ? '#e879f9' : '#f59e0b';
      ctx.lineWidth = 2;
      ctx.strokeRect(W / 2 - 110, 14, 220, 34);
      ctx.fillStyle = '#fef3c7';
      ctx.font = '900 16px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(state.drop.bannerText, W / 2, 31);
    }
    ctx.restore();
  }

  // ---------- GAME 2: MYSTERY ENSIA (51 PROFS + RISK/REWARD RANKED RUSH) ----------
  async function loadFacultyManifest() {
    try {
      const resp = await fetch('assets/faculty/manifest.json');
      if (!resp.ok) throw new Error('manifest error');
      state.mystery.faculty = await resp.json();
      state.mystery.bag = shuffle([...state.mystery.faculty]);
      startMysteryRun();
    } catch (_) {
      els.guessHint.textContent = 'Could not load ENSIA portraits.';
    }
  }

  function nextFacultyFromBag() {
    if (state.mystery.faculty.length === 0) return null;
    if (state.mystery.bag.length === 0) state.mystery.bag = shuffle([...state.mystery.faculty]);
    return state.mystery.bag.pop();
  }

  function getEarlyGuessBonus(revealedCount) {
    if (revealedCount <= 3) return 250;
    if (revealedCount <= 7) return 150;
    if (revealedCount <= 12) return 90;
    return 45;
  }

  function stopMysteryLoop() {
    if (state.mystery.rafId) {
      cancelAnimationFrame(state.mystery.rafId);
      state.mystery.rafId = null;
    }
    if (state.mystery.nextTimeout) {
      clearTimeout(state.mystery.nextTimeout);
      state.mystery.nextTimeout = null;
    }
  }

  function startMysteryRun() {
    bankRun('mystery');
    state.mystery.scoreSent = false;
    state.mystery.good = 0;
    state.mystery.misses = 0;
    stopMysteryLoop();
    state.mystery.running = true;
    state.mystery.score = 0;
    state.mystery.unlockedCount = 0;
    state.mystery.lives = 3;
    state.mystery.streakMult = 1;
    els.mysteryGameOver.classList.add('hidden');
    startNextMysteryProf();
  }

  function startNextMysteryProf() {
    if (state.mystery.faculty.length === 0) return;
    stopMysteryLoop();
    const fac = nextFacultyFromBag();
    state.mystery.currentFaculty = fac;
    state.mystery.guessed = false;

    const roundNum = state.mystery.unlockedCount + 1;
    const totalTiles = roundNum >= 3 ? 30 : 20;
    const cols = totalTiles === 20 ? 4 : 5;
    const rows = totalTiles === 20 ? 5 : 6;
    const reps = totalTiles / 10;

    const digits = [];
    for (let r = 0; r < reps; r++) {
      for (let d = 0; d <= 9; d++) digits.push(d);
    }
    shuffle(digits);

    state.mystery.tiles = digits.map((digit) => ({ digit, revealed: false }));
    state.mystery.revealOrder = shuffle(Array.from({ length: totalTiles }, (_, i) => i));
    state.mystery.revealCursor = 0;
    state.mystery.activeIdx = state.mystery.revealOrder[0];
    state.mystery.totalTime = Math.max(24, 42 - state.mystery.unlockedCount * 2);
    state.mystery.timeLeft = state.mystery.totalTime;
    state.mystery.timerStarted = false;
    state.mystery.lastRevealAt = 0;
    state.mystery.tileShownAt = 0;
    state.mystery.profClean = true;
    state.mystery.wrongGuesses = 0;

    els.facultyImg.onerror = () => {
      // Skip if an image ever fails to decode
      if (state.mystery.running) startNextMysteryProf();
    };
    els.facultyImg.src = fac.file;
    els.mysteryBanner.classList.add('hidden');
    els.mysteryGrid.style.gridTemplateColumns = `repeat(${cols}, 1fr)`;
    els.mysteryGrid.style.gridTemplateRows = `repeat(${rows}, 1fr)`;

    renderMysteryGrid();
    renderFacultyGuessOptions(fac);
    updateMysteryHud();
    if (state.activeGame === 'mystery') {
      syncTargetUI();
      clearPad();
      setFeedback(`Round ${roundNum} — Draw or guess early!`);
    }
    state.mystery.lastTick = performance.now();
    state.mystery.rafId = requestAnimationFrame(mysteryLoop);
  }

  function mysteryLoop(now) {
    if (!state.mystery.running) return;
    const dt = Math.min(0.1, (now - state.mystery.lastTick) / 1000);
    state.mystery.lastTick = now;

    if (state.mystery.timerStarted && !state.mystery.guessed && state.mystery.activeIdx !== -1) {
      state.mystery.timeLeft = Math.max(0, state.mystery.timeLeft - dt);
      updateMysteryHud();
      if (state.mystery.timeLeft <= 0) {
        state.mystery.lives--;
        sfx.hit();
        if (state.mystery.lives <= 0) {
          finishMysteryRun();
          return;
        }
        els.mysteryBanner.textContent = `Time up! Was ${state.mystery.currentFaculty.name}`;
        els.mysteryBanner.classList.remove('hidden');
        state.mystery.activeIdx = -1;
        syncTargetUI();
        state.mystery.nextTimeout = setTimeout(() => {
          if (state.mystery.running) startNextMysteryProf();
        }, 1600);
        return;
      }
    }
    state.mystery.rafId = requestAnimationFrame(mysteryLoop);
  }

  async function finishMysteryRun() {
    state.mystery.running = false;
    stopMysteryLoop();
    const finalScore = state.mystery.score;
    const profs = state.mystery.unlockedCount;
    els.mysteryOverTitle.textContent = 'Challenge Over!';
    els.mysteryOverDesc.textContent = `Score: ${finalScore} · ${profs} Prof(s) Revealed`;
    els.mysteryGameOver.classList.remove('hidden');
    updateMysteryHud();
    syncTargetUI();

    state.mystery.scoreSent = true;
    const lb = await submitRunScore('mystery_ensia', finalScore, RUNS.mystery.metric());
    if (lb && lb.my_rank) {
      els.mysteryOverDesc.textContent = `Score: ${finalScore} (${profs} profs) · Rank #${lb.my_rank}!`;
    }
    setFeedback(`Mystery Run ended — ${finalScore} pts`, 'err');
  }

  function renderMysteryGrid() {
    els.mysteryGrid.innerHTML = '';
    state.mystery.tiles.forEach((tile, idx) => {
      const div = document.createElement('div');
      div.className = 'm-tile';
      if (tile.revealed) div.classList.add('revealed');
      else if (idx === state.mystery.activeIdx) div.classList.add('active');
      div.textContent = String(tile.digit);
      els.mysteryGrid.appendChild(div);
    });
  }

  function renderFacultyGuessOptions(correctFac) {
    const others = shuffle(state.mystery.faculty.filter((f) => f.name !== correctFac.name)).slice(0, 3);
    const options = shuffle([correctFac, ...others]);

    els.facultyGuessOptions.innerHTML = '';
    els.guessHint.textContent = 'Guess after 1 tile. Fewer tiles + more time = bigger bonus! (-40 & half bonus if wrong)';

    for (const opt of options) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'guess-btn';
      btn.textContent = opt.name;
      btn.addEventListener('click', () => {
        if (!state.mystery.running || state.mystery.guessed) return;
        // No blind guessing: at least one digit must be drawn first (keeps the data flowing).
        const shown = state.mystery.tiles.filter((t) => t.revealed).length;
        if (shown < 1) {
          els.guessHint.textContent = 'Reveal a tile before guessing!';
          return;
        }
        state.mystery.timerStarted = true;
        if (opt.name === correctFac.name) {
          btn.classList.add('correct');
          state.mystery.guessed = true;
          const revealed = state.mystery.tiles.filter((t) => t.revealed).length;
          const guessRoundMult = 1 + 0.2 * state.mystery.unlockedCount;
          const bonus = Math.round(getEarlyGuessBonus(revealed) * guessRoundMult)
            + Math.round(Math.max(0, state.mystery.timeLeft) * 3 * guessRoundMult);
          const finalBonus = Math.round(bonus / 2 ** (state.mystery.wrongGuesses || 0)); // each wrong guess halves it
          state.mystery.score += finalBonus;
          state.mystery.unlockedCount++;
          // Flip open all tiles to reveal the professor!
          state.mystery.tiles.forEach((t) => (t.revealed = true));
          state.mystery.activeIdx = -1;
          renderMysteryGrid();
          els.mysteryBanner.textContent = `${correctFac.name} (+${finalBonus}!)`;
          els.mysteryBanner.classList.remove('hidden');
          els.guessHint.textContent = `BOOM! +${finalBonus} pts! Next prof loading...`;
          sfx.fanfare();
          updateMysteryHud();
          syncTargetUI();
          state.mystery.nextTimeout = setTimeout(() => {
            if (state.mystery.running) startNextMysteryProf();
          }, 1500);
        } else {
          btn.classList.add('wrong');
          btn.disabled = true;
          state.mystery.score = Math.max(0, state.mystery.score - 40);
          state.mystery.wrongGuesses = (state.mystery.wrongGuesses || 0) + 1;
          els.guessHint.textContent = 'Wrong! (-40 pts) Open more tiles.';
          sfx.hit();
          updateMysteryHud();
        }
      });
      els.facultyGuessOptions.appendChild(btn);
    }
  }

  function updateMysteryHud() {
    const revealed = state.mystery.tiles.filter((t) => t.revealed).length;
    const bonus = getEarlyGuessBonus(revealed);
    els.mysteryScore.textContent = String(state.mystery.score);
    els.mysteryUnlocked.textContent = String(state.mystery.unlockedCount);
    els.mysteryTimer.textContent = state.mystery.timerStarted ? `${Math.ceil(state.mystery.timeLeft)}s` : `${Math.ceil(state.mystery.totalTime)}s`;
    els.mysteryTimerPill.classList.toggle('timer-low', state.mystery.timerStarted && state.mystery.timeLeft <= 8);
    els.mysteryLives.innerHTML =
      '&hearts;'.repeat(Math.max(0, state.mystery.lives)) +
      '<span style="opacity:0.25">' +
      '&hearts;'.repeat(Math.max(0, 3 - state.mystery.lives)) +
      '</span>';
    els.mysteryBonusBadge.textContent = `+${bonus}`;
    els.mysteryProgress.textContent = `Tiles: ${revealed}/${state.mystery.tiles.length}`;
  }

  function handleMysterySuccess(extracted, check) {
    const idx = state.mystery.activeIdx;
    if (!state.mystery.running || idx < 0 || idx >= state.mystery.tiles.length) return;

    const tile = state.mystery.tiles[idx];
    tile.revealed = true;
    const now = performance.now();
    if (state.mystery.lastRevealAt && now - state.mystery.lastRevealAt <= 2600) {
      state.mystery.streakMult = Math.min(4, state.mystery.streakMult + 1);
    } else {
      state.mystery.streakMult = 1;
    }
    state.mystery.lastRevealAt = now;

    // Fast draws and later professors pay more.
    const drawMs = state.mystery.tileShownAt ? now - state.mystery.tileShownAt : 9999;
    const speedPts = drawMs < 1500 ? 20 : drawMs < 3000 ? 15 : 10;
    const roundMult = 1 + 0.2 * state.mystery.unlockedCount;
    const pts = Math.round(speedPts * roundMult) * state.mystery.streakMult;
    state.mystery.score += pts;
    state.mystery.tileShownAt = now;
    sfx.tile();

    const detailTag = check && check.hardCase
      ? `${state.mystery.currentFaculty.name}|ai_${check.top1}`
      : state.mystery.currentFaculty.name;
    sendSampleToVault(tile.digit, 'mystery_ensia', detailTag, extracted, check);

    state.mystery.revealCursor++;
    const nextIdx =
      state.mystery.revealCursor < state.mystery.revealOrder.length
        ? state.mystery.revealOrder[state.mystery.revealCursor]
        : -1;
    state.mystery.activeIdx = nextIdx;
    renderMysteryGrid();
    updateMysteryHud();

    if (nextIdx === -1) {
      const timePts = Math.round(Math.max(0, state.mystery.timeLeft) * 3 * roundMult);
      const cleanPts = state.mystery.profClean ? 50 : 0;
      const revealPts = Math.round(40 * roundMult) + timePts + cleanPts;
      state.mystery.unlockedCount++;
      state.mystery.score += revealPts;
      updateMysteryHud();
      els.mysteryBanner.textContent = `${state.mystery.currentFaculty.name} (+${revealPts}${cleanPts ? ' FLAWLESS' : ''}!)`;
      els.mysteryBanner.classList.remove('hidden');
      sfx.fanfare();
      setFeedback(`Revealed! Next prof loading...`, 'ok');
      state.mystery.nextTimeout = setTimeout(() => {
        if (state.mystery.running) startNextMysteryProf();
      }, 1500);
    } else {
      setFeedback(`+${pts}${state.mystery.streakMult > 1 ? ` (x${state.mystery.streakMult})` : ''}!`, 'ok');
    }
  }

  // ---------- GAME 3: BOMB DEFUSAL (SPEED CHAINS, GOLD VAULTS & CLUTCH) ----------
  function stopBombLoop() {
    state.bomb.running = false;
    if (state.bomb.rafId) {
      cancelAnimationFrame(state.bomb.rafId);
      state.bomb.rafId = null;
    }
    if (state.bomb.nextRoundTimeout) {
      clearTimeout(state.bomb.nextRoundTimeout);
      state.bomb.nextRoundTimeout = null;
    }
  }

  function startBombRun() {
    bankRun('bomb');
    state.bomb.scoreSent = false;
    state.bomb.good = 0;
    state.bomb.misses = 0;
    state.bomb.level = 0;
    state.bomb.score = 0;
    state.bomb.chainMult = 1;
    armBombVault();
  }

  function armBombVault() {
    stopBombLoop();
    const lvl = state.bomb.level + 1;
    const len = Math.min(8, 4 + Math.floor((lvl - 1) / 2));
    const totalTime = Math.max(12.5, 18.5 - Math.floor((lvl - 1) / 2) * 1.2);
    const isGold = lvl % 3 === 0;

    const code = [];
    for (let i = 0; i < len; i++) code.push(pickNextDigit());

    state.bomb.running = true;
    state.bomb.code = code;
    state.bomb.cursor = 0;
    state.bomb.totalTime = totalTime;
    state.bomb.timeLeft = totalTime;
    state.bomb.lastTick = performance.now();
    state.bomb.lastDigitAt = performance.now();
    state.bomb.isGold = isGold;
    state.bomb.moduleClean = true;

    els.bombChassis.classList.toggle('gold-vault', isGold);
    els.bombLevel.textContent = String(lvl);
    els.bombScore.textContent = String(state.bomb.score);
    els.bombMult.textContent = `x${state.bomb.chainMult}`;
    els.bombLed.textContent = isGold ? '2X GOLD' : 'ARMED';
    els.bombLed.classList.remove('safe');
    els.bombBulb.className = 'status-bulb blinking';
    els.bombStartBtn.textContent = 'Restart';
    els.bombMessage.textContent = isGold ? 'GOLD MODULE: DOUBLE POINTS!' : 'Cut wires by entering active keypad digit';
    renderBombSlots();
    renderBombWires();
    updateBombTimerUI();
    syncTargetUI();
    clearPad();
    setFeedback(`Vault ${lvl}: Draw ${code[0]}!`, 'ok');

    state.bomb.rafId = requestAnimationFrame(bombLoop);
  }

  function renderBombWires() {
    const svg = els.wireSvg;
    if (!svg) return;
    const count = Math.max(4, state.bomb.code.length || 4);
    const colors = ['#dc2626', '#2563eb', '#eab308', '#e5e7eb', '#16a34a', '#ea580c', '#9333ea', '#0891b2'];
    const parts = [];
    for (let i = 0; i < count; i++) {
      const y = 7 + (i * 40) / Math.max(1, count - 1);
      const col = colors[i % colors.length];
      const cut = i < state.bomb.cursor;
      const curve = (i % 2 === 0 ? -1 : 1) * 7;

      // Brass/copper terminal blocks left and right
      parts.push(`<rect x="2" y="${y - 3}" width="8" height="6" rx="1" fill="#b45309"/>`);
      parts.push(`<rect x="350" y="${y - 3}" width="8" height="6" rx="1" fill="#b45309"/>`);

      if (!cut) {
        parts.push(`<path d="M10 ${y} Q 180 ${y + curve} 350 ${y}" fill="none" stroke="#000" stroke-width="6" stroke-linecap="round" opacity="0.6"/>`);
        parts.push(`<path d="M10 ${y} Q 180 ${y + curve} 350 ${y}" fill="none" stroke="${col}" stroke-width="3.6" stroke-linecap="round"/>`);
      } else {
        // Snipped wire with exposed copper tips
        parts.push(`<path d="M10 ${y} Q 95 ${y + curve * 0.7} 158 ${y + 4}" fill="none" stroke="${col}" stroke-width="3.4" stroke-linecap="round" opacity="0.55"/>`);
        parts.push(`<circle cx="159" cy="${y + 4}" r="1.8" fill="#fbbf24"/>`);
        parts.push(`<path d="M202 ${y + 3} Q 275 ${y - curve * 0.6} 350 ${y}" fill="none" stroke="${col}" stroke-width="3.4" stroke-linecap="round" opacity="0.55"/>`);
        parts.push(`<circle cx="201" cy="${y + 3}" r="1.8" fill="#fbbf24"/>`);
      }
    }
    svg.innerHTML = parts.join('');
  }

  function renderBombSlots() {
    els.bombCodeSlots.innerHTML = '';
    state.bomb.code.forEach((d, idx) => {
      const slot = document.createElement('div');
      slot.className = 'bomb-slot';
      if (idx < state.bomb.cursor) slot.classList.add('done');
      else if (idx === state.bomb.cursor && state.bomb.running) slot.classList.add('active');
      slot.textContent = String(d);
      els.bombCodeSlots.appendChild(slot);
    });
  }

  function updateBombTimerUI() {
    const pct = Math.max(0, (state.bomb.timeLeft / state.bomb.totalTime) * 100);
    els.bombTimerText.textContent = state.bomb.timeLeft.toFixed(1).padStart(4, '0');
    els.bombTimerBar.style.width = `${pct}%`;
    if (pct > 50) els.bombTimerBar.style.background = '#22c55e';
    else if (pct > 25) els.bombTimerBar.style.background = '#f59e0b';
    else els.bombTimerBar.style.background = '#ef4444';
  }

  async function bombLoop(now) {
    if (!state.bomb.running) return;
    const dt = Math.min(0.1, (now - state.bomb.lastTick) / 1000);
    state.bomb.lastTick = now;
    state.bomb.timeLeft = Math.max(0, state.bomb.timeLeft - dt);
    updateBombTimerUI();

    if (state.bomb.timeLeft <= 0) {
      stopBombLoop();
      const finalScore = state.bomb.score;
      const reached = state.bomb.level;
      els.bombLed.textContent = 'DETONATED';
      els.bombBulb.className = 'status-bulb';
      els.bombMessage.textContent = `Detonated! Score: ${finalScore} (Defused ${reached}) — tap Restart`;
      sfx.hit();
      renderBombSlots();
      syncTargetUI();
      state.bomb.scoreSent = true;
      const lb = await submitRunScore('bomb_defusal', finalScore, RUNS.bomb.metric());
      if (lb && lb.my_rank) {
        els.bombMessage.textContent = `DETONATED · Score ${finalScore} · Rank #${lb.my_rank}!`;
      }
      setFeedback(`BOOM! ${finalScore} pts`, 'err');
      return;
    }

    state.bomb.rafId = requestAnimationFrame(bombLoop);
  }

  function handleBombSuccess(extracted, check) {
    const digit = state.bomb.code[state.bomb.cursor];
    const now = performance.now();
    if (now - state.bomb.lastDigitAt <= 2100) {
      state.bomb.chainMult = Math.min(5, state.bomb.chainMult + 1);
    } else {
      state.bomb.chainMult = 1;
    }
    state.bomb.lastDigitAt = now;

    const goldMult = state.bomb.isGold ? 2 : 1;
    const stepPts = (15 + 5 * state.bomb.level) * state.bomb.chainMult * goldMult;
    state.bomb.score += stepPts;

    const detail = check && check.hardCase
      ? `lvl_${state.bomb.level + 1}|ai_${check.top1}`
      : `lvl_${state.bomb.level + 1}`;
    sendSampleToVault(digit, 'bomb_defusal', detail, extracted, check);

    state.bomb.cursor++;
    els.bombMult.textContent = `x${state.bomb.chainMult}`;
    sfx.slot();
    renderBombSlots();
    renderBombWires();

    if (state.bomb.cursor >= state.bomb.code.length) {
      const depth = 1 + 0.15 * state.bomb.level;
      const timeBonus = Math.round(state.bomb.timeLeft * 6 * depth) * goldMult;
      const clutch = state.bomb.timeLeft < 3.0 ? 100 : 0;
      const flawless = state.bomb.moduleClean ? 50 * goldMult : 0;
      const clearPts = (30 * goldMult) + timeBonus + clutch + flawless;
      state.bomb.score += clearPts;
      state.bomb.level++;
      stopBombLoop();
      els.bombLed.textContent = clutch ? 'CLUTCH DEFUSE!' : 'DEFUSED';
      els.bombLed.classList.add('safe');
      els.bombBulb.className = 'status-bulb safe';
      els.bombLevel.textContent = String(state.bomb.level);
      els.bombScore.textContent = String(state.bomb.score);
      els.bombMessage.textContent = `MODULE DEFUSED (+${clearPts} pts${clutch ? ' CLUTCH!' : ''}${flawless ? ' FLAWLESS!' : ''})`;
      sfx.fanfare();
      setFeedback(`Defused! +${clearPts}`, 'ok');

      state.bomb.nextRoundTimeout = setTimeout(() => {
        if (state.activeGame === 'bomb') armBombVault();
      }, 1050);
    } else {
      els.bombScore.textContent = String(state.bomb.score);
      setFeedback(`+${stepPts} (x${state.bomb.chainMult})`, 'ok');
    }
  }

  // ---------- Navigation & Events ----------
  function switchGame(gameName) {
    if (state.activeGame === gameName) return;
    cancelAutoSubmit();

    if (state.drop.running) {
      bankRun('drop');
      stopDropLoop();
      els.dropOverlayTitle.textContent = 'Paused';
      els.dropOverlayDesc.textContent = 'Tap Launch Wave to play a ranked run.';
      els.dropOverlayBtn.textContent = 'Launch Wave';
      els.dropOverlay.classList.remove('hidden');
    }
    if (state.bomb.running || state.bomb.nextRoundTimeout) {
      bankRun('bomb');
      stopBombLoop();
      els.bombLed.textContent = 'STANDBY';
      els.bombBulb.className = 'status-bulb';
      els.bombMessage.textContent = 'Press "Arm C4" to begin defusal sequence';
      renderBombSlots();
      renderBombWires();
    }
    if (state.mystery.running) {
      // Pause mystery timer when away
      state.mystery.timerStarted = false;
    }

    state.activeGame = gameName;
    els.gameTabs.forEach((tab) => tab.classList.toggle('active', tab.dataset.game === gameName));
    Object.entries(els.views).forEach(([key, view]) => view.classList.toggle('active', key === gameName));

    clearPad();
    syncTargetUI();
    if (gameName === 'mystery') setFeedback('Draw the glowing tile!');
    else if (gameName === 'drop') setFeedback('Tap Launch Wave!');
    else setFeedback('Tap Arm C4!');
  }

  els.gameTabs.forEach((tab) => tab.addEventListener('click', () => switchGame(tab.dataset.game)));

  els.soundToggleBtn.addEventListener('click', () => {
    state.soundEnabled = !state.soundEnabled;
    els.soundToggleBtn.innerHTML = state.soundEnabled ? '&#x1F50A;' : '&#x1F507;';
  });

  els.settingsBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const open = els.settingsPopover.classList.toggle('hidden') === false;
    els.settingsBtn.setAttribute('aria-expanded', String(open));
  });

  document.addEventListener('click', (e) => {
    if (!els.settingsPopover.contains(e.target) && e.target !== els.settingsBtn) {
      els.settingsPopover.classList.add('hidden');
      els.settingsBtn.setAttribute('aria-expanded', 'false');
    }
  });

  els.nicknameInput.value = state.nickname;
  els.nicknameInput.addEventListener('change', () => saveNickname(els.nicknameInput.value));
  els.lbSaveNickBtn.addEventListener('click', () => saveNickname(els.lbNicknameInput.value));

  els.leaderboardBtn.addEventListener('click', () => openLeaderboard());
  document.querySelectorAll('.open-lb-btn').forEach((btn) => {
    btn.addEventListener('click', () => openLeaderboard(btn.dataset.lb));
  });
  els.lbCloseBtn.addEventListener('click', () => els.lbModal.classList.add('hidden'));
  els.lbModal.addEventListener('click', (e) => {
    if (e.target === els.lbModal) els.lbModal.classList.add('hidden');
  });
  els.lbTabs.forEach((tab) => {
    tab.addEventListener('click', () => loadLeaderboardTab(tab.dataset.lb));
  });

  els.drawCanvas.addEventListener('pointerdown', startStroke);
  els.drawCanvas.addEventListener('pointermove', moveStroke);
  window.addEventListener('pointerup', endStroke);
  window.addEventListener('pointercancel', endStroke);

  els.clearPadBtn.addEventListener('click', clearPad);
  els.submitPadBtn.addEventListener('click', () => {
    cancelAutoSubmit();
    submitActiveDrawing();
  });

  els.dropStartBtn.addEventListener('click', startDropGame);
  els.dropOverlayBtn.addEventListener('click', startDropGame);
  els.mysteryRestartBtn.addEventListener('click', startMysteryRun);
  els.mysteryPlayAgainBtn.addEventListener('click', startMysteryRun);
  els.bombStartBtn.addEventListener('click', startBombRun);

  window.addEventListener('keydown', (e) => {
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    if (e.key === 'Escape') {
      if (!els.lbModal.classList.contains('hidden')) els.lbModal.classList.add('hidden');
      else clearPad();
    } else if (e.key === ' ' || e.key === 'Enter') {
      if (getActiveTargetDigit() !== null) {
        e.preventDefault();
        cancelAutoSubmit();
        submitActiveDrawing();
      }
    }
  });

  // Boot
  clearPad();
  syncDropCanvasSize();
  renderDropFrame();
  renderBombWires();
  syncTargetUI();
  refreshTargetQueue();
  refreshAllRivals();
  loadFacultyManifest();


  // Ask new players for a name once; returning devices keep theirs (stored in localStorage).
  let nickChosen = false;
  try { nickChosen = localStorage.getItem('arcade_nick_set') === '1'; } catch (_) {}
  if (!nickChosen && !/^ENSIA_[A-Z0-9]{4}$/.test(state.nickname)) nickChosen = true; // renamed before this prompt existed
  // Ask which game to play on every entry, with the options in random order, so the default tab
  // (or the first button) doesn't bias which game, and so which digits, people play first.
  function showGameChooser() {
    const modal = document.getElementById('gameChooserModal');
    const list = document.getElementById('gameChooserList');
    for (const tab of shuffle([...els.gameTabs])) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'game-tab chooser-option';
      b.innerHTML = tab.innerHTML;
      b.addEventListener('click', () => {
        modal.classList.add('hidden');
        tab.click();
      });
      list.appendChild(b);
    }
    modal.classList.remove('hidden');
  }

  if (!nickChosen) {
    const modal = document.getElementById('welcomeModal');
    const input = document.getElementById('welcomeNickInput');
    const err = document.getElementById('welcomeNickError');
    const submit = () => {
      if (saveNickname(input.value)) {
        modal.classList.add('hidden');
        showGameChooser();
      } else err.classList.remove('hidden');
    };
    modal.classList.remove('hidden');
    document.getElementById('welcomeNickBtn').addEventListener('click', submit);
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });
    setTimeout(() => input.focus(), 50);
  } else {
    showGameChooser();
  }
  window.addEventListener('resize', () => {
    syncDropCanvasSize();
    renderDropFrame();
  });

  // ---------- Auto-update: reload after a new deploy, but never mid-game or with unsent drawings ----------
  let loadedVersion = null;
  let updatePending = false;
  async function checkForUpdate() {
    try {
      const res = await fetch('/api/version', { cache: 'no-store' });
      const { version } = await res.json();
      if (!version) return;
      if (loadedVersion === null) loadedVersion = version;
      else if (version !== loadedVersion) updatePending = true;
    } catch (_) { /* offline: try again later */ }
    if (updatePending && !state.drop.running && !state.mystery.running && !state.bomb.running && state.pendingQueue.length === 0) {
      location.reload();
    }
  }
  checkForUpdate();
  setInterval(checkForUpdate, 30000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) checkForUpdate(); });
})();
