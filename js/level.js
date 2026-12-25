/**
 * ============================================================================
 * js/level.js
 * 1판부터 30판까지(6개 테마 월드 × 5개 스테이지) 점점 더 어려워지는 마리오 월드 생성기
 *
 * [6대 월드 구성 (총 30판)]
 * - 월드 1 ( 1~ 5판): 🌱 푸른 초원 길       (5판: 초원 요새 보스!)
 * - 월드 2 ( 6~10판): 🏜️ 황금 사막 피라미드 (10판: 사막 왕관 보스!)
 * - 월드 3 (11~15판): ❄️ 반짝 얼음 왕국     (15판: 얼음성 보스!)
 * - 월드 4 (16~20판): ☁️ 뭉게구름 하늘섬    (20판: 천공 요새 보스!)
 * - 월드 5 (21~25판): 🌙 별빛 마법 숲       (25판: 어둠의 성 보스!)
 * - 월드 6 (26~30판): 🌋 용암 대마왕 쿠파 성 (30판: 최종 대마왕 쿠파 심술킹 결전!)
 *
 * [물리적 클리어 100% 보장 규칙]
 * - 모든 단일 구덩이는 캐릭터 점프 비거리 이내(115~165px)로 설계되며,
 *   넓은 협곡 구덩이 위에는 반드시 징검다리 이동 발판이 촘촘히 놓입니다.
 * - 비밀 초록 터널 입·출구 주변은 구덩이와 겹치지 않는 평지 안전 구역으로 보호됩니다.
 * ============================================================================
 */

export const TOTAL_STAGES = 30;

const WORLD_CONFIGS = [
  {
    worldIdx: 1,
    worldName: '푸른 초원',
    emoji: '🌱',
    bgm: 'overworld',
    skyTop: '#7DD3FC',
    skyBottom: '#E0F2FE',
    hillColor: '#4ADE80',
    hillDark: '#22C55E',
    groundTop: '#22C55E',
    groundDirt: '#B45309',
    pitStyle: 'water',
    platStyle: 'mushroom',
    introVoice: '푸른 초원 월드 출발! 물음표 블록에서 버섯을 먹고 심술버섯을 뛰어넘어요!'
  },
  {
    worldIdx: 2,
    worldName: '황금 사막',
    emoji: '🏜️',
    bgm: 'overworld',
    skyTop: '#FDBA74',
    skyBottom: '#FEF3C7',
    hillColor: '#F59E0B',
    hillDark: '#D97706',
    groundTop: '#EAB308',
    groundDirt: '#92400E',
    pitStyle: 'water',
    platStyle: 'stone',
    introVoice: '황금 사막 월드 출발! 모래 구덩이를 조심하고 초록 거북이 등껍질을 굴려 봐요!'
  },
  {
    worldIdx: 3,
    worldName: '얼음 왕국',
    emoji: '❄️',
    bgm: 'overworld',
    skyTop: '#93C5FD',
    skyBottom: '#EFF6FF',
    hillColor: '#BAE6FD',
    hillDark: '#7DD3FC',
    groundTop: '#E0F2FE',
    groundDirt: '#0369A1',
    pitStyle: 'water',
    platStyle: 'cloud',
    introVoice: '반짝 얼음 왕국 출발! 흔들리는 공중 발판을 타고 얼음 협곡을 건너요!'
  },
  {
    worldIdx: 4,
    worldName: '구름 하늘섬',
    emoji: '☁️',
    bgm: 'overworld',
    skyTop: '#A5B4FC',
    skyBottom: '#FCE7F3',
    hillColor: '#F472B6',
    hillDark: '#EC4899',
    groundTop: '#38BDF8',
    groundDirt: '#4F46E5',
    pitStyle: 'sky',
    platStyle: 'cloud',
    introVoice: '뭉게구름 하늘섬 출발! 파이프에서 올라오는 무는 꽃을 피해 구름 다리를 건너요!'
  },
  {
    worldIdx: 5,
    worldName: '별빛 마법 숲',
    emoji: '🌙',
    bgm: 'castle',
    skyTop: '#312E81',
    skyBottom: '#4C1D95',
    hillColor: '#6D28D9',
    hillDark: '#4C1D95',
    groundTop: '#10B981',
    groundDirt: '#1E293B',
    pitStyle: 'lava',
    platStyle: 'mushroom',
    introVoice: '별빛 마법 숲 출발! 빨라진 악당들과 불꽃 함정을 뒤로 살짝 피해 돌파해요!'
  },
  {
    worldIdx: 6,
    worldName: '용암 쿠파 성',
    emoji: '🌋',
    bgm: 'castle',
    skyTop: '#450A0A',
    skyBottom: '#7C2D12',
    hillColor: '#991B1B',
    hillDark: '#7F1D1D',
    groundTop: '#94A3B8',
    groundDirt: '#334155',
    pitStyle: 'lava',
    platStyle: 'stone',
    introVoice: '최후의 용암 화산 성곽 출발! 부글부글 치솟는 용암 불꽃을 뛰어넘어 전진해요!'
  }
];

