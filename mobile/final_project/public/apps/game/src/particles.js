/**
 * particles.js
 * 역할: 블록을 부수거나 좀비가 쓰러질 때 튀는 작은 파편.
 * 사용처: main.js
 * 의존: three, config.js
 *
 * PERF: 파편 수백 개를 각각 물체로 만들지 않고 InstancedMesh 하나로 한 번에 그린다.
 */
import * as THREE from 'three';
import { CONFIG } from './config.js';

const PARTICLE_SIZE_BLOCKS = 0.14;
const BURST_SPEED_PER_SEC = 4;   // 터질 때 퍼지는 속도
const BOUNCE_FACTOR = 0.3;       // 바닥에 닿았을 때 튀어 오르는 비율
const SHRINK_START_SEC = 0.3;    // 수명이 이만큼 남으면 작아지며 사라진다

// 매 프레임 새 객체를 만들지 않기 위한 재사용 도구
const transformHelper = new THREE.Object3D();
const colorHelper = new THREE.Color();

export class ParticleSystem {
  /**
   * @param {THREE.Scene} scene
   * @param {import('./world.js').World} world - 파편이 땅에 떨어지는지 확인용
   */
  constructor(scene, world) {
    this.world = world;
    this.particles = [];
    const geometry = new THREE.BoxGeometry(PARTICLE_SIZE_BLOCKS, PARTICLE_SIZE_BLOCKS, PARTICLE_SIZE_BLOCKS);
    const material = new THREE.MeshLambertMaterial();
    this.mesh = new THREE.InstancedMesh(geometry, material, CONFIG.MAX_PARTICLES);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    // 색 버퍼를 처음부터 만들어 둔다 (나중에 생기면 재질을 다시 컴파일해야 한다)
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(CONFIG.MAX_PARTICLES * 3), 3);
    this.mesh.count = 0;
    // 파편은 여기저기 흩어지므로 화면 밖 판정을 끈다
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
  }

  /**
   * 한 지점에서 파편을 터뜨린다.
   * @param {THREE.Vector3} center - 터지는 위치
   * @param {number} hexColor - 기본 색 (조각마다 밝기를 조금씩 다르게 한다)
   * @param {number} count - 조각 수
   */
  burst(center, hexColor, count = CONFIG.PARTICLES_PER_BREAK) {
    for (let i = 0; i < count && this.particles.length < CONFIG.MAX_PARTICLES; i++) {
      const brightness = 0.75 + Math.random() * 0.4;
      this.particles.push({
        position: new THREE.Vector3(
          center.x + (Math.random() - 0.5) * 0.6,
          center.y + (Math.random() - 0.5) * 0.6,
          center.z + (Math.random() - 0.5) * 0.6,
        ),
        velocity: new THREE.Vector3(
          (Math.random() - 0.5) * BURST_SPEED_PER_SEC,
          Math.random() * BURST_SPEED_PER_SEC,
          (Math.random() - 0.5) * BURST_SPEED_PER_SEC,
        ),
        rotation: Math.random() * Math.PI,
        lifeLeft: CONFIG.PARTICLE_LIFETIME_SEC * (0.7 + Math.random() * 0.3),
        color: colorHelper.setHex(hexColor).multiplyScalar(brightness).clone(),
      });
    }
  }

  /** 매 프레임: 중력으로 떨어뜨리고, 수명이 다한 파편은 지운다. */
  update(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const particle = this.particles[i];
      particle.lifeLeft -= dt;
      if (particle.lifeLeft <= 0) {
        // 순서는 상관없으므로 마지막 것과 바꿔 빠르게 지운다
        this.particles[i] = this.particles[this.particles.length - 1];
        this.particles.pop();
        continue;
      }
      particle.velocity.y -= CONFIG.GRAVITY_PER_SEC2 * dt;
      const previousY = particle.position.y;
      particle.position.addScaledVector(particle.velocity, dt);
      const { x, y, z } = particle.position;
      if (this.world.isSolid(Math.floor(x), Math.floor(y), Math.floor(z))) {
        // 땅에 닿으면 원래 높이로 되돌리고 살짝 튀게
        particle.position.y = previousY;
        particle.velocity.y *= -BOUNCE_FACTOR;
        particle.velocity.x *= 0.6;
        particle.velocity.z *= 0.6;
      }
      particle.rotation += dt * 5;
    }

    this.particles.forEach((particle, index) => {
      const scale = Math.min(1, particle.lifeLeft / SHRINK_START_SEC);
      transformHelper.position.copy(particle.position);
      transformHelper.rotation.set(particle.rotation, particle.rotation * 0.7, 0);
      transformHelper.scale.setScalar(scale);
      transformHelper.updateMatrix();
      this.mesh.setMatrixAt(index, transformHelper.matrix);
      this.mesh.setColorAt(index, particle.color);
    });
    this.mesh.count = this.particles.length;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.instanceColor.needsUpdate = true;
  }
}
