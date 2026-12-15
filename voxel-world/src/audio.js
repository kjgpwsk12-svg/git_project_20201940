/**
 * audio.js
 * 역할: 효과음. 소리 파일 없이 Web Audio 로 짧은 음을 합성한다. (저작권·로딩 걱정 없음)
 * 사용처: main.js
 * 의존: 없음
 *
 * NOTE: 브라우저는 사용자가 클릭하기 전에는 소리를 막는다. 그래서 게임 시작 클릭 때 initAudio()를 부른다.
 */

const MASTER_VOLUME = 0.35;
const PITCH_JITTER = 0.1; // 같은 소리가 반복돼도 거슬리지 않게 높이를 ±10% 흔든다

let audioContext = null;
let masterGain = null;
let noiseBuffer = null;
// 설정의 효과음 크기 (0~1). 오디오를 켜기 전에 바뀌어도 기억해 둔다
let effectsVolume = 1;
// 빗소리: 계속 도는 잡음 소리 (날씨에서 크기를 바꾼다)
let rainGain = null;

/** 오디오 장치 (배경 음악도 같은 장치를 쓴다). 아직 켜지 않았으면 null */
export function getAudioContext() {
  return audioContext;
}

/** 효과음 크기 0~1 */
export function setEffectsVolume(volume) {
  effectsVolume = volume;
  if (masterGain) {
    masterGain.gain.value = MASTER_VOLUME * effectsVolume;
  }
}

/** 빗소리 크기 0~1 (0 이면 끈 것과 같다) */
export function setRainVolume(volume) {
  if (!audioContext) {
    return;
  }
  if (!rainGain) {
    rainGain = createRainLoop();
  }
  rainGain.gain.setTargetAtTime(volume * 0.5, audioContext.currentTime, 0.8);
}

/** 잡음을 거른 "쏴아" 빗소리를 끝없이 돌린다. */
function createRainLoop() {
  const loopBuffer = audioContext.createBuffer(1, audioContext.sampleRate * 2, audioContext.sampleRate);
  const samples = loopBuffer.getChannelData(0);
  for (let i = 0; i < samples.length; i++) {
    samples[i] = Math.random() * 2 - 1;
  }
  const source = audioContext.createBufferSource();
  source.buffer = loopBuffer;
  source.loop = true;
  const filter = audioContext.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = 1400;
  filter.Q.value = 0.4;
  const gain = audioContext.createGain();
  gain.gain.value = 0;
  source.connect(filter).connect(gain).connect(masterGain);
  source.start();
  return gain;
}

/** 오디오 장치를 준비한다. 여러 번 불러도 한 번만 만든다. */
export function initAudio() {
  if (audioContext) {
    audioContext.resume();
    return;
  }
  try {
    audioContext = new AudioContext();
    masterGain = audioContext.createGain();
    masterGain.gain.value = MASTER_VOLUME * effectsVolume;
    masterGain.connect(audioContext.destination);
    // 부서지는 소리에 쓸 0.3초짜리 잡음
    noiseBuffer = audioContext.createBuffer(1, audioContext.sampleRate * 0.3, audioContext.sampleRate);
    const samples = noiseBuffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++) {
      samples[i] = Math.random() * 2 - 1;
    }
  } catch (error) {
    console.warn('효과음을 켤 수 없어 소리 없이 진행합니다:', error);
    audioContext = null;
  }
}

/** 0.9 ~ 1.1 사이 무작위 배율 */
function getPitchJitter() {
  return 1 + (Math.random() * 2 - 1) * PITCH_JITTER;
}

/**
 * 높이가 미끄러지듯 바뀌는 짧은 음을 낸다.
 * @param {{wave: OscillatorType, startHz: number, endHz: number, durationSec: number, volume: number}} tone
 */
function playTone({ wave, startHz, endHz, durationSec, volume }) {
  if (!audioContext) {
    return;
  }
  const now = audioContext.currentTime;
  const jitter = getPitchJitter();
  const oscillator = audioContext.createOscillator();
  const envelope = audioContext.createGain();
  oscillator.type = wave;
  oscillator.frequency.setValueAtTime(startHz * jitter, now);
  oscillator.frequency.exponentialRampToValueAtTime(endHz * jitter, now + durationSec);
  // 순간적으로 커졌다가 서서히 작아지는 소리 모양 (딱 끊기면 "틱" 잡음이 난다)
  envelope.gain.setValueAtTime(0.0001, now);
  envelope.gain.exponentialRampToValueAtTime(volume, now + 0.01);
  envelope.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);
  oscillator.connect(envelope).connect(masterGain);
  oscillator.start(now);
  oscillator.stop(now + durationSec + 0.02);
}

