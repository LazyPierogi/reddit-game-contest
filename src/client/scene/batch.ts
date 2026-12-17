// Static board batching, instanced contact shadows, and safe GPU disposal.
// Keeps individual prop Object3Ds intact for placement squish, refusal wobble,
// blocker flagging, raycasting, and celebration bounce waves, while rendering
// the static board in ~10-14 indexed draw calls whenever props are at rest.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export type ContactSpec = {
  rx: number;
  rz: number;
  y: number;
  turn: number;
};

type IndexSlice = {
  indexAttr: THREE.BufferAttribute;
  start: number;
  count: number;
  origIndices: Uint16Array | Uint32Array;
};

type PropBatchEntry = {
  sourceMeshes: THREE.Mesh[];
  slices: IndexSlice[];
  masked: boolean;
};

export type StaticBatch = {
  group: THREE.Group;
  sourceMeshes: THREE.Mesh[];
  entries: Map<THREE.Object3D, PropBatchEntry>;
};

const DYNAMIC_BRANCH_NAMES = new Set(['mount', 'wheel', 'foam', 'bubble', 'water-ring', 'gateDoor', 'gateDrum', 'gateRope', 'landingFlag', 'fenceWicket']);

const _mat4 = new THREE.Matrix4();
const _localMat = new THREE.Matrix4();
const _invRoot = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _qx = new THREE.Quaternion().setFromAxisAngle(
  new THREE.Vector3(1, 0, 0),
  -Math.PI / 2
);
const _upAxis = new THREE.Vector3(0, 1, 0);
const _scale = new THREE.Vector3();

function ensureIndexed(g: THREE.BufferGeometry): void {
  if (g.index) return;
  const count = g.getAttribute('position').count;
  const idx = count > 65535 ? new Uint32Array(count) : new Uint16Array(count);
  for (let i = 0; i < count; i++) idx[i] = i;
  g.setIndex(new THREE.BufferAttribute(idx, 1));
}

/**
 * Merges every static mesh inside `propsRoot` into one indexed Mesh per
 * `(material, castShadow)` bucket, leaving dynamic children (wheels, foam,
 * bubbles, water rings) untouched in `propsRoot`. Tracks per-prop index slices
 * so individual props can be masked out for wiggle/bounce/flag animations
 * without disabling the batch for the rest of the board.
 */
export function buildStaticBatch(propsRoot: THREE.Group): StaticBatch {
  propsRoot.updateMatrixWorld(true);
  _invRoot.copy(propsRoot.matrixWorld).invert();

  type SliceRef = {
    propRoot: THREE.Object3D;
    mesh: THREE.Mesh;
    start: number;
    count: number;
  };
  type Bucket = {
    mat: THREE.Material;
    castShadow: boolean;
    receiveShadow: boolean;
    geos: THREE.BufferGeometry[];
    refs: SliceRef[];
    indexCursor: number;
  };
  const buckets = new Map<string, Bucket>();
  const sourceMeshes: THREE.Mesh[] = [];
  const entries = new Map<THREE.Object3D, PropBatchEntry>();

  const visit = (o: THREE.Object3D, propRoot: THREE.Object3D) => {
    if (DYNAMIC_BRANCH_NAMES.has(o.name)) return;
    if (o instanceof THREE.Mesh) {
      const mat = o.material as THREE.MeshStandardMaterial;
      if (!Array.isArray(mat) && o.geometry instanceof THREE.BufferGeometry) {
        const g = o.geometry.clone();
        ensureIndexed(g);
        for (const k of Object.keys(g.attributes)) {
          if (k !== 'position' && k !== 'normal' && k !== 'uv' && k !== 'color') {
            g.deleteAttribute(k);
          }
        }
        const n = g.getAttribute('position').count;
        if (!g.getAttribute('uv')) {
          g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
        }
        if (mat.vertexColors) {
          if (!g.getAttribute('color')) {
            g.setAttribute(
              'color',
              new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3)
            );
          }
        } else if (g.getAttribute('color')) {
          g.deleteAttribute('color');
        }
        g.clearGroups();
        _localMat.multiplyMatrices(_invRoot, o.matrixWorld);
        g.applyMatrix4(_localMat);

        const key = `${mat.id}|${o.castShadow ? 1 : 0}`;
        let bucket = buckets.get(key);
        if (!bucket) {
          bucket = {
            mat,
            castShadow: o.castShadow,
            receiveShadow: o.receiveShadow,
            geos: [],
            refs: [],
            indexCursor: 0,
          };
          buckets.set(key, bucket);
        }
        const count = g.getIndex()!.count;
        bucket.geos.push(g);
        bucket.refs.push({ propRoot, mesh: o, start: bucket.indexCursor, count });
        bucket.indexCursor += count;
        sourceMeshes.push(o);
      }
      return;
    }
    for (const c of o.children) visit(c, propRoot);
  };

  for (const child of propsRoot.children) visit(child, child);

  const group = new THREE.Group();
  group.name = 'static-batch';
  buckets.forEach(({ mat, castShadow, receiveShadow, geos, refs }) => {
    const merged = mergeGeometries(geos);
    for (const g of geos) g.dispose();
    if (!merged) return;
    merged.computeBoundingSphere();
    const indexAttr = merged.getIndex();
    if (indexAttr) {
      const arr = indexAttr.array as Uint16Array | Uint32Array;
      for (const ref of refs) {
        let entry = entries.get(ref.propRoot);
        if (!entry) {
          entry = { sourceMeshes: [], slices: [], masked: false };
          entries.set(ref.propRoot, entry);
        }
        entry.sourceMeshes.push(ref.mesh);
        entry.slices.push({
          indexAttr,
          start: ref.start,
          count: ref.count,
          origIndices: arr.slice(ref.start, ref.start + ref.count),
        });
      }
    }
    const m = new THREE.Mesh(merged, mat);
    m.castShadow = castShadow;
    m.receiveShadow = receiveShadow;
    group.add(m);
  });

  return { group, sourceMeshes, entries };
}

