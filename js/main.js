/**
 * ============================================================================
 * js/main.js
 * 폴짝폴짝 모션 탐험대 - 메인 화면 연결, 6종 캐릭터 카드 생성,
 * 웹캠 모션 + 터치 + 키보드 입력 통합, 1판~4판 스테이지 진행 및 색종이 폭죽 컨트롤러
 * ============================================================================
 */

import { CHARACTERS, getCharacterById, drawCharacterSprite } from './characters.js';
import { TOTAL_STAGES, getStageMeta } from './level.js';
import { MotionController } from './motion.js';
import { MarioMotionGame } from './game.js';
import { sound } from './audio.js';

const STORAGE_STAGE_KEY = 'motion_mario_start_stage_v1';
const savedStage = Number(localStorage.getItem(STORAGE_STAGE_KEY) || 1);

/* 현재 선택 상태 */
const appState = {
  selectedCharId: 'mario',
  selectedDiff: 'easy',
  selectedStartStage: Math.min(TOTAL_STAGES, Math.max(1, savedStage || 1)),
  currentStage: 1,
  useCamera: true,
  camMirrorVisible: true
};

/* 키보드 및 화면 터치 패드 보조 조작 상태 */
const manualInput = {
  slowHeld: false,
  fastHeld: false,
  leftHeld: false,
  crouchHeld: false,
  jumpQueued: false
};

/* DOM 요소 참조 */
const els = {
  brandHomeBtn: document.getElementById('brandHomeBtn'),
  sensitivityBtn: document.getElementById('sensitivityBtn'),
  recalibrateBtn: document.getElementById('recalibrateBtn'),
  camPrivacyBtn: document.getElementById('camPrivacyBtn'),
  voiceCycleBtn: document.getElementById('voiceCycleBtn'),
  ttsToggleBtn: document.getElementById('ttsToggleBtn'),
  bgmToggleBtn: document.getElementById('bgmToggleBtn'),
  sfxToggleBtn: document.getElementById('sfxToggleBtn'),
  themeToggleBtn: document.getElementById('themeToggleBtn'),

  introScreen: document.getElementById('introScreen'),
  gameScreen: document.getElementById('gameScreen'),
  characterGrid: document.getElementById('characterGrid'),
  difficultyGrid: document.getElementById('difficultyGrid'),
  voiceGrid: document.getElementById('voiceGrid'),
  stagePrevBtn: document.getElementById('stagePrevBtn'),
  stageNextBtn: document.getElementById('stageNextBtn'),
  stageSelectLabel: document.getElementById('stageSelectLabel'),
  startWithCamBtn: document.getElementById('startWithCamBtn'),
  startTouchOnlyBtn: document.getElementById('startTouchOnlyBtn'),

  hudStageLabel: document.getElementById('hudStageLabel'),
  hudStageTitle: document.getElementById('hudStageTitle'),
  hudHeroEmoji: document.getElementById('hudHeroEmoji'),
  hudHeroName: document.getElementById('hudHeroName'),
  hudPowerState: document.getElementById('hudPowerState'),
  hudCoins: document.getElementById('hudCoins'),
  hudSteps: document.getElementById('hudSteps'),
  hudJumps: document.getElementById('hudJumps'),
  hudProgress: document.getElementById('hudProgress'),
  restartStageBtn: document.getElementById('restartStageBtn'),

  gameCanvas: document.getElementById('gameCanvas'),
  camWidget: document.getElementById('camWidget'),
  webcamVideo: document.getElementById('webcamVideo'),
  motionOverlay: document.getElementById('motionOverlay'),
  camHiddenCover: document.getElementById('camHiddenCover'),
  motionActionBadge: document.getElementById('motionActionBadge'),
  energyFill: document.getElementById('energyFill'),

  calibrationModal: document.getElementById('calibrationModal'),
  calibProgressBar: document.getElementById('calibProgressBar'),
  skipCalibBtn: document.getElementById('skipCalibBtn'),
  cheerToast: document.getElementById('cheerToast'),

  btnMoveBack: document.getElementById('btnMoveBack'),
  btnWalkSlow: document.getElementById('btnWalkSlow'),
  btnRunFast: document.getElementById('btnRunFast'),
  btnCrouchPipe: document.getElementById('btnCrouchPipe'),
  btnJumpUp: document.getElementById('btnJumpUp'),

  clearModal: document.getElementById('clearModal'),
  clearTitle: document.getElementById('clearTitle'),
  clearSubtitle: document.getElementById('clearSubtitle'),
  resCoins: document.getElementById('resCoins'),
  resSteps: document.getElementById('resSteps'),
  resJumps: document.getElementById('resJumps'),
  resStomps: document.getElementById('resStomps'),
  nextStageBtn: document.getElementById('nextStageBtn'),
  playAgainBtn: document.getElementById('playAgainBtn'),
  changeHeroBtn: document.getElementById('changeHeroBtn'),
  confettiCanvas: document.getElementById('confettiCanvas')
};

