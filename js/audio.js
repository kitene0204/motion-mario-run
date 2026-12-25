/**
 * ============================================================================
 * js/audio.js
 * 외부 MP3 파일 없이 브라우저의 Web Audio API와 SpeechSynthesis(한국어 TTS)를 사용해
 * 마리오 느낌의 경쾌한 효과음(점프, 동전, 버섯 성장, 벽돌 격파, 초록 터널, 악당 밟기, 팡파르)과
 * 선생님의 따뜻한 한국어 응원 음성을 들려주는 사운드 모듈입니다.
 * ============================================================================
 */

class SoundManager {
  constructor() {
    this.ctx = null;
    this.sfxEnabled = true; // 효과음 켜짐 여부
    this.ttsEnabled = true; // 한국어 응원 음성 켜짐 여부
    this.lastSpeakTime = 0; // 음성이 너무 겹치지 않도록 간격 조절
  }

  /**
   * 사용자의 첫 터치/클릭 시 오디오 컨텍스트를 안전하게 깨웁니다.
   */
  unlock() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
  }

  /**
   * 기본 음(주파수 변화 포함)을 짧게 연주하는 내부 도우미 함수
   */
  playTone({ startFreq, endFreq = startFreq, duration = 0.15, type = 'square', volume = 0.14, delay = 0 }) {
    if (!this.sfxEnabled) return;
    this.unlock();
    if (!this.ctx) return;

    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(startFreq, now);
    if (endFreq !== startFreq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }

    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(gain);
    gain.connect(this.ctx.destination);

    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  /** 1) 폴짝 점프 소리 (마리오 특유의 상승음 띠용~!) */
  playJump(isBig = false) {
    this.playTone({
      startFreq: isBig ? 220 : 300,
      endFreq: isBig ? 580 : 720,
      duration: 0.18,
      type: 'square',
      volume: 0.12
    });
  }

  /** 2) 반짝 동전 획득 소리 (띠링~!) */
  playCoin() {
    this.playTone({ startFreq: 987.77, duration: 0.08, type: 'square', volume: 0.12, delay: 0 });
    this.playTone({ startFreq: 1318.51, duration: 0.22, type: 'square', volume: 0.12, delay: 0.07 });
  }

  /** 3) 슈퍼버섯 / 무적 별 먹고 쑥쑥 커지는 소리 (띠로리로리링~!) */
  playPowerUp() {
    const notes = [330, 392, 659, 523, 587, 784];
    notes.forEach((freq, idx) => {
      this.playTone({
        startFreq: freq,
        duration: 0.09,
        type: 'triangle',
        volume: 0.18,
        delay: idx * 0.065
      });
    });
  }

  /** 4) 블록 머리로 콩! 치거나 벽돌 부수는 소리 */
  playBlockBump(broken = false) {
    if (broken) {
      this.playTone({ startFreq: 240, endFreq: 75, duration: 0.18, type: 'sawtooth', volume: 0.16 });
      this.playTone({ startFreq: 180, endFreq: 55, duration: 0.2, type: 'square', volume: 0.12, delay: 0.04 });
    } else {
      this.playTone({ startFreq: 190, endFreq: 110, duration: 0.1, type: 'triangle', volume: 0.16 });
    }
  }

  /** 5) 심술 버섯 악당 위로 폴짝 밟는 소리 (통!) */
  playStomp() {
    this.playTone({ startFreq: 420, endFreq: 150, duration: 0.12, type: 'triangle', volume: 0.18 });
    this.playTone({ startFreq: 520, endFreq: 780, duration: 0.11, type: 'square', volume: 0.1, delay: 0.06 });
  }

  /** 6) 초록 터널(토관) 속으로 슈우웅~ 들어가는 마리오 파이프 효과음 */
  playPipe() {
    [0, 0.12, 0.24].forEach((d) => {
      this.playTone({
        startFreq: 320,
        endFreq: 130,
        duration: 0.1,
        type: 'sawtooth',
        volume: 0.14,
        delay: d
      });
    });
  }

  /** 7) 악당과 부딪혀 몸이 작아질 때 소리 */
  playShrink() {
    [520, 410, 310, 220].forEach((freq, idx) => {
      this.playTone({
        startFreq: freq,
        duration: 0.08,
        type: 'sawtooth',
        volume: 0.13,
        delay: idx * 0.06
      });
    });
  }

  /** 8) 골인 성 깃발 도착 축하 팡파르! */
  playFanfare() {
    const melody = [
      { f: 523.25, d: 0.12, t: 0 },
      { f: 659.25, d: 0.12, t: 0.13 },
      { f: 783.99, d: 0.12, t: 0.26 },
      { f: 1046.5, d: 0.24, t: 0.39 },
      { f: 783.99, d: 0.14, t: 0.65 },
      { f: 1046.5, d: 0.42, t: 0.81 }
    ];
    melody.forEach((n) => {
      this.playTone({
        startFreq: n.f,
        duration: n.d,
        type: 'triangle',
        volume: 0.2,
        delay: n.t
      });
    });
  }

  /**
   * 한국어 음성(TTS)으로 아이에게 신나는 칭찬/안내 메시지를 읽어 줍니다.
   * @param {string} text - 읽어 줄 한국어 문장
   * @param {boolean} force - 이전 음성을 취소하고 즉시 말할지 여부
   */
  speak(text, force = false) {
    if (!this.ttsEnabled || !('speechSynthesis' in window)) return;

    const now = performance.now();
    if (!force && now - this.lastSpeakTime < 2200) return;
    this.lastSpeakTime = now;

    if (force) {
      window.speechSynthesis.cancel();
    }

    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = 'ko-KR';
    utter.rate = 1.05; // 아이들이 듣기 좋은 경쾌한 속도
    utter.pitch = 1.15;
    window.speechSynthesis.speak(utter);
  }
}

export const sound = new SoundManager();
