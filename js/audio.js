/**
 * ============================================================================
 * js/audio.js
 * 1) 마이크로소프트(Microsoft Neural) 한국어 음성 3종(여자 · 아이 · 남자 목소리) 재생 엔진
 *    - 미리 생성된 고품질 Microsoft Neural MP3(./audio/<voice>/<key>.mp3)를 우선 재생하여
 *      Chrome, Edge, 태블릿, 전자칠판 어디서나 동일한 마이크로소프트 목소리를 들려줍니다.
 *    - 매칭되는 MP3가 없는 새 문장은 브라우저 내장 Microsoft 음성(Web Speech API)으로 자동 폴백합니다.
 * 2) 마리오 스타일 8비트 칩튠 배경음(BGM) 실시간 신시사이저 시퀀서
 *    - 지상 밝은 모험(overworld) / 초록 터널 지하 비밀방(underground) /
 *      반짝이 무적 스타(star) / 4판 대마왕 성(castle) 4가지 테마가 상황에 맞춰 자동 전환됩니다!
 * 3) 마리오풍 효과음(점프, 동전, 버섯 성장, 벽돌 격파, 터널, 악당 밟기, 클리어 팡파르)
 * ============================================================================
 */

/* 문장 텍스트 -> 미리 생성된 Microsoft Neural MP3 파일 키 매핑 */
const TEXT_TO_CLIP_KEY = {
  '안녕하세요! 다정한 여자 선생님 목소리로 응원할게요!': 'preview_female',
  '안녕! 신나는 어린이 친구 목소리로 함께 달려 보자!': 'preview_child',
  '안녕하세요! 씩씩한 남자 선생님 목소리로 응원할게요!': 'preview_male',
  '마리오 출동! 힘차게 달려 볼까요?': 'char_mario',
  '루이지 출동! 하늘 높이 폴짝 뛰어 봐요!': 'char_luigi',
  '피치 공주와 함께 우아하고 신나게 달려요!': 'char_peach',
  '키노피오 출발! 누구보다 빠르게 달려 봐요!': 'char_toad',
  '요시 얏호! 폴짝폴짝 신나게 모험해요!': 'char_yoshi',
  '데이지 공주 출동! 활기차게 앞으로 가요!': 'char_daisy',
  '카메라 앞에 바르게 서 주세요! 키를 맞추고 있어요.': 'calib_ready',
  '푸른 초원 월드 출발! 물음표 블록에서 버섯을 먹고 심술버섯을 뛰어넘어요!': 'world_1',
  '황금 사막 월드 출발! 모래 구덩이를 조심하고 초록 거북이 등껍질을 굴려 봐요!': 'world_2',
  '반짝 얼음 왕국 출발! 흔들리는 공중 발판을 타고 얼음 협곡을 건너요!': 'world_3',
  '뭉게구름 하늘섬 출발! 파이프에서 올라오는 무는 꽃을 피해 구름 다리를 건너요!': 'world_4',
  '별빛 마법 숲 출발! 빨라진 악당들과 불꽃 함정을 뒤로 살짝 피해 돌파해요!': 'world_5',
  '최후의 용암 화산 성곽 출발! 부글부글 치솟는 용암 불꽃을 뛰어넘어 전진해요!': 'world_6',
  '조심하세요! 성문 앞에 거대 왕관 보스가 나타났어요! 불꽃을 피해 머리를 밟아요!': 'world_boss',
  '드디어 마지막 삼십 판 대마왕 쿠파 성 결전! 대왕 심술킹을 물리치고 전설의 챔피언이 되어 봐요!': 'stage_30_final',
  '야호! 멋지게 골인했어요! 더 스릴 넘치는 다음 판으로 출발해 볼까요?': 'clear_next',
  '우와! 월드 보스를 물리치고 새로운 월드로 넘어갑니다! 정말 대단해요!': 'clear_world',
  '축하합니다! 일 판부터 마지막 삼십 판 대마왕 성까지 모두 정복했어요! 전설의 모션 챔피언!': 'clear_30_all',
  '앗! 처음부터 다시 힘차게 도전해 봐요!': 'ouch_retry',
  '슈퍼버섯이 나왔어요!': 'item_mushroom',
  '우와! 버섯을 먹고 쑥쑥 커졌어요!': 'power_grow',
  '무적 별이 나왔어요!': 'item_star',
  '반짝반짝 무적 스타 출발!': 'power_star',
  '우와! 비밀 초록 터널 속으로 들어가요!': 'pipe_enter',
  '잘했어요! 한 번만 더 폴짝 밟아 봐요!': 'boss_hit',
  '야호! 1판 성공! 다음 판으로 출발해 볼까요?': 'clear_stage_1',
  '야호! 2판 성공! 다음 판으로 출발해 볼까요?': 'clear_stage_2',
  '야호! 3판 성공! 다음 판으로 출발해 볼까요?': 'clear_stage_3',
  '야호! 4판 성공! 다음 판은 더 스릴 넘쳐요!': 'clear_stage_4',
  '야호! 5판 성공! 드디어 마지막 대마왕 성으로 출발!': 'clear_stage_5',
  '와아! 어려운 6판 대마왕 성까지 모두 깼어요! 진정한 모션 챔피언!': 'clear_final_6',
  '앗! 처음부터 다시 힘차게 도전해 봐요!': 'ouch_retry',
  '와아! 마지막 4판까지 모두 깼어요! 최고 챔피언!': 'clear_final'
};

