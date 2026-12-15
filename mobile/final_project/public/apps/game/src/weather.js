/**
 * weather.js
 * 역할: 날씨. 맑음과 비가 번갈아 오고, 추운 툰드라에서는 눈이 내리며, 사막에는 비가 오지 않는다.
 * 사용처: game.js
 * 의존: three, config.js
 *
 * 그리는 방법: 빗방울 수백 개를 카메라 주변에 두고 아래로 떨어뜨린다. 바닥(지붕) 아래로 내려가면 다시 위에서 시작한다.
 * 지붕 밑에는 비가 들이치지 않도록, 주변 기둥의 가장 높은 블록 높이를 0.5초마다 기억해 둔다.
 *
 * 효과: 하늘과 햇빛이 어두워지고, 빗소리가 나고, 좀비·스켈레톤이 불타지 않으며, 물고기가 더 빨리 문다.
 * 저장: 플레이어 저장의 weather 필드 { isRaining, timerSec }
 */
import * as THREE from 'three';
import { isInStarfall } from './starfall.js';
import { isInNether } from './nether.js';
import { CONFIG } from './config.js';

const RAIN_FALL_SPEED_PER_SEC = 18;
const SNOW_FALL_SPEED_PER_SEC = 2.2;
const RAIN_STREAK_BLOCKS = 0.6;          // 빗줄기 길이
const DROP_TOP_OFFSET_BLOCKS = 12;       // 카메라 위 이 높이에서 떨어지기 시작
const DROP_BOTTOM_OFFSET_BLOCKS = 8;     // 카메라 아래 이 높이까지 떨어지면 다시 위로
const HEIGHT_MAP_REFRESH_SEC = 0.5;
const STRENGTH_CHANGE_PER_SEC = 0.25;    // 비가 서서히 오고 서서히 그친다 (약 4초)
const BIOME_CHECK_SEC = 2;

