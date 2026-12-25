/**
 * ============================================================================
 * js/motion.js
 * 어린이 웹캠 실시간 모션 인식 엔진 (100% 브라우저 로컬 메모리 보안 처리)
 *
 * [작동 원리 - 이중 하이브리드 구조]
 * 1) 기본 엔진 (자체 고속 프레임 모션 & 실루엣 추적):
 *    - 외부 라이브러리 다운로드 대기나 오프라인 환경에서도 0초 만에 즉시 작동합니다.
 *    - 64x48 저해상도 캔버스에서 이전 프레임과 현재 프레임의 픽셀 변화(움직임 에너지)와
 *      움직임의 상하 위치(무게중심)를 계산합니다.
 * 2) AI 포즈 보강 엔진 (MediaPipe Pose Landmarker 선택적 비동기 연결):
 *    - 인터넷이 연결된 환경에서는 백그라운드로 가볍게 불러와 아이의 코·어깨 높이를
 *      더 정밀하게 추적하여 점프와 앉기(터널 진입) 정확도를 한층 높여 줍니다.
 *
 * [보안 원칙]
 * - 카메라 스트림은 오직 화면의 거울 미리보기와 메모리 내 좌표 계산에만 쓰이며,
 *   어떠한 이미지나 영상 데이터도 저장하거나 네트워크로 전송하지 않습니다.
 * ============================================================================
 */

const SENSITIVITY_PRESETS = [
  { key: 'normal', label: '보통', energyGain: 1.0, jumpOffset: 0.085, crouchOffset: 0.095 },
  { key: 'high', label: '민감(작은 움직임도 쏙!)', energyGain: 1.38, jumpOffset: 0.062, crouchOffset: 0.072 },
  { key: 'low', label: '차분(크게 뛸 때 반응)', energyGain: 0.75, jumpOffset: 0.11, crouchOffset: 0.12 }
];

export class MotionController {
  constructor({ videoEl, overlayCanvas, onStateChange }) {
    this.videoEl = videoEl;
    this.overlayCanvas = overlayCanvas;
    this.overlayCtx = overlayCanvas.getContext('2d');
    this.onStateChange = onStateChange;

    // 저해상도 프레임 차분 분석용 오프스크린 캔버스 (개인정보 보호 및 초고속 연산)
    this.sampleW = 64;
    this.sampleH = 48;
    this.sampleCanvas = document.createElement('canvas');
    this.sampleCanvas.width = this.sampleW;
    this.sampleCanvas.height = this.sampleH;
    this.sampleCtx = this.sampleCanvas.getContext('2d', { willReadFrequently: true });
    this.prevFrame = null;

    // 상태 변수
    this.stream = null;
    this.active = false;
    this.rafId = null;
    this.sensitivityIndex = 0;

    // MediaPipe Pose Landmarker (비동기 로드 완료 시 자동 활성화)
    this.poseLandmarker = null;
    this.poseLoading = false;
    this.lastVideoTime = -1;

    // 아이의 기준 서 있는 상체 높이 (0.0: 화면 맨 위 ~ 1.0: 화면 맨 아래)
    this.baseY = 0.42;
    this.currentHeadY = 0.42;
    this.hasDetectedPerson = false;

    // 2초 키 맞춤(캘리브레이션) 데이터
    this.isCalibrating = false;
    this.calibSamples = [];

    // 실시간 출력 모션 상태 (게임 엔진이 매 프레임 읽어감)
    this.state = {
      speedRatio: 0,       // 0: 멈춤, 0.2~0.58: 천천히 걷기, 0.6~1.0: 빠르게 달리기
      jumpTriggered: false,
      isJumpingPose: false,
      isCrouching: false,
      actionLabel: '가만히 서 있음',
      actionType: 'idle',  // 'idle' | 'walk' | 'run' | 'jump' | 'crouch'
      energyPercent: 0
    };

    this.smoothedEnergy = 0;
    this.lastJumpTime = 0;
    this.stepAccum = 0;
  }

  /** 현재 민감도 설정 객체 반환 */
  get preset() {
    return SENSITIVITY_PRESETS[this.sensitivityIndex];
  }

