/**
 * ============================================================================
 * js/motion.js
 * 어린이 웹캠 실시간 모션 인식 엔진 (앞으로 가기 + 뒤로 가기 + 점프 + 터널 앉기!)
 *
 * [앞으로 / 뒤로 방향 인식 원리]
 * - 거울 카메라 화면에서 중앙~오른쪽(32% ~ 100%)에 서서 움직이면 ➡️ 앞으로(오른쪽) 전진!
 * - 거울 카메라 화면의 왼쪽 '⬅️ 뒤로 구역'(0% ~ 32%)으로 몸을 옮기거나 왼쪽으로 기울여
 *   움직이면 ⬅️ 뒤로(왼쪽) 걸어가거나 달립니다! (지나친 버섯·블록 먹기 및 불꽃 피하기 가능!)
 * ============================================================================
 */

const SENSITIVITY_PRESETS = [
  { key: 'normal', label: '보통', energyGain: 1.0, jumpOffset: 0.085, crouchOffset: 0.095 },
  { key: 'high', label: '민감(작은 움직임도 쏙!)', energyGain: 1.38, jumpOffset: 0.062, crouchOffset: 0.072 },
  { key: 'low', label: '차분(크게 뛸 때 반응)', energyGain: 0.75, jumpOffset: 0.11, crouchOffset: 0.12 }
];

// 거울 화면 왼쪽 32% 이내에서 움직이면 뒤로(왼쪽) 이동!
const BACKWARD_ZONE_X = 0.32;

export class MotionController {
  constructor({ videoEl, overlayCanvas, onStateChange }) {
    this.videoEl = videoEl;
    this.overlayCanvas = overlayCanvas;
    this.overlayCtx = overlayCanvas.getContext('2d');
    this.onStateChange = onStateChange;

    this.sampleW = 64;
    this.sampleH = 48;
    this.sampleCanvas = document.createElement('canvas');
    this.sampleCanvas.width = this.sampleW;
    this.sampleCanvas.height = this.sampleH;
    this.sampleCtx = this.sampleCanvas.getContext('2d', { willReadFrequently: true });
    this.prevFrame = null;

    this.stream = null;
    this.active = false;
    this.rafId = null;
    this.sensitivityIndex = 0;

    this.poseLandmarker = null;
    this.poseLoading = false;
    this.lastVideoTime = -1;

    this.baseY = 0.42;
    this.currentHeadY = 0.42;
    this.currentBodyX = 0.55; // 거울 화면 기준 가로 위치 (0.0: 왼쪽 끝 ~ 1.0: 오른쪽 끝)
    this.hasDetectedPerson = false;

    this.isCalibrating = false;
    this.calibSamples = [];

    this.state = {
      speedRatio: 0,
      moveDir: 1,          // 1: 앞으로(오른쪽), -1: 뒤로(왼쪽)
      jumpTriggered: false,
      isJumpingPose: false,
      isCrouching: false,
      actionLabel: '가만히 서 있음',
      actionType: 'idle',
      energyPercent: 0
    };

    this.smoothedEnergy = 0;
    this.lastJumpTime = 0;
  }

  get preset() {
    return SENSITIVITY_PRESETS[this.sensitivityIndex];
  }

  cycleSensitivity() {
    this.sensitivityIndex = (this.sensitivityIndex + 1) % SENSITIVITY_PRESETS.length;
    return this.preset;
  }

