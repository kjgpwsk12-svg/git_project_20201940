/**
 * noise.js
 * 역할: 지형 높이를 만드는 2D 심플렉스 노이즈와, 시드로 항상 같은 결과를 내는 난수 함수.
 * 사용처: world.js(지형·나무), textures.js(텍스처 얼룩)
 * 의존: 없음 (외부 라이브러리 없이 직접 구현)
 */

/**
 * 시드가 같으면 항상 같은 순서의 난수를 내는 함수를 만든다. (mulberry32 알고리즘)
 * Math.random()은 매번 달라서 같은 지형을 다시 만들 수 없기 때문에 쓴다.
 *
 * @param {number} seed - 시작 숫자
 * @returns {() => number} 호출할 때마다 0 이상 1 미만의 수를 돌려주는 함수
 */
export function createRandom(seed) {
  let state = seed >>> 0;
  return function nextRandom() {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = state;
    mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * 정수 좌표 (x, z)마다 항상 같은 0~1 값을 돌려준다. 나무 위치처럼 "칸마다 고정된 운"에 쓴다.
 *
 * @param {number} x
 * @param {number} z
 * @param {number} seed
 * @returns {number} 0 이상 1 미만
 */
export function hashPosition(x, z, seed) {
  let hash = Math.imul(x, 374761393) + Math.imul(z, 668265263) + Math.imul(seed, 1442695041);
  hash = Math.imul(hash ^ (hash >>> 13), 1274126177);
  hash ^= hash >>> 16;
  return (hash >>> 0) / 4294967296;
}

// 심플렉스 노이즈에서 쓰는 8방향 기울기와 좌표 변환 상수
const GRADIENTS = [[1, 1], [-1, 1], [1, -1], [-1, -1], [1, 0], [-1, 0], [0, 1], [0, -1]];
const SKEW_FACTOR = 0.5 * (Math.sqrt(3) - 1);
const UNSKEW_FACTOR = (3 - Math.sqrt(3)) / 6;
// 결과를 대략 -1 ~ 1 범위로 맞추는 배율
const OUTPUT_SCALE = 70;

/**
 * 2D 심플렉스 노이즈 함수를 만든다.
 * 노이즈: 가까운 좌표끼리는 비슷하고 멀수록 달라지는 "부드러운 무작위" 값. 산과 계곡 모양에 쓴다.
 *
 * @param {number} seed - 지형 시드
 * @returns {(x: number, y: number) => number} 약 -1 ~ 1 사이 값을 돌려주는 함수
 */
export function createNoise2D(seed) {
  const random = createRandom(seed);
  // 0~255를 시드로 섞은 순열표. 두 번 이어 붙여 인덱스 범위를 넘지 않게 한다
  const shuffled = Array.from({ length: 256 }, (_, index) => index);
  for (let i = 255; i > 0; i--) {
    const swapIndex = Math.floor(random() * (i + 1));
    [shuffled[i], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[i]];
  }
  const permutation = new Uint8Array(512);
  for (let i = 0; i < 512; i++) {
    permutation[i] = shuffled[i & 255];
  }

  // 삼각형 꼭짓점 하나가 주는 영향(가까울수록 크다)
  function getCornerValue(offsetX, offsetY, hashValue) {
    let falloff = 0.5 - offsetX * offsetX - offsetY * offsetY;
    if (falloff < 0) {
      return 0;
    }
    falloff *= falloff;
    const gradient = GRADIENTS[hashValue & 7];
    return falloff * falloff * (gradient[0] * offsetX + gradient[1] * offsetY);
  }

  return function noise2D(x, y) {
    // 정사각형 격자를 기울여 삼각형 격자 칸을 찾는다
    const skew = (x + y) * SKEW_FACTOR;
    const cellX = Math.floor(x + skew);
    const cellY = Math.floor(y + skew);
    const unskew = (cellX + cellY) * UNSKEW_FACTOR;
    const offsetX0 = x - (cellX - unskew);
    const offsetY0 = y - (cellY - unskew);

    // 칸 안의 두 삼각형 중 어느 쪽인지
    const stepX = offsetX0 > offsetY0 ? 1 : 0;
    const stepY = offsetX0 > offsetY0 ? 0 : 1;
    const offsetX1 = offsetX0 - stepX + UNSKEW_FACTOR;
    const offsetY1 = offsetY0 - stepY + UNSKEW_FACTOR;
    const offsetX2 = offsetX0 - 1 + 2 * UNSKEW_FACTOR;
    const offsetY2 = offsetY0 - 1 + 2 * UNSKEW_FACTOR;

    const wrappedX = cellX & 255;
    const wrappedY = cellY & 255;
    const total =
      getCornerValue(offsetX0, offsetY0, permutation[wrappedX + permutation[wrappedY]]) +
      getCornerValue(offsetX1, offsetY1, permutation[wrappedX + stepX + permutation[wrappedY + stepY]]) +
      getCornerValue(offsetX2, offsetY2, permutation[wrappedX + 1 + permutation[wrappedY + 1]]);
    return OUTPUT_SCALE * total;
  };
}