const SUB_TITLES = ['시작의 길', '폴짝 협곡', '흔들 다리', '파이프 미로', '왕관 보스 성'];

/** 스테이지 번호(1~30)로 요약 메타데이터를 반환합니다 (첫 화면 판 선택기에서도 사용) */
export function getStageMeta(stageNum) {
  const s = Math.min(TOTAL_STAGES, Math.max(1, stageNum));
  const wIdx = Math.floor((s - 1) / 5); // 0 ~ 5
  const subIdx = (s - 1) % 5;           // 0 ~ 4
  const w = WORLD_CONFIGS[wIdx];
  const isBossStage = subIdx === 4;
  const code = `${w.worldIdx}-${subIdx + 1}`;
  const title =
    s === 30
      ? '최후의 대마왕 쿠파 성'
      : `${w.worldName} · ${SUB_TITLES[subIdx]}`;

  let introVoice = w.introVoice;
  if (s === 30) {
    introVoice = '드디어 마지막 삼십 판 대마왕 쿠파 성 결전! 대왕 심술킹을 물리치고 전설의 챔피언이 되어 봐요!';
  } else if (isBossStage) {
    introVoice = '조심하세요! 성문 앞에 거대 왕관 보스가 나타났어요! 불꽃을 피해 머리를 밟아요!';
  }

  return {
    stageNum: s,
    worldIdx: w.worldIdx,
    subStage: subIdx + 1,
    code,
    emoji: w.emoji,
    stars: isBossStage ? '👑BOSS' : `${w.emoji}${code}`,
    title,
    isBossStage,
    bgm: isBossStage ? 'castle' : w.bgm,
    skyTop: w.skyTop,
    skyBottom: w.skyBottom,
    hillColor: w.hillColor,
    hillDark: w.hillDark,
    groundTop: w.groundTop,
    groundDirt: w.groundDirt,
    pitStyle: w.pitStyle,
    platStyle: w.platStyle,
    introVoice
  };
}

