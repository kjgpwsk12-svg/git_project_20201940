/**
 * boats.js
 * 역할: 보트. 물 위에 놓고(우클릭), 타고(우클릭), W·S 로 앞뒤, A·D 로 방향을 바꾼다. Shift 로 내린다.
 * 사용처: game.js
 * 의존: three, config.js, physics.js
 *
 * 규칙 (마인크래프트와 비슷하게)
 *   - 물 위에서는 빠르게(약 8칸/초), 땅 위에서는 아주 느리게 움직인다.
 *   - 물에 뜬다. 물 밖에서는 떨어진다.
 *   - 좌클릭으로 부수면 보트 아이템이 된다.
 * 저장: 플레이어 저장의 boats 필드 [{ position: [x,y,z], yaw }]
 */
import * as THREE from 'three';
import { CONFIG } from './config.js';
import { createBody, moveBody } from './physics.js';

const BOAT_WIDTH_BLOCKS = 1.3;
const BOAT_HEIGHT_BLOCKS = 0.55;
const SEAT_HEIGHT_BLOCKS = 0.15;           // 앉은 플레이어 발 높이 (보트 바닥 기준)
const FLOAT_RISE_SPEED_PER_SEC = 2.5;      // 물속에 잠기면 떠오르는 속도
const WATER_DRAG_PER_SEC = 0.9;            // 노를 젓지 않으면 서서히 멈춘다
const WOOD_COLOR = 0x9a6e3e;
const WOOD_DARK = 0x6b4a2b;

/** 보트 모양: 바닥판 + 네 옆판 + 노 두 개 */
function createBoatMesh() {
  const group = new THREE.Group();
  const material = new THREE.MeshLambertMaterial({ color: WOOD_COLOR });
  const darkMaterial = new THREE.MeshLambertMaterial({ color: WOOD_DARK });
  const addBox = (size, position, boxMaterial = material) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), boxMaterial);
    mesh.position.set(...position);
    group.add(mesh);
  };
  addBox([1.1, 0.1, 1.7], [0, 0.05, 0], darkMaterial);
  addBox([0.1, 0.45, 1.7], [-0.6, 0.27, 0]);
  addBox([0.1, 0.45, 1.7], [0.6, 0.27, 0]);
  addBox([1.3, 0.45, 0.1], [0, 0.27, 0.85]);
  addBox([1.3, 0.45, 0.1], [0, 0.27, -0.85]);
  addBox([0.06, 0.06, 1.2], [-0.75, 0.45, 0], darkMaterial);
  addBox([0.06, 0.06, 1.2], [0.75, 0.45, 0], darkMaterial);
  return group;
}

export class BoatManager {
  /**
   * @param {THREE.Scene} scene
   * @param {import('./world.js').World} world
   */
  constructor(scene, world) {
    this.scene = scene;
    this.world = world;
    this.boats = [];
  }

  /** 보트를 놓는다. */
  place(position, yaw) {
    const body = createBody({ width: BOAT_WIDTH_BLOCKS, height: BOAT_HEIGHT_BLOCKS });
    body.position.copy(position);
    const mesh = createBoatMesh();
    this.scene.add(mesh);
    const boat = { body, mesh, yaw, speed: 0, paddleTimer: 0 };
    this.boats.push(boat);
    this.syncMesh(boat);
    return boat;
  }

  remove(boat) {
    this.scene.remove(boat.mesh);
    boat.mesh.traverse((part) => {
      part.geometry?.dispose();
      part.material?.dispose();
    });
    this.boats.splice(this.boats.indexOf(boat), 1);
  }

  /** 보트가 물에 떠 있는지 (바닥 바로 아래·안쪽이 물) */
  isOnWater(boat) {
    const { x, y, z } = boat.body.position;
    return this.world.getLiquid(x, y + 0.1, z) === 'water' || this.world.getLiquid(x, y - 0.05, z) === 'water';
  }

