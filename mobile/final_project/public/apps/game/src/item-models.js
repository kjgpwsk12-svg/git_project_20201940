/**
 * item-models.js
 * 역할: 아이템을 3D로 보여줄 모형을 만든다.
 *   - 블록 아이템: 면마다 알맞은 텍스처를 붙인 작은 정육면체
 *   - 그 외(도구·음식·재료): 16×16 아이콘의 픽셀 하나하나를 얇은 상자로 세워 두께가 있는 입체 모형
 * 사용처: item-drops.js(바닥 아이템), held-item.js(1인칭 손), player-model.js(3인칭·가방 미리보기)
 * 의존: three, config.js, items.js, textures.js, icons.js
 */
import * as THREE from 'three';
import { BLOCK_INFO } from './config.js';
import { getItem } from './items.js';
import { getTileUvRange } from './textures.js';
import { getItemIcon } from './icons.js';

// BoxGeometry 면 순서: +x, -x, +y(위), -y(아래), +z, -z
const BOX_FACE_TILE_KEYS = ['side', 'side', 'top', 'bottom', 'front', 'front'];
const VERTICES_PER_FACE = 4;
const ICON_PIXELS = 16;
const ICON_SAMPLE_STEP = 2;          // 아이콘 캔버스는 32px(2배)이므로 2칸마다 1픽셀
const PIXEL_SIZE = 1 / ICON_PIXELS;  // 모형 전체 크기를 1 로 맞춘다
const OPAQUE_ALPHA = 128;
const OUTLINE_RGB = [0x1c, 0x18, 0x14];   // icons.js 의 OUTLINE_COLOR

const cubeGeometryCache = new Map();
const voxelGeometryCache = new Map();
// 입체 아이템은 색을 꼭짓점에 칠하므로 재질 하나를 모두 같이 쓴다
export const voxelItemMaterial = new THREE.MeshLambertMaterial({ vertexColors: true });

/** 이 아이템을 정육면체로 보여주는지 (블록 아이템) */
export function isCubeItem(itemId) {
  // 그림 아이콘이 따로 있는 아이템(문·사다리·레드스톤 가루 등)은 납작한 입체로
  if (getItem(itemId).iconTile || getItem(itemId).icon) {
    return false;
  }
  const blockId = getItem(itemId).blockId;
  // 꽃 같은 식물 블록은 정육면체가 아니라 그림(두께 있는 입체)으로 보여준다
  return blockId !== undefined && !BLOCK_INFO[blockId].isCross;
}

/** 블록 아이템용: 면마다 아틀라스의 알맞은 칸을 가리키도록 UV 를 바꾼 정육면체 (크기 1) */
export function getBlockItemGeometry(itemId) {
  if (!cubeGeometryCache.has(itemId)) {
    const geometry = new THREE.BoxGeometry(1, 1, 1);
    const uv = geometry.attributes.uv;
    const tiles = BLOCK_INFO[getItem(itemId).blockId].tiles;
    BOX_FACE_TILE_KEYS.forEach((tileKey, faceIndex) => {
      const { uStart, uEnd } = getTileUvRange(tiles[tileKey] ?? tiles.side);
      for (let corner = 0; corner < VERTICES_PER_FACE; corner++) {
        const index = faceIndex * VERTICES_PER_FACE + corner;
        uv.setX(index, uStart + uv.getX(index) * (uEnd - uStart));
      }
    });
    cubeGeometryCache.set(itemId, geometry);
  }
  return cubeGeometryCache.get(itemId);
}

/**
 * 아이콘을 두께 있는 입체로 만든다. (크기 1×1, 두께 1/16, 가운데가 원점)
 * 각 픽셀마다 앞·뒤 면은 항상, 옆면은 이웃 픽셀이 비어 있을 때만 만들어 면 수를 줄인다.
 */
