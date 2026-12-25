/**
 * ============================================================================
 * js/level.js
 * 판을 깨면 점점 다음 판으로 넘어가는 4단계 마리오 월드 스테이지 생성 모듈
 *
 * [수록된 4개의 판(스테이지)]
 * - 1판: 산들산들 초원 길 (슈퍼버섯 블록 + 첫 번째 초록 터널 비밀방 + 느긋한 심술버섯)
 * - 2판: 노을빛 벽돌 언덕 (2층 벽돌 길 + 무적 스타 블록 + 쌍둥이 터널 + 활발한 심술버섯)
 * - 3판: 뭉게구름 무지개 섬 (알록달록 버섯 구름 다리 + 통통 점프 심술버섯 + 황금 동전 아치)
 * - 4판: 두근두근 대마왕 성 (성곽 붉은 카펫 + 무적 스타 질주 + 왕관 쓴 대왕 심술버섯 대결!)
 *
 * [유치원 맞춤 배려]
 * - 구덩이에 빠져 죽는 함정 없이 바닥이 안전하게 이어져 있어 아이가 좌절하지 않습니다.
 * - 난이도(easy / normal / hard)에 따라 악당의 이동 속도와 등장 수가 자동 조절됩니다.
 * ============================================================================
 */

export const TOTAL_STAGES = 4;

export const STAGE_THEMES = [
  {
    stageNum: 1,
    code: '1-1',
    title: '산들산들 초원 길',
    skyTop: '#7DD3FC',
    skyBottom: '#E0F2FE',
    hillColor: '#4ADE80',
    hillDark: '#22C55E',
    groundTop: '#22C55E',
    groundDirt: '#B45309',
    castleStyle: 'meadow',
    introVoice: '1판 산들산들 초원 길! 물음표 블록을 깨서 버섯을 먹고 초록 터널에도 들어가 봐요!'
  },
  {
    stageNum: 2,
    code: '1-2',
    title: '노을빛 벽돌 언덕',
    skyTop: '#FDBA74',
    skyBottom: '#FEF3C7',
    hillColor: '#F59E0B',
    hillDark: '#D97706',
    groundTop: '#65A30D',
    groundDirt: '#92400E',
    castleStyle: 'sunset',
    introVoice: '2판 노을빛 벽돌 언덕! 커진 몸으로 벽돌을 부수고 반짝이는 무적 별도 찾아봐요!'
  },
  {
    stageNum: 3,
    code: '1-3',
    title: '뭉게구름 무지개 섬',
    skyTop: '#A5B4FC',
    skyBottom: '#FCE7F3',
    hillColor: '#F472B6',
    hillDark: '#EC4899',
    groundTop: '#38BDF8',
    groundDirt: '#4F46E5',
    castleStyle: 'sky',
    introVoice: '3판 뭉게구름 무지개 섬! 통통 튀는 버섯 악당을 밟고 구름 다리 동전을 모아 봐요!'
  },
  {
    stageNum: 4,
    code: '1-4',
    title: '두근두근 대마왕 성',
    skyTop: '#312E81',
    skyBottom: '#581C87',
    hillColor: '#4C1D95',
    hillDark: '#3B0764',
    groundTop: '#DC2626',
    groundDirt: '#475569',
    castleStyle: 'fortress',
    introVoice: '마지막 4판 대마왕 성! 왕관 쓴 대왕 심술버섯을 물리치고 황금 깃발을 잡아요!'
  }
];

/**
 * 스테이지 번호(1~4)와 난이도('easy' | 'normal' | 'hard')에 맞는 월드 데이터를 생성합니다.
 */