  /**
   * 매 프레임: 뜨기·떨어지기·움직이기. 타고 있는 보트는 입력으로 노를 젓는다.
   * @param {number} dt
   * @param {object|null} riddenBoat - 플레이어가 탄 보트
   * @param {{forward: number, turn: number}} input - forward: 1 앞, -1 뒤 / turn: 1 왼쪽, -1 오른쪽
   * @returns {boolean} 이번 프레임에 노 젓는 소리를 낼지
   */
  update(dt, riddenBoat, input) {
    let shouldPaddleSound = false;
    for (const boat of this.boats) {
      if (!this.world.isChunkLoaded(boat.body.position.x, boat.body.position.z)) {
        continue;
      }
      const isRidden = boat === riddenBoat;
      const onWater = this.isOnWater(boat);
      if (isRidden) {
        boat.yaw += input.turn * CONFIG.BOAT_TURN_SPEED_RAD_PER_SEC * dt;
        const maxSpeed = onWater ? CONFIG.BOAT_SPEED_PER_SEC : CONFIG.BOAT_LAND_SPEED_PER_SEC;
        const targetSpeed = input.forward * maxSpeed * (input.forward < 0 ? 0.4 : 1);
        boat.speed += (targetSpeed - boat.speed) * (1 - Math.exp(-CONFIG.BOAT_ACCEL_PER_SEC * dt));
        boat.paddleTimer -= dt;
        if (input.forward !== 0 && boat.paddleTimer <= 0 && onWater) {
          boat.paddleTimer = 0.7;
          shouldPaddleSound = true;
        }
      } else {
        boat.speed *= Math.exp(-WATER_DRAG_PER_SEC * dt);
      }
      this.moveBoat(boat, dt, onWater);
      this.syncMesh(boat);
    }
    return shouldPaddleSound;
  }

  /** 보트가 바라보는 방향으로 움직이고, 물이면 떠오르고 아니면 떨어진다. */
  moveBoat(boat, dt, onWater) {
    const { body } = boat;
    // 모델은 +z 가 앞이다
    body.velocity.x = Math.sin(boat.yaw) * boat.speed;
    body.velocity.z = Math.cos(boat.yaw) * boat.speed;
    const isSubmerged = this.world.getLiquid(body.position.x, body.position.y + 0.3, body.position.z) === 'water';
    if (isSubmerged) {
      body.velocity.y = FLOAT_RISE_SPEED_PER_SEC;
    } else if (onWater) {
      body.velocity.y = 0;
      // 수면 높이에 맞춘다 (물 칸 윗면보다 살짝 아래)
      const waterTop = Math.floor(body.position.y + 0.1) + 1 - 0.12;
      if (this.world.getLiquid(body.position.x, body.position.y + 0.1, body.position.z) === 'water') {
        body.position.y += (waterTop - body.position.y) * Math.min(1, dt * 6);
      }
    } else {
      body.velocity.y = Math.max(body.velocity.y - CONFIG.GRAVITY_PER_SEC2 * dt, -CONFIG.MAX_FALL_SPEED_PER_SEC);
    }
    moveBody(body, this.world, dt);
    if (body.hasHitWall) {
      boat.speed *= 0.5;
    }
  }

  syncMesh(boat) {
    boat.mesh.position.copy(boat.body.position);
    boat.mesh.rotation.y = boat.yaw;
  }

  /** 탄 사람의 발 위치 */
  getSeatPosition(boat) {
    const seat = boat.body.position.clone();
    seat.y += SEAT_HEIGHT_BLOCKS;
    return seat;
  }

  /**
   * 시선에 맞는 가장 가까운 보트
   * @returns {{boat: object, distance: number} | null}
   */
  findHitByRay(ray, maxDistance) {
    const box = new THREE.Box3();
    const hitPoint = new THREE.Vector3();
    let nearest = null;
    for (const boat of this.boats) {
      const { position } = boat.body;
      const half = BOAT_WIDTH_BLOCKS / 2;
      box.min.set(position.x - half, position.y, position.z - half);
      box.max.set(position.x + half, position.y + BOAT_HEIGHT_BLOCKS, position.z + half);
      if (ray.intersectBox(box, hitPoint)) {
        const distance = ray.origin.distanceTo(hitPoint);
        if (distance <= maxDistance && (!nearest || distance < nearest.distance)) {
          nearest = { boat, distance };
        }
      }
    }
    return nearest;
  }

  toJSON() {
    return this.boats.map((boat) => ({ position: boat.body.position.toArray(), yaw: boat.yaw }));
  }

  loadFromJSON(data) {
    if (!Array.isArray(data)) {
      return;
    }
    for (const saved of data) {
      if (Array.isArray(saved?.position) && saved.position.length === 3 && saved.position.every(Number.isFinite)) {
        this.place(new THREE.Vector3().fromArray(saved.position), Number.isFinite(saved.yaw) ? saved.yaw : 0);
      }
    }
  }
}