export const VOICE_PROFILES = [
  { id: 'female', label: '👩 여자 목소리', shortLabel: '👩 여자', previewText: '안녕하세요! 다정한 여자 선생님 목소리로 응원할게요!' },
  { id: 'child', label: '🧒 아이 목소리', shortLabel: '🧒 아이', previewText: '안녕! 신나는 어린이 친구 목소리로 함께 달려 보자!' },
  { id: 'male', label: '👨 남자 목소리', shortLabel: '👨 남자', previewText: '안녕하세요! 씩씩한 남자 선생님 목소리로 응원할게요!' }
];

/* 음계 이름 -> 주파수(Hz) 변환 표 */
const NOTE_FREQ = {
  R: 0,
  G2: 98.0, A2: 110.0, Bb2: 116.54, B2: 123.47,
  C3: 130.81, Db3: 138.59, D3: 146.83, Eb3: 155.56, E3: 164.81, F3: 174.61, Gb3: 185.0, G3: 196.0, Ab3: 207.65, A3: 220.0, Bb3: 233.08, B3: 246.94,
  C4: 261.63, Db4: 277.18, D4: 293.66, Eb4: 311.13, E4: 329.63, F4: 349.23, Gb4: 369.99, G4: 392.0, Ab4: 415.3, A4: 440.0, Bb4: 466.16, B4: 493.88,
  C5: 523.25, Db5: 554.37, D5: 587.33, Eb5: 622.25, E5: 659.25, F5: 698.46, Gb5: 739.99, G5: 783.99, Ab5: 830.61, A5: 880.0, Bb5: 932.33, B5: 987.77,
  C6: 1046.5
};

/* ============================================================================
   마리오 감성 8비트 칩튠 배경음 악보 (16분음표 스텝 단위: lead 주선율 + bass 베이스)
   ============================================================================ */
