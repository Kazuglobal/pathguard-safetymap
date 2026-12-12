// Offline art direction and scene geometry. World units are metres.
import * as T from "three"
import { RoundedBoxGeometry } from "./RoundedBoxGeometry.js"
import { mergeGeometries } from "./BufferGeometryUtils.js"

const canvas = document.createElement("canvas")
const renderer = new T.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true })
renderer.setSize(1024, 640)
renderer.shadowMap.enabled = true
renderer.shadowMap.type = T.PCFSoftShadowMap
const camera = new T.PerspectiveCamera(57, 1.6, 0.06, 100)
const material = new T.MeshLambertMaterial({ vertexColors: true })
let scene, root, seed, bike, child, vehicle, stage
const rand = () => (seed = (1664525 * seed + 1013904223) >>> 0) / 4294967296
const group = (x = 0, y = 0, z = 0, parent = root) => {
  const obj = new T.Group()
  obj.position.set(x, y, z)
  parent.add(obj)
  return obj
}
const geometries = new Map()
function geo(key, fn) {
  if (!geometries.has(key)) geometries.set(key, fn())
  return geometries.get(key)
}
function piece(shape, col, x, y, z, parent = root) {
  const mesh = new T.Mesh(shape, material)
  mesh.userData.col = col
  mesh.position.set(x, y, z)
  parent.add(mesh)
  return mesh
}
function box(x, y, z, w, h, d, c, r = 0, p = root) {
  const m = r
    ? geo([w, h, d, r].join(), () => new RoundedBoxGeometry(w, h, d, 1, r))
    : geo("cube", () => new T.BoxGeometry())
  const obj = piece(m, c, x, y, z, p)
  if (!r) obj.scale.set(w, h, d)
  return obj
}
function orb(x, y, z, w, h, d, c, p = root) {
  const o = piece(
    geo("ball", () => new T.SphereGeometry(1, 12, 9)),
    c,
    x,
    y,
    z,
    p,
  )
  o.scale.set(w, h, d)
  return o
}
function rod(a, b, r, c, p = root) {
  const f = new T.Vector3(...a),
    t = new T.Vector3(...b),
    v = t.clone().sub(f)
  const o = piece(
    geo("tube", () => new T.CylinderGeometry(1, 1, 1, 10)),
    c,
    ...f.lerp(t, 0.5).toArray(),
    p,
  )
  o.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), v.clone().normalize())
  o.scale.set(r, v.length(), r)
  return o
}
// Bake static geometry once so all frames share a single draw call per rigid group.
function bake(parent) {
  parent.updateWorldMatrix(true, true)
  const inv = parent.matrixWorld.clone().invert(),
    parts = []
  parent.traverse((o) => {
    if (!o.isMesh) return
    const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()
    g.applyMatrix4(new T.Matrix4().multiplyMatrices(inv, o.matrixWorld))
    g.deleteAttribute("uv")
    const c = new T.Color(o.userData.col)
    const rgb = new Float32Array(3 * g.attributes.position.count)
    for (let i = 0; i < rgb.length; i += 3) {
      rgb[i] = c.r
      rgb[i + 1] = c.g
      rgb[i + 2] = c.b
    }
    g.setAttribute("color", new T.BufferAttribute(rgb, 3))
    parts.push(g)
  })
  const merged = mergeGeometries(parts)
  const mesh = new T.Mesh(merged, material)
  mesh.castShadow = true
  mesh.receiveShadow = true
  parent.clear()
  parent.add(mesh)
  parts.forEach((g) => g.dispose())
}
const teal = 0x295061,
  ink = 0x243543,
  milk = 0xfff9e8,
  moss = 0x448552,
  rose = 0xf27761,
  sun = 0xffbc24
