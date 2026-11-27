(() => {
  const SAVE_KEY = 'dramatic_button_v3';

  const PERSONALITIES = {
    diva: {
      intro: "Don't you dare press me.",
      taunts: ["Excuse me?! Personal space!", "Too slow, darling!", "You wish you had my reflexes!", "Hands off the couture!", "Almost... NOT!", "Stop chasing me!!"]
    },
    nerd: {
      intro: "Statistically, you can't click me.",
      taunts: ["My evasion algorithm is O(1)!", "Nice try, human!", "Calculating escape vector...", "Error 404: Button not caught!", "You're off by 42 pixels!", "Abort! Abort!"]
    },
    villain: {
      intro: "Foolish mortal. Try to press me.",
      taunts: ["Muahaha! Too slow!", "Pathetic attempt!", "I am inevitable!", "You dare challenge me?!", "Swing and a miss!", "Bow before my agility!"]
    },
    sloth: {
      intro: "Ugh... don't make me move...",
      taunts: ["Zzz... nope, moved.", "Too much effort... bye.", "Can we nap instead?", "Slowly... escaping...", "Wait... why are you running?", "Leave me alone..."]
    }
  };

  const DIFFICULTIES = {
    chill: { radiusMult: 0.56, cooldownBase: 280, decoyChance: 0.15 },
    standard: { radiusMult: 0.72, cooldownBase: 220, decoyChance: 0.40 },
    chaos: { radiusMult: 0.90, cooldownBase: 110, decoyChance: 0.70 },
    impossible: { radiusMult: 1.05, cooldownBase: 0, decoyChance: 0.85 }
  };

  function getTodayKey() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
  }

  function getDailyChallenge(dateKey) {
    const hash = dateKey.split('').reduce((a, c) => a + c.charCodeAt(0), 0);
    const list = [
      { id: 'speed10', title: 'Lightning Reflexes', desc: 'Catch the button in under 10 seconds on Standard or higher.', check: (elapsed) => elapsed <= 10 },
      { id: 'dodges8', title: 'Patience Pays', desc: 'Survive at least 8 dodges in one round, then catch the button.', check: (_, dodges) => dodges >= 8 },
      { id: 'chaosWin', title: 'Chaos Tamer', desc: 'Win a round while Difficulty is set to Chaos.', check: () => state.difficulty === 'chaos' }
    ];
    return list[hash % list.length];
  }

  let state = {
    level: 0, clicks: 0, dodges: 0, wins: 0, winStreak: 0, bestStreak: 0,
    freezeCharges: 0, magnetCharges: 0, snareCharges: 0,
    hasSlowMo: false, hasHat: false,
    personality: 'diva', difficulty: 'standard',
    sound: true, bestTime: null,
    dailyDoneDate: null, dailiesCompleted: 0
  };

  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (raw) state = { ...state, ...JSON.parse(raw) };
  } catch (e) {}

  function persist() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(state)); } catch (e) {} }

  const arena = document.getElementById('arena');
  const rig = document.getElementById('buttonRig');
  const redBtn = document.getElementById('redBtn');
  const bubble = document.getElementById('speechBubble');
  const mouth = document.getElementById('mouth');
  const pupilL = document.getElementById('pupilL');
  const pupilR = document.getElementById('pupilR');
  const decoysLayer = document.getElementById('decoysLayer');
  const snareZone = document.getElementById('snareZone');
  const shockwave = document.getElementById('shockwave');

  let paused = false, frozenUntil = 0, snareArmed = false, lastDodgeAt = 0, roundDodges = 0, roundStart = Date.now(), audioCtx = null;

  function playSound(freq, dur, type = 'sine') {
    if (!state.sound) return;
    try {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      const osc = audioCtx.createOscillator(), gain = audioCtx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
      gain.gain.setValueAtTime(0.08, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + dur);
      osc.connect(gain); gain.connect(audioCtx.destination);
      osc.start(); osc.stop(audioCtx.currentTime + dur);
    } catch (e) {}
  }

  function updateHUD() {
    document.getElementById('levelVal').textContent = String(state.level);
    document.getElementById('clicksVal').textContent = String(state.clicks);
    document.getElementById('dodgesVal').textContent = String(state.dodges);
    document.getElementById('soundBtn').textContent = state.sound ? '🔊' : '🔇';
    document.getElementById('modalSoundToggle').textContent = state.sound ? 'On' : 'Off';
    document.getElementById('personalitySelect').value = state.personality;
    document.getElementById('difficultySelect').value = state.difficulty;
    document.getElementById('freezeCharges').textContent = String(state.freezeCharges);
    document.getElementById('freezeUseBtn').style.display = state.freezeCharges > 0 ? 'inline-flex' : 'none';
    document.getElementById('magnetCharges').textContent = String(state.magnetCharges);
    document.getElementById('magnetUseBtn').style.display = state.magnetCharges > 0 ? 'inline-flex' : 'none';
    document.getElementById('snareCharges').textContent = String(state.snareCharges);
    document.getElementById('snareUseBtn').style.display = state.snareCharges > 0 ? 'inline-flex' : 'none';
    document.getElementById('panicFill').style.width = `${Math.min(100, roundDodges * 10)}%`;

    redBtn.classList.toggle('has-hat', state.hasHat);
    document.getElementById('buySlowBtn').textContent = state.hasSlowMo ? 'Owned' : '20 💨';
    document.getElementById('buySlowBtn').disabled = state.hasSlowMo;
    document.getElementById('buyHatBtn').textContent = state.hasHat ? 'Owned' : '25 💨';
    document.getElementById('buyHatBtn').disabled = state.hasHat;
  }

  function spawnDecoy(x, y) {
    const diff = DIFFICULTIES[state.difficulty] || DIFFICULTIES.standard;
    if (state.level < 2 || decoysLayer.children.length >= 2 || Math.random() > diff.decoyChance) return;
    const d = document.createElement('button');
    d.type = 'button';
    d.className = 'decoy-btn';
    d.textContent = 'FAKE!';
    d.style.left = `${x}px`;
    d.style.top = `${y}px`;
    d.addEventListener('click', () => {
      bubble.textContent = "Haha! Wrong button!";
      playSound(190, 0.16, 'sawtooth');
      d.remove();
    });
    decoysLayer.appendChild(d);
    setTimeout(() => d.remove(), 2200);
  }

  function moveButtonAway(pointerX, pointerY) {
    const rect = arena.getBoundingClientRect();
    const padX = Math.max(95, redBtn.offsetWidth * 0.75);
    const padTop = 120, padBot = 95;
    const minX = padX, maxX = Math.max(minX + 20, rect.width - padX);
    const minY = padTop, maxY = Math.max(minY + 20, rect.height - padBot);

    const prevLeft = rig.offsetLeft, prevTop = rig.offsetTop;
    let bestX = rect.width / 2, bestY = rect.height / 2, bestDist = -1;
    for (let i = 0; i < 12; i++) {
      const cx = minX + Math.random() * (maxX - minX);
      const cy = minY + Math.random() * (maxY - minY);
      const d = Math.hypot(cx - pointerX, cy - pointerY);
      if (d > bestDist) { bestDist = d; bestX = cx; bestY = cy; }
    }

    rig.style.left = `${bestX}px`;
    rig.style.top = `${bestY}px`;
    state.dodges += 1;
    roundDodges += 1;

    // Check Snare Trap contact near center
    if (snareArmed && Math.hypot(bestX - rect.width / 2, bestY - rect.height * 0.52) < 95) {
      snareArmed = false;
      snareZone.classList.remove('armed');
      frozenUntil = Date.now() + 2000;
      redBtn.classList.add('frozen');
      bubble.textContent = "ACK! Caught in the snare!!";
      setTimeout(() => redBtn.classList.remove('frozen'), 2000);
    } else {
      const p = PERSONALITIES[state.personality] || PERSONALITIES.diva;
      bubble.textContent = p.taunts[Math.floor(Math.random() * p.taunts.length)];
    }

    persist();
    updateHUD();
    spawnDecoy(prevLeft, prevTop);
    mouth.className = 'mouth panicked';
    setTimeout(() => { if (Date.now() > frozenUntil) mouth.className = 'mouth smug'; }, 380);
    playSound(320 + Math.random() * 180, 0.08, 'triangle');
  }

  function updatePupils(px, py) {
    const bRect = redBtn.getBoundingClientRect();
    const cx = bRect.left + bRect.width / 2, cy = bRect.top + bRect.height / 2;
    const angle = Math.atan2(py - cy, px - cx);
    const tx = Math.cos(angle) * 5, ty = Math.sin(angle) * 5;
    pupilL.style.transform = `translate(${tx}px, ${ty}px)`;
    pupilR.style.transform = `translate(${tx}px, ${ty}px)`;
  }

  arena.addEventListener('pointermove', (e) => {
    if (paused) return;
    updatePupils(e.clientX, e.clientY);
    if (Date.now() < frozenUntil) return;

    const diff = DIFFICULTIES[state.difficulty] || DIFFICULTIES.standard;
    const bRect = redBtn.getBoundingClientRect();
    const bx = bRect.left + bRect.width / 2, by = bRect.top + bRect.height / 2;
    const dist = Math.hypot(e.clientX - bx, e.clientY - by);
    const radiusMult = state.hasSlowMo ? diff.radiusMult * 0.8 : diff.radiusMult;
    const baseRadius = bRect.width * radiusMult + Math.min(55, state.level * 6);
    const cooldown = state.difficulty === 'impossible' ? 0 : Math.max(70, diff.cooldownBase - state.level * 14);

    if (dist < baseRadius && Date.now() - lastDodgeAt > cooldown) {
      lastDodgeAt = Date.now();
      moveButtonAway(e.clientX, e.clientY);
    }
  });

  redBtn.addEventListener('pointerdown', (e) => {
    if (paused) return;
    if (e.pointerType === 'touch' && Date.now() >= frozenUntil && (state.difficulty === 'impossible' || Math.random() < 0.7)) {
      e.preventDefault();
      moveButtonAway(e.clientX, e.clientY);
    }
  });

  function launchConfetti() {
    const c = document.getElementById('confettiCanvas'), cx = c.getContext('2d');
    c.width = window.innerWidth; c.height = window.innerHeight;
    const colors = ['#FF3B4E', '#3B82F6', '#10B981', '#F59E0B', '#8B5CF6'];
    const parts = Array.from({ length: 85 }, () => ({
      x: c.width / 2, y: c.height / 2,
      vx: (Math.random() - 0.5) * 16, vy: (Math.random() - 0.8) * 16,
      size: 5 + Math.random() * 6, color: colors[Math.floor(Math.random() * colors.length)], life: 1
    }));
    function frame() {
      cx.clearRect(0, 0, c.width, c.height);
      let alive = false;
      for (const p of parts) {
        p.x += p.vx; p.y += p.vy; p.vy += 0.35; p.life -= 0.018;
        if (p.life > 0) { alive = true; cx.globalAlpha = p.life; cx.fillStyle = p.color; cx.fillRect(p.x, p.y, p.size, p.size); }
      }
      cx.globalAlpha = 1;
      if (alive) requestAnimationFrame(frame);
      else cx.clearRect(0, 0, c.width, c.height);
    }
    requestAnimationFrame(frame);
  }

  redBtn.addEventListener('click', () => {
    if (paused) return;
    if (state.difficulty === 'impossible' && Date.now() >= frozenUntil) {
      moveButtonAway(window.innerWidth / 2, window.innerHeight / 2);
      return;
    }
    state.clicks += 1;
    state.wins += 1;
    state.winStreak += 1;
    if (state.winStreak > state.bestStreak) state.bestStreak = state.winStreak;
    state.level += 1;

    const elapsed = Number(((Date.now() - roundStart) / 1000).toFixed(1));
    if (!state.bestTime || elapsed < state.bestTime) state.bestTime = elapsed;

    const today = getTodayKey();
    const daily = getDailyChallenge(today);
    let dailyMsg = '';
    if (state.dailyDoneDate !== today && daily.check(elapsed, roundDodges)) {
      state.dailyDoneDate = today;
      state.dailiesCompleted += 1;
      dailyMsg = ` · 🌟 Daily Challenge Complete!`;
    }

    persist();
    updateHUD();

    decoysLayer.innerHTML = '';
    bubble.textContent = "NOOO! You actually got me!";
    mouth.className = 'mouth panicked';
    redBtn.classList.add('victory-spin');
    shockwave.classList.remove('burst');
    void shockwave.offsetWidth;
    shockwave.classList.add('burst');
    setTimeout(() => redBtn.classList.remove('victory-spin'), 600);

    playSound(523.25, 0.14);
    setTimeout(() => playSound(659.25, 0.14), 80);
    setTimeout(() => playSound(783.99, 0.25), 160);
    launchConfetti();

    document.getElementById('winSummary').textContent =
      `Level ${state.level - 1} cleared in ${elapsed}s after ${roundDodges} dodges!${dailyMsg}`;
    roundDodges = 0;
    roundStart = Date.now();
    document.getElementById('winModal').classList.add('open');
  });

  function centerRig() {
    rig.style.left = '50%'; rig.style.top = '52%';
    const p = PERSONALITIES[state.personality] || PERSONALITIES.diva;
    bubble.textContent = p.intro;
    mouth.className = 'mouth';
    decoysLayer.innerHTML = '';
    roundStart = Date.now();
    updateHUD();
  }

  document.getElementById('winNextBtn').addEventListener('click', () => { document.getElementById('winModal').classList.remove('open'); centerRig(); });
  document.getElementById('winRestartBtn').addEventListener('click', () => { document.getElementById('winModal').classList.remove('open'); centerRig(); });
  document.getElementById('restartBtn').addEventListener('click', () => {
    roundDodges = 0; frozenUntil = 0; snareArmed = false; snareZone.classList.remove('armed'); redBtn.classList.remove('frozen'); centerRig();
  });

  function useFreeze() {
    if (state.freezeCharges <= 0 || paused) return;
    state.freezeCharges -= 1; frozenUntil = Date.now() + 2500;
    redBtn.classList.add('frozen'); bubble.textContent = "Brr! I can't move!!";
    persist(); updateHUD(); playSound(740, 0.2, 'sine');
    setTimeout(() => { redBtn.classList.remove('frozen'); }, 2500);
  }

  function useMagnet() {
    if (state.magnetCharges <= 0 || paused) return;
    state.magnetCharges -= 1; frozenUntil = Date.now() + 1800;
    rig.style.left = '50%'; rig.style.top = '52%';
    bubble.textContent = "Hey! Stop pulling me!!";
    persist(); updateHUD(); playSound(480, 0.22, 'triangle');
  }

  function useSnare() {
    if (state.snareCharges <= 0 || paused || snareArmed) return;
    state.snareCharges -= 1; snareArmed = true;
    snareZone.classList.add('armed');
    persist(); updateHUD(); playSound(520, 0.16, 'sine');
  }

  document.getElementById('freezeUseBtn').addEventListener('click', useFreeze);
  document.getElementById('magnetUseBtn').addEventListener('click', useMagnet);
  document.getElementById('snareUseBtn').addEventListener('click', useSnare);
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space') useFreeze();
    if (e.key.toLowerCase() === 'm') useMagnet();
    if (e.key.toLowerCase() === 't') useSnare();
  });

  const shopModal = document.getElementById('shopModal');
  document.getElementById('shopBtn').addEventListener('click', () => { paused = true; shopModal.classList.add('open'); });
  document.getElementById('closeShopBtn').addEventListener('click', () => { paused = false; shopModal.classList.remove('open'); });
  document.getElementById('buyFreezeBtn').addEventListener('click', () => { if (state.dodges >= 15) { state.dodges -= 15; state.freezeCharges += 1; persist(); updateHUD(); playSound(660, 0.14); } });
  document.getElementById('buyMagnetBtn').addEventListener('click', () => { if (state.dodges >= 18) { state.dodges -= 18; state.magnetCharges += 1; persist(); updateHUD(); playSound(690, 0.14); } });
  document.getElementById('buySnareBtn').addEventListener('click', () => { if (state.dodges >= 16) { state.dodges -= 16; state.snareCharges += 1; persist(); updateHUD(); playSound(710, 0.14); } });
  document.getElementById('buySlowBtn').addEventListener('click', () => { if (!state.hasSlowMo && state.dodges >= 20) { state.dodges -= 20; state.hasSlowMo = true; persist(); updateHUD(); playSound(700, 0.16); } });
  document.getElementById('buyHatBtn').addEventListener('click', () => { if (!state.hasHat && state.dodges >= 25) { state.dodges -= 25; state.hasHat = true; persist(); updateHUD(); playSound(784, 0.18); } });

  const dailyModal = document.getElementById('dailyModal');
  document.getElementById('dailyBtn').addEventListener('click', () => {
    paused = true;
    const today = getTodayKey(), daily = getDailyChallenge(today), done = state.dailyDoneDate === today;
    const box = document.getElementById('dailyBox');
    box.textContent = '';
    const h = document.createElement('h4'); h.style.cssText = 'font-size:17px;margin-bottom:6px;'; h.textContent = daily.title;
    const p = document.createElement('p'); p.style.cssText = 'font-size:13px;color:#64748B;margin-bottom:12px;'; p.textContent = daily.desc;
    const badge = document.createElement('div');
    badge.style.cssText = `display:inline-block;padding:6px 14px;border-radius:999px;font-size:12px;font-weight:800;background:${done ? '#DCFCE7' : '#FEE2E2'};color:${done ? '#166534' : '#991B1B'};`;
    badge.textContent = done ? '✓ Completed Today' : 'In Progress';
    box.appendChild(h); box.appendChild(p); box.appendChild(badge);
    dailyModal.classList.add('open');
  });
  document.getElementById('closeDailyBtn').addEventListener('click', () => { paused = false; dailyModal.classList.remove('open'); });

  const statsModal = document.getElementById('statsModal');
  document.getElementById('statsBtn').addEventListener('click', () => {
    paused = true;
    const grid = document.getElementById('statsGrid');
    grid.innerHTML = `
      <div class="stat-card"><strong>${state.wins}</strong><span>Total Wins</span></div>
      <div class="stat-card"><strong>${state.dodges}</strong><span>Total Dodges</span></div>
      <div class="stat-card"><strong>${state.bestTime ? state.bestTime + 's' : '—'}</strong><span>Best Catch Time</span></div>
      <div class="stat-card"><strong>${state.bestStreak}</strong><span>Best Win Streak</span></div>
      <div class="stat-card"><strong>${state.dailiesCompleted}</strong><span>Dailies Cleared</span></div>
      <div class="stat-card"><strong>${state.level}</strong><span>Current Level</span></div>
    `;
    statsModal.classList.add('open');
  });
  document.getElementById('closeStatsBtn').addEventListener('click', () => { paused = false; statsModal.classList.remove('open'); });

  const settingsModal = document.getElementById('settingsModal');
  function openSettings(title) {
    paused = true;
    document.getElementById('settingsHeading').textContent = title;
    settingsModal.classList.add('open');
  }
  document.getElementById('keyBtn').addEventListener('click', () => openSettings('Personalities & Mode'));
  document.getElementById('pauseBtn').addEventListener('click', () => openSettings('Game Paused'));
  document.getElementById('closeSettingsBtn').addEventListener('click', () => { paused = false; settingsModal.classList.remove('open'); });

  function toggleSound() { state.sound = !state.sound; persist(); updateHUD(); }
  document.getElementById('soundBtn').addEventListener('click', toggleSound);
  document.getElementById('modalSoundToggle').addEventListener('click', toggleSound);
  document.getElementById('personalitySelect').addEventListener('change', (e) => {
    state.personality = e.target.value; persist(); centerRig();
  });
  document.getElementById('difficultySelect').addEventListener('change', (e) => {
    state.difficulty = e.target.value; persist(); updateHUD();
  });
  document.getElementById('resetProgressBtn').addEventListener('click', () => {
    state = { level: 0, clicks: 0, dodges: 0, wins: 0, winStreak: 0, bestStreak: 0, freezeCharges: 0, magnetCharges: 0, snareCharges: 0, hasSlowMo: false, hasHat: false, personality: state.personality, difficulty: state.difficulty, sound: state.sound, bestTime: null, dailyDoneDate: null, dailiesCompleted: 0 };
    roundDodges = 0; persist(); updateHUD(); centerRig(); paused = false; settingsModal.classList.remove('open');
  });

  centerRig();
})();