let toastTimer = null;

/** 화면 상단에 응원 토스트 메시지를 잠깐 띄우는 함수 */
function showToast(message, duration = 2400) {
  els.cheerToast.textContent = message;
  els.cheerToast.classList.remove('hidden');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    els.cheerToast.classList.add('hidden');
  }, duration);
}

/* ============================================================================
   1. 모션 인식기 & 마리오 게임 엔진 인스턴스 생성
   ============================================================================ */
const motion = new MotionController({
  videoEl: els.webcamVideo,
  overlayCanvas: els.motionOverlay,
  onStateChange: (mState) => {
    els.motionActionBadge.textContent = mState.actionLabel;
    els.motionActionBadge.className = `action-badge ${mState.actionType}`;
    els.energyFill.style.width = `${mState.energyPercent}%`;
  }
});

const game = new MarioMotionGame({
  canvas: els.gameCanvas,
  onHudUpdate: (hud) => {
    els.hudStageLabel.textContent = `${hud.stageNum}판(${hud.stageStars || ''})`;
    els.hudStageTitle.textContent = hud.stageTitle;
    els.hudHeroEmoji.textContent = hud.heroEmoji;
    els.hudHeroName.textContent = hud.heroName;
    els.hudPowerState.textContent = hud.powerText;
    els.hudCoins.textContent = hud.coins;
    els.hudSteps.textContent = hud.steps;
    els.hudJumps.textContent = hud.jumps;
    els.hudProgress.textContent = `${hud.progress}%`;
  },
  onToast: (msg) => showToast(msg),
  onStageClear: ({ stageNum, isFinalStage, stats, character }) => {
    // 다음 판 번호를 브라우저에 자동 기억시켜 언제든 이어할 수 있게 합니다
    if (!isFinalStage) {
      appState.selectedStartStage = Math.min(TOTAL_STAGES, stageNum + 1);
      localStorage.setItem(STORAGE_STAGE_KEY, String(appState.selectedStartStage));
      updateStageSelectorUi();
    }
    openClearModal(stageNum, isFinalStage, stats, character);
  }
});

function updateStageSelectorUi() {
  const meta = getStageMeta(appState.selectedStartStage);
  els.stageSelectLabel.textContent = `${meta.emoji} ${meta.stageNum}판/${TOTAL_STAGES}판 (${meta.code} ${meta.title})`;
}

/* 매 프레임 웹캠 모션 값(앞으로/뒤로 방향 포함!)과 터치/키보드 입력을 하나로 합쳐 전달 */
function syncInputsLoop() {
  let speedRatio = 0;
  let moveDir = 1;
  let isCrouching = manualInput.crouchHeld;
  let jumpTriggered = false;

  // 1) 웹캠 모션 입력 반영 (거울 왼쪽 구역이면 moveDir = -1 뒤로 이동!)
  if (appState.useCamera && motion.active && !motion.isCalibrating) {
    if (motion.state.speedRatio > 0) {
      speedRatio = motion.state.speedRatio;
      moveDir = motion.state.moveDir;
    }
    if (motion.state.isCrouching) isCrouching = true;
    if (motion.consumeJumpTrigger()) jumpTriggered = true;
  }

  // 2) 터치 버튼 / 키보드 보조 입력 반영 (수동 버튼 입력이 있으면 최우선 반영)
  if (manualInput.leftHeld) {
    speedRatio = 0.78;
    moveDir = -1;
  } else if (manualInput.fastHeld) {
    speedRatio = 1.0;
    moveDir = 1;
  } else if (manualInput.slowHeld) {
    speedRatio = Math.max(speedRatio, 0.45);
    moveDir = 1;
  }

  if (manualInput.jumpQueued) {
    jumpTriggered = true;
    manualInput.jumpQueued = false;
  }

  if (game.running) {
    game.setControlInput({ speedRatio, moveDir, jumpTriggered, isCrouching });
  }

  requestAnimationFrame(syncInputsLoop);
}

