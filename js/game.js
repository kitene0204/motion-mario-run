/**
 * ============================================================================
 * js/game.js
 * 폴짝폴짝 모션 탐험대 - 횡스크롤 마리오 월드 물리 & 렌더링 엔진 (심화 6단계 버전)
 *
 * [핵심 규칙]
 * 1) 앞으로 가기(오른쪽) + 뒤로 가기(왼쪽) 양방향 자유 이동 지원!
 * 2) 버섯 악당·뻐끔꽃·불꽃에 닿았을 때:
 *    - 슈퍼버섯을 먹고 커진 상태(isBig === true)면 작은 몸으로 줄어들며 1회 보호!
 *    - 작은 몸 상태(isBig === false)이거나 구덩이·용암에 빠지면 마리오 실패 연출 후
 *      현재 판의 맨 처음부터 다시 시작합니다! (슈퍼버섯이 정말 소중해집니다!)
 * 3) 심화 장애물: 시냇물·용암 구덩이, 움직이는 발판, 파이프 뻐끔꽃, 초록 거북이 등껍질,
 *    솟구치는 용암 불꽃, 불꽃탄을 쏘는 6판 대왕 심술킹 보스!
 * ============================================================================
 */

import { drawCharacterSprite } from './characters.js';
import { buildStageData, TOTAL_STAGES } from './level.js';
import { sound } from './audio.js';

export class MarioMotionGame {
  constructor({ canvas, onHudUpdate, onToast, onStageClear }) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.width = canvas.width;
    this.height = canvas.height;

    this.onHudUpdate = onHudUpdate;
    this.onToast = onToast;
    this.onStageClear = onStageClear;

    this.running = false;
    this.rafId = null;
    this.lastFrameTime = 0;

    this.character = null;
    this.difficulty = 'easy';
    this.stageNum = 1;
    this.stage = null;

    this.zone = 'main';
    this.savedExitX = 2200;
    this.pipeCooldown = 0;
    this.pipeAnim = null;
    this.failAnim = null; // 악당에 닿거나 구덩이에 빠졌을 때 마리오 점프 후 처음부터 재시작 연출!

    this.items = [];
    this.bossFireballs = [];
    this.particles = [];
    this.floatingTexts = [];

    this.stats = { coins: 0, steps: 0, jumps: 0, stomps: 0 };
    this.stageStartCoins = 0;
    this.stepDistAccum = 0;

