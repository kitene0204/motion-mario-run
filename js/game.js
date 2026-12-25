/**
 * ============================================================================
 * js/game.js
 * 폴짝폴짝 모션 탐험대 - 횡스크롤 마리오 월드 물리 & 렌더링 엔진
 *
 * [핵심 기능]
 * 1) 아이의 모션 속도(천천히 걷기 ~ 빠르게 달리기), 점프, 앉기 입력을 캐릭터 물리에 반영
 * 2) 물음표(?) 블록 & 벽돌 블록 머리로 깨기 -> 동전, 슈퍼버섯(몸집 성장!), 무적 스타 등장
 * 3) 초록 터널(토관) 위/근처에서 앉으면 지하 동전 비밀 보너스 방으로 슈우웅~ 이동!
 * 4) 심술 버섯 악당 & 4판 대왕 심술버섯 밟아 물리치기
 * 5) 성 앞 골인 깃발 도착 시 팡파르 & 다음 판(1판 -> 2판 -> 3판 -> 4판) 진행 연결
 * ============================================================================
 */

import { drawCharacterSprite } from './characters.js';
import { buildStageData, TOTAL_STAGES } from './level.js';
import { sound } from './audio.js';

export class MarioMotionGame {
  constructor({ canvas, onHudUpdate, onToast, onStageClear }) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.width = canvas.width;   // 1280
    this.height = canvas.height; // 640

    this.onHudUpdate = onHudUpdate;
    this.onToast = onToast;
    this.onStageClear = onStageClear;

    this.running = false;
    this.rafId = null;
    this.lastFrameTime = 0;

    // 현재 선택된 캐릭터, 난이도, 스테이지 번호(1~4)
    this.character = null;
    this.difficulty = 'easy';
    this.stageNum = 1;
    this.stage = null;

    // 현재 구역: 'main'(지상 월드) 또는 'bonus'(초록 터널 지하 동전 비밀방)
    this.zone = 'main';
    this.savedExitX = 2200;
    this.pipeCooldown = 0;
    this.pipeAnim = null; // 터널로 쏙 들어가거나 나오는 연출 상태

    // 등장 아이템(슈퍼버섯, 무적 별), 벽돌 파편, 반짝이 파티클 배열
    this.items = [];
    this.particles = [];
    this.floatingTexts = [];

    // 누적 운동 & 점수 기록
    this.stats = {
      coins: 0,
      steps: 0,
      jumps: 0,
      stomps: 0
    };
    this.stepDistAccum = 0;

    // 외부(웹캠 모션 + 키보드/터치 패드)에서 들어오는 통합 조작 입력
    this.input = {
      speedRatio: 0,      // 0 ~ 1.0 (전진 속도 비율)
      moveDir: 1,         // 1: 앞으로(오른쪽), -1: 뒤로(키보드 왼쪽키 보조용)
      jumpBufferMs: 0,    // 점프 입력 버퍼 (바닥 착지 직전 점프도 부드럽게 인식)
      isCrouching: false
    };