/* ============================================================================
   2. 첫 화면 6종 캐릭터(마리오·루이지·피치·키노피오·요시·데이지) 카드 렌더링
   ============================================================================ */
function renderCharacterCards() {
  els.characterGrid.innerHTML = '';

  CHARACTERS.forEach((char) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `char-card ${char.id === appState.selectedCharId ? 'selected' : ''}`;
    btn.dataset.char = char.id;
    btn.setAttribute('role', 'radio');
    btn.setAttribute('aria-checked', String(char.id === appState.selectedCharId));

    // 귀여운 캐릭터 초상화 미니 캔버스 생성
    const portrait = document.createElement('canvas');
    portrait.width = 96;
    portrait.height = 96;
    portrait.className = 'char-portrait';
    const pCtx = portrait.getContext('2d');
    drawCharacterSprite(pCtx, char, {
      x: 48,
      y: 84,
      height: 62,
      facing: 1,
      walkPhase: 0.4
    });

    const tag = document.createElement('span');
    tag.className = 'char-tag';
    tag.textContent = char.tag;

    const name = document.createElement('strong');
    name.className = 'char-name';
    name.textContent = char.name;

    const perk = document.createElement('span');
    perk.className = 'char-perk';
    perk.textContent = char.perk;

    btn.append(portrait, tag, name, perk);

    btn.addEventListener('click', () => {
      sound.unlock();
      sound.playCoin();
      appState.selectedCharId = char.id;
      document.querySelectorAll('.char-card').forEach((el) => {
        const isSel = el.dataset.char === char.id;
        el.classList.toggle('selected', isSel);
        el.setAttribute('aria-checked', String(isSel));
      });
      sound.speak(char.cheerStart, true);
    });

    els.characterGrid.appendChild(btn);
  });
}

/* ============================================================================
   3. 모험 시작 & 2초 자동 키 맞춤 & 다음 판(1판->2판->3판->4판) 진행
   ============================================================================ */
async function beginAdventure(withCamera) {
  sound.unlock();
  appState.useCamera = withCamera;
  appState.currentStage = appState.selectedStartStage;

  els.introScreen.classList.remove('active');
  els.gameScreen.classList.add('active');
  els.clearModal.classList.add('hidden');

  const hero = getCharacterById(appState.selectedCharId);

  if (withCamera) {
    els.camWidget.classList.remove('hidden');
    els.recalibrateBtn.classList.remove('hidden');
    const ok = await motion.startCamera();

    if (ok) {
      game.startStage({
        character: hero,
        difficulty: appState.selectedDiff,
        stageNum: appState.currentStage,
        keepStats: false
      });
      runQuickCalibration();
      return;
    } else {
      showToast('📷 카메라를 찾을 수 없어 터치·키보드 모드로 시작해요!', 3200);
    }
  }

  // 카메라 없이 시작하거나 카메라 권한이 없는 경우
  appState.useCamera = false;
  els.camWidget.classList.add('hidden');
  els.recalibrateBtn.classList.add('hidden');
  game.startStage({
    character: hero,
    difficulty: appState.selectedDiff,
    stageNum: appState.currentStage,
    keepStats: false
  });
  showToast(`🎮 ${hero.name} ${appState.currentStage}판 출발! 아래 버튼이나 키보드로 달려 봐요!`);
  sound.speak(game.stage.theme.introVoice, true);
}

function runQuickCalibration() {
  els.calibrationModal.classList.remove('hidden');
  els.calibProgressBar.style.width = '0%';
  sound.speak('카메라 앞에 바르게 서 주세요! 키를 맞추고 있어요.', true);

  motion.startCalibration(
    1800,
    (ratio) => {
      els.calibProgressBar.style.width = `${Math.round(ratio * 100)}%`;
    },
    () => {
      els.calibrationModal.classList.add('hidden');
      showToast('✨ 키 맞춤 완료! 제자리에서 뛰면 달리고, 위로 폴짝 뛰면 점프해요!');
      sound.playPowerUp();
      sound.speak(game.stage.theme.introVoice, true);
    }
  );
}