/** Toggles the whole static batch on/off while respecting per-prop masks. */
export function setStaticBatchVisible(batch: StaticBatch, visible: boolean): void {
  batch.group.visible = visible;
  if (!visible) {
    for (const m of batch.sourceMeshes) m.visible = true;
    return;
  }
  batch.entries.forEach((entry) => {
    for (const m of entry.sourceMeshes) m.visible = entry.masked;
  });
}

/**
 * Masks or unmasks a single prop inside the merged static batch by collapsing
 * its index slice to degenerate triangles (zero GPU buffer reallocations) and
 * toggling visibility on only that prop's source meshes.
 */
export function setStaticBatchPropMasked(
  batch: StaticBatch,
  propRoot: THREE.Object3D,
  masked: boolean
): void {
  const entry = batch.entries.get(propRoot);
  if (!entry || entry.masked === masked) return;
  entry.masked = masked;
  for (const s of entry.slices) {
    const arr = s.indexAttr.array as Uint16Array | Uint32Array;
    if (masked) arr.fill(0, s.start, s.start + s.count);
    else arr.set(s.origIndices, s.start);
    s.indexAttr.addUpdateRange(s.start, s.count);
    s.indexAttr.needsUpdate = true;
  }
  if (batch.group.visible) {
    for (const m of entry.sourceMeshes) m.visible = masked;
  }
}

/** Disposes a StaticBatch's merged GPU buffers and restores source mesh visibility. */
export function disposeStaticBatch(batch: StaticBatch | null): void {
  if (!batch) return;
  for (const m of batch.sourceMeshes) m.visible = true;
  for (const c of batch.group.children) {
    if (c instanceof THREE.Mesh) c.geometry.dispose();
  }
}

/** Disposes non-shared geometries owned by a removed prop subtree. */
export function disposePropTree(root: THREE.Object3D): void {
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const g = o.geometry as THREE.BufferGeometry | undefined;
    if (g && !g.userData.shared) g.dispose();
    const orig = o.userData.origGeo as THREE.BufferGeometry | undefined;
    if (orig && orig !== g && !orig.userData.shared) orig.dispose();
  });
}

/** Populates the single instanced contact-shadow mesh from all props on the board. */
export function syncContactShadows(
  mesh: THREE.InstancedMesh,
  props: ReadonlyMap<number, { obj: THREE.Object3D }>
): void {
  let count = 0;
  props.forEach(({ obj }) => {
    const c = obj.userData.contact as ContactSpec | undefined;
    if (!c) return;
    _pos.set(obj.position.x, obj.position.y + c.y, obj.position.z);
    // Match original prop rotation.y = turn * PI/2 followed by contact.rotation.x = -PI/2.
    _quat.setFromAxisAngle(_upAxis, (c.turn * Math.PI) / 2).multiply(_qx);
    _scale.set(c.rx * 2, c.rz * 2, 1);
    _mat4.compose(_pos, _quat, _scale);
    mesh.setMatrixAt(count++, _mat4);
  });
  mesh.count = count;
  mesh.visible = count > 0;
  if (count > 0) {
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }
}
