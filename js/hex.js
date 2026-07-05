/* hex.js — pointy-top hex grid math, odd-r offset coordinates. */
"use strict";

const HEX = (() => {
  const SQRT3 = Math.sqrt(3);

  function key(h) { return h.c + "," + h.r; }
  function fromKey(k) { const [c, r] = k.split(",").map(Number); return { c, r }; }

  // Neighbor offsets for odd-r layout (odd rows shifted right).
  const EVEN = [[1, 0], [-1, 0], [0, -1], [-1, -1], [0, 1], [-1, 1]];
  const ODD  = [[1, 0], [-1, 0], [1, -1], [0, -1], [1, 1], [0, 1]];

  function neighbors(h) {
    const d = (h.r & 1) ? ODD : EVEN;
    return d.map(([dc, dr]) => ({ c: h.c + dc, r: h.r + dr }));
  }

  function toCube(h) {
    const q = h.c - ((h.r - (h.r & 1)) >> 1);
    return { x: q, z: h.r, y: -q - h.r };
  }

  function fromCube(x, z) {
    return { c: x + ((z - (z & 1)) >> 1), r: z };
  }

  function dist(a, b) {
    const ca = toCube(a), cb = toCube(b);
    return Math.max(Math.abs(ca.x - cb.x), Math.abs(ca.y - cb.y), Math.abs(ca.z - cb.z));
  }

  // Center of hex in pixels.
  function pixel(h, size) {
    return {
      x: size * SQRT3 * (h.c + 0.5 * (h.r & 1)),
      y: size * 1.5 * h.r,
    };
  }

  function fromPixel(x, y, size) {
    const q = (SQRT3 / 3 * x - y / 3) / size;
    const r = (2 / 3 * y) / size;
    // cube round
    let rx = Math.round(q), rz = Math.round(r), ry = Math.round(-q - r);
    const dx = Math.abs(rx - q), dz = Math.abs(rz - r), dy = Math.abs(ry - (-q - r));
    if (dx > dy && dx > dz) rx = -ry - rz;
    else if (dz > dx && dz > dy) rz = -rx - ry;
    return fromCube(rx, rz);
  }

  // All hexes within radius n (inclusive), unfiltered by map bounds.
  function range(h, n) {
    const out = [];
    const c0 = toCube(h);
    for (let dx = -n; dx <= n; dx++) {
      for (let dy = Math.max(-n, -dx - n); dy <= Math.min(n, -dx + n); dy++) {
        const dz = -dx - dy;
        out.push(fromCube(c0.x + dx, c0.z + dz));
      }
    }
    return out;
  }

  // Corner points of a hex polygon for rendering.
  function corners(cx, cy, size) {
    const pts = [];
    for (let i = 0; i < 6; i++) {
      const ang = Math.PI / 180 * (60 * i - 30);
      pts.push([cx + size * Math.cos(ang), cy + size * Math.sin(ang)]);
    }
    return pts;
  }

  /**
   * Dijkstra reachability for a unit.
   *  costFn(hex) -> movement cost to ENTER hex, or Infinity if impassable.
   *  zocFn(hex)  -> true if hex is in enemy zone of control (entering forces stop).
   *  blockFn(hex)-> true if hex cannot be stopped in or moved through (enemy/friendly occupied rules handled by caller).
   * Returns Map key -> {cost, prev, zocStopped}.
   */
  function reachable(start, mp, costFn, zocFn, blockFn) {
    const dist = new Map();
    dist.set(key(start), { cost: 0, prev: null, zoc: false });
    const open = [{ h: start, cost: 0, zoc: false }];
    while (open.length) {
      let bi = 0;
      for (let i = 1; i < open.length; i++) if (open[i].cost < open[bi].cost) bi = i;
      const cur = open.splice(bi, 1)[0];
      const curRec = dist.get(key(cur.h));
      if (curRec.cost < cur.cost) continue;
      if (cur.zoc) continue; // stopped by ZOC, no further expansion
      for (const nb of neighbors(cur.h)) {
        const step = costFn(nb);
        if (!isFinite(step)) continue;
        if (blockFn && blockFn(nb)) continue;
        const nc = cur.cost + step;
        if (nc > mp + 1e-9) continue;
        const k = key(nb);
        const prev = dist.get(k);
        if (!prev || nc < prev.cost - 1e-9) {
          const inZoc = zocFn ? zocFn(nb) : false;
          dist.set(k, { cost: nc, prev: key(cur.h), zoc: inZoc });
          open.push({ h: nb, cost: nc, zoc: inZoc });
        }
      }
    }
    dist.delete(key(start));
    return dist;
  }

  function pathTo(reach, start, dest) {
    const dk = key(dest);
    if (!reach.has(dk)) return null;
    const path = [dest];
    let k = reach.get(dk).prev;
    const sk = key(start);
    while (k && k !== sk) { path.unshift(fromKey(k)); k = reach.get(k).prev; }
    return path;
  }

  return { SQRT3, key, fromKey, neighbors, dist, pixel, fromPixel, range, corners, reachable, pathTo, toCube };
})();

if (typeof module !== "undefined") module.exports = HEX;