function returnToHome() {
  game.stop();
  motion.stopCamera();
  stopConfetti();
  els.clearModal.classList.add('hidden');
  els.calibrationModal.classList.add('hidden');
  els.gameScreen.classList.remove('active');
  els.introScreen.classList.add('active');
  els.recalibrateBtn.classList.add('hidden');
}

/* 판 클리어 축하 모달 열기 & 다음 판 버튼 설정 */
function openClearModal(stageNum, isFinalStage, stats, character) {
  launchConfetti();
  els.resCoins.textContent = `${stats.coins}개`;
  els.resSteps.textContent = `${stats.steps}보`;
  els.resJumps.textContent = `${stats.jumps}회`;
  els.resStomps.textContent = `${stats.stomps}마리`;

  if (isFinalStage) {
    els.clearTitle.textContent = `🏆 30판 올클리어! ${character.name} 전설의 챔피언!`;
    els.clearSubtitle.textContent = '1판 푸른 초원부터 마지막 30판 대마왕 쿠파 성까지 모두 정복했어요!';
    els.nextStageBtn.textContent = '🌟 1판부터 다시 새 모험!';
  } else {
    const nextMeta = getStageMeta(stageNum + 1);
    els.clearTitle.textContent = `🎉 ${stageNum}판 성공! 멋지게 골인했어요!`;
    els.clearSubtitle.textContent = `다음 ${stageNum + 1}판(${nextMeta.code} ${nextMeta.title})은 더 스릴 넘쳐요!`;
    els.nextStageBtn.textContent = `➡️ 다음 판(${stageNum + 1}판 / ${TOTAL_STAGES}판) 출발!`;
  }

  els.clearModal.classList.remove('hidden');
}

/* ============================================================================
   4. 색종이 폭죽(Confetti) 연출
   ============================================================================ */