    // 주인공 물리 상태
    this.player = this.createInitialPlayer(false);
    this.cameraX = 0;
    this.flagRaiseProgress = 0;
    this.stageCleared = false;
  }

  createInitialPlayer(keepBig = false) {
    return {
      x: 160,
      y: 540,
      vx: 0,
      vy: 0,
      w: 38,
      isBig: keepBig,      // 슈퍼버섯을 먹으면 true가 되어 키가 82px로 쑥쑥 커짐!
      starTimer: 0,        // 무적 별 남은 시간(초)
      invincibleTimer: 0,  // 악당과 부딪힌 뒤 잠깐 보호해 주는 시간(초)
      growAnimTimer: 0,
      onGround: true,
      coyoteMs: 0,         // 발판에서 막 떨어진 직후 점프 허용 시간
      facing: 1,
      walkPhase: 0
    };
  }

  /** 주인공의 현재 키(픽셀) 계산 */
  get playerHeight() {
    return this.player.isBig ? 82 : 56;
  }

  /**
   * 새로운 판(스테이지)을 로드하고 게임을 시작합니다.
   */
  startStage({ character, difficulty, stageNum = 1, keepStats = false }) {
    this.character = character;
    this.difficulty = difficulty;
    this.stageNum = Math.min(TOTAL_STAGES, Math.max(1, stageNum));
    this.stage = buildStageData(this.stageNum, this.difficulty);

    const keepBig = keepStats ? this.player.isBig : false;
    if (!keepStats) {
      this.stats = { coins: 0, steps: 0, jumps: 0, stomps: 0 };
    }

    this.player = this.createInitialPlayer(keepBig);
    this.zone = 'main';
    this.cameraX = 0;
    this.items = [];
    this.particles = [];
    this.floatingTexts = [];
    this.pipeAnim = null;
    this.pipeCooldown = 0;
    this.flagRaiseProgress = 0;
    this.stageCleared = false;

    this.emitHud();

    // 스테이지에 맞는 마리오 배경음 시작 (4판은 대마왕 성 테마, 1~3판은 밝은 지상 모험 테마!)
    sound.startBgm(this.stageNum === 4 ? 'castle' : 'overworld');

    if (!this.running) {
      this.running = true;
      this.lastFrameTime = performance.now();
      this.loop(this.lastFrameTime);
    }
  }

  stop() {
    this.running = false;
    sound.stopBgm();
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  /**
   * 외부 컨트롤러(모션 인식기 + 터치 버튼 + 키보드)에서 매 프레임 조작 상태를 전달합니다.
   */
  setControlInput({ speedRatio, moveDir = 1, jumpTriggered = false, isCrouching = false }) {
    this.input.speedRatio = Math.max(0, Math.min(1, speedRatio));
    this.input.moveDir = moveDir;
    this.input.isCrouching = isCrouching;
    if (jumpTriggered) {
      this.input.jumpBufferMs = 200; // 0.2초 동안 점프 예약 유지
    }
  }

  /**
   * 메인 게임 루프 (60fps 기준 시간 보정 물리 연산 + 화면 그리기)
   */
  loop(now) {
    if (!this.running) return;

    const dtSec = Math.min(0.04, Math.max(0.008, (now - this.lastFrameTime) / 1000));
    this.lastFrameTime = now;

    this.update(dtSec);
    this.render();

    this.rafId = requestAnimationFrame((t) => this.loop(t));
  }

  /**
   * 물리, 충돌 판정, 아이템, 악당, 터널 이동, 골인 체크 업데이트
   */
  update(dt) {
    const dt60 = dt * 60; // 60fps 기준 배율 (1.0이 기본 1프레임)

    // 1) 초록 터널(토관) 들어가기 / 나오기 연출 중일 때
    if (this.pipeAnim) {
      this.updatePipeTransition(dt);
      return;
    }

    // 2) 골인 깃발 올라가는 연출 중일 때
    if (this.stageCleared) {
      this.flagRaiseProgress = Math.min(1, this.flagRaiseProgress + dt * 1.1);
      this.updateParticles(dt60);
      return;
    }

    if (this.pipeCooldown > 0) this.pipeCooldown -= dt;
    if (this.player.starTimer > 0) this.player.starTimer = Math.max(0, this.player.starTimer - dt);
    if (this.player.invincibleTimer > 0) this.player.invincibleTimer = Math.max(0, this.player.invincibleTimer - dt);
    if (this.player.growAnimTimer > 0) this.player.growAnimTimer = Math.max(0, this.player.growAnimTimer - dt);

    // 현재 상황(무적 별 / 초록 터널 지하방 / 4판 성 / 일반 초원)에 맞춰 마리오 배경음 테마 자동 전환!
    if (this.player.starTimer > 0) {
      sound.setBgmTheme('star');
    } else if (this.zone === 'bonus') {
      sound.setBgmTheme('underground');
    } else {
      sound.setBgmTheme(this.stageNum === 4 ? 'castle' : 'overworld');
    }

    if (this.input.jumpBufferMs > 0) {
      this.input.jumpBufferMs = Math.max(0, this.input.jumpBufferMs - dt * 1000);
    }

    // 3) 캐릭터 좌우 이동 속도 계산 (천천히 가면 천천히, 뛰면 빠르게!)
    const maxRunSpeed = 6.5 * this.character.speedMul * (this.player.starTimer > 0 ? 1.22 : 1.0);
    const targetVx = this.input.speedRatio * maxRunSpeed * this.input.moveDir;

    // 가속/감속을 부드럽게 연결
    this.player.vx += (targetVx - this.player.vx) * Math.min(1, 0.24 * dt60);
    if (Math.abs(this.player.vx) < 0.08) this.player.vx = 0;

    if (this.player.vx > 0.1) this.player.facing = 1;
    else if (this.player.vx < -0.1) this.player.facing = -1;

    // 걸음 수 및 발걸음 모션 누적
    const absVx = Math.abs(this.player.vx);
    if (absVx > 0.2 && this.player.onGround) {
      this.player.walkPhase += absVx * 0.11 * dt60;
      this.stepDistAccum += absVx * dt60;
      if (this.stepDistAccum >= 52) {
        this.stepDistAccum = 0;
        this.stats.steps += 1;

        // 빠르게 달릴 때는 발밑에 귀여운 하얀 흙먼지 구름 생성!
        if (this.input.speedRatio >= 0.62) {
          this.spawnDust(this.player.x - this.player.facing * 12, this.player.y);
        }
      }
    }

    // 무적 스타 상태면 반짝이 별 가루 생성
    if (this.player.starTimer > 0 && Math.random() < 0.45) {
      this.particles.push({
        x: this.player.x + (Math.random() - 0.5) * 34,
        y: this.player.y - Math.random() * this.playerHeight,
        vx: (Math.random() - 0.5) * 2,
        vy: -1 - Math.random() * 2,
        size: 5 + Math.random() * 4,
        color: '#FACC15',
        life: 24
      });
    }

    // 4) 폴짝 점프 처리 (코요테 타임 + 점프 버퍼로 아이의 점프가 절대 씹히지 않음!)
    if (this.player.onGround) {
      this.player.coyoteMs = 150;
    } else {
      this.player.coyoteMs = Math.max(0, this.player.coyoteMs - dt * 1000);
    }

    if (this.input.jumpBufferMs > 0 && this.player.coyoteMs > 0) {
      const jumpPower = 14.4 * this.character.jumpMul;
      this.player.vy = -jumpPower;
      this.player.onGround = false;
      this.player.coyoteMs = 0;
      this.input.jumpBufferMs = 0;
      this.stats.jumps += 1;
      sound.playJump(this.player.isBig);
      this.spawnDust(this.player.x, this.player.y);
    }

    // 5) 가로 이동 및 장애물(블록, 초록 터널 옆면) 충돌 검사
    const prevX = this.player.x;
    this.player.x += this.player.vx * dt60;

    const maxWorldX = this.zone === 'bonus' ? this.stage.bonusRoom.width - 40 : this.stage.goalX + 260;
    this.player.x = Math.max(40, Math.min(maxWorldX, this.player.x));
    this.resolveHorizontalCollisions(prevX);

    // 6) 중력 적용 및 세로 충돌 검사 (바닥 착지, 발판 위 착지, 블록 머리로 콩! 깨기)
    const gravity = (this.player.vy > 0 ? 0.62 * this.character.gravityMul : 0.58) * dt60;
    const prevY = this.player.y;
    this.player.vy = Math.min(16, this.player.vy + gravity);
    this.player.y += this.player.vy * dt60;
    this.player.onGround = false;

    this.resolveVerticalCollisions(prevY);

    // 7) 초록 터널(토관) 들어가기 & 지하 비밀방 출구 체크!
    this.checkPipeEntry();

    // 8) 동전 먹기, 아이템(슈퍼버섯/스타) 이동 및 획득, 심술버섯 악당 업데이트
    this.updateCoins();
    this.updateBlocksAnim(dt60);
    if (this.zone === 'main') {
      this.updateItems(dt60);
      this.updateEnemies(dt60);
      this.checkGoalFlag();
    } else {
      this.updateItems(dt60);
    }

    this.updateParticles(dt60);

    // 9) 카메라가 주인공을 부드럽게 따라가도록 스크롤
    if (this.zone === 'bonus') {
      this.cameraX = 0;
    } else {
      const targetCamX = Math.max(0, Math.min(this.stage.goalX - this.width + 320, this.player.x - this.width * 0.32));
      this.cameraX += (targetCamX - this.cameraX) * Math.min(1, 0.18 * dt60);
    }

    this.emitHud();
  }

  /** 현재 구역(지상 또는 지하 비밀방)의 활성 블록과 파이프 목록을 가져옵니다 */
  getActiveSolids() {
    if (this.zone === 'bonus') {
      return {
        blocks: this.stage.bonusRoom.blocks.filter((b) => !b.broken),
        pipes: [this.stage.bonusRoom.exitPipe],
        platforms: []
      };
    }
    return {
      blocks: this.stage.blocks.filter((b) => !b.broken),
      pipes: this.stage.pipes,
      platforms: this.stage.platforms
    };
  }

  /** 가로 충돌 판정 (블록 및 파이프 옆면 막힘 처리) */
  resolveHorizontalCollisions() {
    const pHalf = this.player.w / 2;
    const pTop = this.player.y - this.playerHeight + 6;
    const pBottom = this.player.y - 4;
    const { blocks, pipes } = this.getActiveSolids();

    const checkRect = (rx, ry, rw, rh) => {
      if (pBottom > ry && pTop < ry + rh) {
        if (this.player.x + pHalf > rx && this.player.x - pHalf < rx + rw) {
          if (this.player.vx > 0) {
            this.player.x = rx - pHalf;
          } else if (this.player.vx < 0) {
            this.player.x = rx + rw + pHalf;
          }
          this.player.vx = 0;
        }
      }
    };

    blocks.forEach((b) => checkRect(b.x, b.y, b.w, b.h));
    pipes.forEach((p) => checkRect(p.x, p.y, p.w, p.h));
  }

  /** 세로 충돌 판정 (바닥, 파이프 위, 공중 발판 착지 + 점프해 머리로 블록 깨기!) */
  resolveVerticalCollisions(prevY) {
    const groundY = this.zone === 'bonus' ? this.stage.bonusRoom.groundY : this.stage.groundY;
    const pHalf = this.player.w / 2 - 3;
    const pH = this.playerHeight;
    const { blocks, pipes, platforms } = this.getActiveSolids();

    // 1. 기본 땅바닥 착지
    if (this.player.y >= groundY) {
      this.player.y = groundY;
      this.player.vy = 0;
      this.player.onGround = true;
    }

    // 2. 내려오는 중(vy >= 0): 블록 위, 파이프 꼭대기, 구름/버섯 발판 위에 착지
    if (this.player.vy >= 0) {
      const checkLanding = (rx, ry, rw) => {
        if (this.player.x + pHalf > rx && this.player.x - pHalf < rx + rw) {
          if (prevY <= ry + 10 && this.player.y >= ry) {
            this.player.y = ry;
            this.player.vy = 0;
            this.player.onGround = true;
          }
        }
      };

      blocks.forEach((b) => checkLanding(b.x, b.y, b.w));
      pipes.forEach((p) => checkLanding(p.x, p.y, p.w));
      platforms.forEach((pl) => checkLanding(pl.x, pl.y, pl.w));
    }

    // 3. 위로 점프해 올라가는 중(vy < 0): 블록 밑면을 머리로 콩! 치기
    if (this.player.vy < 0) {
      const headY = this.player.y - pH;
      const prevHeadY = prevY - pH;

      for (const b of blocks) {
        const bottomY = b.y + b.h;
        if (this.player.x + pHalf > b.x && this.player.x - pHalf < b.x + b.w) {
          if (prevHeadY >= bottomY - 12 && headY <= bottomY) {
            this.player.y = bottomY + pH;
            this.player.vy = 1.8; // 머리를 부딪히고 통! 내려옴
            this.handleBlockHit(b);
            break;
          }
        }
      }
    }
  }

  /**
   * 캐릭터가 점프해서 블록 밑면을 머리로 쳤을 때의 마리오 효과 처리!
   */
  handleBlockHit(block) {
    if (block.type === 'solid') {
      sound.playBlockBump(false);
      return;
    }

    block.bumpOffset = -12;

    // 블록 바로 위에 걸어가던 심술버섯 악당이 있으면 통! 뒤집어 물리칩니다
    if (this.zone === 'main') {
      this.stage.enemies.forEach((en) => {
        if (en.alive && Math.abs(en.x - (block.x + block.w / 2)) < 48 && Math.abs(en.y - block.y) < 18) {
          this.defeatEnemy(en, true);
        }
      });
    }

    if (block.type === 'brick') {
      if (this.player.isBig || this.player.starTimer > 0) {
        // 슈퍼버섯을 먹고 커진 상태에서는 벽돌 블록을 시원하게 와장창 부숩니다!
        block.broken = true;
        sound.playBlockBump(true);
        this.spawnBrickDebris(block.x + block.w / 2, block.y + block.h / 2);
        this.addFloatingText(block.x + 25, block.y, '와장창!', '#F97316');
      } else {
        sound.playBlockBump(false);
        this.addFloatingText(block.x + 25, block.y - 10, '버섯 먹고 깨봐요!', '#FBBF24');
      }
      return;
    }

    if (block.used) {
      sound.playBlockBump(false);
      return;
    }

    // 물음표(?) 블록 개봉!
    block.used = true;

    if (block.type === 'q_coin') {
      this.stats.coins += 1;
      sound.playCoin();
      this.spawnPopCoin(block.x + block.w / 2, block.y - 12);
      this.addFloatingText(block.x + 25, block.y - 18, '+1 🪙', '#FACC15');
    } else if (block.type === 'q_mushroom') {
      sound.playBlockBump(false);
      this.items.push({
        kind: 'mushroom',
        x: block.x + block.w / 2,
        y: block.y - 4,
        vx: 1.8,
        vy: -3.5,
        r: 18,
        zone: this.zone,
        collected: false
      });
      this.toast('🍄 빨간 슈퍼버섯이 나왔어요! 먹으면 쑥쑥 커져요!');
      sound.speak('슈퍼버섯이 나왔어요!');
    } else if (block.type === 'q_star') {
      sound.playBlockBump(false);
      this.items.push({
        kind: 'star',
        x: block.x + block.w / 2,
        y: block.y - 6,
        vx: 2.1,
        vy: -6,
        r: 19,
        zone: this.zone,
        collected: false
      });
      this.toast('⭐ 반짝반짝 무적 스타 등장!');
      sound.speak('무적 별이 나왔어요!');
    }
  }

  /**
   * 초록 터널(토관) 들어가기 & 지하 비밀 보너스 방에서 나오기 판정
   */
  checkPipeEntry() {
    if (this.pipeCooldown > 0) return;

    if (this.zone === 'main') {
      for (const pipe of this.stage.pipes) {
        if (!pipe.isEntrance) continue;
        const pipeCenterX = pipe.x + pipe.w / 2;
        const nearX = Math.abs(this.player.x - pipeCenterX) < 58;
        const nearY = Math.abs(this.player.y - pipe.y) < 18 || (Math.abs(this.player.x - pipeCenterX) < 62 && this.player.onGround);

        // 파이프 위나 바로 옆에서 아이가 살짝 앉으면 초록 터널 속으로 슈우웅~!
        if (nearX && nearY && this.input.isCrouching) {
          this.savedExitX = pipe.exitX || pipe.x + 500;
          this.player.x = pipeCenterX;
          this.player.y = pipe.y;
          sound.playPipe();
          this.toast('🟢 슈우웅~ 초록 터널 속 비밀 동전 방으로 들어가요!');
          sound.speak('우와! 비밀 초록 터널 속으로 들어가요!');
          this.pipeAnim = {
            mode: 'enter_bonus',
            timer: 0,
            duration: 0.65,
            startY: pipe.y
          };
          break;
        }
      }
    } else if (this.zone === 'bonus') {
      // 지하 비밀방 오른쪽 끝의 출구 초록 터널에 닿거나 앉으면 다시 지상으로!
      const exitPipe = this.stage.bonusRoom.exitPipe;
      const pipeCenterX = exitPipe.x + exitPipe.w / 2;
      const nearExit =
        Math.abs(this.player.x - pipeCenterX) < 62 &&
        (this.input.isCrouching || this.player.x >= exitPipe.x - 16);

      if (nearExit) {
        this.player.x = pipeCenterX;
        this.player.y = exitPipe.y;
        sound.playPipe();
        this.toast('☀️ 동전 가득 모으고 다시 밖으로 점프!');
        this.pipeAnim = {
          mode: 'exit_bonus',
          timer: 0,
          duration: 0.65,
          startY: exitPipe.y
        };
      }
    }
  }

  /** 초록 터널 속으로 쏙 내려가고 올라오는 애니메이션 처리 */
  updatePipeTransition(dt) {
    this.pipeAnim.timer += dt;
    const t = Math.min(1, this.pipeAnim.timer / this.pipeAnim.duration);

    if (this.pipeAnim.mode === 'enter_bonus') {
      this.player.y = this.pipeAnim.startY + t * 65;
      if (t >= 1) {
        this.zone = 'bonus';
        this.player.x = this.stage.bonusRoom.spawnX;
        this.player.y = this.stage.bonusRoom.groundY;
        this.player.vx = 0;
        this.player.vy = 0;
        this.pipeCooldown = 1.2;
        this.pipeAnim = null;
      }
    } else if (this.pipeAnim.mode === 'exit_bonus') {
      this.player.y = this.pipeAnim.startY + t * 65;
      if (t >= 1) {
        this.zone = 'main';
        this.player.x = this.savedExitX;
        this.player.y = this.stage.groundY - 84;
        this.player.vx = 0;
        this.player.vy = -6;
        this.pipeCooldown = 1.4;
        this.pipeAnim = null;
      }
    }
  }

  /** 황금 동전 획득 체크 */
  updateCoins() {
    const pCenterY = this.player.y - this.playerHeight / 2;
    for (const c of this.stage.coins) {
      if (c.collected || c.zone !== this.zone) continue;
      const dx = this.player.x - c.x;
      const dy = pCenterY - c.y;
      if (dx * dx + dy * dy < (c.r + 26) * (c.r + 26)) {
        c.collected = true;
        this.stats.coins += 1;
        sound.playCoin();
        this.spawnSparkles(c.x, c.y, '#FACC15');
      }
    }
  }

  /** 슈퍼버섯 및 무적 별 아이템 이동 & 캐릭터 섭취 처리 */
  updateItems(dt60) {
    const groundY = this.zone === 'bonus' ? this.stage.bonusRoom.groundY : this.stage.groundY;
    const { blocks, pipes } = this.getActiveSolids();

    for (const it of this.items) {
      if (it.collected || it.zone !== this.zone) continue;

      it.vy = Math.min(10, it.vy + 0.42 * dt60);
      it.x += it.vx * dt60;
      it.y += it.vy * dt60;

      // 바닥 착지 (무적 별은 통통 튀어 다님!)
      if (it.y >= groundY) {
        it.y = groundY;
        it.vy = it.kind === 'star' ? -7.5 : 0;
      }

      // 블록 위에 얹히거나 파이프 옆면에 닿으면 방향 전환
      blocks.forEach((b) => {
        if (it.x > b.x && it.x < b.x + b.w && it.y >= b.y && it.y - it.vy * dt60 <= b.y + 8) {
          it.y = b.y;
          it.vy = it.kind === 'star' ? -7 : 0;
        }
      });
      pipes.forEach((p) => {
        if (it.y > p.y + 8 && it.x + it.r > p.x && it.x - it.r < p.x + p.w) {
          it.vx *= -1;
          it.x += it.vx * 2;
        }
      });

      // 주인공이 버섯/별을 먹었는지 체크!
      const pCenterY = this.player.y - this.playerHeight / 2;
      if (Math.abs(this.player.x - it.x) < 38 && Math.abs(pCenterY - (it.y - it.r)) < this.playerHeight * 0.65) {
        it.collected = true;
        sound.playPowerUp();
        this.spawnSparkles(it.x, it.y - 16, it.kind === 'star' ? '#FACC15' : '#EF4444');

        if (it.kind === 'mushroom') {
          this.player.isBig = true;
          this.player.growAnimTimer = 0.6;
          this.stats.coins += 3;
          this.toast(`🍄 ${this.character.name} 파워 업! 몸이 커져서 벽돌도 부술 수 있어요!`);
          sound.speak('우와! 버섯을 먹고 쑥쑥 커졌어요!');
        } else if (it.kind === 'star') {
          this.player.starTimer = 9.5;
          this.stats.coins += 5;
          this.toast('⭐ 반짝반짝 무적 스타! 누구도 막을 수 없어요!');
          sound.speak('반짝반짝 무적 스타 출발!');
        }
      }
    }
  }

  /** 심술 버섯 악당 이동 및 밟기 판정 */
  updateEnemies(dt60) {
    const groundY = this.stage.groundY;

    for (const en of this.stage.enemies) {
      if (!en.alive) {
        if (en.squishTimer > 0) en.squishTimer -= dt60;
        continue;
      }

      if (en.hurtFlash > 0) en.hurtFlash = Math.max(0, en.hurtFlash - dt60);

      // 좌우 순찰 이동
      en.x += en.vx * dt60;
      if (en.x <= en.minX) {
        en.x = en.minX;
        en.vx = Math.abs(en.vx);
      } else if (en.x >= en.maxX) {
        en.x = en.maxX;
        en.vx = -Math.abs(en.vx);
      }

      // 파이프에 부딪히면 돌아서기
      for (const p of this.stage.pipes) {
        if (en.x + en.w / 2 > p.x && en.x - en.w / 2 < p.x + p.w) {
          en.vx *= -1;
          en.x += en.vx * 3;
        }
      }

      // 통통 버섯(hopper) 또는 대왕 버섯(boss)은 주기적으로 귀엽게 폴짝 점프!
      if (en.kind === 'hopper' || en.kind === 'boss') {
        en.hopTimer += dt60;
        if (en.y >= groundY && en.hopTimer > (en.kind === 'boss' ? 105 : 85)) {
          en.vy = en.kind === 'boss' ? -8.5 : -7.2;
          en.hopTimer = 0;
        }
        en.vy += 0.38 * dt60;
        en.y = Math.min(groundY, en.y + en.vy * dt60);
        if (en.y >= groundY) en.vy = 0;
      }

      // 주인공과의 충돌 체크
      const dx = Math.abs(this.player.x - en.x);
      const hitW = (this.player.w + en.w) * 0.46;
      const enTop = en.y - en.h;
      const pTop = this.player.y - this.playerHeight;

      if (dx < hitW && this.player.y > enTop + 4 && pTop < en.y - 4) {
        // 1) 무적 별 상태면 닿기만 해도 악당을 뿅! 날려 버립니다
        if (this.player.starTimer > 0) {
          this.defeatEnemy(en, true);
          continue;
        }

        // 2) 위에서 폴짝 점프해 발로 머리를 밟았는지 판정 (유치원 맞춤 넉넉한 판정!)
        const isFallingOnTop = this.player.vy >= -1.5 && this.player.y <= enTop + en.h * 0.62;
        if (isFallingOnTop) {
          this.player.vy = -10.8; // 악당을 밟고 통! 경쾌하게 튀어 오름
          this.player.y = enTop;
          en.hp -= 1;

          if (en.hp <= 0) {
            this.defeatEnemy(en, false);
          } else {
            // 4판 대왕 심술버섯 1타 성공!
            sound.playStomp();
            en.hurtFlash = 35;
            en.vx *= 1.25;
            this.spawnSparkles(en.x, enTop, '#F97316');
            this.toast('👑 대왕 심술버섯이 어지러워해요! 한 번만 더 폴짝 밟아요!');
            sound.speak('잘했어요! 한 번만 더 폴짝 밟아 봐요!');
          }
        } else if (this.player.invincibleTimer <= 0 && en.hurtFlash <= 0) {
          // 3) 옆에서 부딪혔을 때 (게임오버 없이 큰 몸은 작아지고, 작은 몸은 잠깐 반짝이며 계속 도전!)
          this.player.invincibleTimer = 2.0;
          this.player.vy = -5.5;
          if (this.player.isBig) {
            this.player.isBig = false;
            sound.playShrink();
            this.toast('앗! 몸이 작아졌어요! 심술버섯 위로 폴짝 점프해 밟아 봐요!');
          } else {
            sound.playBlockBump(false);
            this.toast('폴짝! 위로 점프해서 심술버섯 머리를 통! 밟아 볼까요?');
          }
        }
      }
    }
  }

  defeatEnemy(en, instantPop = false) {
    en.alive = false;
    en.squishTimer = instantPop ? 0 : 28;
    this.stats.stomps += 1;
    this.stats.coins += en.kind === 'boss' ? 5 : 1;
    sound.playStomp();
    this.spawnSparkles(en.x, en.y - en.h / 2, '#FACC15');
    this.addFloatingText(
      en.x,
      en.y - en.h,
      en.kind === 'boss' ? '대왕 격파! +5🪙' : '통! 나이스 점프!',
      '#22C55E'
    );
  }

  /** 성 앞의 골인 깃발 도착 체크 */
  checkGoalFlag() {
    if (!this.stageCleared && this.player.x >= this.stage.goalX) {
      this.stageCleared = true;
      this.player.vx = 0;
      sound.playFanfare();
      this.spawnSparkles(this.stage.goalX, 320, '#FACC15');

      const isFinal = this.stageNum >= TOTAL_STAGES;
      sound.speak(
        isFinal
          ? `와아! 마지막 4판까지 모두 깼어요! ${this.character.name} 최고 챔피언!`
          : `야호! ${this.stageNum}판 성공! 다음 판으로 출발해 볼까요?`,
        true
      );

      setTimeout(() => {
        if (this.onStageClear) {
          this.onStageClear({
            stageNum: this.stageNum,
            isFinalStage: isFinal,
            stats: { ...this.stats },
            character: this.character
          });
        }
      }, 950);
    }
  }

  updateBlocksAnim(dt60) {
    const allBlocks = [...this.stage.blocks, ...this.stage.bonusRoom.blocks];
    allBlocks.forEach((b) => {
      if (b.bumpOffset < 0) {
        b.bumpOffset = Math.min(0, b.bumpOffset + 1.4 * dt60);
      }
    });
  }

  updateParticles(dt60) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.x += p.vx * dt60;
      p.y += p.vy * dt60;
      if (p.gravity) p.vy += p.gravity * dt60;
      p.life -= dt60;
      if (p.life <= 0) this.particles.splice(i, 1);
    }

    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i];
      ft.y -= 1.1 * dt60;
      ft.life -= dt60;
      if (ft.life <= 0) this.floatingTexts.splice(i, 1);
    }
  }

  /* 파티클 도우미 함수들 */
  spawnDust(x, y) {
    for (let i = 0; i < 4; i++) {
      this.particles.push({
        x: x + (Math.random() - 0.5) * 14,
        y: y - 4,
        vx: (Math.random() - 0.5) * 2.2,
        vy: -0.8 - Math.random() * 1.4,
        size: 6 + Math.random() * 5,
        color: 'rgba(255, 255, 255, 0.85)',
        life: 18
      });
    }
  }

  spawnBrickDebris(x, y) {
    const dirs = [
      { vx: -3.5, vy: -7 },
      { vx: 3.5, vy: -7 },
      { vx: -2.5, vy: -4 },
      { vx: 2.5, vy: -4 }
    ];
    dirs.forEach((d) => {
      this.particles.push({
        x,
        y,
        vx: d.vx,
        vy: d.vy,
        gravity: 0.45,
        size: 13,
        color: '#C2410C',
        isSquare: true,
        life: 36
      });
    });
  }

  spawnPopCoin(x, y) {
    this.particles.push({
      x,
      y,
      vx: 0,
      vy: -6.5,
      gravity: 0.4,
      size: 14,
      color: '#FACC15',
      life: 26
    });
  }

  spawnSparkles(x, y, color) {
    for (let i = 0; i < 10; i++) {
      const ang = (Math.PI * 2 * i) / 10;
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * 3.5,
        vy: Math.sin(ang) * 3.5,
        size: 6,
        color,
        life: 22
      });
    }
  }

  addFloatingText(x, y, text, color) {
    this.floatingTexts.push({ x, y, text, color, life: 42 });
  }

  toast(msg) {
    if (this.onToast) this.onToast(msg);
  }

  emitHud() {
    if (!this.onHudUpdate || !this.stage) return;
    const progress =
      this.zone === 'bonus'
        ? Math.min(99, Math.round((this.savedExitX / this.stage.goalX) * 100))
        : Math.min(100, Math.max(0, Math.round((this.player.x / this.stage.goalX) * 100)));

    let powerText = this.player.isBig ? '🍄 슈퍼 큰 몸' : '작은 몸';
    if (this.player.starTimer > 0) powerText = '⭐ 무적 스타!';

    this.onHudUpdate({
      stageNum: this.stageNum,
      stageTitle: this.zone === 'bonus' ? '🟢 지하 동전 비밀방!' : this.stage.theme.title,
      heroName: this.character.name,
      heroEmoji: this.character.emoji,
      powerText,
      coins: this.stats.coins,
      steps: this.stats.steps,
      jumps: this.stats.jumps,
      progress
    });
  }

  /* ==========================================================================
     화면 렌더링 (배경 하늘/구름/언덕 + 파이프 + 블록 + 아이템 + 악당 + 주인공 + 성)
     ========================================================================== */
  render() {
    if (!this.stage) return;
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;

    ctx.clearRect(0, 0, w, h);

    if (this.zone === 'bonus') {
      this.renderBonusRoomBackground(ctx, w, h);
    } else {
      this.renderMainBackground(ctx, w, h);
    }

    ctx.save();
    ctx.translate(-Math.round(this.cameraX), 0);

    // 1) 골인 성과 깃발 (지상 월드)
    if (this.zone === 'main') {
      this.renderCastleAndFlag(ctx);
      this.stage.platforms.forEach((pl) => this.renderPlatform(ctx, pl));
    }

    // 2) 블록(물음표 블록 / 벽돌 블록 / 계단 블록)
    const activeBlocks = this.zone === 'bonus' ? this.stage.bonusRoom.blocks : this.stage.blocks;
    activeBlocks.forEach((b) => {
      if (!b.broken) this.renderBlock(ctx, b);
    });

    // 3) 황금 동전 & 슈퍼버섯 / 무적 별 아이템
    this.stage.coins.forEach((c) => {
      if (!c.collected && c.zone === this.zone) this.renderCoin(ctx, c);
    });
    this.items.forEach((it) => {
      if (!it.collected && it.zone === this.zone) this.renderItem(ctx, it);
    });

    // 4) 심술 버섯 악당들
    if (this.zone === 'main') {
      this.stage.enemies.forEach((en) => {
        if (en.alive || en.squishTimer > 0) this.renderEnemy(ctx, en);
      });
    }

    // 5) 주인공 캐릭터 (파이프 속으로 쏙 들어가는 연출 시 파이프보다 먼저 그려서 파이프 뒤에 숨김!)
    const drawHero = () => {
      const blinkSkip =
        this.player.invincibleTimer > 0 && Math.floor(performance.now() / 90) % 2 === 0;
      if (!blinkSkip) {
        let hScale = this.playerHeight;
        if (this.player.growAnimTimer > 0) {
          hScale *= 0.85 + Math.sin(this.player.growAnimTimer * 25) * 0.15;
        }
        drawCharacterSprite(ctx, this.character, {
          x: this.player.x,
          y: this.player.y,
          height: hScale,
          facing: this.player.facing,
          walkPhase: this.player.walkPhase,
          isJumping: !this.player.onGround && !this.pipeAnim,
          isCrouching: this.input.isCrouching && this.player.onGround,
          starTimer: this.player.starTimer
        });
      }
    };

    if (this.pipeAnim) drawHero();

    // 6) 초록 터널(토관) 그리기
    const activePipes = this.zone === 'bonus' ? [this.stage.bonusRoom.exitPipe] : this.stage.pipes;
    activePipes.forEach((p) => this.renderPipe(ctx, p));

    if (!this.pipeAnim) drawHero();

    // 7) 바닥 타일 & 잔디 그리기
    this.renderGround(ctx);

    // 8) 파티클 & 떠오르는 텍스트
    this.renderEffects(ctx);

    ctx.restore();
  }

  renderMainBackground(ctx, w, h) {
    const t = this.stage.theme;
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, t.skyTop);
    grad.addColorStop(1, t.skyBottom);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // 뭉게구름 패럴랙스 스크롤
    ctx.fillStyle = 'rgba(255, 255, 255, 0.82)';
    for (let i = 0; i < 8; i++) {
      const cx = ((i * 360 - this.cameraX * 0.25) % 2600 + 2600) % 2600 - 200;
      const cy = 85 + (i % 3) * 55;
      ctx.beginPath();
      ctx.arc(cx, cy, 28, 0, Math.PI * 2);
      ctx.arc(cx + 26, cy - 10, 34, 0, Math.PI * 2);
      ctx.arc(cx + 56, cy, 26, 0, Math.PI * 2);
      ctx.fill();
    }

    // 둥근 마리오 언덕 패럴랙스
    for (let i = 0; i < 7; i++) {
      const hx = ((i * 480 - this.cameraX * 0.45) % 3100 + 3100) % 3100 - 250;
      const hr = i % 2 === 0 ? 150 : 105;
      ctx.fillStyle = i % 2 === 0 ? t.hillColor : t.hillDark;
      ctx.beginPath();
      ctx.arc(hx, this.stage.groundY, hr, Math.PI, 0);
      ctx.fill();
    }
  }

  renderBonusRoomBackground(ctx, w, h) {
    // 지하 비밀 보너스 방: 신비로운 네이비 벽돌 패턴과 환영 배너
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = '#1E3A8A';
    ctx.lineWidth = 2;
    for (let y = 0; y < h; y += 48) {
      for (let x = 0; x < w; x += 64) {
        const offset = (y / 48) % 2 === 0 ? 0 : 32;
        ctx.strokeRect(x + offset, y, 64, 48);
      }
    }

    ctx.fillStyle = '#FACC15';
    ctx.font = 'bold 28px MaplestoryOTFBold, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('✨ 초록 터널 지하 동전 보너스 방! ✨', w / 2, 74);
  }

  renderGround(ctx) {
    const gy = this.zone === 'bonus' ? this.stage.bonusRoom.groundY : this.stage.groundY;
    const maxW = this.zone === 'bonus' ? this.stage.bonusRoom.width : this.stage.goalX + 700;
    const startX = Math.max(0, Math.floor(this.cameraX / 64) * 64 - 64);
    const endX = Math.min(maxW, this.cameraX + this.width + 128);

    const topColor = this.zone === 'bonus' ? '#2563EB' : this.stage.theme.groundTop;
    const dirtColor = this.zone === 'bonus' ? '#1E3A8A' : this.stage.theme.groundDirt;

    ctx.fillStyle = dirtColor;
    ctx.fillRect(startX, gy, endX - startX, this.height - gy);

    ctx.fillStyle = topColor;
    ctx.fillRect(startX, gy, endX - startX, 18);

    // 바닥 벽돌 격자 무늬
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.18)';
    ctx.lineWidth = 2;
    for (let x = startX; x < endX; x += 64) {
      ctx.strokeRect(x, gy + 18, 64, 40);
      ctx.strokeRect(x + 32, gy + 58, 64, 42);
    }
  }

  renderPlatform(ctx, pl) {
    if (pl.style === 'cloud') {
      ctx.fillStyle = '#FFFFFF';
      for (let x = pl.x + 20; x <= pl.x + pl.w - 20; x += 32) {
        ctx.beginPath();
        ctx.arc(x, pl.y + 12, 22, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#BAE6FD';
      ctx.fillRect(pl.x + 8, pl.y, pl.w - 16, 10);
    } else {
      // 귀여운 거대 버섯 발판 기둥 + 빨간 점박이 갓
      ctx.fillStyle = '#FEF3C7';
      ctx.fillRect(pl.x + pl.w / 2 - 18, pl.y + 16, 36, this.stage.groundY - (pl.y + 16));
      ctx.fillStyle = '#EF4444';
      ctx.beginPath();
      ctx.roundRect(pl.x, pl.y, pl.w, 26, 13);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      for (let sx = pl.x + 28; sx < pl.x + pl.w - 20; sx += 48) {
        ctx.beginPath();
        ctx.arc(sx, pl.y + 13, 8, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  renderBlock(ctx, b) {
    const by = b.y + b.bumpOffset;

    if (b.used) {
      ctx.fillStyle = '#94A3B8';
    } else if (b.type === 'brick') {
      ctx.fillStyle = '#C2410C';
    } else if (b.type === 'solid') {
      ctx.fillStyle = '#D97706';
    } else {
      // 반짝이는 황금 물음표(?) 블록
      const pulse = Math.sin(performance.now() * 0.007) > 0 ? '#FBBF24' : '#F59E0B';
      ctx.fillStyle = pulse;
    }

    ctx.beginPath();
    ctx.roundRect(b.x, by, b.w, b.h, 8);
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#451A03';
    ctx.stroke();

    if (!b.used && b.type.startsWith('q_')) {
      ctx.fillStyle = '#451A03';
      ctx.font = 'bold 28px MaplestoryOTFBold, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('?', b.x + b.w / 2, by + 35);
    } else if (b.type === 'brick') {
      ctx.strokeStyle = '#7C2D12';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(b.x, by + b.h / 2);
      ctx.lineTo(b.x + b.w, by + b.h / 2);
      ctx.moveTo(b.x + b.w / 2, by);
      ctx.lineTo(b.x + b.w / 2, by + b.h / 2);
      ctx.stroke();
    }
  }

  renderPipe(ctx, p) {
    // 초록 터널(토관) 몸통과 입구 테두리 + 광택 하이라이트
    ctx.fillStyle = '#16A34A';
    ctx.fillRect(p.x + 6, p.y + 26, p.w - 12, p.h - 26);
    ctx.fillStyle = '#4ADE80';
    ctx.fillRect(p.x + 15, p.y + 26, 12, p.h - 26);

    ctx.strokeStyle = '#052E16';
    ctx.lineWidth = 3;
    ctx.strokeRect(p.x + 6, p.y + 26, p.w - 12, p.h - 26);

    // 토관 상단 넓은 입구 테두리
    ctx.fillStyle = '#22C55E';
    ctx.beginPath();
    ctx.roundRect(p.x, p.y, p.w, 28, 6);
    ctx.fill();
    ctx.strokeRect(p.x, p.y, p.w, 28);

    // 비밀 지하방 입구이거나 출구 파이프일 경우 아이들을 위한 둥실둥실 화살표 안내판 표시!
    const isInteractive = p.isEntrance || this.zone === 'bonus';
    if (isInteractive) {
      const bob = Math.sin(performance.now() * 0.006) * 6;
      const cx = p.x + p.w / 2;
      const labelY = p.y - 22 + bob;

      ctx.fillStyle = '#15803D';
      ctx.beginPath();
      ctx.roundRect(cx - 56, labelY - 22, 112, 28, 14);
      ctx.fill();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 14px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(this.zone === 'bonus' ? '⬆️ 밖으로 나가기' : '⬇️ 앉으면 비밀방!', cx, labelY - 4);
    }
  }

  renderCoin(ctx, c) {
    const spinW = Math.max(5, Math.abs(Math.cos(performance.now() * 0.005 + c.x * 0.01)) * c.r);
    ctx.save();
    ctx.fillStyle = '#FACC15';
    ctx.strokeStyle = '#B45309';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.ellipse(c.x, c.y, spinW, c.r, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  renderItem(ctx, it) {
    ctx.save();
    ctx.translate(it.x, it.y);
    if (it.kind === 'mushroom') {
      // 귀여운 빨간 점박이 슈퍼버섯!
      ctx.fillStyle = '#FFE4C4';
      ctx.beginPath();
      ctx.roundRect(-11, -15, 22, 15, 5);
      ctx.fill();

      ctx.fillStyle = '#EF4444';
      ctx.beginPath();
      ctx.arc(0, -18, 18, Math.PI, 0);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(0, -27, 5, 0, Math.PI * 2);
      ctx.arc(-10, -21, 4, 0, Math.PI * 2);
      ctx.arc(10, -21, 4, 0, Math.PI * 2);
      ctx.fill();

      // 초롱초롱 눈
      ctx.fillStyle = '#0F172A';
      ctx.fillRect(-5, -12, 3, 6);
      ctx.fillRect(2, -12, 3, 6);
    } else {
      // 반짝이는 황금 무적 별(스타)
      ctx.fillStyle = '#FACC15';
      ctx.strokeStyle = '#B45309';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      for (let i = 0; i < 5; i++) {
        const outerA = -Math.PI / 2 + (i * Math.PI * 2) / 5;
        const innerA = outerA + Math.PI / 5;
        const ox = Math.cos(outerA) * 20;
        const oy = -20 + Math.sin(outerA) * 20;
        const ix = Math.cos(innerA) * 9;
        const iy = -20 + Math.sin(innerA) * 9;
        if (i === 0) ctx.moveTo(ox, oy);
        else ctx.lineTo(ox, oy);
        ctx.lineTo(ix, iy);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#0F172A';
      ctx.fillRect(-4, -23, 2.5, 6);
      ctx.fillRect(2, -23, 2.5, 6);
    }
    ctx.restore();
  }

  renderEnemy(ctx, en) {
    ctx.save();
    ctx.translate(en.x, en.y);

    if (!en.alive) {
      // 밟혀서 납작해진 심술 버섯 연출
      ctx.scale(1.3, 0.35);
    }

    const scale = en.kind === 'boss' ? 1.7 : 1.0;
    ctx.scale(scale, scale);

    if (en.hurtFlash > 0 && Math.floor(en.hurtFlash / 4) % 2 === 0) {
      ctx.globalAlpha = 0.55;
    }

    const step = Math.sin(performance.now() * 0.015) * 4;
    // 파닥거리는 검은 발 두 짝
    ctx.fillStyle = '#1E293B';
    ctx.beginPath();
    ctx.ellipse(-9 + step, -5, 7, 5, 0, 0, Math.PI * 2);
    ctx.ellipse(9 - step, -5, 7, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    // 베이지색 몸통 기둥
    ctx.fillStyle = '#FDE68A';
    ctx.beginPath();
    ctx.roundRect(-11, -18, 22, 13, 5);
    ctx.fill();

    // 버섯 머리 갓 (일반: 밤색, 통통점프: 보라색, 4판 대왕: 진홍색)
    ctx.fillStyle =
      en.kind === 'boss' ? '#DC2626' : en.kind === 'hopper' ? '#9333EA' : '#92400E';
    ctx.beginPath();
    ctx.moveTo(-21, -17);
    ctx.quadraticCurveTo(0, -52, 21, -17);
    ctx.closePath();
    ctx.fill();

    // 귀여운 심술 눈썹과 눈
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.ellipse(-6, -24, 4, 5.5, 0, 0, Math.PI * 2);
    ctx.ellipse(6, -24, 4, 5.5, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#0F172A';
    ctx.beginPath();
    ctx.arc(-5, -24, 2, 0, Math.PI * 2);
    ctx.arc(5, -24, 2, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(-11, -30);
    ctx.lineTo(-2, -27);
    ctx.moveTo(11, -30);
    ctx.lineTo(2, -27);
    ctx.stroke();

    // 4판 대왕 심술버섯은 황금 왕관과 남은 하트 표시!
    if (en.kind === 'boss') {
      ctx.fillStyle = '#FACC15';
      ctx.beginPath();
      ctx.moveTo(-10, -42);
      ctx.lineTo(-8, -52);
      ctx.lineTo(0, -46);
      ctx.lineTo(8, -52);
      ctx.lineTo(10, -42);
      ctx.closePath();
      ctx.fill();

      if (en.alive) {
        ctx.font = 'bold 12px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('❤️'.repeat(en.hp), 0, -57);
      }
    }

    ctx.restore();
  }

  renderCastleAndFlag(ctx) {
    const gx = this.stage.goalX;
    const gy = this.stage.groundY;

    // 1) 골인 깃대
    ctx.fillStyle = '#F8FAFC';
    ctx.fillRect(gx - 4, gy - 280, 8, 280);
    ctx.fillStyle = '#FACC15';
    ctx.beginPath();
    ctx.arc(gx, gy - 286, 12, 0, Math.PI * 2);
    ctx.fill();

    // 깃발 (골인 시 아래에서 꼭대기로 쭉 올라감!)
    const flagY = gy - 80 - this.flagRaiseProgress * 185;
    ctx.fillStyle = '#EF4444';
    ctx.beginPath();
    ctx.moveTo(gx + 4, flagY);
    ctx.lineTo(gx + 68, flagY + 22);
    ctx.lineTo(gx + 4, flagY + 44);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 15px sans-serif';
    ctx.fillText('★', gx + 18, flagY + 27);

    // 2) 오른쪽의 멋진 마리오 골인 성!
    const cx = gx + 120;
    ctx.fillStyle = '#D97706';
    ctx.fillRect(cx, gy - 150, 170, 150);
    ctx.fillStyle = '#B45309';
    ctx.fillRect(cx + 32, gy - 220, 106, 70);

    // 성벽 꼭대기 요철(성가퀴)
    ctx.fillStyle = '#D97706';
    for (let i = 0; i < 5; i++) {
      ctx.fillRect(cx + i * 36, gy - 168, 22, 18);
    }
    for (let i = 0; i < 3; i++) {
      ctx.fillRect(cx + 32 + i * 40, gy - 238, 24, 18);
    }

    // 아치형 성문
    ctx.fillStyle = '#1E293B';
    ctx.beginPath();
    ctx.arc(cx + 85, gy - 45, 32, Math.PI, 0);
    ctx.lineTo(cx + 117, gy);
    ctx.lineTo(cx + 53, gy);
    ctx.closePath();
    ctx.fill();
  }

  renderEffects(ctx) {
    for (const p of this.particles) {
      ctx.fillStyle = p.color;
      if (p.isSquare) {
        ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
      } else {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.font = 'bold 19px MaplestoryOTFBold, sans-serif';
    ctx.textAlign = 'center';
    for (const ft of this.floatingTexts) {
      ctx.fillStyle = '#0F172A';
      ctx.fillText(ft.text, ft.x + 2, ft.y + 2);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
    }
  }
}
