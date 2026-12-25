/**
 * ============================================================================
 * js/characters.js
 * 아이들이 직접 고를 수 있는 6명의 마리오 월드 스타일 등장인물 설정 및 그리기 모듈
 * - 외부 이미지 파일 없이 HTML5 Canvas 도형만으로 각 캐릭터의 모자, 왕관, 버섯모자,
 *   공룡 코/안장, 팔다리 달리기 모션을 생동감 있게 그려냅니다.
 * ============================================================================
 */

export const CHARACTERS = [
  {
    id: 'mario',
    name: '마리오',
    emoji: '🔴',
    tag: '만능 대장',
    perk: '걷기·달리기·점프 모두 탄탄해요!',
    cheerStart: '마리오 출동! 힘차게 달려 볼까요?',
    // 물리 능력치 배율 (1.0이 기본 기준)
    speedMul: 1.0,
    jumpMul: 1.0,
    gravityMul: 1.0,
    // 캐릭터 고유 복장 색상
    colors: {
      hat: '#E52521',
      shirt: '#E52521',
      overalls: '#1D4ED8',
      skin: '#FFD1A3',
      hair: '#5C2C16',
      shoes: '#6B3E26',
      emblem: 'M'
    },
    style: 'plumber'
  },
  {
    id: 'luigi',
    name: '루이지',
    emoji: '🟢',
    tag: '높이 점프왕',
    perk: '형보다 더 높이 폴짝 점프해요!',
    cheerStart: '루이지 출동! 하늘 높이 폴짝 뛰어 봐요!',
    speedMul: 1.0,
    jumpMul: 1.09,     // 점프 높이 9% 보너스!
    gravityMul: 0.96,
    colors: {
      hat: '#23A538',
      shirt: '#23A538',
      overalls: '#1E3A8A',
      skin: '#FFD1A3',
      hair: '#4A2511',
      shoes: '#6B3E26',
      emblem: 'L'
    },
    style: 'plumber'
  },
  {
    id: 'peach',
    name: '피치 공주',
    emoji: '👑',
    tag: '사뿐 활공',
    perk: '점프 후 드레스로 사뿐히 내려와요!',
    cheerStart: '피치 공주와 함께 우아하고 신나게 달려요!',
    speedMul: 0.98,
    jumpMul: 1.03,
    gravityMul: 0.82,  // 내려올 때 사뿐히 천천히 낙하!
    colors: {
      crown: '#FBBF24',
      gem: '#2563EB',
      dress: '#F472B6',
      dressTrim: '#DB2777',
      skin: '#FFE0C2',
      hair: '#FDE047',
      shoes: '#DB2777'
    },
    style: 'princess'
  },
  {
    id: 'toad',
    name: '키노피오',
    emoji: '🍄',
    tag: '쌩쌩 스피드',
    perk: '발걸음이 빨라 달리기가 아주 경쾌해요!',
    cheerStart: '키노피오 출발! 누구보다 빠르게 달려 봐요!',
    speedMul: 1.12,    // 달리기 속도 12% 보너스!
    jumpMul: 0.99,
    gravityMul: 1.0,
    colors: {
      capBase: '#FFFFFF',
      capSpot: '#E52521',
      vest: '#1D4ED8',
      vestTrim: '#FBBF24',
      pants: '#FFFFFF',
      skin: '#FFD8B0',
      shoes: '#78350F'
    },
    style: 'mushroom'
  },
  {
    id: 'yoshi',
    name: '요시',
    emoji: '🦖',
    tag: '바둥 점프',
    perk: '공중에서 다리를 바둥거려 멀리 날아요!',
    cheerStart: '요시 얏호! 폴짝폴짝 신나게 모험해요!',
    speedMul: 1.05,
    jumpMul: 1.07,
    gravityMul: 0.88,  // 체공 시간이 길어 함정/악당 넘기가 쉬움!
    colors: {
      body: '#22C55E',
      belly: '#FFFFFF',
      saddle: '#E52521',
      boots: '#EA580C',
      eyeBg: '#FFFFFF'
    },
    style: 'dino'
  },
  {
    id: 'daisy',
    name: '데이지 공주',
    emoji: '🌼',
    tag: '에너자이저',
    perk: '달리기도 점프도 시원시원하고 힘차요!',
    cheerStart: '데이지 공주 출동! 활기차게 앞으로 가요!',
    speedMul: 1.07,
    jumpMul: 1.05,
    gravityMul: 0.92,
    colors: {
      crown: '#F59E0B',
      gem: '#10B981',
      dress: '#FB923C',
      dressTrim: '#D97706',
      skin: '#FFD6B0',
      hair: '#B45309',
      shoes: '#D97706'
    },
    style: 'princess'
  }
];