export function buildStageData(stageNum = 1, difficulty = 'easy') {
  const idx = Math.min(TOTAL_STAGES, Math.max(1, stageNum)) - 1;
  const theme = STAGE_THEMES[idx];

  // 바닥 기준 Y좌표 (캔버스 높이 640px 중 바닥 표면은 Y = 540)
  const groundY = 540;
  const diffSpeed = difficulty === 'easy' ? 0.72 : difficulty === 'normal' ? 1.0 : 1.28;

  const blocks = [];
  const coins = [];
  const pipes = [];
  const enemies = [];
  const platforms = []; // 공중 버섯/구름 발판

  let goalX = 4200;

  // 블록 묶음을 가로로 편리하게 배치하는 도우미 함수
  const addBlockRow = (startX, y, types) => {
    types.forEach((type, i) => {
      blocks.push({
        id: `b_${blocks.length}`,
        x: startX + i * 52,
        y,
        w: 50,
        h: 50,
        type,          // 'brick' | 'q_coin' | 'q_mushroom' | 'q_star' | 'solid'
        used: false,
        broken: false,
        bumpOffset: 0
      });
    });
  };

  // 동전 아치 또는 가로줄을 배치하는 도우미 함수
  const addCoinArc = (centerX, topY, count = 5, spread = 46, arch = 32) => {
    const half = (count - 1) / 2;
    for (let i = 0; i < count; i++) {
      const norm = half === 0 ? 0 : (i - half) / half; // -1 ~ 1
      coins.push({
        x: centerX + (i - half) * spread,
        y: topY + norm * norm * arch,
        r: 15,
        collected: false,
        zone: 'main'
      });
    }
  };

  // 심술 버섯 악당 배치 도우미
  const addEnemy = (x, kind = 'goomba', patrolRange = 170) => {
    const isBoss = kind === 'boss';
    enemies.push({
      x,
      y: groundY,
      w: isBoss ? 76 : 44,
      h: isBoss ? 74 : 42,
      vx: -(isBoss ? 1.5 : 1.35) * diffSpeed,
      vy: 0,
      minX: x - patrolRange,
      maxX: x + patrolRange,
      kind,            // 'goomba' (걷는 심술버섯) | 'hopper' (통통 점프버섯) | 'boss' (왕관 대왕버섯)
      hp: isBoss ? 2 : 1,
      maxHp: isBoss ? 2 : 1,
      alive: true,
      squishTimer: 0,
      hurtFlash: 0,
      hopTimer: Math.random() * 60
    });
  };

  /* ========================================================================
     스테이지별 고유 맵 구성
     ======================================================================== */
  if (stageNum === 1) {
    goalX = 4100;
    // 초반 환영 동전 & 첫 번째 슈퍼버섯 물음표 블록!
    addCoinArc(460, 465, 3, 46, 0);
    addBlockRow(680, 390, ['q_coin', 'brick', 'q_mushroom', 'brick', 'q_coin']);

    addEnemy(1020, 'goomba', 150);

    // 장식용 낮은 초록 파이프 + 입장 가능한 비밀 초록 터널!
    pipes.push({ x: 1240, y: groundY - 78, w: 78, h: 78, isEntrance: false });
    addCoinArc(1420, 430, 4, 45, 22);

    // [비밀 지하방 입구 초록 터널] - 여기서 앉으면 지하 보너스 방으로 쏙!
    pipes.push({
      x: 1660,
      y: groundY - 96,
      w: 88,
      h: 96,
      isEntrance: true,
      exitX: 2240
    });

    addBlockRow(1920, 385, ['brick', 'q_coin', 'brick']);
    addEnemy(2060, 'goomba', 130);

    // 지하방에서 나오는 출구 초록 터널
    pipes.push({ x: 2210, y: groundY - 82, w: 82, h: 82, isEntrance: false, isExitPipe: true });

    // 두 번째 슈퍼버섯/무적 스타 찬스 & 2층 블록 놀이터
    addBlockRow(2540, 390, ['brick', 'q_mushroom', 'brick', 'q_star', 'brick']);
    addCoinArc(2640, 290, 5, 46, 20);
    addEnemy(2950, 'goomba', 180);
    if (difficulty !== 'easy') addEnemy(3120, 'goomba', 160);

    // 골인 전 신나는 계단 블록
    addBlockRow(3420, 490, ['solid', 'solid', 'solid']);
    addBlockRow(3472, 440, ['solid', 'solid']);
    addBlockRow(3524, 390, ['solid']);
    addCoinArc(3720, 350, 5, 46, 30);
  } else if (stageNum === 2) {
    goalX = 4500;
    addCoinArc(430, 455, 4, 44, 16);
    addBlockRow(660, 390, ['brick', 'q_mushroom', 'brick', 'q_coin']);
    addEnemy(960, 'goomba', 160);

    // 2층 벽돌 다리 구간
    addBlockRow(1180, 395, ['brick', 'brick', 'q_coin', 'brick', 'brick']);
    addBlockRow(1284, 255, ['q_coin', 'q_star', 'q_coin']);
    addEnemy(1480, 'goomba', 180);

    // 비밀 터널 입구
    pipes.push({
      x: 1780,
      y: groundY - 102,
      w: 88,
      h: 102,
      isEntrance: true,
      exitX: 2420
    });
    addCoinArc(2080, 420, 5, 45, 25);
    addEnemy(2140, 'goomba', 150);
    pipes.push({ x: 2390, y: groundY - 84, w: 82, h: 84, isEntrance: false, isExitPipe: true });

    // 버섯 발판 & 연속 벽돌 깨기 구간
    platforms.push({ x: 2680, y: 415, w: 170, style: 'mushroom' });
    addCoinArc(2765, 345, 4, 42, 10);

    addBlockRow(3020, 385, ['brick', 'q_mushroom', 'brick', 'brick', 'q_coin', 'brick']);
    addEnemy(3240, 'goomba', 190);
    addEnemy(3480, 'hopper', 160);

    addBlockRow(3820, 490, ['solid', 'solid', 'solid', 'solid']);
    addBlockRow(3872, 440, ['solid', 'solid', 'solid']);
    addBlockRow(3924, 390, ['solid', 'solid']);
    addCoinArc(4160, 340, 5, 44, 26);
  } else if (stageNum === 3) {
    goalX = 4750;
    // 구름 다리와 알록달록 공중 발판이 가득한 하늘 섬!
    addBlockRow(560, 390, ['q_mushroom', 'brick', 'q_coin']);
    platforms.push({ x: 850, y: 425, w: 180, style: 'cloud' });
    addCoinArc(940, 355, 4, 42, 12);

    platforms.push({ x: 1120, y: 345, w: 180, style: 'cloud' });
    addCoinArc(1210, 275, 4, 42, 12);
    addEnemy(1180, 'goomba', 180);

    // 하늘 섬 비밀 터널
    pipes.push({
      x: 1560,
      y: groundY - 96,
      w: 88,
      h: 96,
      isEntrance: true,
      exitX: 2220
    });
    addEnemy(1880, 'hopper', 170);
    pipes.push({ x: 2190, y: groundY - 84, w: 82, h: 84, isEntrance: false, isExitPipe: true });

    // 무적 별 먹고 통통 버섯 악당들 사이로 달리기!
    addBlockRow(2480, 385, ['brick', 'q_star', 'brick', 'q_mushroom']);
    addEnemy(2780, 'hopper', 170);
    addEnemy(3040, 'goomba', 170);
    if (difficulty !== 'easy') addEnemy(3260, 'hopper', 160);

    platforms.push({ x: 3500, y: 410, w: 200, style: 'cloud' });
    addBlockRow(3550, 270, ['q_coin', 'q_coin', 'q_coin']);
    addCoinArc(3920, 400, 6, 46, 36);

    addBlockRow(4200, 490, ['solid', 'solid', 'solid']);
    addBlockRow(4252, 440, ['solid', 'solid']);
    addBlockRow(4304, 390, ['solid']);
  } else {
    // 4판: 두근두근 대마왕 성 (왕관 쓴 대왕 심술버섯 보스 등장!)
    goalX = 4900;
    addBlockRow(540, 385, ['q_mushroom', 'brick', 'q_coin', 'brick']);
    addEnemy(880, 'goomba', 150);

    addBlockRow(1160, 385, ['brick', 'brick', 'q_coin', 'brick']);
    addEnemy(1420, 'hopper', 160);

    // 성 안의 비밀 보물창고 초록 터널!
    pipes.push({
      x: 1700,
      y: groundY - 98,
      w: 88,
      h: 98,
      isEntrance: true,
      exitX: 2340
    });
    addEnemy(2040, 'goomba', 160);
    pipes.push({ x: 2310, y: groundY - 84, w: 82, h: 84, isEntrance: false, isExitPipe: true });

    // 대왕 심술버섯 만나기 직전 든든한 보급 블록 (슈퍼버섯 + 무적 스타!)
    addBlockRow(2660, 385, ['q_mushroom', 'brick', 'q_star', 'brick', 'q_coin']);
    platforms.push({ x: 3040, y: 415, w: 190, style: 'mushroom' });
    addCoinArc(3135, 345, 5, 40, 14);

    addEnemy(3420, 'hopper', 170);

    // 성 앞을 지키는 귀여운 왕관 대왕 심술버섯! (2번 폴짝 밟거나 무적 별로 통과!)
    addBlockRow(3840, 380, ['q_mushroom', 'q_coin']);
    addEnemy(4220, 'boss', 220);
    addCoinArc(4540, 390, 5, 44, 24);
  }

  /* ========================================================================
     초록 터널을 타고 들어가는 [지하 비밀 동전 보너스 방] 데이터
     ======================================================================== */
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

  // 지하 보너스 방에 황금 동전 18개를 2줄 무지개 모양으로 풍성하게 배치!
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
    stageNum,
    theme,
    groundY,
    goalX,
    blocks,
    coins,
    pipes,
    enemies,
    platforms,
    bonusRoom
  };
}