const BGM_TRACKS = {
  // 1) 지상 월드: 마리오 특유의 통통 튀는 인트로 + 밝고 경쾌한 스윙 모험 멜로디!
  overworld: {
    stepSec: 0.135,
    lead: [
      // 인트로 바운스 ("딴 따단~ 따 딴 딴~ 둠~")
      'E5', 'E5', 'R',  'E5', 'R',  'C5', 'E5', 'R',
      'G5', 'G5', 'R',  'R',  'G4', 'G4', 'R',  'R',
      // 메인 테마 A ("도~ 솔~ 미~ 라~ 시~ 시b 라~ 솔 미 솔 라 파 솔 미 도 레 시~")
      'C5', 'R',  'R',  'G4', 'R',  'R',  'E4', 'R',
      'R',  'A4', 'R',  'B4', 'R',  'Bb4','A4', 'R',
      'G4', 'E5', 'G5', 'A5', 'R',  'F5', 'G5', 'R',
      'E5', 'R',  'C5', 'D5', 'B4', 'R',  'R',  'R',
      // 메인 테마 B (경쾌한 상승 응답 프레이즈)
      'C5', 'R',  'R',  'G4', 'R',  'R',  'E4', 'R',
      'R',  'A4', 'R',  'B4', 'R',  'Bb4','A4', 'R',
      'G4', 'E5', 'G5', 'A5', 'R',  'F5', 'G5', 'R',
      'E5', 'R',  'D5', 'B4', 'C5', 'C5', 'R',  'R'
    ],
    bass: [
      'D3', 'D3', 'R',  'D3', 'R',  'D3', 'D3', 'R',
      'G3', 'R',  'R',  'R',  'G2', 'R',  'R',  'R',
      'C3', 'R',  'E3', 'G3', 'R',  'G3', 'C4', 'R',
      'F3', 'R',  'A3', 'C4', 'R',  'F3', 'C3', 'R',
      'E3', 'R',  'G3', 'C4', 'R',  'F3', 'G3', 'R',
      'C3', 'R',  'G3', 'G3', 'G2', 'R',  'R',  'R',
      'C3', 'R',  'E3', 'G3', 'R',  'G3', 'C4', 'R',
      'F3', 'R',  'A3', 'C4', 'R',  'F3', 'C3', 'R',
      'E3', 'R',  'G3', 'C4', 'R',  'F3', 'G3', 'R',
      'C3', 'R',  'G2', 'G2', 'C3', 'R',  'R',  'R'
    ]
  },

  // 2) 초록 터널 지하 비밀방: 마리오 지하 동굴 특유의 신비로운 옥타브 리프!
  underground: {
    stepSec: 0.13,
    lead: [
      'C4', 'C5', 'A3', 'A4', 'Bb3','Bb4','R',  'R',
      'R',  'R',  'R',  'R',  'R',  'R',  'R',  'R',
      'F3', 'F4', 'D3', 'D4', 'Eb3','Eb4','R',  'R',
      'R',  'R',  'R',  'Eb4','D4', 'Db4','C4', 'R'
    ],
    bass: [
      'C3', 'C4', 'A2', 'A3', 'Bb2','Bb3','R',  'R',
      'R',  'R',  'G2', 'R',  'C3', 'R',  'R',  'R',
      'F3', 'F3', 'D3', 'D3', 'Eb3','Eb3','R',  'R',
      'R',  'R',  'G2', 'R',  'G2', 'G2', 'C3', 'R'
    ]
  },

  // 3) 반짝이 무적 스타: 신나게 질주하는 빠른 스타 카니발 비트!
  star: {
    stepSec: 0.105,
    lead: [
      'C5', 'C5', 'C5', 'R',  'D4', 'C5', 'R',  'C5',
      'R',  'D4', 'C5', 'D4', 'C5', 'R',  'R',  'R',
      'B4', 'B4', 'B4', 'R',  'C4', 'B4', 'R',  'B4',
      'R',  'C4', 'B4', 'C4', 'B4', 'R',  'R',  'R'
    ],
    bass: [
      'F3', 'R',  'C4', 'R',  'F3', 'R',  'C4', 'R',
      'F3', 'R',  'C4', 'R',  'F3', 'C4', 'F3', 'R',
      'E3', 'R',  'B3', 'R',  'E3', 'R',  'B3', 'R',
      'E3', 'R',  'B3', 'R',  'E3', 'B3', 'E3', 'R'
    ]
  },

  // 4) 4판 대마왕 성: 스릴 넘치는 빠른 성곽 아르페지오!
  castle: {
    stepSec: 0.105,
    lead: [
      'D5', 'A4', 'Bb4','A4', 'D5', 'A4', 'C5', 'A4',
      'D5', 'A4', 'Bb4','A4', 'Eb5','A4', 'D5', 'A4',
      'Db5','Ab4','A4', 'Ab4','Db5','Ab4','B4', 'Ab4',
      'Db5','Ab4','Eb5','Ab4','E5', 'Eb5','D5', 'Db5'
    ],
    bass: [
      'D3', 'R',  'R',  'R',  'A2', 'R',  'R',  'R',
      'Bb2','R',  'R',  'R',  'A2', 'R',  'R',  'R',
      'Db3','R',  'R',  'R',  'Ab2','R',  'R',  'R',
      'A2', 'R',  'R',  'R',  'A2', 'A2', 'B2', 'Db3'
    ]
  }
};