/**
 * ID로 캐릭터 정보를 찾아 반환합니다.
 */
export function getCharacterById(id) {
  return CHARACTERS.find((c) => c.id === id) || CHARACTERS[0];
}

/**
 * 게임 캔버스 및 캐릭터 선택 카드 초상화에 캐릭터를 귀엽게 그리는 공용 함수입니다.
 * @param {CanvasRenderingContext2D} ctx - 그릴 캔버스 컨텍스트
 * @param {object} char - CHARACTERS 배열의 캐릭터 객체
 * @param {object} opts - 위치, 크기, 달리기 프레임, 무적 별 효과 등 옵션
 */
export function drawCharacterSprite(ctx, char, opts = {}) {
  const {
    x = 0,          // 캐릭터 바닥 중심 X 좌표
    y = 0,          // 캐릭터 발바닥 기준 Y 좌표
    height = 56,    // 캐릭터 전체 키 (슈퍼버섯 먹으면 약 82로 커짐!)
    facing = 1,     // 1: 오른쪽 바라보기, -1: 왼쪽 바라보기
    walkPhase = 0,  // 걷기/달리기 팔다리 흔들림 각도
    isJumping = false,
    isCrouching = false,
    starTimer = 0   // 무적 별 상태일 때 무지개 반짝임 타이머
  } = opts;

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(facing, 1);

  // 앉기(초록 터널 진입 준비) 자세일 때는 키가 납작하고 귀엽게 줄어듭니다
  const squashY = isCrouching ? 0.72 : 1.0;
  const stretchX = isCrouching ? 1.12 : 1.0;
  ctx.scale(stretchX, squashY);

  // 기본 비율 단위(unit): 키 56px 기준 1단위 = 1px
  const s = height / 56;
  ctx.scale(s, s);

  // 무적 별(스타) 상태면 캐릭터 주변에 반짝이는 황금 후광을 표시합니다
  if (starTimer > 0) {
    const hue = Math.floor((performance.now() * 0.6) % 360);
    ctx.shadowColor = `hsl(${hue}, 95%, 55%)`;
    ctx.shadowBlur = 16;
  }

  const legSwing = isJumping ? 6 : Math.sin(walkPhase) * 7;

  if (char.style === 'plumber') {
    drawPlumberHero(ctx, char.colors, legSwing, isJumping);
  } else if (char.style === 'princess') {
    drawPrincessHero(ctx, char.colors, legSwing, isJumping);
  } else if (char.style === 'mushroom') {
    drawMushroomHero(ctx, char.colors, legSwing, isJumping);
  } else if (char.style === 'dino') {
    drawDinoHero(ctx, char.colors, legSwing, isJumping);
  }

  ctx.restore();
}