function bush(x, y, z, s, c) {
  const colors = [0x609e45, 0x8ebf51, 0x3c9763, 0x78ab39, 0x34865b]
  for (let i = 0; i < 6; i++) {
    const a = i * 2.4
    orb(
      x + Math.sin(a) * s * 0.53,
      y + rand() * 0.5 * s,
      z + Math.cos(a) * s * 0.51,
      s * 0.64,
      s * (0.48 + rand() * 0.35),
      s * 0.6,
      c ?? colors[(rand() * 5) | 0],
    )
  }
}
function tree(x, z, s = 1, pink = false) {
  rod([x, 0, z], [x, 2.8 * s, z], 0.14 * s, 0x86563a)
  for (let i = 0; i < 4; i++) {
    const a = i * 2
    const end = [x + Math.cos(a) * s, (2.5 + i * 0.32) * s, z + Math.sin(a) * s]
    rod([x, 1.35 * s, z], end, 0.07 * s, 0x936341)
    bush(...end, 0.97 * s, pink ? [0xf38fa7, 0xf6b9bb, 0xffc8cb, 0xfaa4ad][i] : undefined)
  }
}
function flowers(x, z, base = 0) {
  const c = [0xff779c, sun, milk, 0xff8676][(rand() * 4) | 0]
  box(x, base + 0.15, z, 0.4, 0.3, 0.4, 0xcd6945, 0.055)
  box(x, base + 0.3, z, 0.45, 0.08, 0.45, 0xe68765, 0.035)
  orb(x, base + 0.38, z, 0.26, 0.15, 0.25, moss)
  for (let j = 0; j < 9; j++)
    orb(x + rand() * 0.4 - 0.2, base + 0.45 + rand() * 0.14, z + rand() * 0.4 - 0.2, 0.067, 0.068, 0.07, c)
}
function house(x, z, angle, paint, roof) {
  const p = group(x, 0, z)
  p.rotation.y = angle
  box(0, 2.8, 0, 6, 5.6, 5.1, paint, 0.04, p)
  box(0, 0.24, 0, 6.05, 0.48, 5.12, 0xbac0bd, 0, p)
  for (const f of [0, 1]) {
    const y = 1.55 + f * 2.7
    for (const a of [-1.76, 1.57]) {
      box(a, y, 2.57, 1.78, 1.45, 0.09, milk, 0.04, p)
      for (const b of [-0.395, 0.395]) {
        box(a + b, y, 2.625, 0.73, 1.25, 0.05, 0x56788b, 0, p)
        box(a + b, y + 0.17, 2.66, 0.7, 0.87, 0.012, 0x82a8b6, 0, p)
        box(a + b - 0.24, y + 0.12, 2.675, 0.13, 1.13, 0.01, 0xd8e6d7, 0, p)
      }
      box(a, y - 0.76, 2.66, 1.92, 0.12, 0.32, 0xdbd8c8, 0.023, p)
    }
    box(0, y + 1.03, 2.74, 6.23, 0.13, 0.7, roof, 0.025, p)
  }
  box(0, 1.07, 2.62, 1.19, 2.13, 0.18, 0x85523d, 0.02, p)
  for (let j = -2; j < 3; j++) box(j * 0.2, 1.13, 2.72, 0.1, 1.82, 0.04, 0xac7756, 0, p)
  box(0.43, 1, 2.77, 0.065, 0.39, 0.07, sun, 0.03, p)
  for (const s of [-1, 1]) {
    box(0, 5.98, 1.45 * s, 6.75, 0.24, 3.3, roof, 0.05, p).rotation.x = s * 0.36
    for (let j = -11; j <= 11; j++) rod([j * 0.285, 6.65, 0], [j * 0.285, 5.53, s * 3], 0.066, roof, p)
  }
  box(0, 6.65, 0, 6.85, 0.3, 0.31, roof, 0.1, p)
  for (const s of [-1, 1])
    for (let j = 0; j < 8; j++) box(s * 3, 5.58 + j * 0.12, 0, 0.04, 0.14, 5 - j * 0.61, paint, 0, p)
}
function town() {
  const paints = [0xffdc90, 0xf7ebd7, 0xbadfc9, 0xf8b58d, 0x93c5d8]
  for (let i = -3; i <= 3; i++) {
    if (!(stage === 5 && i === 0)) {
      const x = i * 7.9 + 1
      house(x, -7.8, 0, paints[(i + stage + 4) % 5], i % 2 ? 0xba5c40 : teal)
      tree(x - 3.18, -4.66, 0.7 + rand() * 0.42, (i + stage) % 3 === 0)
      for (const s of [-1, 1]) {
        box(x + s * 2.22, 0.38, -3.95, 3.22, 0.77, 0.23, 0xe4d0ac, 0.05)
        box(x + s * 2.22, 0.79, -3.95, 3.29, 0.1, 0.31, milk)
        bush(x + s * 2, 0.88, -4.38, 0.58)
      }
      flowers(x - 0.91, -3.48)
      flowers(x - 1.5, -3.48)
    }
  }
  for (const x of [-14, -5, 4.4, 15]) {
    rod([x, 0, -3.27], [x, 8.8, -3.27], 0.14, 0x6a7172)
    for (let i = 0; i < 6; i++)
      rod([x, 0.3 + i * 0.17, -3.27], [x, 0.47 + i * 0.17, -3.27], 0.15, i % 2 ? ink : sun)
    box(x, 7.62, -3.27, 0.13, 0.11, 1.73, ink)
    for (const y of [7.67, 8.3])
      for (let j = -1; j < 2; j++)
        rod([x, y, -3.27 + j * 0.62], [x + 10, y - 0.25, -3.27 + j * 0.62], 0.019, ink)
  }
  for (let i = -5; i <= 5; i++) tree(i * 4, -12, 1.6 + rand() * 0.7, i % 4 === 0)
}
function van(x, z, c, a = 0, p = root) {
  const o = group(x, 0, z, p)
  o.rotation.y = a
  box(0, 0.66, 0, 3.52, 0.91, 1.68, c, 0.2, o)
  box(-0.09, 1.28, 0, 2.92, 1.01, 1.63, c, 0.19, o)
  box(-0.05, 1.39, 0, 2.85, 0.59, 1.65, ink, 0.115, o)
  box(-0.05, 1.39, 0, 2.97, 0.53, 1.55, 0x365a6c, 0.075, o)
  for (const s of [-1, 1]) {
    box(-0.1, 1.82, 0, 2.71, 0.12, 1.5, milk, 0.05, o)
    box(s * 1.72, 0.35, 0, 0.14, 0.21, 1.56, ink, 0.06, o)
    for (const b of [-1, 1]) {
      box(s * 1.74, 0.76, b * 0.51, 0.12, 0.24, 0.36, s === 1 ? 0xffefae : 0xc14031, 0.065, o)
      box(s * 0.71 - 0.06, 1.39, b * 0.826, 1.22, 0.46, 0.048, 0x507a8c, 0.04, o)
      box(s * 0.73, 0.96, b * 0.87, 0.25, 0.045, 0.05, milk, 0.02, o)
      const wx = s * 1.12
      rod([wx, 0.34, b * 0.62], [wx, 0.34, b * 0.89], 0.34, ink, o)
      rod([wx, 0.34, b * 0.89], [wx, 0.34, b * 0.91], 0.205, 0xc6d3db, o)
      rod([wx, 0.34, b * 0.91], [wx, 0.34, b * 0.915], 0.096, teal, o)
    }
    box(1.1, 1.16, s * 0.92, 0.19, 0.14, 0.23, c, 0.06, o)
  }
  box(1.8, 0.54, 0, 0.04, 0.21, 0.42, sun, 0.01, o)
  return o
}
function pupil() {
  const p = group(0, 0, 0, scene)
  for (const s of [-1, 1]) {
    rod([0.106 * s, 0.49, 0], [0.106 * s, 0.12, s * 0.055], 0.073, 0x354e74, p)
    orb(0.106 * s, 0.074, s * 0.055 - 0.04, 0.095, 0.083, 0.155, milk, p)
    rod([0.18 * s, 0.81, 0], [0.245 * s, 0.51, 0.066 * s], 0.067, 0x57b6c5, p)
    orb(0.245 * s, 0.5, 0.066 * s, 0.067, 0.085, 0.067, 0xf1b884, p)
  }
  box(0, 0.68, 0, 0.37, 0.46, 0.31, 0x4caaba, 0.097, p)
  box(0, 0.68, 0.194, 0.4, 0.45, 0.23, 0xc64835, 0.074, p)
  box(0, 0.716, 0.27, 0.39, 0.29, 0.16, 0xed5a42, 0.057, p)
  box(0, 0.61, 0.354, 0.27, 0.034, 0.012, milk, 0, p)
  orb(0, 1.03, 0, 0.216, 0.23, 0.21, 0x573d2d, p)
  orb(0, 1.06, -0.07, 0.195, 0.176, 0.169, 0xffcb9a, p)
  orb(0, 1.2, 0, 0.243, 0.18, 0.238, sun, p)
  orb(0, 1.16, -0.04, 0.27, 0.049, 0.29, sun, p)
  bake(p)
  return p
}
function rider() {
  const p = group(0, 0, 0, scene)
  for (const x of [-0.56, 0.56]) {
    piece(
      geo("wheel", () => new T.TorusGeometry(0.323, 0.034, 8, 36)),
      ink,
      x,
      0.36,
      0,
      p,
    )
    for (let i = 0; i < 8; i++)
      rod(
        [x, 0.36, 0],
        [x + 0.32 * Math.cos(i * 0.785), 0.36 + 0.32 * Math.sin(i * 0.785), 0],
        0.009,
        0xc5d3d4,
        p,
      )
  }
  const frame = 0x149e88
  for (const [x, y, a, b] of [
    [-0.56, 0.36, -0.16, 0.89],
    [-0.56, 0.36, 0, 0.35],
    [0, 0.35, -0.2, 0.96],
    [0, 0.35, 0.4, 0.76],
    [-0.16, 0.83, 0.37, 0.8],
    [0.56, 0.36, 0.35, 1.14],
  ]) {
    rod([x, y, 0], [a, b, 0], 0.036, frame, p)
  }
  rod([0.35, 1.14, -0.24], [0.35, 1.14, 0.24], 0.027, ink, p)
  box(-0.17, 0.95, 0, 0.26, 0.08, 0.16, ink, 0.035, p)
  box(0.595, 0.985, 0, 0.28, 0.28, 0.36, 0xb9c5be, 0.038, p)
  const skin = 0xf3b083
  for (const s of [-1, 1]) {
    rod([-0.17, 1, s * 0.09], [0.14, 0.79 + s * 0.085, s * 0.11], 0.094, 0x414668, p)
    rod([0.14, 0.79 + s * 0.085, s * 0.11], [0.06 * s, 0.36 + s * 0.17, s * 0.11], 0.066, 0x36405a, p)
    orb(0.06 * s, 0.36 + s * 0.17, s * 0.11, 0.145, 0.069, 0.071, milk, p)
    rod([-0.015, 1.39, s * 0.16], [0.33, 1.15, s * 0.21], 0.061, 0x2a82a5, p)
    orb(0.34, 1.14, s * 0.21, 0.065, 0.061, 0.069, skin, p)
  }
  orb(-0.09, 1.19, 0, 0.21, 0.33, 0.215, 0x2b95ba, p).rotation.z = -0.34
  orb(0.065, 1.62, 0, 0.168, 0.18, 0.16, skin, p)
  orb(-0.006, 1.66, 0, 0.151, 0.16, 0.176, 0x563d2f, p)
  orb(0.04, 1.785, 0, 0.23, 0.123, 0.206, milk, p)
  bake(p)
  return p
}
function cone(x, z) {
  box(x, 0.06, z, 0.42, 0.085, 0.42, ink, 0.028)
  piece(
    geo("cone", () => new T.ConeGeometry(0.185, 0.62, 16)),
    0xff5e15,
    x,
    0.39,
    z,
  )
  rod([x, 0.28, z], [x, 0.35, z], 0.131, milk)
}
function buildStreet() {
  box(0, -0.2, 0, 90, 0.28, 90, 0xcdd3b6)
  box(0, -0.048, 0, 60, 0.096, 5.35, 0x828896)
  for (const s of [-1, 1]) box(0, 0.006, s * 2.41, 60, 0.012, 0.082, milk)
  if (stage < 7) {
    box(0, -0.03, 10.99, 4.5, 0.06, 17, stage === 3 ? 0xd29a65 : 0x9799a2)
    for (const s of [-1, 1]) {
      box(s * 2, 0.012, 10, 0.075, 0.022, 14, milk)
      for (let j = 0; j < 3; j++)
        house(s * 6.72, 7 + 8 * j, (-s * Math.PI) / 2, j === 0 ? 0xfce4ba : 0xf4c597, teal)
      if (!(stage === 2 && s === -1)) tree(s * 3.8, 4.73, 0.79, s > 0)
      tree(s * 3.49, 10, 1.14, s < 0)
      if (!(stage === 2 && s === -1)) for (let j = 0; j < 7; j++) flowers(s * 2.53, 3.16 + j * 0.65)
    }
    for (const s of [-1, 1]) {
      if (stage === 2 && s === -1) continue
      if (stage === 3 && s === 1) {
        for (let i = 0; i < 7; i++) bush(2.3 + i * 0.85, 0.54, 3.29, 0.92)
        for (let i = 0; i < 8; i++) bush(2.42, 0.66, 3.6 + i * 0.88, 0.93)
        box(2.42, 1, 3.1, 0.25, 2, 0.25, teal)
        box(2.42, 2.14, 3.1, 0.43, 0.18, 0.43, sun, 0.04)
        continue
      }
      let h = stage <= 3 ? 1.99 : 0.73
      box(s * 2.88, h / 2, 8, 0.21, h, 10.5, 0xeacda3)
      box(s * 2.88, h, 8, 0.32, 0.09, 10.56, milk)
      box(s * 7, h / 2, 2.88, 8.4, h, 0.24, 0xeacda3)
      box(s * 7, h, 2.88, 8.4, 0.1, 0.32, milk)
      for (let j = 1; j < h / 0.32; j++) box(s * 2.77, 0.32 * j, 8, 0.02, 0.014, 10.4, 0xb4997e)
    }
    if (stage === 2) van(-2.02, 4.85, 0xffb53d, -Math.PI / 2)
    if (stage === 3)
      for (const x of [-1.3, 1.3]) {
        rod([x, 0, 4], [x, 0.83, 4], 0.071, teal)
        orb(x, 0.82, 4, 0.081, 0.08, 0.081, sun)
      }
    if (stage === 4 || stage === 5) {
      for (let j = -3; j <= 3; j++) box(0, 0.014, j * 0.67, 2.22, 0.01, 0.345, milk)
      for (const s of [-1, 1]) box(2.18 * s, 0.014, s * 1.24, 0.215, 0.01, 2.11, milk)
    }
    if (stage === 5) box(0, -0.045, -10, 4, 0.09, 15.1, 0x828896)
    if (stage === 6) {
      for (const s of [-1, 1]) {
        box(s * 1.85, 0.008, 4, 0.105, 0.012, 2.78, milk)
        box(s * 1.85, 0.62, 2.85, 0.18, 1.24, 0.21, 0xf58e28, 0.03)
        box(s * 1.85, 0.91, 2.85, 0.2, 0.24, 0.22, milk)
      }
      van(-5, 3.96, 0x379abb)
      van(5, 4.28, 0xe76250)
    }
  } else {
    box(3, -0.038, 13, 5, 0.076, 21, 0x838894)
    box(-0.97, 0.018, 11.3, 2.92, 0.136, 17.5, 0xd9bf99)
    for (let j = 0; j < 29; j++) box(-0.97, 0.089, 2.66 + 0.65 * j, 2.9, 0.005, 0.019, 0xb99d82)
    box(0.48, 0.111, 11, 0.18, 0.19, 17, 0xf7ebd9)
    box(0.85, 0.01, 11, 0.103, 0.01, 17, milk)
    for (let j = 0; j < 3; j++) {
      house(-6.03, 6.5 + 7 * j, Math.PI / 2, 0xffdfae, teal)
      house(8.9, 6.5 + 7 * j, -Math.PI / 2, 0xc1dcd3, 0xac5440)
      tree(5.6, 3.9 + j * 4, 0.91, j === 0)
    }
    for (let j = 0; j < 8; j++) flowers(-2.15, 3.36 + j * 0.8, 0.09)
    if (stage === 7) {
      box(-1.64, 1, 5, 1.83, 2, 3.3, 0xdfb588, 0.07)
      box(-1.64, 2, 5, 1.95, 0.14, 3.5, 0xffe6be, 0.05)
      for (let j = 0; j < 5; j++) bush(-1.65, 2.23, 3.72 + j * 0.62, 0.68)
      for (let j = 0; j < 4; j++) box(-1.64, 0.42 + j * 0.4, 6.659, 1.78, 0.02, 0.014, 0xba8d60)
    }
    for (let j = 0; j < 14; j++) {
      const z = 3.1 + j * 1.08
      if (stage === 8 && j >= 2 && j <= 4) continue
      rod([0.32, 0.1, z], [0.32, 0.94, z], 0.056, 0xf8f6eb)
      for (let y of [0.44, 0.84]) box(0.32, y, z + 0.54, 0.102, 0.118, 1.095, milk, 0.026)
      orb(0.32, 0.966, z, 0.064, 0.062, 0.066, 0xffac28)
    }
    if (stage === 8) {
      box(0.55, 0.062, 6.84, 2, 0.12, 3, 0xb3b3a9)
      for (const z of [5.32, 8.32]) cone(0.66, z)
    }
    if (stage === 9) {
      for (let i = 0; i < 6; i++) cone(-0.84, 3.57 + i * 0.79)
      box(-1.5, 0.6, 6.2, 1.3, 0.94, 1.1, 0xedaf2c, 0.06)
      box(-1.48, 0.79, 7.55, 1.64, 0.74, 0.12, 0xff8716, 0.04)
      box(-1.48, 0.79, 7.63, 0.91, 0.125, 0.04, milk)
      for (const s of [-1, 1])
        box(-1.18, 0.79 + s * 0.116, 7.63, 0.42, 0.13, 0.04, milk).rotation.z = -s * 0.7
      for (const s of [-2.03, -0.93]) rod([s, 0.09, 7.55], [s, 0.82, 7.55], 0.055, ink)
      box(-0.15, 0.097, 5.2, 0.76, 0.016, 5.2, 0x97bf8a)
    }
  }
}
window.setup = function (id) {
  if (scene)
    scene.traverse((o) => {
      if (o.isMesh) o.geometry.dispose()
    })
  seed = 448 + id
  stage = id
  scene = new T.Scene()
  root = group(0, 0, 0, scene)
  scene.background = new T.Color(0x83cdff)
  scene.fog = new T.FogExp2(0xfff3df, 0.022)
  const light = new T.DirectionalLight(0xfff1d0, 2.22)
  light.position.set(7, 13, 4)
  light.castShadow = true
  Object.assign(light.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, near: 0.2, far: 45 })
  light.shadow.mapSize.set(2048, 2048)
  light.shadow.bias = -0.00018
  light.shadow.normalBias = 0.021
  scene.add(light, new T.HemisphereLight(0xfffcff, 0xffdcc8, 1.86))
  town()
  buildStreet()
  bake(root)
  child = pupil()
  bike = rider()
  vehicle = group(0, 0, 0, scene)
  van(0, 0, stage === 5 ? rose : stage === 6 ? 0xeda342 : 0x2781ac, 0, vehicle)
  bake(vehicle)
}
function ease(x) {
  const a = T.MathUtils.clamp(x, 0, 1)
  return a * a * (3 - 2 * a)
}
window.draw = function (t) {
  // The same instant and camera are used for the cut from approach to decision.
  const lift = ease(t / 2.45),
    travel = ease((t - 1.48) / 2.15),
    walk = 1 - ease((t + 2.4) / 2.4)
  const long = stage >= 7,
    sx = long ? -1.08 : 0,
    sz = long ? 10.65 : stage === 6 ? 8.6 : stage === 4 ? 8.6 : stage === 2 ? 7.65 : 7.52
  const z = sz + walk * 2.36,
    x = sx + Math.sin(walk * 12) * 0.041
  child.visible = t > 0.64
  child.position.set(sx, long ? 0.093 : 0, sz)
  bike.visible = stage <= 2
  bike.position.set((stage === 3 ? 1 : -1) * ((stage === 2 ? 6.65 : 7.6) - travel * 7), 0, 1.1)
  bike.rotation.y = stage === 3 ? Math.PI : 0
  vehicle.visible = stage >= 4
  if (stage === 4) vehicle.position.set(-5.24 - 2.7 * walk + 1.23 * travel, 0, -1.07)
  if (stage === 5) {
    vehicle.position.set(
      1.12 - 4.7 * (1 - Math.cos(travel * Math.PI * 0.5)),
      0,
      -2.48 - 2.38 * walk + 3.6 * Math.sin(travel * Math.PI * 0.5),
    )
    vehicle.rotation.y = -Math.PI / 2 - travel * Math.PI * 0.5
  }
  if (stage === 6) {
    vehicle.position.set(
      3.85 + 2.7 * walk - 3.95 * Math.sin(travel * 1.57),
      0,
      1 + 3.9 * (1 - Math.cos(travel * 1.57)),
    )
    vehicle.rotation.y = Math.PI + travel * Math.PI * 0.5
  }
  if (long) {
    vehicle.position.set(2, 0, 3.3 - 2 * walk + 5 * travel)
    vehicle.rotation.y = -Math.PI / 2
  }
  camera.position.set(
    x,
    1.19 + (long ? 0.105 : 0) + lift * 12.35 + Math.sin(walk * 15) * 0.039,
    z + lift * (long ? -1.15 : 0.76),
  )
  const center = long ? 6.22 : 2.88
  camera.lookAt(
    (sx + (stage === 1 ? -0.61 : stage === 3 ? 0.69 : stage === 4 ? -0.57 : 0)) * (1 - lift) - lift * 0.05,
    (stage <= 3 ? 1.46 : 0.84) * (1 - lift),
    z - 5.9 + (center - z + 5.9) * lift,
  )
  camera.updateMatrixWorld()
  renderer.render(scene, camera)
  return canvas.toDataURL("image/jpeg", 0.945).split(",")[1]
}
