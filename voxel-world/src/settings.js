/**
 * settings.js
 * 역할: 설정 화면(시야 거리·마우스 감도·시야각·소리·미니맵·날씨)과 설정 저장.
 * 사용처: game.js
 * 의존: ui.js
 *
 * 저장: localStorage 'voxelWorld:settings:v1' (세계와 상관없이 이 브라우저 전체에 적용)
 */
import { getRequiredElement } from './ui.js';

const SETTINGS_KEY = 'voxelWorld:settings:v1';

export const DEFAULT_SETTINGS = {
  renderDistance: 4,     // 청크
  sensitivity: 1,        // 배율
  fov: 75,               // 도
  volume: 100,           // 효과음 %
  music: 60,             // 배경 음악 %
  showMinimap: true,
  isWeatherOn: true,
};

// 슬라이더 목록: 설정 이름 → [요소 id, 표시 형식]
const SLIDERS = {
  renderDistance: ['set-render', (value) => `${value}청크 (${value * 16}칸)`],
  sensitivity: ['set-sensitivity', (value) => `×${Number(value).toFixed(1)}`],
  fov: ['set-fov', (value) => `${value}°`],
  volume: ['set-volume', (value) => `${value}%`],
  music: ['set-music', (value) => `${value}%`],
};
const CHECKBOXES = { showMinimap: 'set-minimap', isWeatherOn: 'set-weather' };

/** 저장된 설정을 읽는다. 잘못된 값은 기본값으로 */
export function loadSettings() {
  let saved = {};
  try {
    saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}') ?? {};
  } catch (error) {
    console.warn('설정을 읽지 못해 기본값을 씁니다:', error);
  }
  const settings = { ...DEFAULT_SETTINGS };
  for (const key of Object.keys(DEFAULT_SETTINGS)) {
    if (typeof saved[key] === typeof DEFAULT_SETTINGS[key]) {
      settings[key] = saved[key];
    }
  }
  return settings;
}

function saveSettings(settings) {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch (error) {
    console.warn('설정을 저장하지 못했습니다:', error);
  }
}

export class SettingsScreen {
  /**
   * @param {object} settings - loadSettings() 결과 (이 객체를 직접 바꾼다)
   * @param {(settings: object) => void} onChange - 값이 바뀔 때마다 (게임에 바로 적용)
   */
  constructor(settings, onChange) {
    this.settings = settings;
    this.onChange = onChange;
    this.screen = getRequiredElement('settings-screen');
    this.closeButton = getRequiredElement('settings-close');
    for (const [key, [elementId, format]] of Object.entries(SLIDERS)) {
      const input = getRequiredElement(elementId);
      const output = getRequiredElement(`${elementId}-out`);
      input.value = String(settings[key]);
      output.textContent = format(settings[key]);
      input.addEventListener('input', () => {
        settings[key] = Number(input.value);
        output.textContent = format(settings[key]);
        this.commit();
      });
    }
    for (const [key, elementId] of Object.entries(CHECKBOXES)) {
      const input = getRequiredElement(elementId);
      input.checked = settings[key];
      input.addEventListener('change', () => {
        settings[key] = input.checked;
        this.commit();
      });
    }
  }

  /** 바뀐 값을 저장하고 게임에 알린다. */
  commit() {
    saveSettings(this.settings);
    this.onChange(this.settings);
  }

  /** 게임 안에서 바뀐 값(예: M 키 미니맵)을 화면에도 반영하고 저장한다. */
  setValue(key, value) {
    this.settings[key] = value;
    const checkboxId = CHECKBOXES[key];
    if (checkboxId) {
      getRequiredElement(checkboxId).checked = value;
    }
    this.commit();
  }

  get isOpen() {
    return !this.screen.classList.contains('is-hidden');
  }

  show(isVisible) {
    this.screen.classList.toggle('is-hidden', !isVisible);
  }
}