/* 1) 마리오 & 루이지 그리기 */
function drawPlumberHero(ctx, c, legSwing, isJumping) {
  // 신발 두 짝
  ctx.fillStyle = c.shoes;
  roundRect(ctx, -13 + legSwing * 0.5, -10, 12, 10, 4);
  roundRect(ctx, 1 - legSwing * 0.5, -10, 13, 10, 4);

  // 파란 멜빵바지 몸통
  ctx.fillStyle = c.shirt;
  roundRect(ctx, -13, -30, 26, 18, 6);
  ctx.fillStyle = c.overalls;
  roundRect(ctx, -11, -25, 22, 16, 5);

  // 노란 멜빵 단추 2개
  ctx.fillStyle = '#FACC15';
  ctx.beginPath();
  ctx.arc(-5, -20, 2.3, 0, Math.PI * 2);
  ctx.arc(5, -20, 2.3, 0, Math.PI * 2);
  ctx.fill();

  // 팔 (점프 중이면 한 손을 위로 번쩍!)
  ctx.fillStyle = c.shirt;
  if (isJumping) {
    roundRect(ctx, 8, -44, 7, 16, 3);
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(11.5, -45, 4.5, 0, Math.PI * 2);
    ctx.fill();
  } else {
    roundRect(ctx, -16 - legSwing * 0.3, -29, 7, 13, 3);
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(-12.5 - legSwing * 0.3, -15, 4, 0, Math.PI * 2);
    ctx.fill();
  }

  // 얼굴과 코, 콧수염
  ctx.fillStyle = c.skin;
  ctx.beginPath();
  ctx.arc(0, -39, 12, 0, Math.PI * 2);
  ctx.fill();
  // 동그란 코
  ctx.beginPath();
  ctx.arc(11, -38, 4.2, 0, Math.PI * 2);
  ctx.fill();

  // 뒷머리 구레나룻 & 귀여운 콧수염
  ctx.fillStyle = c.hair;
  roundRect(ctx, -13, -44, 6, 10, 3);
  roundRect(ctx, 3, -35, 11, 4, 2);

  // 초롱초롱한 눈
  ctx.fillStyle = '#0F172A';
  ctx.beginPath();
  ctx.ellipse(5, -41, 2, 3.2, 0, 0, Math.PI * 2);
  ctx.fill();

  // 모자(챙 + 엠블럼 원)
  ctx.fillStyle = c.hat;
  ctx.beginPath();
  ctx.arc(-1, -45, 13, Math.PI, 0);
  ctx.fill();
  roundRect(ctx, -13, -47, 29, 5, 2.5);

  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.arc(3, -49, 4.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = c.hat;
  ctx.font = 'bold 6px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(c.emblem, 3, -47);
}

/* 2) 피치 공주 & 데이지 공주 그리기 */
function drawPrincessHero(ctx, c, legSwing, isJumping) {
  // 구두
  ctx.fillStyle = c.shoes;
  roundRect(ctx, -10 + legSwing * 0.4, -8, 9, 8, 3);
  roundRect(ctx, 2 - legSwing * 0.4, -8, 9, 8, 3);

  // 뒷머리 풍성한 헤어
  ctx.fillStyle = c.hair;
  ctx.beginPath();
  ctx.arc(-6, -35, 13, 0, Math.PI * 2);
  ctx.fill();

  // 풍성한 공주 드레스 치마
  ctx.fillStyle = c.dress;
  ctx.beginPath();
  ctx.moveTo(-8, -30);
  ctx.lineTo(8, -30);
  ctx.lineTo(17, -7);
  ctx.lineTo(-17, -7);
  ctx.closePath();
  ctx.fill();

  // 드레스 밑단 프릴 장식
  ctx.fillStyle = c.dressTrim;
  roundRect(ctx, -17, -10, 34, 4, 2);

  // 상의 및 소매
  ctx.fillStyle = c.dress;
  roundRect(ctx, -9, -33, 18, 10, 4);
  if (isJumping) {
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(11, -40, 4, 0, Math.PI * 2);
    ctx.fill();
  }

  // 얼굴
  ctx.fillStyle = c.skin;
  ctx.beginPath();
  ctx.arc(1, -41, 10.5, 0, Math.PI * 2);
  ctx.fill();

  // 앞머리
  ctx.fillStyle = c.hair;
  ctx.beginPath();
  ctx.arc(0, -45, 11, Math.PI, 0);
  ctx.fill();

  // 눈 & 발그레 볼터치
  ctx.fillStyle = '#0F172A';
  ctx.beginPath();
  ctx.ellipse(5, -41, 1.9, 3, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#FB7185';
  ctx.beginPath();
  ctx.arc(3, -37, 2.3, 0, Math.PI * 2);
  ctx.fill();

  // 반짝이는 황금 왕관
  ctx.fillStyle = c.crown;
  ctx.beginPath();
  ctx.moveTo(-6, -51);
  ctx.lineTo(-5, -59);
  ctx.lineTo(0, -54);
  ctx.lineTo(3, -60);
  ctx.lineTo(6, -54);
  ctx.lineTo(9, -58);
  ctx.lineTo(8, -51);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = c.gem;
  ctx.beginPath();
  ctx.arc(2, -54, 2, 0, Math.PI * 2);
  ctx.fill();
}

/* 3) 키노피오 (버섯 요정) 그리기 */
function drawMushroomHero(ctx, c, legSwing, isJumping) {
  // 신발
  ctx.fillStyle = c.shoes;
  roundRect(ctx, -12 + legSwing * 0.6, -9, 11, 9, 4);
  roundRect(ctx, 2 - legSwing * 0.6, -9, 11, 9, 4);

  // 하얀 바지 & 파란 조끼
  ctx.fillStyle = c.pants;
  roundRect(ctx, -10, -23, 20, 14, 5);
  ctx.fillStyle = c.vest;
  roundRect(ctx, -11, -28, 22, 13, 4);
  ctx.fillStyle = c.vestTrim;
  roundRect(ctx, -2, -28, 4, 13, 1);

  // 귀여운 팔
  ctx.fillStyle = c.skin;
  const armY = isJumping ? -38 : -25;
  ctx.beginPath();
  ctx.arc(13, armY, 4, 0, Math.PI * 2);
  ctx.fill();

  // 동그란 얼굴
  ctx.fillStyle = c.skin;
  ctx.beginPath();
  ctx.arc(0, -35, 10, 0, Math.PI * 2);
  ctx.fill();

  // 초롱초롱 눈
  ctx.fillStyle = '#0F172A';
  ctx.beginPath();
  ctx.ellipse(4, -35, 1.8, 3.2, 0, 0, Math.PI * 2);
  ctx.ellipse(-2, -35, 1.8, 3.2, 0, 0, Math.PI * 2);
  ctx.fill();

  // 큼직한 버섯 모자!
  ctx.fillStyle = c.capBase;
  ctx.beginPath();
  ctx.ellipse(0, -47, 17, 12, 0, 0, Math.PI * 2);
  ctx.fill();

  // 버섯 모자 빨간 물방울 무늬
  ctx.fillStyle = c.capSpot;
  ctx.beginPath();
  ctx.arc(0, -49, 5.5, 0, Math.PI * 2);
  ctx.arc(-12, -46, 4, 0, Math.PI * 2);
  ctx.arc(12, -46, 4, 0, Math.PI * 2);
  ctx.fill();
}

/* 4) 요시 (초록 아기 공룡) 그리기 */
function drawDinoHero(ctx, c, legSwing, isJumping) {
  // 주황 부츠
  ctx.fillStyle = c.boots;
  roundRect(ctx, -11 + legSwing * 0.6, -10, 11, 10, 4);
  roundRect(ctx, 2 - legSwing * 0.6, -10, 11, 10, 4);

  // 초록 공룡 꼬리 & 빨간 등 안장
  ctx.fillStyle = c.body;
  ctx.beginPath();
  ctx.moveTo(-10, -18);
  ctx.lineTo(-21, -24);
  ctx.lineTo(-10, -28);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = c.saddle;
  ctx.beginPath();
  ctx.arc(-9, -25, 6, 0, Math.PI * 2);
  ctx.fill();

  // 몸통 & 하얀 배
  ctx.fillStyle = c.body;
  ctx.beginPath();
  ctx.ellipse(-1, -22, 11, 13, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = c.belly;
  ctx.beginPath();
  ctx.ellipse(3, -21, 7, 10, 0, 0, Math.PI * 2);
  ctx.fill();

  // 귀여운 앞발
  ctx.fillStyle = c.body;
  roundRect(ctx, 6, isJumping ? -35 : -27, 9, 5, 2.5);

  // 머리 & 볼록하고 큼직한 공룡 코!
  ctx.fillStyle = c.body;
  ctx.beginPath();
  ctx.arc(-1, -40, 10, 0, Math.PI * 2);
  ctx.arc(11, -39, 8.5, 0, Math.PI * 2);
  ctx.fill();

  // 머리 뒤 주황 볏 3개
  ctx.fillStyle = c.saddle;
  ctx.beginPath();
  ctx.arc(-10, -45, 3, 0, Math.PI * 2);
  ctx.arc(-12, -39, 3, 0, Math.PI * 2);
  ctx.fill();

  // 큰 눈망울
  ctx.fillStyle = c.eyeBg;
  ctx.beginPath();
  ctx.ellipse(2, -47, 4.5, 6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#0F172A';
  ctx.beginPath();
  ctx.arc(3.5, -47, 2.2, 0, Math.PI * 2);
  ctx.fill();
}

/* 둥근 사각형 그리기 도우미 함수 */
function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
}