class SoundManager {
  constructor() {
    this.ctx = null;
    this.sfxEnabled = true;    // 효과음 ON/OFF
    this.bgmEnabled = true;    // 마리오 배경음 ON/OFF
    this.ttsEnabled = true;    // 응원 음성 ON/OFF
    this.voiceType = 'female'; // 'female'(여자) | 'child'(아이) | 'male'(남자)

    this.lastSpeakTime = 0;
    this.currentClipAudio = null;
    this.isSpeakingNow = false;

    // 배경음 시퀀서 상태
    this.bgmMasterGain = null;
    this.bgmTheme = 'overworld';
    this.bgmPlaying = false;
    this.bgmStep = 0;
    this.bgmNextNoteTime = 0;
    this.bgmTimerId = null;
  }

  /** 사용자의 첫 클릭/터치 시 오디오 컨텍스트 활성화 */
  unlock() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
        this.bgmMasterGain = this.ctx.createGain();
        this.bgmMasterGain.gain.value = 1.0;
        this.bgmMasterGain.connect(this.ctx.destination);
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  /* ==========================================================================
     마리오 8비트 배경음(BGM) 제어기
     ========================================================================== */
  startBgm(theme = 'overworld') {
    this.unlock();
    if (!this.ctx) return;

    if (this.bgmTheme !== theme) {
      this.bgmTheme = theme;
      this.bgmStep = 0;
    }

    if (!this.bgmEnabled) {
      this.stopBgm();
      return;
    }

    if (this.bgmPlaying) return;

    this.bgmPlaying = true;
    this.bgmStep = 0;
    this.bgmNextNoteTime = this.ctx.currentTime + 0.06;

    this.bgmTimerId = setInterval(() => this.scheduleBgmNotes(), 40);
  }

  setBgmTheme(theme) {
    if (!BGM_TRACKS[theme] || this.bgmTheme === theme) return;
    this.bgmTheme = theme;
    this.bgmStep = 0;
    if (this.bgmEnabled && !this.bgmPlaying) {
      this.startBgm(theme);
    }
  }

  stopBgm() {
    this.bgmPlaying = false;
    if (this.bgmTimerId) {
      clearInterval(this.bgmTimerId);
      this.bgmTimerId = null;
    }
  }

  toggleBgm(shouldPlayInGame = false) {
    this.bgmEnabled = !this.bgmEnabled;
    if (!this.bgmEnabled) {
      this.stopBgm();
    } else if (shouldPlayInGame) {
      this.startBgm(this.bgmTheme);
    }
    return this.bgmEnabled;
  }