/**
 * 잡음을 걸러 "퍽", "사각" 같은 소리를 낸다.
 * @param {{filterHz: number, durationSec: number, volume: number}} noise
 */
function playNoise({ filterHz, durationSec, volume, delaySec = 0 }) {
  if (!audioContext) {
    return;
  }
  const now = audioContext.currentTime + delaySec;
  const source = audioContext.createBufferSource();
  source.buffer = noiseBuffer;
  source.playbackRate.value = getPitchJitter();
  const filter = audioContext.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = filterHz * getPitchJitter();
  const envelope = audioContext.createGain();
  envelope.gain.setValueAtTime(volume, now);
  envelope.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);
  source.connect(filter).connect(envelope).connect(masterGain);
  source.start(now);
  source.stop(now + durationSec);
}

// 게임에서 쓰는 소리 목록
export const sounds = {
  breakBlock() {
    playNoise({ filterHz: 1200, durationSec: 0.18, volume: 0.9 });
    playTone({ wave: 'square', startHz: 180, endHz: 70, durationSec: 0.1, volume: 0.12 });
  },
  placeBlock() {
    playTone({ wave: 'triangle', startHz: 340, endHz: 200, durationSec: 0.08, volume: 0.35 });
    playNoise({ filterHz: 600, durationSec: 0.05, volume: 0.4 });
  },
  selectSlot() {
    playTone({ wave: 'sine', startHz: 720, endHz: 640, durationSec: 0.05, volume: 0.12 });
  },
  hitMob() {
    playTone({ wave: 'square', startHz: 200, endHz: 90, durationSec: 0.09, volume: 0.2 });
    playNoise({ filterHz: 900, durationSec: 0.08, volume: 0.5 });
  },
  defeatMob() {
    playTone({ wave: 'sawtooth', startHz: 160, endHz: 40, durationSec: 0.45, volume: 0.18 });
  },
  hurt() {
    playTone({ wave: 'sawtooth', startHz: 260, endHz: 90, durationSec: 0.22, volume: 0.25 });
  },
  zombieGroan() {
    playTone({ wave: 'sawtooth', startHz: 95, endHz: 65, durationSec: 0.7, volume: 0.1 });
  },
  gameOver() {
    playTone({ wave: 'triangle', startHz: 330, endHz: 110, durationSec: 1.2, volume: 0.3 });
  },
  mineTick() {
    playNoise({ filterHz: 1600, durationSec: 0.05, volume: 0.35 });
  },
  pickup() {
    playTone({ wave: 'sine', startHz: 900, endHz: 1400, durationSec: 0.07, volume: 0.15 });
  },
  eatBite() {
    playNoise({ filterHz: 2200, durationSec: 0.06, volume: 0.45 });
  },
  eatFinish() {
    playTone({ wave: 'triangle', startHz: 500, endHz: 750, durationSec: 0.12, volume: 0.2 });
  },
  toolBreak() {
    playNoise({ filterHz: 3000, durationSec: 0.25, volume: 0.6 });
    playTone({ wave: 'square', startHz: 600, endHz: 150, durationSec: 0.2, volume: 0.15 });
  },
  craft() {
    playTone({ wave: 'triangle', startHz: 420, endHz: 420, durationSec: 0.06, volume: 0.2 });
    playTone({ wave: 'triangle', startHz: 630, endHz: 630, durationSec: 0.09, volume: 0.2 });
  },
  equip() {
    playTone({ wave: 'square', startHz: 1200, endHz: 900, durationSec: 0.08, volume: 0.08 });
  },
  criticalHit() {
    playTone({ wave: 'square', startHz: 900, endHz: 300, durationSec: 0.12, volume: 0.15 });
  },
  swing() {
    playNoise({ filterHz: 3500, durationSec: 0.08, volume: 0.15 });
  },
  burn() {
    playNoise({ filterHz: 5000, durationSec: 0.15, volume: 0.12 });
  },
  animalHurt() {
    playTone({ wave: 'triangle', startHz: 700, endHz: 420, durationSec: 0.15, volume: 0.2 });
  },
  splash() {
    playNoise({ filterHz: 1800, durationSec: 0.3, volume: 0.5 });
    playTone({ wave: 'sine', startHz: 300, endHz: 120, durationSec: 0.2, volume: 0.1 });
  },
  bubble() {
    playTone({ wave: 'sine', startHz: 500, endHz: 1100, durationSec: 0.08, volume: 0.08 });
  },
  bucketFill() {
    playNoise({ filterHz: 900, durationSec: 0.25, volume: 0.4 });
    playTone({ wave: 'sine', startHz: 260, endHz: 520, durationSec: 0.2, volume: 0.1 });
  },
  chestOpen() {
    playTone({ wave: 'square', startHz: 160, endHz: 110, durationSec: 0.15, volume: 0.12 });
    playTone({ wave: 'triangle', startHz: 660, endHz: 990, durationSec: 0.25, volume: 0.18 });
  },
  // 도전 과제: 짧은 세 음 팡파르
  advancement() {
    if (!audioContext) {
      return;
    }
    [523, 659, 784].forEach((frequency, index) => {
      setTimeout(() => playTone({ wave: 'triangle', startHz: frequency, endHz: frequency, durationSec: 0.18, volume: 0.22 }), index * 110);
    });
  },
  sizzle() {
    playNoise({ filterHz: 6000, durationSec: 0.2, volume: 0.2 });
  },
  // ----- 생활 업데이트 -----
  xpOrb() {
    playTone({ wave: 'sine', startHz: 1500 + Math.random() * 500, endHz: 2100, durationSec: 0.06, volume: 0.08 });
  },
  levelUp() {
    if (!audioContext) {
      return;
    }
    [392, 523, 659, 784].forEach((frequency, index) => {
      setTimeout(() => playTone({ wave: 'sine', startHz: frequency, endHz: frequency * 1.01, durationSec: 0.22, volume: 0.2 }), index * 90);
    });
  },
  enchant() {
    playTone({ wave: 'sine', startHz: 600, endHz: 1800, durationSec: 0.5, volume: 0.15 });
    playTone({ wave: 'triangle', startHz: 900, endHz: 1350, durationSec: 0.35, volume: 0.1 });
  },
  bowShoot() {
    playNoise({ filterHz: 2600, durationSec: 0.12, volume: 0.35 });
    playTone({ wave: 'triangle', startHz: 420, endHz: 220, durationSec: 0.12, volume: 0.15 });
  },
  arrowHit() {
    playNoise({ filterHz: 1400, durationSec: 0.07, volume: 0.35 });
  },
  shieldBlock() {
    playTone({ wave: 'square', startHz: 300, endHz: 180, durationSec: 0.1, volume: 0.15 });
    playNoise({ filterHz: 1000, durationSec: 0.12, volume: 0.5 });
  },
  creeperFuse() {
    playNoise({ filterHz: 7000, durationSec: 1.2, volume: 0.25 });
  },
  explosion() {
    playNoise({ filterHz: 500, durationSec: 0.3, volume: 1 });
    playTone({ wave: 'sawtooth', startHz: 120, endHz: 30, durationSec: 0.9, volume: 0.35 });
  },
  skeletonRattle() {
    playNoise({ filterHz: 3200, durationSec: 0.06, volume: 0.25 });
    setTimeout(() => playNoise({ filterHz: 3200, durationSec: 0.05, volume: 0.2 }), 70);
  },
  spiderHiss() {
    playNoise({ filterHz: 4200, durationSec: 0.35, volume: 0.15 });
  },
  fishBite() {
    playNoise({ filterHz: 1600, durationSec: 0.22, volume: 0.45 });
  },
  reel() {
    playTone({ wave: 'square', startHz: 700, endHz: 500, durationSec: 0.15, volume: 0.06 });
  },
  breed() {
    playTone({ wave: 'sine', startHz: 880, endHz: 1320, durationSec: 0.18, volume: 0.12 });
  },
  boatPaddle() {
    playNoise({ filterHz: 1100, durationSec: 0.18, volume: 0.15 });
  },
  // 불덩이: 짧게 훅 하는 바람 소리
  fireball() {
    playNoise({ durationSec: 0.35, volume: 0.5, filterHz: 900 });
  },
  // 관문을 지날 때: 높아졌다 낮아지는 울림
  portal() {
    playTone({ wave: 'sine', startHz: 220, endHz: 880, durationSec: 0.6, volume: 0.18 });
    playTone({ wave: 'triangle', startHz: 660, endHz: 330, durationSec: 0.9, volume: 0.1 });
  },
  // 레버·버튼 딸깍
  click() {
    playTone({ wave: 'square', startHz: 1400, endHz: 900, durationSec: 0.04, volume: 0.12 });
  },
  // 가위로 털 깎기: 짧은 '싹둑' 두 번
  shear() {
    playNoise({ filterHz: 6000, durationSec: 0.06, volume: 0.25 });
    playNoise({ filterHz: 5200, durationSec: 0.06, volume: 0.2, delaySec: 0.09 });
  },
};