  /** 선생님 도구 바에서 민감도 순환 변경 */
  cycleSensitivity() {
    this.sensitivityIndex = (this.sensitivityIndex + 1) % SENSITIVITY_PRESETS.length;
    return this.preset;
  }

  /**
   * 웹캠을 켜고 실시간 모션 추적을 시작합니다.
   */
  async startCamera() {
    if (this.active && this.stream) return true;

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      return false;
    }

    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 640 },
          height: { ideal: 480 },
          facingMode: 'user'
        },
        audio: false
      });

      this.videoEl.srcObject = this.stream;
      await this.videoEl.play();

      this.active = true;
      this.prevFrame = null;

      // 백그라운드로 AI 포즈 인식기 로드를 시도합니다 (실패해도 픽셀 엔진으로 100% 작동!)
      this.tryLoadPoseModel();

      this.loop();
      return true;
    } catch (err) {
      console.warn('웹캠 접근이 거부되었거나 카메라가 없습니다. 터치/키보드 모드로 전환합니다.', err);
      this.active = false;
      return false;
    }
  }

  /**
   * 웹캠을 안전하게 종료합니다.
   */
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

  /**
   * MediaPipe Pose Landmarker를 CDN에서 비동기로 불러옵니다.
   */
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
      // 오프라인 교실이거나 방화벽 환경일 경우 자체 픽셀 모션 엔진이 계속 담당합니다.
      console.info('오프라인 자체 픽셀 모션 엔진으로 작동합니다.');
    } finally {
      this.poseLoading = false;
    }
  }

  /**
   * 2초 동안 아이가 편하게 서 있는 높이를 측정해 점프선·앉기선을 자동 맞춤합니다.
   */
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
      // 튀는 값을 제외하기 위해 정렬 후 중앙 평균값을 기준 키로 삼습니다
      const sorted = [...this.calibSamples].sort((a, b) => a - b);
      const mid = sorted.slice(
        Math.floor(sorted.length * 0.2),
        Math.ceil(sorted.length * 0.8)
      );
      const avg = mid.reduce((acc, v) => acc + v, 0) / mid.length;
      this.baseY = Math.min(0.68, Math.max(0.22, avg));
    } else {
      this.baseY = 0.42;
    }
  }

  /**
   * 매 프레임 웹캠 영상을 분석하여 걷기·달리기·점프·앉기를 판별하는 메인 루프
   */
  loop() {
    if (!this.active) return;

    if (this.videoEl.readyState >= 2) {
      const pixelMetrics = this.analyzePixelMotion();
      const poseMetrics = this.analyzePoseLandmarks();

      this.combineMetrics(pixelMetrics, poseMetrics);
      this.drawOverlayGuide(poseMetrics);

      if (this.onStateChange) {
        this.onStateChange(this.state);
      }
    }

    this.rafId = requestAnimationFrame(() => this.loop());
  }

  /**
   * 1) 픽셀 차분 기반 움직임 에너지 및 상단/하단 모션 중심점 계산 (항상 작동)
   */
  analyzePixelMotion() {
    const w = this.sampleW;
    const h = this.sampleH;
    this.sampleCtx.drawImage(this.videoEl, 0, 0, w, h);
    const frame = this.sampleCtx.getImageData(0, 0, w, h).data;

    let diffSum = 0;
    let topMotion = 0;
    let weightedY = 0;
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
            if (y < h * 0.28) {
              topMotion += delta;
            }
          }
        }
      }
    }

    this.prevFrame = new Uint8ClampedArray(frame);

    const rawEnergy = diffSum / (w * h * 14); // 대략 0.0 ~ 1.5 범위
    const motionCenterY = diffSum > 0 ? weightedY / diffSum : this.currentHeadY;
    const topSurge = topMotion / (w * h * 3.8);

    return { rawEnergy, motionCenterY, topSurge, activePixels };
  }

  /**
   * 2) AI 포즈 랜드마크(코 + 양쪽 어깨 중심 높이 및 바운스 속도) 계산
   */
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

        if (nose && leftShoulder && rightShoulder) {
          // 코와 어깨 중간 지점을 상체 기준점으로 사용 (0: 화면 위, 1: 화면 아래)
          const upperY = nose.y * 0.45 + ((leftShoulder.y + rightShoulder.y) * 0.5) * 0.55;
          const upperX = 1 - (nose.x * 0.5 + ((leftShoulder.x + rightShoulder.x) * 0.5) * 0.5);

          const prevY = this.lastPoseMetrics ? this.lastPoseMetrics.upperY : upperY;
          const prevX = this.lastPoseMetrics ? this.lastPoseMetrics.upperX : upperX;
          const bounceSpeed = Math.abs(upperY - prevY) * 34 + Math.abs(upperX - prevX) * 14;
          const upwardVel = prevY - upperY; // 위로 빠르게 솟구칠수록 양수(+)

          this.lastPoseMetrics = { upperY, upperX, bounceSpeed, upwardVel };
          return this.lastPoseMetrics;
        }
      }
    } catch (e) {
      // 일시적 프레임 스킵 무시
    }
    this.lastPoseMetrics = null;
    return null;
  }

  /**
   * 두 엔진의 측정값을 합쳐 최종 캐릭터 속도(걷기/달리기)와 점프·앉기 신호를 만듭니다.
   */
  combineMetrics(pixel, pose) {
    const preset = this.preset;
    const now = performance.now();

    // 1. 현재 아이의 상체 높이 업데이트
    if (pose) {
      this.hasDetectedPerson = true;
      this.currentHeadY = this.currentHeadY * 0.45 + pose.upperY * 0.55;
    } else if (pixel.activePixels > 25) {
      this.hasDetectedPerson = true;
      // 픽셀 모션만 있을 때는 움직임 상단부를 머리 근처로 추정
      const estHead = Math.max(0.12, pixel.motionCenterY - 0.12);
      this.currentHeadY = this.currentHeadY * 0.7 + estHead * 0.3;
    }

    // 2초 키 맞춤 중이라면 샘플 수집 후 대기
    if (this.isCalibrating) {
      if (this.hasDetectedPerson) {
        this.calibSamples.push(this.currentHeadY);
      }
      this.state.speedRatio = 0;
      this.state.isCrouching = false;
      this.state.jumpTriggered = false;
      return;
    }

    // 2. 움직임 에너지 계산 (제자리 걸음 vs 빠른 달리기 구분)
    let targetEnergy = pixel.rawEnergy * preset.energyGain;
    if (pose) {
      targetEnergy = Math.max(targetEnergy, pose.bounceSpeed * preset.energyGain);
    }

    // 에너지가 부드럽게 오르내리도록 보간 (아이들이 뛸 때 캐릭터가 끊기지 않고 매끄럽게 주행!)
    const blend = targetEnergy > this.smoothedEnergy ? 0.32 : 0.14;
    this.smoothedEnergy = this.smoothedEnergy * (1 - blend) + targetEnergy * blend;

    // 3. 점프 & 앉기(초록 터널 진입) 판별
    const jumpLineY = this.baseY - preset.jumpOffset;
    const crouchLineY = this.baseY + preset.crouchOffset;

    let wantJump = false;
    let wantCrouch = false;

    if (pose) {
      // 기준 점프선 위로 올라갔거나, 순간적으로 위로 폴짝 솟구쳤을 때 점프!
      wantJump = pose.upperY < jumpLineY || (pose.upwardVel > 0.032 && pose.upperY < this.baseY - 0.02);
      wantCrouch = pose.upperY > crouchLineY;
    } else {
      // 픽셀 폴백 모드: 화면 상단 에너지가 확 튀어 오르면 점프, 아래로 낮아지면 앉기
      wantJump = pixel.topSurge > 0.42 / preset.energyGain && this.currentHeadY < jumpLineY + 0.03;
      wantCrouch = pixel.activePixels > 20 && this.currentHeadY > crouchLineY + 0.03;
    }

    // 점프 쿨타임(0.38초)을 두어 한 번 뛰었을 때 깔끔하게 1회 점프하도록 제어
    let jumpJustTriggered = false;
    if (wantJump && now - this.lastJumpTime > 380) {
      jumpJustTriggered = true;
      this.lastJumpTime = now;
    }

    // 4. 에너지 크기에 따른 천천히 걷기 / 빠르게 달리기 속도 매핑
    // - 0.11 미만: 가만히 서 있음 (0)
    // - 0.11 ~ 0.34: 천천히 걷기 (0.28 ~ 0.58 선형 비례)
    // - 0.34 이상: 신나게 달리기! (0.62 ~ 1.0)
    let speedRatio = 0;
    if (this.smoothedEnergy >= 0.34) {
      speedRatio = Math.min(1.0, 0.62 + (this.smoothedEnergy - 0.34) * 0.75);
    } else if (this.smoothedEnergy >= 0.11) {
      const t = (this.smoothedEnergy - 0.11) / (0.34 - 0.11);
      speedRatio = 0.26 + t * 0.32;
    }

    // 점프하는 중에도 앞으로 뛰어가던 관성이 끊기지 않도록 최소 전진 속도를 살짝 보태 줍니다
    if (wantJump && speedRatio > 0.1) {
      speedRatio = Math.max(speedRatio, 0.55);
    }

    // 상태 라벨 결정
    let actionLabel = '가만히 서 있음';
    let actionType = 'idle';
    if (wantJump || now - this.lastJumpTime < 280) {
      actionLabel = '⬆️ 폴짝 점프!';
      actionType = 'jump';
    } else if (wantCrouch) {
      actionLabel = '⬇️ 터널 쏙(앉기)';
      actionType = 'crouch';
    } else if (speedRatio >= 0.62) {
      actionLabel = '🏃 신나게 달리기!';
      actionType = 'run';
    } else if (speedRatio > 0) {
      actionLabel = '🐢 천천히 걷기';
      actionType = 'walk';
    }

    this.state = {
      speedRatio,
      jumpTriggered: jumpJustTriggered,
      isJumpingPose: wantJump,
      isCrouching: wantCrouch,
      actionLabel,
      actionType,
      energyPercent: Math.min(100, Math.round((this.smoothedEnergy / 0.75) * 100))
    };
  }

  /**
   * 게임 엔진이 점프 트리거를 한 번 소비한 뒤 초기화할 때 호출합니다.
   */
  consumeJumpTrigger() {
    if (this.state.jumpTriggered) {
      this.state.jumpTriggered = false;
      return true;
    }
    return false;
  }

  /**
   * 우측 상단 카메라 거울창에 점프 기준선(위쪽 점선), 터널 앉기선(아래쪽 점선),
   * 그리고 현재 아이의 상체 추적 포인트를 직관적으로 그려 줍니다.
   */
  drawOverlayGuide(pose) {
    const ctx = this.overlayCtx;
    const w = this.overlayCanvas.width;
    const h = this.overlayCanvas.height;
    ctx.clearRect(0, 0, w, h);

    const jumpY = Math.round((this.baseY - this.preset.jumpOffset) * h);
    const crouchY = Math.round((this.baseY + this.preset.crouchOffset) * h);

    // 1) 위쪽 점프 기준선 (빨강/주황 점선)
    ctx.save();
    ctx.setLineDash([7, 5]);
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#F97316';
    ctx.beginPath();
    ctx.moveTo(0, jumpY);
    ctx.lineTo(w, jumpY);
    ctx.stroke();

    // 점프선 안내 배지
    ctx.fillStyle = 'rgba(200, 56, 29, 0.88)';
    ctx.beginPath();
    ctx.roundRect(8, Math.max(4, jumpY - 22), 92, 18, 8);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 11px sans-serif';
    ctx.fillText('⬆️ 위로 점프선', 14, Math.max(17, jumpY - 9));

    // 2) 아래쪽 앉기(터널 진입) 기준선 (초록 점선)
    ctx.strokeStyle = '#22C55E';
    ctx.beginPath();
    ctx.moveTo(0, crouchY);
    ctx.lineTo(w, crouchY);
    ctx.stroke();

    ctx.fillStyle = 'rgba(27, 122, 52, 0.88)';
    ctx.beginPath();
    ctx.roundRect(8, Math.min(h - 22, crouchY + 4), 98, 18, 8);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText('⬇️ 터널 앉기선', 14, Math.min(h - 9, crouchY + 17));
    ctx.restore();

    // 3) 현재 인식된 아이의 상체 위치 원 표시
    if (this.hasDetectedPerson) {
      const dotX = pose ? pose.upperX * w : w * 0.5;
      const dotY = this.currentHeadY * h;

      ctx.save();
      ctx.fillStyle = '#FACC15';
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