export function getItemVoxelGeometry(itemId) {
  if (voxelGeometryCache.has(itemId)) {
    return voxelGeometryCache.get(itemId);
  }
  const iconCanvas = getItemIcon(itemId);
  const pixels = iconCanvas.getContext('2d').getImageData(0, 0, iconCanvas.width, iconCanvas.height).data;
  const getPixel = (x, y) => {
    if (x < 0 || y < 0 || x >= ICON_PIXELS || y >= ICON_PIXELS) {
      return null;
    }
    const index = ((y * ICON_SAMPLE_STEP) * iconCanvas.width + x * ICON_SAMPLE_STEP) * 4;
    const rgb = [pixels[index], pixels[index + 1], pixels[index + 2]];
    // 아이콘의 검은 외곽선은 입체에서는 빼야 깔끔하다 (안 빼면 체크무늬처럼 보인다)
    const isOutline = rgb[0] === OUTLINE_RGB[0] && rgb[1] === OUTLINE_RGB[1] && rgb[2] === OUTLINE_RGB[2];
    return pixels[index + 3] >= OPAQUE_ALPHA && !isOutline ? rgb : null;
  };

  const positions = [];
  const normals = [];
  const colors = [];
  const color = new THREE.Color();
  const halfDepth = PIXEL_SIZE / 2;
  // 면: 방향, 이웃 확인 오프셋, 네 꼭짓점(픽셀 칸 기준 0/1, z 는 -1/+1)
  const faces = [
    { normal: [0, 0, 1], neighbor: null, corners: [[0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]], shade: 1 },
    { normal: [0, 0, -1], neighbor: null, corners: [[1, 0, -1], [0, 0, -1], [1, 1, -1], [0, 1, -1]], shade: 0.8 },
    { normal: [-1, 0, 0], neighbor: [-1, 0], corners: [[0, 0, -1], [0, 0, 1], [0, 1, -1], [0, 1, 1]], shade: 0.7 },
    { normal: [1, 0, 0], neighbor: [1, 0], corners: [[1, 0, 1], [1, 0, -1], [1, 1, 1], [1, 1, -1]], shade: 0.7 },
    { normal: [0, 1, 0], neighbor: [0, -1], corners: [[0, 1, 1], [1, 1, 1], [0, 1, -1], [1, 1, -1]], shade: 0.9 },
    { normal: [0, -1, 0], neighbor: [0, 1], corners: [[0, 0, -1], [1, 0, -1], [0, 0, 1], [1, 0, 1]], shade: 0.6 },
  ];
  for (let pixelY = 0; pixelY < ICON_PIXELS; pixelY++) {
    for (let pixelX = 0; pixelX < ICON_PIXELS; pixelX++) {
      const rgb = getPixel(pixelX, pixelY);
      if (!rgb) {
        continue;
      }
      color.setRGB(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255, THREE.SRGBColorSpace);
      // 그림의 위쪽(y 작음)이 3D 에서 위(+y)가 되도록 뒤집는다
      const originX = (pixelX - ICON_PIXELS / 2) * PIXEL_SIZE;
      const originY = (ICON_PIXELS / 2 - pixelY - 1) * PIXEL_SIZE;
      for (const face of faces) {
        if (face.neighbor && getPixel(pixelX + face.neighbor[0], pixelY + face.neighbor[1])) {
          continue;
        }
        const quad = face.corners.map(([cornerX, cornerY, cornerZ]) => [
          originX + cornerX * PIXEL_SIZE,
          originY + cornerY * PIXEL_SIZE,
          cornerZ * halfDepth,
        ]);
        // 사각형 = 삼각형 2개 (0,1,2) (2,1,3)
        for (const cornerIndex of [0, 1, 2, 2, 1, 3]) {
          positions.push(...quad[cornerIndex]);
          normals.push(...face.normal);
          colors.push(color.r * face.shade, color.g * face.shade, color.b * face.shade);
        }
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeBoundingSphere();
  voxelGeometryCache.set(itemId, geometry);
  return geometry;
}

/**
 * 아이템 3D 모형 하나를 만든다. (모양·재질은 공유하므로 지울 때 dispose 하지 않는다)
 * @param {string} itemId
 * @param {THREE.Material} blockMaterial - 블록 아이템에 쓸 재질 (아틀라스 텍스처)
 * @param {THREE.Material} [voxelMaterial] - 입체 아이템에 쓸 재질 (기본: 공유 재질)
 */
export function createItemMesh(itemId, blockMaterial, voxelMaterial = voxelItemMaterial) {
  if (isCubeItem(itemId)) {
    return new THREE.Mesh(getBlockItemGeometry(itemId), blockMaterial);
  }
  return new THREE.Mesh(getItemVoxelGeometry(itemId), voxelMaterial);
}

/** 텍스처가 바뀌면(사용자 PNG) 입체 아이템 모양을 다시 만들도록 비운다. */
export function clearItemModelCache() {
  for (const geometry of voxelGeometryCache.values()) {
    geometry.dispose();
  }
  voxelGeometryCache.clear();
}