  async startCamera() {
    if (this.active && this.stream) return true;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return false;

    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' },
        audio: false
      });

      this.videoEl.srcObject = this.stream;
      await this.videoEl.play();

      this.active = true;
      this.prevFrame = null;
      this.tryLoadPoseModel();
      this.loop();
      return true;
    } catch (err) {
      console.warn('웹캠 접근 불가 - 터치/키보드 모드로 전환합니다.', err);
      this.active = false;
      return false;
    }
  }

  stopCamera() {
    this.active = false;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    this.videoEl.srcObject = null;
  }

  async tryLoadPoseModel() {
    if (this.poseLandmarker || this.poseLoading) return;
    this.poseLoading = true;
    try {
      const vision = await import('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14');
      const filesetResolver = await vision.FilesetResolver.forVisionTasks(
        'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm'
      );
      this.poseLandmarker = await vision.PoseLandmarker.createFromOptions(filesetResolver, {
        baseOptions: {
          modelAssetPath:
            'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task',
          delegate: 'GPU'
        },
        runningMode: 'VIDEO',
        numPoses: 1
      });
    } catch (e) {
      console.info('오프라인 자체 픽셀 모션 엔진으로 작동합니다.');
    } finally {
      this.poseLoading = false;
    }
  }

  startCalibration(durationMs = 2000, onProgress, onComplete) {
    this.isCalibrating = true;
    this.calibSamples = [];
    const startTime = performance.now();

    const tick = () => {
      if (!this.isCalibrating) return;
      const elapsed = performance.now() - startTime;
      const ratio = Math.min(1, elapsed / durationMs);
      if (onProgress) onProgress(ratio);

      if (ratio < 1) {
        requestAnimationFrame(tick);
      } else {
        this.finishCalibration();
        if (onComplete) onComplete(this.baseY);
      }
    };
    requestAnimationFrame(tick);
  }

  finishCalibration() {
    this.isCalibrating = false;
    if (this.calibSamples.length >= 4) {
      const sorted = [...this.calibSamples].sort((a, b) => a - b);
      const mid = sorted.slice(Math.floor(sorted.length * 0.2), Math.ceil(sorted.length * 0.8));
      const avg = mid.reduce((acc, v) => acc + v, 0) / mid.length;
      this.baseY = Math.min(0.68, Math.max(0.22, avg));
    } else {
      this.baseY = 0.42;
    }
  }

  loop() {
    if (!this.active) return;

    if (this.videoEl.readyState >= 2) {
      const pixelMetrics = this.analyzePixelMotion();
      const poseMetrics = this.analyzePoseLandmarks();

      this.combineMetrics(pixelMetrics, poseMetrics);
      this.drawOverlayGuide();

      if (this.onStateChange) {
        this.onStateChange(this.state);
      }
    }

    this.rafId = requestAnimationFrame(() => this.loop());
  }

  analyzePixelMotion() {
    const w = this.sampleW;
    const h = this.sampleH;
    this.sampleCtx.drawImage(this.videoEl, 0, 0, w, h);
    const frame = this.sampleCtx.getImageData(0, 0, w, h).data;

    let diffSum = 0;
    let topMotion = 0;
    let weightedY = 0;
    let weightedMirroredX = 0;
    let activePixels = 0;

    if (this.prevFrame) {
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const idx = (y * w + x) * 4;
          const dr = Math.abs(frame[idx] - this.prevFrame[idx]);
          const dg = Math.abs(frame[idx + 1] - this.prevFrame[idx + 1]);
          const db = Math.abs(frame[idx + 2] - this.prevFrame[idx + 2]);
          const delta = (dr + dg + db) / 3;

          if (delta > 18) {
            diffSum += delta;
            activePixels++;
            weightedY += (y / h) * delta;
            // 비디오가 거울 반전(scaleX(-1))이므로 화면상의 X 비율은 1 - (x / w)
            weightedMirroredX += (1 - x / w) * delta;
            if (y < h * 0.28) {
              topMotion += delta;
            }
          }
        }
      }
    }

    this.prevFrame = new Uint8ClampedArray(frame);

    const rawEnergy = diffSum / (w * h * 14);
    const motionCenterY = diffSum > 0 ? weightedY / diffSum : this.currentHeadY;
    const motionCenterX = diffSum > 0 ? weightedMirroredX / diffSum : this.currentBodyX;
    const topSurge = topMotion / (w * h * 3.8);

    return { rawEnergy, motionCenterY, motionCenterX, topSurge, activePixels };
  }

  analyzePoseLandmarks() {
    if (!this.poseLandmarker) return null;

    const nowMs = performance.now();
    if (this.videoEl.currentTime === this.lastVideoTime) {
      return this.lastPoseMetrics || null;
    }
    this.lastVideoTime = this.videoEl.currentTime;

    try {
      const result = this.poseLandmarker.detectForVideo(this.videoEl, nowMs);
      if (result.landmarks && result.landmarks.length > 0) {
        const lm = result.landmarks[0];
        const nose = lm[0];
        const leftShoulder = lm[11];
        const rightShoulder = lm[12];
        const leftWrist = lm[15];
        const rightWrist = lm[16];

        if (nose && leftShoulder && rightShoulder) {
          const upperY = nose.y * 0.45 + ((leftShoulder.y + rightShoulder.y) * 0.5) * 0.55;
          // 거울 반전 기준 상체 중심 X 좌표 (0: 화면 왼쪽, 1: 화면 오른쪽)
          let mirrorX = 1 - (nose.x * 0.5 + ((leftShoulder.x + rightShoulder.x) * 0.5) * 0.5);

          // 만약 아이가 왼쪽(거울 왼쪽)으로 손을 쭉 뻗어 가리키면 뒤로 가기 인식을 더욱 쉽게 보정!
          const wristMirrorLeft = Math.min(
            leftWrist ? 1 - leftWrist.x : 1,
            rightWrist ? 1 - rightWrist.x : 1
          );
          if (wristMirrorLeft < 0.2) {
            mirrorX = mirrorX * 0.55 + wristMirrorLeft * 0.45;
          }

          const prevY = this.lastPoseMetrics ? this.lastPoseMetrics.upperY : upperY;
          const prevX = this.lastPoseMetrics ? this.lastPoseMetrics.upperX : mirrorX;
          const bounceSpeed = Math.abs(upperY - prevY) * 34 + Math.abs(mirrorX - prevX) * 14;
          const upwardVel = prevY - upperY;

          this.lastPoseMetrics = { upperY, upperX: mirrorX, bounceSpeed, upwardVel };
          return this.lastPoseMetrics;
        }
      }
    } catch (e) {
      // 프레임 스킵 무시
    }
    this.lastPoseMetrics = null;
    return null;
  }

  combineMetrics(pixel, pose) {
    const preset = this.preset;
    const now = performance.now();

    if (pose) {
      this.hasDetectedPerson = true;
      this.currentHeadY = this.currentHeadY * 0.45 + pose.upperY * 0.55;
      this.currentBodyX = this.currentBodyX * 0.5 + pose.upperX * 0.5;
    } else if (pixel.activePixels > 25) {
      this.hasDetectedPerson = true;
      const estHead = Math.max(0.12, pixel.motionCenterY - 0.12);
      this.currentHeadY = this.currentHeadY * 0.7 + estHead * 0.3;
      this.currentBodyX = this.currentBodyX * 0.65 + pixel.motionCenterX * 0.35;
    }

    if (this.isCalibrating) {
      if (this.hasDetectedPerson) {
        this.calibSamples.push(this.currentHeadY);
      }
      this.state.speedRatio = 0;
      this.state.moveDir = 1;
      this.state.isCrouching = false;
      this.state.jumpTriggered = false;
      return;
    }

    let targetEnergy = pixel.rawEnergy * preset.energyGain;
    if (pose) {
      targetEnergy = Math.max(targetEnergy, pose.bounceSpeed * preset.energyGain);
    }

    const blend = targetEnergy > this.smoothedEnergy ? 0.32 : 0.14;
    this.smoothedEnergy = this.smoothedEnergy * (1 - blend) + targetEnergy * blend;

    const jumpLineY = this.baseY - preset.jumpOffset;
    const crouchLineY = this.baseY + preset.crouchOffset;

    let wantJump = false;
    let wantCrouch = false;

    if (pose) {
      wantJump = pose.upperY < jumpLineY || (pose.upwardVel > 0.032 && pose.upperY < this.baseY - 0.02);
      wantCrouch = pose.upperY > crouchLineY;
    } else {
      wantJump = pixel.topSurge > 0.42 / preset.energyGain && this.currentHeadY < jumpLineY + 0.03;
      wantCrouch = pixel.activePixels > 20 && this.currentHeadY > crouchLineY + 0.03;
    }

    let jumpJustTriggered = false;
    if (wantJump && now - this.lastJumpTime > 380) {
      jumpJustTriggered = true;
      this.lastJumpTime = now;
    }

    // 앞으로(1) vs 뒤로(-1) 방향 결정: 거울 왼쪽 32% 구역에 있으면 뒤로 이동!
    const moveDir = this.currentBodyX < BACKWARD_ZONE_X ? -1 : 1;

    let speedRatio = 0;
    if (this.smoothedEnergy >= 0.34) {
      speedRatio = Math.min(1.0, 0.62 + (this.smoothedEnergy - 0.34) * 0.75);
    } else if (this.smoothedEnergy >= 0.11) {
      const t = (this.smoothedEnergy - 0.11) / (0.34 - 0.11);
      speedRatio = 0.26 + t * 0.32;
    }

    // 뒤로 구역으로 몸을 확 옮겼을 때는 가볍게만 움직여도 뒤로 잘 걸어가도록 보조
    if (moveDir === -1 && this.smoothedEnergy >= 0.07) {
      speedRatio = Math.max(speedRatio, 0.42);
    }

    if (wantJump && speedRatio > 0.1) {
      speedRatio = Math.max(speedRatio, 0.55);
    }

    let actionLabel = '가만히 서 있음';
    let actionType = 'idle';
    if (wantJump || now - this.lastJumpTime < 280) {
      actionLabel = moveDir === -1 ? '↖️ 뒤로 점프!' : '⬆️ 폴짝 점프!';
      actionType = 'jump';
    } else if (wantCrouch) {
      actionLabel = '⬇️ 터널 쏙(앉기)';
      actionType = 'crouch';
    } else if (speedRatio >= 0.62) {
      actionLabel = moveDir === -1 ? '⬅️ 뒤로 달리기!' : '🏃 앞으로 달리기!';
      actionType = 'run';
    } else if (speedRatio > 0) {
      actionLabel = moveDir === -1 ? '⬅️ 뒤로 걷기' : '🐢 천천히 걷기';
      actionType = 'walk';
    }

    this.state = {
      speedRatio,
      moveDir,
      jumpTriggered: jumpJustTriggered,
      isJumpingPose: wantJump,
      isCrouching: wantCrouch,
      actionLabel,
      actionType,
      energyPercent: Math.min(100, Math.round((this.smoothedEnergy / 0.75) * 100))
    };
  }

  consumeJumpTrigger() {
    if (this.state.jumpTriggered) {
      this.state.jumpTriggered = false;
      return true;
    }
    return false;
  }

  drawOverlayGuide() {
    const ctx = this.overlayCtx;
    const w = this.overlayCanvas.width;
    const h = this.overlayCanvas.height;
    ctx.clearRect(0, 0, w, h);

    const backX = Math.round(BACKWARD_ZONE_X * w);
    const jumpY = Math.round((this.baseY - this.preset.jumpOffset) * h);
    const crouchY = Math.round((this.baseY + this.preset.crouchOffset) * h);
    const inBackZone = this.currentBodyX < BACKWARD_ZONE_X;

    ctx.save();
    // 0) 왼쪽 '⬅️ 뒤로 가기' 구역 배경 및 세로 경계선 표시
    ctx.fillStyle = inBackZone ? 'rgba(37, 99, 235, 0.28)' : 'rgba(37, 99, 235, 0.12)';
    ctx.fillRect(0, 0, backX, h);

    ctx.setLineDash([5, 5]);
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#3B82F6';
    ctx.beginPath();
    ctx.moveTo(backX, 0);
    ctx.lineTo(backX, h);
    ctx.stroke();

    ctx.fillStyle = 'rgba(29, 78, 216, 0.9)';
    ctx.beginPath();
    ctx.roundRect(6, h / 2 - 11, 74, 20, 8);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 11px sans-serif';
    ctx.fillText('⬅️ 뒤로 구역', 11, h / 2 + 3);

    // 1) 위쪽 점프 기준선
    ctx.setLineDash([7, 5]);
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#F97316';
    ctx.beginPath();
    ctx.moveTo(0, jumpY);
    ctx.lineTo(w, jumpY);
    ctx.stroke();

    ctx.fillStyle = 'rgba(200, 56, 29, 0.88)';
    ctx.beginPath();
    ctx.roundRect(backX + 8, Math.max(4, jumpY - 22), 92, 18, 8);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText('⬆️ 위로 점프선', backX + 14, Math.max(17, jumpY - 9));

    // 2) 아래쪽 터널 앉기 기준선
    ctx.strokeStyle = '#22C55E';
    ctx.beginPath();
    ctx.moveTo(0, crouchY);
    ctx.lineTo(w, crouchY);
    ctx.stroke();

    ctx.fillStyle = 'rgba(27, 122, 52, 0.88)';
    ctx.beginPath();
    ctx.roundRect(backX + 8, Math.min(h - 22, crouchY + 4), 98, 18, 8);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText('⬇️ 터널 앉기선', backX + 14, Math.min(h - 9, crouchY + 17));
    ctx.restore();

    // 3) 현재 인식된 아이의 상체 위치 원 표시 (뒤로 구역에 들어가면 파란색 원으로 강조!)
    if (this.hasDetectedPerson) {
      const dotX = Math.max(12, Math.min(w - 12, this.currentBodyX * w));
      const dotY = this.currentHeadY * h;

      ctx.save();
      ctx.fillStyle = inBackZone ? '#60A5FA' : '#FACC15';
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(dotX, dotY, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }
}