    this.input = {
      speedRatio: 0,
      moveDir: 1,
      jumpBufferMs: 0,
      isCrouching: false
    };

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
      w: 36,
      isBig: keepBig,
      starTimer: 0,
      invincibleTimer: 0,
      growAnimTimer: 0,
      onGround: true,
      ridingPlatform: null,
      coyoteMs: 0,
      facing: 1,
      walkPhase: 0
    };
  }

  get playerHeight() {
    return this.player.isBig ? 82 : 56;
  }

  startStage({ character, difficulty, stageNum = 1, keepStats = false }) {
    this.character = character;
    this.difficulty = difficulty;
    this.stageNum = Math.min(TOTAL_STAGES, Math.max(1, stageNum));
    this.stage = buildStageData(this.stageNum, this.difficulty);

    const keepBig = keepStats ? this.player.isBig : false;
    if (!keepStats) {
      this.stats = { coins: 0, steps: 0, jumps: 0, stomps: 0 };
    }
    this.stageStartCoins = this.stats.coins;

    this.player = this.createInitialPlayer(keepBig);
    this.zone = 'main';
    this.cameraX = 0;
    this.items = [];
    this.bossFireballs = [];
    this.particles = [];
    this.floatingTexts = [];
    this.pipeAnim = null;
    this.failAnim = null;
    this.pipeCooldown = 0;
    this.flagRaiseProgress = 0;
    this.stageCleared = false;

    this.emitHud();
    sound.startBgm(this.stage.theme.bgm);

    if (!this.running) {
      this.running = true;
      this.lastFrameTime = performance.now();
      this.loop(this.lastFrameTime);
    }
  }

  /** 악당에 닿거나 구덩이에 빠졌을 때 현재 판을 맨 처음부터 다시 시작! */
  triggerFailAndRestart(reasonMsg) {
    if (this.failAnim || this.stageCleared) return;
    sound.playFail();
    this.toast(reasonMsg);
    sound.speak('앗! 처음부터 다시 힘차게 도전해 봐요!', true);

    this.player.isBig = false;
    this.player.starTimer = 0;
    this.failAnim = {
      timer: 0,
      vy: -11.5
    };
  }

  stop() {
    this.running = false;
    sound.stopBgm();
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  setControlInput({ speedRatio, moveDir = 1, jumpTriggered = false, isCrouching = false }) {
    this.input.speedRatio = Math.max(0, Math.min(1, speedRatio));
    this.input.moveDir = moveDir >= 0 ? 1 : -1;
    this.input.isCrouching = isCrouching;
    if (jumpTriggered) {
      this.input.jumpBufferMs = 200;
    }
  }

  loop(now) {
    if (!this.running) return;
    const dtSec = Math.min(0.04, Math.max(0.008, (now - this.lastFrameTime) / 1000));
    this.lastFrameTime = now;

    this.update(dtSec);
    this.render();

    this.rafId = requestAnimationFrame((t) => this.loop(t));
  }

  update(dt) {
    const dt60 = dt * 60;

    // 0) 실패 후 처음부터 재시작하는 마리오 특유의 점프 낙하 연출!
    if (this.failAnim) {
      this.failAnim.timer += dt;
      this.failAnim.vy += 0.55 * dt60;
      this.player.y += this.failAnim.vy * dt60;

      if (this.failAnim.timer >= 1.15) {
        // 이 판에서 모았던 동전은 이 판 시작 시점으로 되돌리고 현재 판의 처음부터 재시작!
        this.stats.coins = this.stageStartCoins;
        this.startStage({
          character: this.character,
          difficulty: this.difficulty,
          stageNum: this.stageNum,
          keepStats: true
        });
      }
      return;
    }

    if (this.pipeAnim) {
      this.updatePipeTransition(dt);
      return;
    }

    if (this.stageCleared) {
      this.flagRaiseProgress = Math.min(1, this.flagRaiseProgress + dt * 1.1);
      this.updateParticles(dt60);
      return;
    }

    if (this.pipeCooldown > 0) this.pipeCooldown -= dt;
    if (this.player.starTimer > 0) this.player.starTimer = Math.max(0, this.player.starTimer - dt);
    if (this.player.invincibleTimer > 0) this.player.invincibleTimer = Math.max(0, this.player.invincibleTimer - dt);
    if (this.player.growAnimTimer > 0) this.player.growAnimTimer = Math.max(0, this.player.growAnimTimer - dt);

    // 상황별 마리오 배경음 자동 전환
    if (this.player.starTimer > 0) {
      sound.setBgmTheme('star');
    } else if (this.zone === 'bonus') {
      sound.setBgmTheme('underground');
    } else {
      sound.setBgmTheme(this.stage.theme.bgm);
    }

    if (this.input.jumpBufferMs > 0) {
      this.input.jumpBufferMs = Math.max(0, this.input.jumpBufferMs - dt * 1000);
    }

    // 1) 움직이는 공중 발판 먼저 이동 업데이트 (플레이어가 타고 있으면 함께 이동!)
    if (this.zone === 'main') {
      this.updateMovingPlatforms(dt60);
    }

    // 2) 캐릭터 앞으로(1) / 뒤로(-1) 속도 계산
    const maxRunSpeed = 6.5 * this.character.speedMul * (this.player.starTimer > 0 ? 1.22 : 1.0);
    const targetVx = this.input.speedRatio * maxRunSpeed * this.input.moveDir;

    this.player.vx += (targetVx - this.player.vx) * Math.min(1, 0.25 * dt60);
    if (Math.abs(this.player.vx) < 0.08) this.player.vx = 0;

    if (this.player.vx > 0.1) this.player.facing = 1;
    else if (this.player.vx < -0.1) this.player.facing = -1;

    const absVx = Math.abs(this.player.vx);
    if (absVx > 0.2 && this.player.onGround) {
      this.player.walkPhase += absVx * 0.11 * dt60;
      this.stepDistAccum += absVx * dt60;
      if (this.stepDistAccum >= 52) {
        this.stepDistAccum = 0;
        this.stats.steps += 1;
        if (this.input.speedRatio >= 0.62) {
          this.spawnDust(this.player.x - this.player.facing * 12, this.player.y);
        }
      }
    }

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

    // 3) 점프 처리
    if (this.player.onGround) {
      this.player.coyoteMs = 150;
    } else {
      this.player.coyoteMs = Math.max(0, this.player.coyoteMs - dt * 1000);
    }

    if (this.input.jumpBufferMs > 0 && this.player.coyoteMs > 0) {
      const jumpPower = 14.6 * this.character.jumpMul;
      this.player.vy = -jumpPower;
      this.player.onGround = false;
      this.player.ridingPlatform = null;
      this.player.coyoteMs = 0;
      this.input.jumpBufferMs = 0;
      this.stats.jumps += 1;
      sound.playJump(this.player.isBig);
      this.spawnDust(this.player.x, this.player.y);
    }

    // 4) 가로 이동 및 장애물 충돌
    this.player.x += this.player.vx * dt60;
    const maxWorldX = this.zone === 'bonus' ? this.stage.bonusRoom.width - 40 : this.stage.goalX + 260;
    this.player.x = Math.max(40, Math.min(maxWorldX, this.player.x));
    this.resolveHorizontalCollisions();

    // 5) 세로 중력 이동 및 바닥·구덩이·블록 충돌
    const gravity = (this.player.vy > 0 ? 0.62 * this.character.gravityMul : 0.58) * dt60;
    const prevY = this.player.y;
    this.player.vy = Math.min(16, this.player.vy + gravity);
    this.player.y += this.player.vy * dt60;
    this.player.onGround = false;
    this.player.ridingPlatform = null;

    this.resolveVerticalCollisions(prevY);

    // 구덩이(시냇물 / 하늘낭떠러지 / 용암) 아래로 빠졌는지 체크!
    if (this.player.y > this.height + 36) {
      this.triggerFailAndRestart('💦 앗! 구덩이에 빠졌어요! 처음부터 다시 뛰어넘어 봐요!');
      return;
    }

    // 6) 초록 터널, 동전, 아이템, 심화 함정(뻐끔꽃, 용암 불꽃, 보스 불꽃탄), 악당 업데이트
    this.checkPipeEntry();
    this.updateCoins();
    this.updateBlocksAnim(dt60);
    this.updateItems(dt60);

    if (this.zone === 'main') {
      this.updatePiranhas(dt60);
      this.updateLavaBalls(dt60);
      this.updateBossFireballs(dt60);
      this.updateEnemies(dt60);
      this.checkGoalFlag();
    }

    this.updateParticles(dt60);

    // 7) 양방향 카메라 스크롤 (뒤로 갈 때도 카메라가 주인공을 자연스럽게 따라갑니다!)
    if (this.zone === 'bonus') {
      this.cameraX = 0;
    } else {
      const lookOffset = this.player.facing === 1 ? this.width * 0.34 : this.width * 0.48;
      const targetCamX = Math.max(
        0,
        Math.min(this.stage.goalX - this.width + 320, this.player.x - lookOffset)
      );
      this.cameraX += (targetCamX - this.cameraX) * Math.min(1, 0.16 * dt60);
    }

    this.emitHud();
  }

  /** 주인공 위치가 구덩이(바닥이 끊긴 구간) 위인지 확인합니다 */
  isOverPit(x) {
    if (this.zone === 'bonus') return false;
    return this.stage.pits.some((pit) => x > pit.startX + 10 && x < pit.endX - 10);
  }

  updateMovingPlatforms(dt60) {
    for (const pl of this.stage.platforms) {
      pl.prevX = pl.x;
      pl.prevY = pl.y;
      if (pl.moveX || pl.moveY) {
        pl.phase += pl.speed * dt60;
        pl.x = pl.baseX + Math.sin(pl.phase) * pl.moveX;
        pl.y = pl.baseY + Math.cos(pl.phase) * pl.moveY;
      }
    }

    // 발판 위에 서 있던 주인공을 발판 이동량만큼 함께 태워 이동시킵니다
    if (this.player.ridingPlatform) {
      const rp = this.player.ridingPlatform;
      this.player.x += rp.x - rp.prevX;
      this.player.y += rp.y - rp.prevY;
    }
  }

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

  resolveVerticalCollisions(prevY) {
    const groundY = this.zone === 'bonus' ? this.stage.bonusRoom.groundY : this.stage.groundY;
    const pHalf = this.player.w / 2 - 3;
    const pH = this.playerHeight;
    const { blocks, pipes, platforms } = this.getActiveSolids();

    // 1. 땅바닥 착지 (단, 구덩이 구간이 아닐 때만 땅이 받쳐 줍니다!)
    if (!this.isOverPit(this.player.x) && prevY <= groundY + 14 && this.player.y >= groundY) {
      this.player.y = groundY;
      this.player.vy = 0;
      this.player.onGround = true;
    }

    // 2. 내려오는 중 블록, 파이프, 움직이는 발판 위에 착지
    if (this.player.vy >= 0) {
      const checkLanding = (rx, ry, rw, platObj = null) => {
        if (this.player.x + pHalf > rx && this.player.x - pHalf < rx + rw) {
          const tolerance = platObj ? 18 : 12;
          if (prevY <= ry + tolerance && this.player.y >= ry - 2) {
            this.player.y = ry;
            this.player.vy = 0;
            this.player.onGround = true;
            if (platObj) this.player.ridingPlatform = platObj;
          }
        }
      };

      blocks.forEach((b) => checkLanding(b.x, b.y, b.w));
      pipes.forEach((p) => checkLanding(p.x, p.y, p.w));
      platforms.forEach((pl) => checkLanding(pl.x, pl.y, pl.w, pl));
    }

    // 3. 점프해 올라가며 블록 밑면 머리로 깨기
    if (this.player.vy < 0) {
      const headY = this.player.y - pH;
      const prevHeadY = prevY - pH;

      for (const b of blocks) {
        const bottomY = b.y + b.h;
        if (this.player.x + pHalf > b.x && this.player.x - pHalf < b.x + b.w) {
          if (prevHeadY >= bottomY - 12 && headY <= bottomY) {
            this.player.y = bottomY + pH;
            this.player.vy = 1.8;
            this.handleBlockHit(b);
            break;
          }
        }
      }
    }
  }

  /** 주인공이 데미지를 입었을 때 처리 (큰 몸 -> 작은 몸 보호 / 작은 몸 -> 처음부터 재시작!) */
  damagePlayer(failMsg) {
    if (this.player.starTimer > 0 || this.player.invincibleTimer > 0 || this.failAnim) return;

    if (this.player.isBig) {
      // 슈퍼버섯을 먹은 큰 몸 상태면 한 번 살려 주고 작은 몸으로 줄어듭니다!
      this.player.isBig = false;
      this.player.invincibleTimer = 2.0;
      this.player.vy = -6.5;
      sound.playShrink();
      this.toast('🍄 휴! 슈퍼버섯 덕분에 살았어요! 이제 조심조심!');
    } else {
      // 작은 몸 상태에서 닿으면 그 판의 맨 처음부터 다시 시작!
      this.triggerFailAndRestart(failMsg);
    }
  }

  handleBlockHit(block) {
    if (block.type === 'solid') {
      sound.playBlockBump(false);
      return;
    }

    block.bumpOffset = -12;

    if (this.zone === 'main') {
      this.stage.enemies.forEach((en) => {
        if (en.alive && Math.abs(en.x - (block.x + block.w / 2)) < 48 && Math.abs(en.y - block.y) < 18) {
          this.defeatEnemy(en, true);
        }
      });
    }

    if (block.type === 'brick') {
      if (this.player.isBig || this.player.starTimer > 0) {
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
        vx: 1.7,
        vy: -3.5,
        r: 18,
        zone: this.zone,
        collected: false
      });
      this.toast('🍄 슈퍼버섯 등장! 놓쳤다면 ⬅️ 뒤로 가서 꼭 먹으세요!');
      sound.speak('슈퍼버섯이 나왔어요!');
    } else if (block.type === 'q_star') {
      sound.playBlockBump(false);
      this.items.push({
        kind: 'star',
        x: block.x + block.w / 2,
        y: block.y - 6,
        vx: 2.0,
        vy: -6,
        r: 19,
        zone: this.zone,
        collected: false
      });
      this.toast('⭐ 반짝반짝 무적 스타 등장!');
      sound.speak('무적 별이 나왔어요!');
    }
  }

  checkPipeEntry() {
    if (this.pipeCooldown > 0) return;

    if (this.zone === 'main') {
      for (const pipe of this.stage.pipes) {
        if (!pipe.isEntrance) continue;
        const pipeCenterX = pipe.x + pipe.w / 2;
        const nearX = Math.abs(this.player.x - pipeCenterX) < 58;
        const nearY =
          Math.abs(this.player.y - pipe.y) < 18 ||
          (Math.abs(this.player.x - pipeCenterX) < 62 && this.player.onGround);

        if (nearX && nearY && this.input.isCrouching) {
          this.savedExitX = pipe.exitX || pipe.x + 500;
          this.player.x = pipeCenterX;
          this.player.y = pipe.y;
          sound.playPipe();
          this.toast('🟢 슈우웅~ 초록 터널 속 지하 동전 방으로 들어가요!');
          sound.speak('우와! 비밀 초록 터널 속으로 들어가요!');
          this.pipeAnim = { mode: 'enter_bonus', timer: 0, duration: 0.65, startY: pipe.y };
          break;
        }
      }
    } else if (this.zone === 'bonus') {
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
        this.pipeAnim = { mode: 'exit_bonus', timer: 0, duration: 0.65, startY: exitPipe.y };
      }
    }
  }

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

  updateItems(dt60) {
    const groundY = this.zone === 'bonus' ? this.stage.bonusRoom.groundY : this.stage.groundY;
    const { blocks, pipes } = this.getActiveSolids();

    for (const it of this.items) {
      if (it.collected || it.zone !== this.zone) continue;

      it.vy = Math.min(10, it.vy + 0.42 * dt60);
      it.x += it.vx * dt60;
      it.y += it.vy * dt60;

      if (!this.isOverPit(it.x) && it.y >= groundY) {
        it.y = groundY;
        it.vy = it.kind === 'star' ? -7.5 : 0;
      }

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

      const pCenterY = this.player.y - this.playerHeight / 2;
      if (Math.abs(this.player.x - it.x) < 38 && Math.abs(pCenterY - (it.y - it.r)) < this.playerHeight * 0.65) {
        it.collected = true;
        sound.playPowerUp();
        this.spawnSparkles(it.x, it.y - 16, it.kind === 'star' ? '#FACC15' : '#EF4444');

        if (it.kind === 'mushroom') {
          this.player.isBig = true;
          this.player.growAnimTimer = 0.6;
          this.stats.coins += 3;
          this.toast(`🍄 ${this.character.name} 파워 업! 이제 한 번 부딪혀도 버틸 수 있어요!`);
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

  /** 4·5·6판 파이프 속에서 올라왔다 내려가는 빨간 무는 꽃(뻐끔플라워) 업데이트 */
  updatePiranhas(dt60) {
    for (const pf of this.stage.piranhas) {
      pf.phase += pf.speed * dt60;
      // sin 파형으로 파이프 속에서 잠시 멈췄다가 쑥 올라와 입을 뻐끔거림
      const wave = Math.sin(pf.phase);
      pf.offsetY = wave > -0.15 ? -Math.min(1, (wave + 0.15) * 1.3) * 54 : 0;

      if (pf.offsetY < -14) {
        const flowerTop = pf.pipeTopY + pf.offsetY;
        const dx = Math.abs(this.player.x - pf.x);
        if (dx < 32 && this.player.y > flowerTop + 6 && this.player.y - this.playerHeight < pf.pipeTopY) {
          if (this.player.starTimer > 0) {
            pf.phase = -Math.PI / 2; // 무적 별이면 꽃을 파이프 속으로 쏙 밀어 넣음
          } else {
            this.damagePlayer('🌺 앗! 파이프 무는 꽃에 닿았어요! 꽃이 들어갈 때 뛰어넘어 봐요!');
          }
        }
      }
    }
  }

  /** 5·6판 용암 구덩이에서 치솟는 불꽃 구슬 업데이트 */
  updateLavaBalls(dt60) {
    for (const lb of this.stage.lavaBalls) {
      if (lb.y >= lb.baseY) {
        lb.timer += dt60;
        if (lb.timer >= lb.interval) {
          lb.timer = 0;
          lb.vy = -13.2;
          lb.y = lb.baseY - 2;
        }
      } else {
        lb.vy += 0.36 * dt60;
        lb.y += lb.vy * dt60;
        if (lb.y > lb.baseY) {
          lb.y = lb.baseY;
          lb.vy = 0;
        }

        // 주인공과 불꽃 구슬 충돌 체크
        const pCenterY = this.player.y - this.playerHeight / 2;
        const dx = this.player.x - lb.x;
        const dy = pCenterY - lb.y;
        if (dx * dx + dy * dy < 34 * 34) {
          this.damagePlayer('🔥 앗 뜨거! 용암 불꽃에 닿았어요! 뒤로 살짝 피했다가 점프해요!');
        }
      }
    }
  }

  /** 6판 대왕 심술킹이 쏘는 불꽃탄 업데이트 */
  updateBossFireballs(dt60) {
    for (let i = this.bossFireballs.length - 1; i >= 0; i--) {
      const fb = this.bossFireballs[i];
      fb.x += fb.vx * dt60;
      fb.vy += 0.42 * dt60;
      fb.y += fb.vy * dt60;
      if (fb.y >= this.stage.groundY - 12) {
        fb.y = this.stage.groundY - 12;
        fb.vy = -6.2; // 땅을 통통 튀며 굴러옴!
      }
      fb.life -= dt60;

      const pCenterY = this.player.y - this.playerHeight / 2;
      if (Math.abs(this.player.x - fb.x) < 28 && Math.abs(pCenterY - fb.y) < this.playerHeight * 0.52) {
        this.bossFireballs.splice(i, 1);
        this.damagePlayer('🔥 대왕의 불꽃탄에 맞았어요! 폴짝 뛰어넘어 머리를 밟아 봐요!');
        continue;
      }

      if (fb.life <= 0) this.bossFireballs.splice(i, 1);
    }
  }

  /** 심술 버섯 · 초록 거북이(등껍질) · 점프 버섯 · 6판 대마왕 보스 업데이트 */
  updateEnemies(dt60) {
    const groundY = this.stage.groundY;

    for (const en of this.stage.enemies) {
      if (!en.alive) {
        if (en.squishTimer > 0) en.squishTimer -= dt60;
        continue;
      }

      if (en.hurtFlash > 0) en.hurtFlash = Math.max(0, en.hurtFlash - dt60);

      // 1) 슬라이딩 중인 초록 거북이 등껍질은 빠르게 질주하며 다른 악당들을 연쇄 격파!
      if (en.shellState === 'sliding_shell') {
        en.x += en.vx * dt60;
        for (const p of this.stage.pipes) {
          if (en.x + 20 > p.x && en.x - 20 < p.x + p.w) {
            en.vx *= -1;
            en.x += en.vx * 2;
            sound.playBlockBump(false);
          }
        }
        // 등껍질이 다른 악당들을 도미노처럼 쓰러뜨림!
        for (const other of this.stage.enemies) {
          if (other !== en && other.alive && other.kind !== 'boss' && Math.abs(other.x - en.x) < 38) {
            this.defeatEnemy(other, true);
          }
        }
      } else if (en.shellState === 'idle_shell') {
        // 멈춰 있는 등껍질
      } else {
        // 일반 순찰 이동
        en.x += en.vx * dt60;
        if (en.x <= en.minX) {
          en.x = en.minX;
          en.vx = Math.abs(en.vx);
        } else if (en.x >= en.maxX) {
          en.x = en.maxX;
          en.vx = -Math.abs(en.vx);
        }

        for (const p of this.stage.pipes) {
          if (en.x + en.w / 2 > p.x && en.x - en.w / 2 < p.x + p.w) {
            en.vx *= -1;
            en.x += en.vx * 3;
          }
        }
      }

      // 통통 버섯(hopper) 및 6판 보스 점프 & 불꽃 발사 패턴
      if ((en.kind === 'hopper' || en.kind === 'boss') && en.shellState === 'none') {
        en.hopTimer += dt60;
        if (en.y >= groundY && en.hopTimer > (en.kind === 'boss' ? 92 : 76)) {
          en.vy = en.kind === 'boss' ? -9.4 : -7.8;
          en.hopTimer = 0;
        }
        en.vy += 0.38 * dt60;
        en.y = Math.min(groundY, en.y + en.vy * dt60);
        if (en.y >= groundY) en.vy = 0;

        // 6판 이상 월드 보스(10, 15, 20, 25, 30판)는 통통 불꽃탄 발사!
        if (en.kind === 'boss' && en.canShootFire && Math.abs(this.player.x - en.x) < 740) {
          en.fireTimer -= dt60;
          if (en.fireTimer <= 0) {
            en.fireTimer = Math.max(75, 130 - this.stageNum * 1.5);
            const dir = this.player.x < en.x ? -1 : 1;
            this.bossFireballs.push({
              x: en.x + dir * 42,
              y: en.y - 36,
              vx: dir * (4.2 + this.stageNum * 0.05),
              vy: -3,
              life: 210
            });
            sound.playBlockBump(false);
          }
        }
      }

      // 주인공과 악당 충돌 판정!
      const dx = Math.abs(this.player.x - en.x);
      const hitW = (this.player.w + en.w) * 0.44;
      const enTop = en.y - en.h;
      const pTop = this.player.y - this.playerHeight;

      if (dx < hitW && this.player.y > enTop + 4 && pTop < en.y - 4) {
        if (this.player.starTimer > 0) {
          this.defeatEnemy(en, true);
          continue;
        }

        // 가만히 멈춰 있는 초록 등껍질은 옆에서 차기만 해도 앞으로 쌩~ 발사!
        if (en.shellState === 'idle_shell') {
          en.shellState = 'sliding_shell';
          en.vx = (this.player.x <= en.x ? 1 : -1) * 8.5;
          this.player.invincibleTimer = 0.25;
          sound.playStomp();
          this.addFloatingText(en.x, enTop, '등껍질 슛!', '#22C55E');
          continue;
        }

        // 위에서 점프해 머리를 발로 밟았는지 판정
        const isStomping = this.player.vy > -1.0 && this.player.y <= enTop + en.h * 0.55;
        if (isStomping) {
          this.player.vy = -11.2;
          this.player.y = enTop;

          if (en.kind === 'koopa' && en.shellState === 'none') {
            en.shellState = 'idle_shell';
            en.h = 30;
            en.vx = 0;
            sound.playStomp();
            this.addFloatingText(en.x, en.y - 34, '등껍질 변신!', '#22C55E');
          } else if (en.shellState === 'sliding_shell') {
            en.shellState = 'idle_shell';
            en.vx = 0;
            sound.playStomp();
          } else {
            en.hp -= 1;
            if (en.hp <= 0) {
              this.defeatEnemy(en, false);
            } else {
              sound.playStomp();
              en.hurtFlash = 35;
              en.vx *= 1.18;
              this.spawnSparkles(en.x, enTop, '#F97316');
              this.toast(`👑 대왕 심술킹 명중! 앞으로 ${en.hp}번만 더 폴짝 밟아요!`);
              sound.speak('잘했어요! 한 번만 더 폴짝 밟아 봐요!');
            }
          }
        } else if (en.hurtFlash <= 0) {
          // 옆에서 버섯 악당에 닿음 -> 큰 몸이면 작아지고, 작은 몸이면 그 판 처음부터 재시작!
          this.damagePlayer('🍄 앗! 심술버섯 악당에 닿았어요! 처음부터 다시 도전해 봐요!');
          if (this.failAnim) return;
        }
      }
    }
  }

  defeatEnemy(en, instantPop = false) {
    en.alive = false;
    en.squishTimer = instantPop ? 0 : 26;
    this.stats.stomps += 1;
    this.stats.coins += en.kind === 'boss' ? 10 : 1;
    sound.playStomp();
    this.spawnSparkles(en.x, en.y - en.h / 2, '#FACC15');
    this.addFloatingText(
      en.x,
      en.y - en.h,
      en.kind === 'boss' ? '대마왕 격파! +10🪙' : '통! 나이스!',
      '#22C55E'
    );
  }

  checkGoalFlag() {
    if (!this.stageCleared && this.player.x >= this.stage.goalX) {
      this.stageCleared = true;
      this.player.vx = 0;
      sound.playFanfare();
      this.spawnSparkles(this.stage.goalX, 320, '#FACC15');

      const isFinal = this.stageNum >= TOTAL_STAGES;
      if (isFinal) {
        sound.speak('축하합니다! 일 판부터 마지막 삼십 판 대마왕 성까지 모두 정복했어요! 전설의 모션 챔피언!', true);
      } else if (this.stage.theme.isBossStage) {
        sound.speak('우와! 월드 보스를 물리치고 새로운 월드로 넘어갑니다! 정말 대단해요!', true);
      } else {
        sound.speak('야호! 멋지게 골인했어요! 더 스릴 넘치는 다음 판으로 출발해 볼까요?', true);
      }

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
    [...this.stage.blocks, ...this.stage.bonusRoom.blocks].forEach((b) => {
      if (b.bumpOffset < 0) b.bumpOffset = Math.min(0, b.bumpOffset + 1.4 * dt60);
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
    [
      { vx: -3.5, vy: -7 },
      { vx: 3.5, vy: -7 },
      { vx: -2.5, vy: -4 },
      { vx: 2.5, vy: -4 }
    ].forEach((d) => {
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
    this.particles.push({ x, y, vx: 0, vy: -6.5, gravity: 0.4, size: 14, color: '#FACC15', life: 26 });
  }

  spawnSparkles(x, y, color) {
    for (let i = 0; i < 10; i++) {
      const ang = (Math.PI * 2 * i) / 10;
      this.particles.push({ x, y, vx: Math.cos(ang) * 3.5, vy: Math.sin(ang) * 3.5, size: 6, color, life: 22 });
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

    let powerText = this.player.isBig ? '🍄 슈퍼 큰 몸' : '작은 몸(조심!)';
    if (this.player.starTimer > 0) powerText = '⭐ 무적 스타!';

    this.onHudUpdate({
      stageNum: this.stageNum,
      stageStars: this.stage.theme.stars,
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
     렌더링 (배경 + 구덩이/용암 + 뻐끔꽃 + 파이프 + 이동 발판 + 악당 + 보스 불꽃 + 주인공)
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

    if (this.zone === 'main') {
      this.renderCastleAndFlag(ctx);
      this.stage.platforms.forEach((pl) => this.renderPlatform(ctx, pl));
      // 파이프 속에서 올라오는 빨간 뻐끔꽃은 파이프보다 먼저 그려서 파이프 안쪽이 자연스럽게 가려지게 함!
      this.stage.piranhas.forEach((pf) => this.renderPiranha(ctx, pf));
    }

    const activeBlocks = this.zone === 'bonus' ? this.stage.bonusRoom.blocks : this.stage.blocks;
    activeBlocks.forEach((b) => {
      if (!b.broken) this.renderBlock(ctx, b);
    });

    this.stage.coins.forEach((c) => {
      if (!c.collected && c.zone === this.zone) this.renderCoin(ctx, c);
    });
    this.items.forEach((it) => {
      if (!it.collected && it.zone === this.zone) this.renderItem(ctx, it);
    });

    if (this.zone === 'main') {
      this.stage.enemies.forEach((en) => {
        if (en.alive || en.squishTimer > 0) this.renderEnemy(ctx, en);
      });
      this.bossFireballs.forEach((fb) => this.renderFireball(ctx, fb.x, fb.y, 13));
    }

    const drawHero = () => {
      const blinkSkip =
        !this.failAnim && this.player.invincibleTimer > 0 && Math.floor(performance.now() / 90) % 2 === 0;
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
          isJumping: (!this.player.onGround && !this.pipeAnim) || Boolean(this.failAnim),
          isCrouching: this.input.isCrouching && this.player.onGround && !this.failAnim,
          starTimer: this.player.starTimer
        });
      }
    };

    if (this.pipeAnim) drawHero();

    const activePipes = this.zone === 'bonus' ? [this.stage.bonusRoom.exitPipe] : this.stage.pipes;
    activePipes.forEach((p) => this.renderPipe(ctx, p));

    this.renderGroundAndPits(ctx);

    if (this.zone === 'main') {
      this.stage.lavaBalls.forEach((lb) => {
        if (lb.y < lb.baseY) this.renderFireball(ctx, lb.x, lb.y, 17);
      });
    }

    if (!this.pipeAnim) drawHero();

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

    ctx.fillStyle = this.stageNum >= 5 ? 'rgba(255, 255, 255, 0.2)' : 'rgba(255, 255, 255, 0.82)';
    for (let i = 0; i < 8; i++) {
      const cx = ((i * 360 - this.cameraX * 0.25) % 2600 + 2600) % 2600 - 200;
      const cy = 85 + (i % 3) * 55;
      ctx.beginPath();
      ctx.arc(cx, cy, 28, 0, Math.PI * 2);
      ctx.arc(cx + 26, cy - 10, 34, 0, Math.PI * 2);
      ctx.arc(cx + 56, cy, 26, 0, Math.PI * 2);
      ctx.fill();
    }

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

  renderGroundAndPits(ctx) {
    const gy = this.zone === 'bonus' ? this.stage.bonusRoom.groundY : this.stage.groundY;
    const maxW = this.zone === 'bonus' ? this.stage.bonusRoom.width : this.stage.goalX + 700;
    const topColor = this.zone === 'bonus' ? '#2563EB' : this.stage.theme.groundTop;
    const dirtColor = this.zone === 'bonus' ? '#1E3A8A' : this.stage.theme.groundDirt;

    // 구덩이를 제외한 땅 구간(segments) 계산
    const segments = [];
    if (this.zone === 'bonus' || this.stage.pits.length === 0) {
      segments.push({ s: 0, e: maxW });
    } else {
      let cursor = 0;
      const sortedPits = [...this.stage.pits].sort((a, b) => a.startX - b.startX);
      for (const pit of sortedPits) {
        if (pit.startX > cursor) segments.push({ s: cursor, e: pit.startX });
        cursor = pit.endX;

        // 구덩이 내부 물결 또는 부글부글 용암 렌더링
        if (pit.style === 'lava') {
          ctx.fillStyle = '#DC2626';
          ctx.fillRect(pit.startX, gy + 26, pit.endX - pit.startX, this.height - gy);
          ctx.fillStyle = '#FACC15';
          const wave = Math.sin(performance.now() * 0.008) * 4;
          ctx.fillRect(pit.startX, gy + 24 + wave, pit.endX - pit.startX, 10);
        } else if (pit.style === 'water') {
          ctx.fillStyle = '#0284C7';
          ctx.fillRect(pit.startX, gy + 28, pit.endX - pit.startX, this.height - gy);
          ctx.fillStyle = '#7DD3FC';
          const wave = Math.sin(performance.now() * 0.006) * 3;
          ctx.fillRect(pit.startX, gy + 26 + wave, pit.endX - pit.startX, 8);
        }
      }
      if (cursor < maxW) segments.push({ s: cursor, e: maxW });
    }

    for (const seg of segments) {
      ctx.fillStyle = dirtColor;
      ctx.fillRect(seg.s, gy, seg.e - seg.s, this.height - gy);
      ctx.fillStyle = topColor;
      ctx.fillRect(seg.s, gy, seg.e - seg.s, 18);

      ctx.strokeStyle = 'rgba(0, 0, 0, 0.18)';
      ctx.lineWidth = 2;
      for (let x = Math.floor(seg.s / 64) * 64; x < seg.e; x += 64) {
        const rx = Math.max(seg.s, x);
        const rw = Math.min(64, seg.e - rx);
        if (rw > 4) ctx.strokeRect(rx, gy + 18, rw, 40);
      }
    }
  }

  renderPlatform(ctx, pl) {
    if (pl.style === 'cloud') {
      ctx.fillStyle = '#FFFFFF';
      for (let x = pl.x + 20; x <= pl.x + pl.w - 20; x += 30) {
        ctx.beginPath();
        ctx.arc(x, pl.y + 12, 20, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#BAE6FD';
      ctx.fillRect(pl.x + 8, pl.y, pl.w - 16, 10);
    } else if (pl.style === 'stone') {
      ctx.fillStyle = '#64748B';
      ctx.beginPath();
      ctx.roundRect(pl.x, pl.y, pl.w, 22, 6);
      ctx.fill();
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 3;
      ctx.stroke();
    } else {
      ctx.fillStyle = '#EF4444';
      ctx.beginPath();
      ctx.roundRect(pl.x, pl.y, pl.w, 24, 12);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      for (let sx = pl.x + 26; sx < pl.x + pl.w - 20; sx += 44) {
        ctx.beginPath();
        ctx.arc(sx, pl.y + 12, 7, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  renderPiranha(ctx, pf) {
    if (pf.offsetY >= -2) return;
    const headY = pf.pipeTopY + pf.offsetY + 18;

    ctx.save();
    // 초록 줄기
    ctx.fillStyle = '#16A34A';
    ctx.fillRect(pf.x - 6, headY, 12, pf.pipeTopY - headY + 10);

    // 빨간 점박이 무는 꽃 머리 (입이 뻐끔뻐끔 열렸다 닫힘!)
    const jawOpen = 0.25 + Math.abs(Math.sin(performance.now() * 0.012)) * 0.45;
    ctx.fillStyle = '#DC2626';
    ctx.beginPath();
    ctx.arc(pf.x, headY, 20, -Math.PI / 2 + jawOpen, Math.PI * 1.5 - jawOpen);
    ctx.lineTo(pf.x, headY);
    ctx.closePath();
    ctx.fill();

    // 하얀 점박이 & 뾰족 이빨
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(pf.x - 8, headY + 5, 4, 0, Math.PI * 2);
    ctx.arc(pf.x + 9, headY + 4, 3.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  renderFireball(ctx, x, y, r) {
    ctx.save();
    ctx.fillStyle = '#EF4444';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FACC15';
    ctx.beginPath();
    ctx.arc(x, y, r * 0.58, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  renderBlock(ctx, b) {
    const by = b.y + b.bumpOffset;
    if (b.used) ctx.fillStyle = '#94A3B8';
    else if (b.type === 'brick') ctx.fillStyle = '#C2410C';
    else if (b.type === 'solid') ctx.fillStyle = '#D97706';
    else ctx.fillStyle = Math.sin(performance.now() * 0.007) > 0 ? '#FBBF24' : '#F59E0B';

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
    ctx.fillStyle = '#16A34A';
    ctx.fillRect(p.x + 6, p.y + 26, p.w - 12, p.h - 26);
    ctx.fillStyle = '#4ADE80';
    ctx.fillRect(p.x + 15, p.y + 26, 12, p.h - 26);

    ctx.strokeStyle = '#052E16';
    ctx.lineWidth = 3;
    ctx.strokeRect(p.x + 6, p.y + 26, p.w - 12, p.h - 26);

    ctx.fillStyle = '#22C55E';
    ctx.beginPath();
    ctx.roundRect(p.x, p.y, p.w, 28, 6);
    ctx.fill();
    ctx.strokeRect(p.x, p.y, p.w, 28);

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
      ctx.fillStyle = '#0F172A';
      ctx.fillRect(-5, -12, 3, 6);
      ctx.fillRect(2, -12, 3, 6);
    } else {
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

    if (!en.alive) ctx.scale(1.3, 0.35);

    // 초록 거북이(엉금엉금 스타일) 및 등껍질 그리기
    if (en.kind === 'koopa') {
      if (en.shellState !== 'none') {
        ctx.fillStyle = '#16A34A';
        ctx.strokeStyle = '#FEF3C7';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.ellipse(0, -14, 19, 14, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
        return;
      }

      const dir = en.vx <= 0 ? -1 : 1;
      ctx.scale(dir, 1);
      const step = Math.sin(performance.now() * 0.016) * 4;
      ctx.fillStyle = '#FACC15';
      ctx.beginPath();
      ctx.ellipse(-7 + step, -5, 6, 4.5, 0, 0, Math.PI * 2);
      ctx.ellipse(7 - step, -5, 6, 4.5, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#16A34A';
      ctx.beginPath();
      ctx.ellipse(-2, -22, 15, 13, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#FDE047';
      ctx.beginPath();
      ctx.arc(13, -34, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#0F172A';
      ctx.beginPath();
      ctx.arc(16, -35, 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      return;
    }

    const scale = en.kind === 'boss' ? 1.78 : 1.0;
    ctx.scale(scale, scale);

    if (en.hurtFlash > 0 && Math.floor(en.hurtFlash / 4) % 2 === 0) ctx.globalAlpha = 0.55;

    const step = Math.sin(performance.now() * 0.015) * 4;
    ctx.fillStyle = '#1E293B';
    ctx.beginPath();
    ctx.ellipse(-9 + step, -5, 7, 5, 0, 0, Math.PI * 2);
    ctx.ellipse(9 - step, -5, 7, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#FDE68A';
    ctx.beginPath();
    ctx.roundRect(-11, -18, 22, 13, 5);
    ctx.fill();

    ctx.fillStyle = en.kind === 'boss' ? '#DC2626' : en.kind === 'hopper' ? '#9333EA' : '#92400E';
    ctx.beginPath();
    ctx.moveTo(-21, -17);
    ctx.quadraticCurveTo(0, -52, 21, -17);
    ctx.closePath();
    ctx.fill();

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

    ctx.fillStyle = '#F8FAFC';
    ctx.fillRect(gx - 4, gy - 280, 8, 280);
    ctx.fillStyle = '#FACC15';
    ctx.beginPath();
    ctx.arc(gx, gy - 286, 12, 0, Math.PI * 2);
    ctx.fill();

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

    const cx = gx + 120;
    ctx.fillStyle = this.stageNum >= 5 ? '#475569' : '#D97706';
    ctx.fillRect(cx, gy - 150, 170, 150);
    ctx.fillStyle = this.stageNum >= 5 ? '#334155' : '#B45309';
    ctx.fillRect(cx + 32, gy - 220, 106, 70);

    ctx.fillStyle = this.stageNum >= 5 ? '#475569' : '#D97706';
    for (let i = 0; i < 5; i++) ctx.fillRect(cx + i * 36, gy - 168, 22, 18);
    for (let i = 0; i < 3; i++) ctx.fillRect(cx + 32 + i * 40, gy - 238, 24, 18);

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
      if (p.isSquare) ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
      else {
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