let confettiRaf = null;
function launchConfetti() {
  const canvas = els.confettiCanvas;
  const ctx = canvas.getContext('2d');
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;

  const palette = ['#FFB703', '#E52521', '#22C55E', '#2563EB', '#F472B6', '#A855F7'];
  const pieces = Array.from({ length: 110 }, () => ({
    x: Math.random() * canvas.width,
    y: -20 - Math.random() * canvas.height * 0.5,
    w: 9 + Math.random() * 7,
    h: 12 + Math.random() * 8,
    vx: (Math.random() - 0.5) * 4,
    vy: 2.5 + Math.random() * 4.5,
    rot: Math.random() * Math.PI,
    vRot: (Math.random() - 0.5) * 0.16,
    color: palette[Math.floor(Math.random() * palette.length)]
  }));

  let frames = 0;
  const step = () => {
    frames++;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    pieces.forEach((p) => {
      p.x += p.vx;
      p.y += p.vy;
      p.rot += p.vRot;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      ctx.restore();
    });
    if (frames < 220) {
      confettiRaf = requestAnimationFrame(step);
    } else {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
  };
  stopConfetti();
  confettiRaf = requestAnimationFrame(step);
}

function stopConfetti() {
  if (confettiRaf) {
    cancelAnimationFrame(confettiRaf);
    confettiRaf = null;
  }
  const ctx = els.confettiCanvas.getContext('2d');
  ctx.clearRect(0, 0, els.confettiCanvas.width, els.confettiCanvas.height);
}

/* ============================================================================
   5. 버튼, 터치 패드, 키보드, 선생님 도구 이벤트 바인딩
   ============================================================================ */
function bindEvents() {
  // 왼쪽 위 앱 로고 클릭 -> 항상 첫 화면으로 이동
  els.brandHomeBtn.addEventListener('click', () => {
    sound.playCoin();
    returnToHome();
  });

  // 난이도 카드 선택
  els.difficultyGrid.querySelectorAll('.diff-card').forEach((card) => {
    card.addEventListener('click', () => {
      sound.unlock();
      sound.playCoin();
      appState.selectedDiff = card.dataset.diff;
      els.difficultyGrid.querySelectorAll('.diff-card').forEach((c) => {
        const isSel = c === card;
        c.classList.toggle('selected', isSel);
        c.setAttribute('aria-checked', String(isSel));
      });
    });
  });

  // 마이크로소프트 응원 목소리(여자 · 아이 · 남자) UI 동기화 도우미
  const syncVoiceUi = (profile) => {
    els.voiceCycleBtn.textContent = `🎤 목소리: ${profile.shortLabel}`;
    els.voiceGrid.querySelectorAll('.voice-card').forEach((card) => {
      const isSel = card.dataset.voice === profile.id;
      card.classList.toggle('selected', isSel);
      card.setAttribute('aria-checked', String(isSel));
    });
  };

  // 첫 화면 목소리 카드 클릭
  els.voiceGrid.querySelectorAll('.voice-card').forEach((card) => {
    card.addEventListener('click', () => {
      sound.unlock();
      const profile = sound.setVoiceType(card.dataset.voice, true);
      syncVoiceUi(profile);
    });
  });

  // 상단 도구 바 목소리 전환 버튼 클릭
  els.voiceCycleBtn.addEventListener('click', () => {
    sound.unlock();
    const profile = sound.cycleVoiceType(true);
    syncVoiceUi(profile);
    showToast(`응원 목소리가 '${profile.label}'(으)로 바뀌었어요!`);
  });

  // 첫 화면 시작 스테이지(1판~30판) 좌우 선택 버튼
  els.stagePrevBtn.addEventListener('click', () => {
    sound.unlock();
    sound.playCoin();
    appState.selectedStartStage =
      appState.selectedStartStage <= 1 ? TOTAL_STAGES : appState.selectedStartStage - 1;
    localStorage.setItem(STORAGE_STAGE_KEY, String(appState.selectedStartStage));
    updateStageSelectorUi();
  });

  els.stageNextBtn.addEventListener('click', () => {
    sound.unlock();
    sound.playCoin();
    appState.selectedStartStage =
      appState.selectedStartStage >= TOTAL_STAGES ? 1 : appState.selectedStartStage + 1;
    localStorage.setItem(STORAGE_STAGE_KEY, String(appState.selectedStartStage));
    updateStageSelectorUi();
  });

  // 시작 버튼 2종
  els.startWithCamBtn.addEventListener('click', () => beginAdventure(true));
  els.startTouchOnlyBtn.addEventListener('click', () => beginAdventure(false));

  // 키 맞춤 건너뛰기 / 다시 맞추기
  els.skipCalibBtn.addEventListener('click', () => {
    motion.finishCalibration();
    els.calibrationModal.classList.add('hidden');
    showToast('🏃 바로 출발합니다! 신나게 달려 봐요!');
  });
  els.recalibrateBtn.addEventListener('click', () => {
    if (appState.useCamera && motion.active) runQuickCalibration();
  });

  // 선생님 도구 바: 민감도, 카메라 거울 가리기, 응원 TTS, 효과음, 다크모드
  els.sensitivityBtn.addEventListener('click', () => {
    const preset = motion.cycleSensitivity();
    els.sensitivityBtn.textContent = `🏃 민감도: ${preset.label.split('(')[0]}`;
    showToast(`모션 민감도가 '${preset.label}'(으)로 설정되었어요!`);
  });

  els.camPrivacyBtn.addEventListener('click', () => {
    appState.camMirrorVisible = !appState.camMirrorVisible;
    els.camHiddenCover.classList.toggle('hidden', appState.camMirrorVisible);
    els.camPrivacyBtn.textContent = appState.camMirrorVisible ? '📷 거울 보기: ON' : '🛡️ 거울 가림';
  });

  els.ttsToggleBtn.addEventListener('click', () => {
    sound.ttsEnabled = !sound.ttsEnabled;
    if (!sound.ttsEnabled) sound.stopSpeaking();
    els.ttsToggleBtn.setAttribute('aria-pressed', String(sound.ttsEnabled));
    els.ttsToggleBtn.textContent = sound.ttsEnabled ? '🗣️ 응원: ON' : '🗣️ 응원: OFF';
  });

  els.bgmToggleBtn.addEventListener('click', () => {
    sound.unlock();
    const enabled = sound.toggleBgm(game.running);
    els.bgmToggleBtn.setAttribute('aria-pressed', String(enabled));
    els.bgmToggleBtn.textContent = enabled ? '🎵 배경음: ON' : '🔇 배경음: OFF';
  });

  els.sfxToggleBtn.addEventListener('click', () => {
    sound.sfxEnabled = !sound.sfxEnabled;
    els.sfxToggleBtn.setAttribute('aria-pressed', String(sound.sfxEnabled));
    els.sfxToggleBtn.textContent = sound.sfxEnabled ? '🔊 효과음: ON' : '🔇 효과음: OFF';
  });

  els.themeToggleBtn.addEventListener('click', () => {
    const html = document.documentElement;
    const next = html.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    html.setAttribute('data-theme', next);
    els.themeToggleBtn.textContent = next === 'dark' ? '☀️' : '🌙';
  });

  // 현재 판 다시 시작
  els.restartStageBtn.addEventListener('click', () => {
    const hero = getCharacterById(appState.selectedCharId);
    game.startStage({
      character: hero,
      difficulty: appState.selectedDiff,
      stageNum: appState.currentStage,
      keepStats: false
    });
    showToast(`🔄 ${appState.currentStage}판을 처음부터 다시 달려요!`);
  });

  // 클리어 모달: 다음 판으로 출발 / 이 판 한 번 더 / 캐릭터 바꾸기
  els.nextStageBtn.addEventListener('click', () => {
    stopConfetti();
    els.clearModal.classList.add('hidden');
    const isFinal = appState.currentStage >= TOTAL_STAGES;
    appState.currentStage = isFinal ? 1 : appState.currentStage + 1;
    const hero = getCharacterById(appState.selectedCharId);
    game.startStage({
      character: hero,
      difficulty: appState.selectedDiff,
      stageNum: appState.currentStage,
      keepStats: !isFinal // 다음 판으로 갈 때 슈퍼버섯 큰 몸과 누적 동전을 그대로 이어서 진행!
    });
    showToast(`🗺️ ${appState.currentStage}판 '${game.stage.theme.title}' 출발!`);
    sound.speak(game.stage.theme.introVoice, true);
  });

  els.playAgainBtn.addEventListener('click', () => {
    stopConfetti();
    els.clearModal.classList.add('hidden');
    const hero = getCharacterById(appState.selectedCharId);
    game.startStage({
      character: hero,
      difficulty: appState.selectedDiff,
      stageNum: appState.currentStage,
      keepStats: false
    });
  });

  els.changeHeroBtn.addEventListener('click', () => {
    returnToHome();
  });

  // 전자칠판 터치 보조 버튼 홀드 바인딩
  const bindHoldButton = (btn, field) => {
    const startHold = (e) => {
      e.preventDefault();
      sound.unlock();
      manualInput[field] = true;
      btn.classList.add('active');
    };
    const endHold = () => {
      manualInput[field] = false;
      btn.classList.remove('active');
    };
    btn.addEventListener('pointerdown', startHold);
    btn.addEventListener('pointerup', endHold);
    btn.addEventListener('pointerleave', endHold);
    btn.addEventListener('pointercancel', endHold);
  };

  bindHoldButton(els.btnMoveBack, 'leftHeld');
  bindHoldButton(els.btnWalkSlow, 'slowHeld');
  bindHoldButton(els.btnRunFast, 'fastHeld');
  bindHoldButton(els.btnCrouchPipe, 'crouchHeld');

  els.btnJumpUp.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    sound.unlock();
    manualInput.jumpQueued = true;
    els.btnJumpUp.classList.add('active');
    setTimeout(() => els.btnJumpUp.classList.remove('active'), 160);
  });

  // 키보드 조작 지원 (오른쪽 방향키: 달리기, Shift+오른쪽: 천천히, 위/스페이스: 점프, 아래: 터널 앉기)
  window.addEventListener('keydown', (e) => {
    if (e.code === 'ArrowRight' || e.code === 'KeyD') {
      if (e.shiftKey) manualInput.slowHeld = true;
      else manualInput.fastHeld = true;
    } else if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
      manualInput.leftHeld = true;
    } else if (e.code === 'ArrowDown' || e.code === 'KeyS') {
      manualInput.crouchHeld = true;
    } else if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
      if (!e.repeat) manualInput.jumpQueued = true;
    }
  });

  window.addEventListener('keyup', (e) => {
    if (e.code === 'ArrowRight' || e.code === 'KeyD') {
      manualInput.fastHeld = false;
      manualInput.slowHeld = false;
    } else if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
      manualInput.leftHeld = false;
    } else if (e.code === 'ArrowDown' || e.code === 'KeyS') {
      manualInput.crouchHeld = false;
    }
  });
}

/* 앱 초기화 실행 */
renderCharacterCards();
updateStageSelectorUi();
bindEvents();
requestAnimationFrame(syncInputsLoop);
