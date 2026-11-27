import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { distanceFromEntry, standardLayout, type FloorModel } from './layoutModel';
import { CELL_SIZE, FLOOR_HEIGHT, buildLayoutGroup, disposeGroup, placeDecoration } from './layoutScene';

const floor = (floorId: number, level: number, slots: number): FloorModel => ({
  floorId,
  floorName: `F${floorId}`,
  level,
  model: {
    columns: 4,
    rows: 2,
    cells: Array.from({ length: slots }, (_, x) => ({
      x, y: 0, type: 'slot', code: `A-${x}`, state: x === 0 ? 'Occupied' : 'Available', widthCells: 1, heightCells: 1,
    })),
  },
});

const count = (group: THREE.Object3D, name: string) => (group.getObjectByName(name) as THREE.InstancedMesh | undefined)?.count ?? 0;

describe('buildLayoutGroup', () => {
  afterEach(() => vi.restoreAllMocks());
  // jsdom không có canvas 2D: sàn dùng màu trơn, phần khối vẫn dựng đủ.
  const withoutCanvas = () => vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);

  it('stacks floors by level and hides the floors above the selected one', () => {
    withoutCanvas();

    const { group } = buildLayoutGroup([floor(1, -1, 3), floor(2, 0, 2), floor(3, 1, 4)], 2, true);

    expect(group.children.map((c) => c.name)).toEqual(['floor-1', 'floor-2']);
    expect(group.children.map((c) => count(c, 'slots'))).toEqual([3, 2]);
    const pads = group.children[1].getObjectByName('slots') as THREE.InstancedMesh;
    const matrix = new THREE.Matrix4();
    pads.getMatrixAt(0, matrix);
    expect(new THREE.Vector3().setFromMatrixPosition(matrix).y).toBeCloseTo(FLOOR_HEIGHT + 0.04);
    expect(pads.userData.cells.map((c: { code: string }) => c.code)).toEqual(['A-0', 'A-1']);
    disposeGroup(group);
  });

  it('parks a car only on occupied slots, and none while designing', () => {
    withoutCanvas();

    const live = buildLayoutGroup([floor(1, 0, 3)], 1, true).group;
    const design = buildLayoutGroup([floor(1, 0, 3)], 1, false).group;

    expect([count(live, 'car-body'), count(live, 'car-wheels')]).toEqual([1, 4]);
    expect(count(design, 'car-body')).toBe(0);
    disposeGroup(live);
    disposeGroup(design);
  });

  it('builds walls, pillars and both gates of a standard layout', () => {
    withoutCanvas();

    const { group } = buildLayoutGroup([{ floorId: 1, floorName: 'G', level: 0, model: standardLayout(14, 8, 'A-')! }], 1, true);

    for (const name of ['walls', 'pillars', 'gate-arms', 'entry-lights', 'exit-lights']) expect(count(group, name), name).toBeGreaterThan(0);
    disposeGroup(group);
  });
});

describe('ramps and decorations', () => {
  afterEach(() => vi.restoreAllMocks());
  const ramp = (floorId: number, level: number, rampTo?: 'up' | 'down'): FloorModel => ({
    floorId,
    floorName: `F${floorId}`,
    level,
    model: {
      columns: 4,
      rows: 3,
      cells: rampTo ? [{ x: 1, y: 1, type: 'ramp', direction: 'e', rampTo, widthCells: 2, heightCells: 1 }] : [],
    },
  });
  /** Toạ độ hai đầu mặt dốc (trục dài của khối là +Z, đã quay về phía thấp). */
  const ends = (floorGroup: THREE.Object3D) => {
    const mesh = floorGroup.getObjectByName('ramps') as THREE.InstancedMesh;
    const matrix = new THREE.Matrix4();
    mesh.getMatrixAt(0, matrix);
    const [low, high] = [0.5, -0.5].map((z) => new THREE.Vector3(0, 0, z).applyMatrix4(matrix));
    return { low, high };
  };

  it.each([
    ['up', 0, FLOOR_HEIGHT],
    ['down', -FLOOR_HEIGHT, 0],
  ] as const)('slopes a ramp going %s between this floor and the next, climbing towards its direction', (rampTo, bottom, top) => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);

    const { group } = buildLayoutGroup([ramp(1, 0, rampTo)], 1, false);
    const { low, high } = ends(group.children[0]);

    expect([low.y, high.y].map((v) => Number(v.toFixed(3)))).toEqual([bottom, top]);
    expect(high.x - low.x).toBeCloseTo(2 * CELL_SIZE);
    disposeGroup(group);
  });

  it('opens the upper slab above a ramp coming from the floor below', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);

    const { group } = buildLayoutGroup([ramp(1, 0, 'up'), ramp(2, 1)], 2, false);
    const slab = (i: number) => (group.children[i].getObjectByName('slab') as THREE.InstancedMesh).geometry.type;

    expect([slab(0), slab(1)]).toEqual(['BoxGeometry', 'ExtrudeGeometry']);
    disposeGroup(group);
  });

  it('fits a model into one cell, sits it on the floor and turns it clockwise', () => {
    const model = new THREE.Mesh(new THREE.BoxGeometry(10, 4, 5));
    model.position.set(100, 50, -30);
    const floorGroup = new THREE.Group();
    floorGroup.userData = { offsetX: 20, elevation: FLOOR_HEIGHT };

    const placed = placeDecoration(model, floorGroup, { x: 1, y: 2, rotationDeg: 90, scale: 2 });
    placed.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(placed);
    const size = bounds.getSize(new THREE.Vector3());

    // Xoay 90° nên cạnh dài (10) nằm dọc trục Z.
    expect(size.z).toBeCloseTo(CELL_SIZE * 0.9 * 2);
    expect(size.x).toBeCloseTo(size.z / 2);
    expect(bounds.min.y).toBeCloseTo(FLOOR_HEIGHT + 0.01);
    expect(bounds.getCenter(new THREE.Vector3()).x).toBeCloseTo(20 + 1.5 * CELL_SIZE);
    expect(bounds.getCenter(new THREE.Vector3()).z).toBeCloseTo(2.5 * CELL_SIZE);
    expect(placed.rotation.y).toBeCloseTo(-Math.PI / 2);
  });
});

describe('distanceFromEntry', () => {
  it('counts road steps away from the entry', () => {
    const distance = distanceFromEntry(standardLayout(8, 5, 'A-')!);

    expect(distance.get('0,1')).toBe(0);
    expect(distance.get('3,1')).toBe(3);
    expect(distance.get('0,0')).toBeUndefined();
  });
});