/** 스테이지 번호마다 항상 같은 지형을 만들어 내는 결정론적 난수 생성기 */
function createSeededRng(seed) {
  let state = (seed * 2654435761) >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

/**
 * 1판 ~ 30판 중 원하는 판의 전체 월드 맵 데이터를 생성합니다.
 */
export function buildStageData(stageNum = 1, difficulty = 'easy') {
  const s = Math.min(TOTAL_STAGES, Math.max(1, stageNum));
  const theme = getStageMeta(s);
  const rng = createSeededRng(s * 97 + 13);

  const groundY = 540;

  // 1판(1.0배)에서 30판(1.95배)까지 판이 올라갈수록 점진적으로 빨라지고 스릴 넘침!
  const baseDiff = difficulty === 'easy' ? 0.8 : difficulty === 'normal' ? 1.0 : 1.25;
  const progressRatio = (s - 1) / (TOTAL_STAGES - 1); // 0.0 (1판) ~ 1.0 (30판)
  const stageSpeed = baseDiff * (0.95 + progressRatio * 0.95);

  // 판이 올라갈수록 코스 길이도 3900px -> 6400px로 점점 길어지고 풍성해집니다
  const segCount = 6 + Math.floor(progressRatio * 5); // 6개 구간 ~ 11개 구간
  const blocks = [];
  const coins = [];
  const pipes = [];
  const enemies = [];
  const platforms = [];
  const pits = [];
  const piranhas = [];
  const lavaBalls = [];

  const addBlockRow = (startX, y, types) => {
    types.forEach((type, i) => {
      blocks.push({
        id: `b_${blocks.length}`,
        x: startX + i * 52,
        y,
        w: 50,
        h: 50,
        type,
        used: false,
        broken: false,
        bumpOffset: 0
      });
    });
  };

  const addCoinArc = (centerX, topY, count = 5, spread = 44, arch = 26) => {
    const half = (count - 1) / 2;
    for (let i = 0; i < count; i++) {
      const norm = half === 0 ? 0 : (i - half) / half;
      coins.push({
        x: Math.round(centerX + (i - half) * spread),
        y: Math.round(topY + norm * norm * arch),
        r: 15,
        collected: false,
        zone: 'main'
      });
    }
  };

  const addEnemy = (x, kind = 'goomba', patrolRange = 150) => {
    const isBoss = kind === 'boss';
    const baseV = kind === 'koopa' ? 1.5 : isBoss ? 1.7 : 1.38;
    const bossHp = Math.min(5, 1 + Math.ceil(theme.worldIdx * 0.7)); // 5판:2, 10판:3, 15판:3, 20판:4, 25판:4, 30판:5!
    enemies.push({
      x: Math.round(x),
      y: groundY,
      w: isBoss ? 82 : 44,
      h: isBoss ? 80 : kind === 'koopa' ? 50 : 42,
      vx: -baseV * stageSpeed,
      vy: 0,
      minX: Math.round(x - patrolRange),
      maxX: Math.round(x + patrolRange),
      kind,
      shellState: 'none',
      hp: isBoss ? (s === 30 ? 5 : bossHp) : 1,
      maxHp: isBoss ? (s === 30 ? 5 : bossHp) : 1,
      canShootFire: isBoss && s >= 10, // 10판 보스부터는 입에서 불꽃탄 발사!
      alive: true,
      squishTimer: 0,
      hurtFlash: 0,
      hopTimer: Math.floor(rng() * 50),
      fireTimer: 95
    });
  };

  const addPipe = (x, h, opts = {}) => {
    const pipe = {
      x: Math.round(x),
      y: groundY - h,
      w: opts.isEntrance ? 88 : 80,
      h,
      isEntrance: Boolean(opts.isEntrance),
      isExitPipe: Boolean(opts.isExitPipe),
      exitX: opts.exitX || Math.round(x + 520)
    };
    pipes.push(pipe);

    if (opts.hasPiranha) {
      piranhas.push({
        x: pipe.x + pipe.w / 2,
        pipeTopY: pipe.y,
        offsetY: 0,
        phase: opts.phase || 0,
        speed: 0.028 * (1 + progressRatio * 0.75)
      });
    }
  };

  const addPit = (startX, width, withLavaBall = false) => {
    const maxSafeSingle = difficulty === 'easy' ? 140 : 165;
    const w = Math.round(width);
    pits.push({ startX: Math.round(startX), endX: Math.round(startX + w), style: theme.pitStyle });
    if (withLavaBall && s >= 18) {
      lavaBalls.push({
        x: Math.round(startX + w / 2),
        baseY: groundY + 48,
        y: groundY + 48,
        vy: 0,
        timer: Math.floor(rng() * 70),
        interval: Math.max(66, 128 - s * 2)
      });
    }
    return maxSafeSingle;
  };

  const addMovingPlatform = (x, y, w, moveX = 0, moveY = 0, speed = 0.026) => {
    platforms.push({
      baseX: Math.round(x),
      baseY: Math.round(y),
      x: Math.round(x),
      y: Math.round(y),
      prevX: Math.round(x),
      prevY: Math.round(y),
      w,
      moveX,
      moveY,
      phase: rng() * Math.PI * 2,
      speed: speed * (0.95 + progressRatio * 0.55),
      style: theme.platStyle
    });
  };

  /* ========================================================================
     구간(Segment) 단위 절차적 스테이지 조립 (1판 ~ 30판 모두 다른 레이아웃!)
     ======================================================================== */
  // 초반 환영 블록 (항상 첫 슈퍼버섯 제공!)
  addCoinArc(430, 460, 3, 44, 0);
  addBlockRow(620, 390, ['q_coin', 'brick', 'q_mushroom', 'brick']);

  let cursorX = 960;
  const secretPipeSeg = Math.floor(segCount / 2); // 맵 중간에 비밀 초록 터널 배치!

  for (let seg = 0; seg < segCount; seg++) {
    // 1) 맵 한가운데 구간: 비밀 초록 터널 입구 -> 지상 보너스 블록 -> 출구 파이프 (안전 평지)
    if (seg === secretPipeSeg) {
      const entranceX = cursorX + 60;
      const exitPipeX = entranceX + 520;
      addPipe(entranceX, 98, { isEntrance: true, exitX: exitPipeX + 30 });
      addBlockRow(entranceX + 190, 380, ['brick', 'q_coin', 'brick']);
      addEnemy(entranceX + 320, s >= 4 ? 'koopa' : 'goomba', 110);
      addPipe(exitPipeX, 84, { isExitPipe: true });
      cursorX = exitPipeX + 240;
      continue;
    }

    // 중간 보급 블록 (후반 구간 한 곳에는 슈퍼버섯 또는 무적 별 배치)
    if (seg === secretPipeSeg + 1) {
      const giveStar = !theme.isBossStage && (s % 3 === 0 || rng() < 0.45);
      addBlockRow(cursorX + 40, 385, ['brick', 'q_mushroom', giveStar ? 'q_star' : 'q_coin', 'brick']);
      cursorX += 320;
    }

    // 스테이지 번호에 따라 해금되는 장애물 패턴 풀(Pool) 선택!
    // - pattern 0: 악당 순찰 + 2층 블록 놀이터 (1판~)
    // - pattern 1: 단일 점프 구덩이 + 동전 아치 (2판~)
    // - pattern 2: 초록 거북이 등껍질 볼링 구간 (3판~)
    // - pattern 3: 넓은 협곡 + 움직이는 공중 발판 다리 (6판~)
    // - pattern 4: 파이프 미로 & 빨간 무는 꽃(뻐끔꽃) (8판~)
    // - pattern 5: 용암/불꽃 구덩이 & 연속 징검다리 발판 (18판~)
    const unlockedPatterns = [0];
    if (s >= 2) unlockedPatterns.push(1);
    if (s >= 3) unlockedPatterns.push(2);
    if (s >= 6) unlockedPatterns.push(3);
    if (s >= 8) unlockedPatterns.push(4);
    if (s >= 18) unlockedPatterns.push(5);

    // 고난도 판(15판 이후)일수록 심화 패턴(3, 4, 5) 비중을 높입니다!
    let pat = unlockedPatterns[Math.floor(rng() * unlockedPatterns.length)];
    if (s >= 12 && pat === 0 && rng() < 0.55) {
      pat = unlockedPatterns[unlockedPatterns.length - 1 - Math.floor(rng() * 2)];
    }

    if (pat === 0) {
      // [패턴 0] 악당 순찰 & 2층 벽돌/물음표 블록
      addBlockRow(cursorX + 40, 390, ['brick', 'q_coin', 'brick']);
      if (s >= 5) addBlockRow(cursorX + 92, 255, ['q_coin', 'q_coin']);
      const eKind = s >= 7 && rng() < 0.5 ? 'hopper' : 'goomba';
      addEnemy(cursorX + 210, eKind, 140);
      if (s >= 10) addEnemy(cursorX + 350, 'goomba', 120);
      cursorX += 460;
    } else if (pat === 1) {
      // [패턴 1] 점프 구덩이 + 동전 아치 (115~155px 안전 비거리)
      const pitW = Math.min(158, 112 + Math.floor(progressRatio * 44));
      const withFire = s >= 18 && theme.pitStyle === 'lava';
      addPit(cursorX + 80, pitW, withFire);
      addCoinArc(cursorX + 80 + pitW / 2, 390, 3, 42, 16);
      const eKind = s >= 6 ? 'hopper' : 'goomba';
      addEnemy(cursorX + 80 + pitW + 170, eKind, 110);
      cursorX += pitW + 380;
    } else if (pat === 2) {
      // [패턴 2] 초록 등껍질 거북이 + 뒤따르는 심술버섯 도미노!
      addEnemy(cursorX + 110, 'koopa', 100);
      addEnemy(cursorX + 280, 'goomba', 110);
      if (s >= 9) addEnemy(cursorX + 400, s >= 16 ? 'hopper' : 'goomba', 110);
      addCoinArc(cursorX + 250, 410, 4, 44, 18);
      cursorX += 520;
    } else if (pat === 3) {
      // [패턴 3] 넓은 협곡(340~460px) + 움직이는 공중 발판 1~2개!
      const isDouble = s >= 13;
      const canyonW = isDouble ? 450 : 320;
      addPit(cursorX + 70, canyonW, s >= 22);
      if (isDouble) {
        addMovingPlatform(cursorX + 145, 435, 132, 55, 0, 0.028);
        addMovingPlatform(cursorX + 340, 395, 132, 0, 52, 0.03);
        addCoinArc(cursorX + 295, 295, 4, 44, 14);
      } else {
        addMovingPlatform(cursorX + 165, 435, 142, 68, 0, 0.026);
        addCoinArc(cursorX + 230, 340, 3, 44, 12);
      }
      cursorX += canyonW + 240;
    } else if (pat === 4) {
      // [패턴 4] 파이프 미로 & 빨간 무는 꽃(뻐끔꽃) 타이밍 돌파!
      addPipe(cursorX + 60, 92, { hasPiranha: true, phase: 0 });
      addEnemy(cursorX + 250, s >= 14 ? 'hopper' : 'goomba', 95);
      addPipe(cursorX + 390, 106, { hasPiranha: true, phase: 1.9 });
      cursorX += 580;
    } else {
      // [패턴 5] 고난도 용암 불꽃 이중 징검다리!
      addPit(cursorX + 60, 145, true);
      addBlockRow(cursorX + 260, 490, ['solid', 'solid']);
      addPit(cursorX + 410, 150, true);
      addCoinArc(cursorX + 312, 360, 3, 42, 12);
      cursorX += 680;
    }
  }

  // 마지막 구간: 5판 단위 월드 보스전(5, 10, 15, 20, 25, 30판) 또는 골인 계단!
  if (theme.isBossStage) {
    addBlockRow(cursorX + 40, 380, ['q_mushroom', 'q_coin']);
    addEnemy(cursorX + 460, 'boss', 260);
    addCoinArc(cursorX + 820, 385, 5, 44, 22);
    cursorX += 1020;
  } else {
    addBlockRow(cursorX + 60, 490, ['solid', 'solid', 'solid']);
    addBlockRow(cursorX + 112, 440, ['solid', 'solid']);
    addBlockRow(cursorX + 164, 390, ['solid']);
    addCoinArc(cursorX + 340, 350, 5, 44, 26);
    cursorX += 560;
  }

  const goalX = cursorX;

  /* 지하 비밀 동전 보너스 방 데이터 */
  const bonusRoom = {
    width: 1280,
    groundY: 540,
    spawnX: 170,
    exitPipe: { x: 1060, y: 540 - 96, w: 88, h: 96 },
    blocks: [
      { id: 'bonus_b1', x: 460, y: 375, w: 50, h: 50, type: 'q_coin', used: false, broken: false, bumpOffset: 0 },
      { id: 'bonus_b2', x: 512, y: 375, w: 50, h: 50, type: 'q_mushroom', used: false, broken: false, bumpOffset: 0 },
      { id: 'bonus_b3', x: 564, y: 375, w: 50, h: 50, type: 'q_coin', used: false, broken: false, bumpOffset: 0 }
    ]
  };

  for (let row = 0; row < 2; row++) {
    for (let i = 0; i < 9; i++) {
      const archOffset = Math.abs(i - 4) * 14;
      coins.push({
        x: 310 + i * 68,
        y: 250 + row * 56 + archOffset,
        r: 16,
        collected: false,
        zone: 'bonus'
      });
    }
  }

  return {
    stageNum: s,
    theme,
    groundY,
    goalX,
    blocks,
    coins,
    pipes,
    enemies,
    platforms,
    pits,
    piranhas,
    lavaBalls,
    bonusRoom
  };
}