export class WeatherSystem {
  /**
   * @param {THREE.Scene} scene
   * @param {import('./world.js').World} world
   */
  constructor(scene, world) {
    this.scene = scene;
    this.world = world;
    this.isRainingNow = false;
    this.timerSec = this.rollDuration(false);
    this.strength = 0;                // 0 맑음 ~ 1 비가 가득
    this.precipitation = 'rain';      // 'rain' | 'snow' | 'none' (지금 있는 곳의 바이옴)
    this.biomeTimer = 0;
    this.heightTimer = 0;
    this.isEnabled = true;
    this.heightMap = new Map();       // "x,z" → 그 기둥에서 비를 막는 가장 높은 블록 윗면

    const count = CONFIG.RAIN_DROP_COUNT;
    this.drops = Array.from({ length: count }, () => ({ x: 0, y: 0, z: 0, isActive: false }));
    this.positions = new Float32Array(count * 2 * 3);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.rainMaterial = new THREE.LineBasicMaterial({ color: 0xa8c4e8, transparent: true, opacity: 0.55 });
    this.mesh = new THREE.LineSegments(geometry, this.rainMaterial);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  /** 다음 날씨까지 시간 (맑음 5~15분, 비 2~5분) */
  rollDuration(isRaining) {
    return isRaining
      ? THREE.MathUtils.lerp(CONFIG.WEATHER_RAIN_MIN_SEC, CONFIG.WEATHER_RAIN_MAX_SEC, Math.random())
      : THREE.MathUtils.lerp(CONFIG.WEATHER_CLEAR_MIN_SEC, CONFIG.WEATHER_CLEAR_MAX_SEC, Math.random());
  }

  /** 지금 비(또는 눈)가 오는지. 설정에서 날씨를 끄면 항상 맑다 */
  isRaining() {
    return this.isEnabled && this.isRainingNow && this.precipitation !== 'none';
  }

  /** 화면 효과에 쓰는 비의 세기 0~1 */
  getStrength() {
    return this.strength;
  }

  /** 침대에서 자고 일어나면 날씨가 갠다 (마인크래프트와 같음) */
  clearForMorning() {
    this.isRainingNow = false;
    this.timerSec = this.rollDuration(false);
  }

  /** 디버그·시연용: 바로 비를 내린다 */
  startRain() {
    this.isRainingNow = true;
    this.timerSec = this.rollDuration(true);
  }

  /**
   * 매 프레임
   * @param {number} dt
   * @param {THREE.Vector3} cameraPosition
   */
  update(dt, cameraPosition) {
    this.timerSec -= dt;
    if (this.timerSec <= 0) {
      this.isRainingNow = !this.isRainingNow;
      this.timerSec = this.rollDuration(this.isRainingNow);
    }
    this.biomeTimer -= dt;
    if (this.biomeTimer <= 0) {
      this.biomeTimer = BIOME_CHECK_SEC;
      const biome = this.world.getBiome(Math.floor(cameraPosition.x), Math.floor(cameraPosition.z));
      // 별무리 군도에는 비가 오지 않는다
      const isStarfall = isInStarfall(cameraPosition.x) || isInNether(cameraPosition.x);
      this.precipitation = biome === 'desert' || isStarfall ? 'none' : biome === 'tundra' ? 'snow' : 'rain';
      const isSnow = this.precipitation === 'snow';
      this.rainMaterial.color.setHex(isSnow ? 0xffffff : 0xa8c4e8);
      this.rainMaterial.opacity = isSnow ? 0.9 : 0.55;
    }
    const target = this.isRaining() ? 1 : 0;
    this.strength += THREE.MathUtils.clamp(target - this.strength, -STRENGTH_CHANGE_PER_SEC * dt, STRENGTH_CHANGE_PER_SEC * dt);
    this.mesh.visible = this.strength > 0.01;
    if (!this.mesh.visible) {
      return;
    }
    this.refreshHeightMap(dt, cameraPosition);
    this.updateDrops(dt, cameraPosition);
  }

  /** 주변 기둥마다 비를 막는 높이를 0.5초마다 다시 잰다. */
  refreshHeightMap(dt, cameraPosition) {
    this.heightTimer -= dt;
    if (this.heightTimer > 0) {
      return;
    }
    this.heightTimer = HEIGHT_MAP_REFRESH_SEC;
    this.heightMap.clear();
    const radius = CONFIG.RAIN_RADIUS_BLOCKS;
    const centerX = Math.floor(cameraPosition.x);
    const centerZ = Math.floor(cameraPosition.z);
    for (let z = centerZ - radius; z <= centerZ + radius; z++) {
      for (let x = centerX - radius; x <= centerX + radius; x++) {
        this.heightMap.set(`${x},${z}`, this.getRainBlockHeight(x, z));
      }
    }
  }

  /** 기둥에서 비를 막는 가장 높은 블록의 윗면 (물·식물도 비를 받는다) */
  getRainBlockHeight(x, z) {
    for (let y = CONFIG.WORLD_HEIGHT_BLOCKS - 1; y >= 0; y--) {
      if (this.world.getBlock(x, y, z) !== 0) {
        return y + 1;
      }
    }
    return 0;
  }

  /** 빗방울을 떨어뜨리고, 바닥에 닿으면 카메라 주변 무작위 위치 위쪽에서 다시 시작한다. */
  updateDrops(dt, cameraPosition) {
    const isSnow = this.precipitation === 'snow';
    const fallSpeed = isSnow ? SNOW_FALL_SPEED_PER_SEC : RAIN_FALL_SPEED_PER_SEC;
    const activeCount = Math.floor(this.drops.length * this.strength);
    const streak = isSnow ? 0.08 : RAIN_STREAK_BLOCKS;
    const radius = CONFIG.RAIN_RADIUS_BLOCKS;
    this.drops.forEach((drop, index) => {
      const offset = index * 6;
      if (index >= activeCount) {
        this.positions.fill(0, offset, offset + 6);
        drop.isActive = false;
        return;
      }
      drop.y -= fallSpeed * dt;
      if (isSnow) {
        drop.x += Math.sin(drop.y * 1.3 + index) * dt * 0.6;
      }
      const groundY = this.heightMap.get(`${Math.floor(drop.x)},${Math.floor(drop.z)}`) ?? -Infinity;
      const isOutOfRange = Math.abs(drop.x - cameraPosition.x) > radius || Math.abs(drop.z - cameraPosition.z) > radius;
      if (!drop.isActive || drop.y < groundY || drop.y < cameraPosition.y - DROP_BOTTOM_OFFSET_BLOCKS || isOutOfRange) {
        drop.x = cameraPosition.x + (Math.random() * 2 - 1) * radius;
        drop.z = cameraPosition.z + (Math.random() * 2 - 1) * radius;
        drop.y = cameraPosition.y + Math.random() * DROP_TOP_OFFSET_BLOCKS;
        drop.isActive = true;
      }
      const isUnderRoof = drop.y < (this.heightMap.get(`${Math.floor(drop.x)},${Math.floor(drop.z)}`) ?? -Infinity);
      if (isUnderRoof) {
        this.positions.fill(0, offset, offset + 6);
        return;
      }
      this.positions.set([drop.x, drop.y, drop.z, drop.x, drop.y + streak, drop.z], offset);
    });
    this.mesh.geometry.attributes.position.needsUpdate = true;
  }

  toJSON() {
    return { isRaining: this.isRainingNow, timerSec: this.timerSec };
  }

  loadFromJSON(data) {
    if (typeof data?.isRaining === 'boolean' && Number.isFinite(data?.timerSec)) {
      this.isRainingNow = data.isRaining;
      this.timerSec = data.timerSec;
      this.strength = data.isRaining ? 1 : 0;
    }
  }
}