  /** 응원 목소리가 나오는 동안 배경음 볼륨을 살짝 낮춰 목소리가 또렷이 들리게 합니다 */
  setBgmDucking(duck) {
    if (!this.ctx || !this.bgmMasterGain) return;
    const target = duck ? 0.32 : 1.0;
    this.bgmMasterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.08);
  }

  scheduleBgmNotes() {
    if (!this.bgmPlaying || !this.bgmEnabled || !this.ctx) return;
    const track = BGM_TRACKS[this.bgmTheme] || BGM_TRACKS.overworld;
    const lookAhead = 0.14;

    while (this.bgmNextNoteTime < this.ctx.currentTime + lookAhead) {
      const idx = this.bgmStep % track.lead.length;
      const leadNote = track.lead[idx];
      const bassNote = track.bass[idx % track.bass.length];
      const dur = track.stepSec;

      if (leadNote && leadNote !== 'R' && NOTE_FREQ[leadNote]) {
        this.scheduleBgmOsc(NOTE_FREQ[leadNote], this.bgmNextNoteTime, dur * 0.78, 'square', 0.048);
      }
      if (bassNote && bassNote !== 'R' && NOTE_FREQ[bassNote]) {
        this.scheduleBgmOsc(NOTE_FREQ[bassNote], this.bgmNextNoteTime, dur * 0.85, 'triangle', 0.075);
      }

      this.bgmNextNoteTime += dur;
      this.bgmStep++;
    }
  }

  scheduleBgmOsc(freq, startTime, duration, type, volume) {
    if (!this.ctx || !this.bgmMasterGain) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, startTime);

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(volume, startTime + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    osc.connect(gain);
    gain.connect(this.bgmMasterGain);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.01);
  }

  /* ==========================================================================
     마이크로소프트 3종 음성(여자 · 아이 · 남자) 설정 및 재생
     ========================================================================== */
  setVoiceType(voiceId, playPreview = false) {
    const found = VOICE_PROFILES.find((v) => v.id === voiceId) || VOICE_PROFILES[0];
    this.voiceType = found.id;
    if (playPreview) {
      const wasEnabled = this.ttsEnabled;
      this.ttsEnabled = true;
      this.speak(found.previewText, true);
      this.ttsEnabled = wasEnabled;
    }
    return found;
  }

  cycleVoiceType(playPreview = true) {
    const idx = VOICE_PROFILES.findIndex((v) => v.id === this.voiceType);
    const next = VOICE_PROFILES[(idx + 1) % VOICE_PROFILES.length];
    return this.setVoiceType(next.id, playPreview);
  }

  getCurrentVoiceProfile() {
    return VOICE_PROFILES.find((v) => v.id === this.voiceType) || VOICE_PROFILES[0];
  }

  /**
   * 한국어 응원 음성을 들려줍니다.
   * 1순위: 미리 합성된 Microsoft Neural MP3(./audio/<voice>/<key>.mp3) 재생
   * 2순위: 동적 문장이거나 오디오 로드 실패 시 브라우저 Microsoft Web Speech API 폴백
   */
  speak(text, force = false) {
    if (!this.ttsEnabled) return;

    const now = performance.now();
    if (!force && now - this.lastSpeakTime < 2200) return;
    this.lastSpeakTime = now;

    if (force) {
      this.stopSpeaking();
    }

    // 캐릭터 이름이 붙은 최종 클리어 문구도 공통 MP3 키로 정규화 매칭
    let clipKey = TEXT_TO_CLIP_KEY[text];
    if (!clipKey && text.includes('6판 대마왕 성까지 모두 깼어요')) {
      clipKey = 'clear_final_6';
    }

    if (clipKey) {
      const audioUrl = `./audio/${this.voiceType}/${clipKey}.mp3`;
      const audio = new Audio(audioUrl);
      this.currentClipAudio = audio;
      this.setBgmDucking(true);

      const restoreDuck = () => {
        if (this.currentClipAudio === audio) {
          this.currentClipAudio = null;
          this.setBgmDucking(false);
        }
      };

      audio.onended = restoreDuck;
      audio.onerror = () => {
        restoreDuck();
        this.speakWithBrowserFallback(text);
      };

      audio.play().catch(() => {
        restoreDuck();
        this.speakWithBrowserFallback(text);
      });
      return;
    }

    this.speakWithBrowserFallback(text);
  }

  stopSpeaking() {
    if (this.currentClipAudio) {
      this.currentClipAudio.pause();
      this.currentClipAudio = null;
    }
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    this.setBgmDucking(false);
  }

  /** 브라우저 내장 Microsoft 음성(SunHi/Heami/InJoon 등) 매칭 폴백 */
  speakWithBrowserFallback(text) {
    if (!('speechSynthesis' in window)) return;

    const voices = window.speechSynthesis.getVoices().filter((v) => v.lang.replace('_', '-').startsWith('ko'));
    const msVoices = voices.filter((v) => /microsoft/i.test(v.name));
    const pool = msVoices.length > 0 ? msVoices : voices;

    const maleList = pool.filter((v) => /injoon|hyunsu|bongjin|gookmin|male|남/i.test(v.name));
    const femaleList = pool.filter((v) => /sunhi|heami|seohyeon|jimin|yujin|female|여/i.test(v.name) && !maleList.includes(v));

    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = 'ko-KR';

    if (this.voiceType === 'male') {
      utter.voice = maleList[0] || pool[0] || null;
      utter.pitch = maleList.length > 0 ? 1.0 : 0.65;
      utter.rate = 1.04;
    } else if (this.voiceType === 'child') {
      utter.voice = femaleList[0] || pool[0] || null;
      utter.pitch = 1.52;
      utter.rate = 1.1;
    } else {
      utter.voice = femaleList[0] || pool[0] || null;
      utter.pitch = 1.06;
      utter.rate = 1.04;
    }

    this.setBgmDucking(true);
    utter.onend = () => this.setBgmDucking(false);
    utter.onerror = () => this.setBgmDucking(false);
    window.speechSynthesis.speak(utter);
  }

  /* ==========================================================================
     마리오풍 효과음(SFX) 합성기
     ========================================================================== */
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

  playJump(isBig = false) {
    this.playTone({
      startFreq: isBig ? 220 : 300,
      endFreq: isBig ? 580 : 720,
      duration: 0.18,
      type: 'square',
      volume: 0.12
    });
  }

  playCoin() {
    this.playTone({ startFreq: 987.77, duration: 0.08, type: 'square', volume: 0.12, delay: 0 });
    this.playTone({ startFreq: 1318.51, duration: 0.22, type: 'square', volume: 0.12, delay: 0.07 });
  }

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

  playBlockBump(broken = false) {
    if (broken) {
      this.playTone({ startFreq: 240, endFreq: 75, duration: 0.18, type: 'sawtooth', volume: 0.16 });
      this.playTone({ startFreq: 180, endFreq: 55, duration: 0.2, type: 'square', volume: 0.12, delay: 0.04 });
    } else {
      this.playTone({ startFreq: 190, endFreq: 110, duration: 0.1, type: 'triangle', volume: 0.16 });
    }
  }

  playStomp() {
    this.playTone({ startFreq: 420, endFreq: 150, duration: 0.12, type: 'triangle', volume: 0.18 });
    this.playTone({ startFreq: 520, endFreq: 780, duration: 0.11, type: 'square', volume: 0.1, delay: 0.06 });
  }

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

  /** 악당에 닿거나 구덩이에 빠져 처음부터 다시 할 때 마리오풍 실패 멜로디 */
  playFail() {
    this.stopBgm();
    const notes = [
      { f: 493.88, d: 0.1, t: 0 },
      { f: 698.46, d: 0.1, t: 0.12 },
      { f: 698.46, d: 0.1, t: 0.28 },
      { f: 659.25, d: 0.12, t: 0.4 },
      { f: 587.33, d: 0.12, t: 0.53 },
      { f: 523.25, d: 0.24, t: 0.66 }
    ];
    notes.forEach((n) => {
      this.playTone({
        startFreq: n.f,
        duration: n.d,
        type: 'square',
        volume: 0.15,
        delay: n.t
      });
    });
  }

  playFanfare() {
    // 골인 팡파르가 울릴 때는 배경음을 잠시 멈춰 축하 멜로디가 또렷하게 울려 퍼지게 합니다
    this.stopBgm();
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
}

export const sound = new SoundManager();
