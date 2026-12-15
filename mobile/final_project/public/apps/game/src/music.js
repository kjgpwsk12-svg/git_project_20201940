/**
 * music.js
 * 역할: 잔잔한 배경 음악. 음악 파일 없이 Web Audio 로 피아노 같은 음을 그때그때 지어서 연주한다.
 * 사용처: game.js
 * 의존: audio.js (같은 오디오 장치를 쓴다)
 *
 * 마인크래프트처럼 한 곡(짧은 선율)이 끝나면 잠시 조용했다가 다음 곡이 나온다.
 *   - 낮: 밝은 장조 5음계 (도 레 미 솔 라)
 *   - 밤·동굴: 어두운 단조 5음계 (라 도 레 미 솔), 더 느리고 낮게
 * 긴 메아리(딜레이)를 걸어 넓은 공간에서 울리는 느낌을 낸다.
 */
import { getAudioContext } from './audio.js';

const MUSIC_MASTER_VOLUME = 0.22;
// 5음계 (반음 단위, 0 = 기준음)
const MAJOR_PENTATONIC = [0, 2, 4, 7, 9];
const MINOR_PENTATONIC = [0, 3, 5, 7, 10];
const DAY_ROOT_HZ = 261.63;    // 도
const NIGHT_ROOT_HZ = 220;     // 라
const PHRASE_MIN_NOTES = 10;
const PHRASE_MAX_NOTES = 18;
const SILENCE_MIN_SEC = 12;
const SILENCE_MAX_SEC = 28;
const ECHO_DELAY_SEC = 0.42;
const ECHO_FEEDBACK = 0.38;

export class MusicPlayer {
  constructor() {
    this.volume = 0.6;
    this.output = null;          // 음악 전용 음량 조절기
    this.timerSec = 4;           // 처음엔 4초 뒤 시작
    this.mood = 'day';
  }

  /** 오디오가 켜진 뒤 처음 부를 때 음량 조절기와 메아리를 만든다. */
  ensureOutput() {
    const audioContext = getAudioContext();
    if (!audioContext || this.output) {
      return Boolean(this.output);
    }
    this.output = audioContext.createGain();
    this.output.gain.value = this.volume * MUSIC_MASTER_VOLUME;
    // 메아리: 소리를 조금 늦게, 조금 작게 되풀이한다
    const delay = audioContext.createDelay(1);
    delay.delayTime.value = ECHO_DELAY_SEC;
    const feedback = audioContext.createGain();
    feedback.gain.value = ECHO_FEEDBACK;
    const softener = audioContext.createBiquadFilter();
    softener.type = 'lowpass';
    softener.frequency.value = 2200;
    this.output.connect(audioContext.destination);
    this.output.connect(delay);
    delay.connect(softener).connect(feedback).connect(delay);
    softener.connect(audioContext.destination);
    return true;
  }

  /** 음악 크기 0~1 (0 이면 연주하지 않는다) */
  setVolume(volume) {
    this.volume = volume;
    if (this.output) {
      this.output.gain.value = volume * MUSIC_MASTER_VOLUME;
    }
  }

  /**
   * 매 프레임
   * @param {number} dt
   * @param {'day'|'night'} mood - 밤이거나 동굴 속이면 'night'
   */
  update(dt, mood) {
    this.mood = mood;
    if (this.volume <= 0 || !this.ensureOutput()) {
      return;
    }
    this.timerSec -= dt;
    if (this.timerSec > 0) {
      return;
    }
    const phraseSec = this.playPhrase();
    this.timerSec = phraseSec + SILENCE_MIN_SEC + Math.random() * (SILENCE_MAX_SEC - SILENCE_MIN_SEC);
  }

  /**
   * 짧은 선율 하나를 예약해서 연주한다. 음이 계단처럼 이웃 음으로 움직이고, 가끔 화음을 곁들인다.
   * @returns {number} 선율 길이(초)
   */
  playPhrase() {
    if (!this.ensureOutput()) {
      return 0;
    }
    const audioContext = getAudioContext();
    const isNight = this.mood === 'night';
    const scale = isNight ? MINOR_PENTATONIC : MAJOR_PENTATONIC;
    const rootHz = isNight ? NIGHT_ROOT_HZ : DAY_ROOT_HZ;
    const beatSec = isNight ? 0.9 : 0.62;
    const noteCount = PHRASE_MIN_NOTES + Math.floor(Math.random() * (PHRASE_MAX_NOTES - PHRASE_MIN_NOTES));
    let step = Math.floor(Math.random() * scale.length) + scale.length;
    let time = audioContext.currentTime + 0.1;
    for (let noteIndex = 0; noteIndex < noteCount; noteIndex++) {
      step = Math.max(0, Math.min(scale.length * 3 - 1, step + Math.floor(Math.random() * 5) - 2));
      const semitone = scale[step % scale.length] + 12 * Math.floor(step / scale.length);
      const frequency = rootHz * 2 ** ((semitone - 12) / 12);
      this.playNote(frequency, time, beatSec * 3);
      // 마디 첫 음에는 낮은 화음을 깐다
      if (noteIndex % 4 === 0) {
        this.playNote(rootHz / 2 * 2 ** (scale[(step + 2) % scale.length] / 12), time, beatSec * 4, 0.5);
      }
      // 가끔 한 박 쉬거나 반 박 빠르게
      time += beatSec * (Math.random() < 0.2 ? 2 : Math.random() < 0.2 ? 0.5 : 1);
    }
    return time - audioContext.currentTime;
  }

  /** 피아노 비슷한 음: 빠르게 커졌다가 길게 사라진다. (사인파 + 약한 배음) */
  playNote(frequency, startTime, durationSec, loudness = 1) {
    const audioContext = getAudioContext();
    const envelope = audioContext.createGain();
    envelope.gain.setValueAtTime(0.0001, startTime);
    envelope.gain.exponentialRampToValueAtTime(0.35 * loudness, startTime + 0.02);
    envelope.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSec);
    envelope.connect(this.output);
    for (const [multiple, level, wave] of [[1, 1, 'sine'], [2, 0.18, 'triangle'], [3, 0.06, 'sine']]) {
      const oscillator = audioContext.createOscillator();
      const partGain = audioContext.createGain();
      oscillator.type = wave;
      oscillator.frequency.value = frequency * multiple;
      partGain.gain.value = level;
      oscillator.connect(partGain).connect(envelope);
      oscillator.start(startTime);
      oscillator.stop(startTime + durationSec + 0.05);
    }
  }
}
