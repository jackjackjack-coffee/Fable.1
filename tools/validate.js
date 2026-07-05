/* tools/validate.js — sanity checks for scenario data + hex math.
 * Run: node tools/validate.js */
"use strict";

const path = require("path");
const HEX = require(path.join(__dirname, "../js/hex.js"));
const { TERRAIN, MapGrid } = require(path.join(__dirname, "../js/map.js"));
const { UNIT_TYPES } = require(path.join(__dirname, "../js/data_units.js"));
const SCENARIOS = require(path.join(__dirname, "../js/data_scenarios.js"));

let errors = 0, warnings = 0;
const err = m => { errors++; console.error("  ERROR:", m); };
const warn = m => { warnings++; console.warn("  warn :", m); };

// --- hex math sanity ---
console.log("hex math…");
if (HEX.dist({ c: 0, r: 0 }, { c: 3, r: 0 }) !== 3) err("dist along row");
if (HEX.dist({ c: 0, r: 0 }, { c: 0, r: 4 }) !== 4) err("dist along col");
for (const h of [{ c: 4, r: 5 }, { c: 7, r: 2 }, { c: 0, r: 0 }]) {
  for (const nb of HEX.neighbors(h)) {
    if (HEX.dist(h, nb) !== 1) err(`neighbor dist != 1 for ${JSON.stringify(h)} -> ${JSON.stringify(nb)}`);
  }
  const p = HEX.pixel(h, 30);
  const back = HEX.fromPixel(p.x, p.y, 30);
  if (back.c !== h.c || back.r !== h.r) err(`pixel roundtrip failed for ${JSON.stringify(h)}`);
}
if (HEX.range({ c: 5, r: 5 }, 2).length !== 19) err("range(2) should contain 19 hexes");

// --- scenarios ---
for (const s of SCENARIOS) {
  console.log(`scenario ${s.id} (${s.name})…`);
  const map = new MapGrid(s.map, s.theme, s.pad);
  console.log(`  map ${map.w}x${map.h}`);

  for (const row of s.map) {
    for (const ch of row) if (!TERRAIN[ch]) err(`unknown terrain char '${ch}'`);
  }
  const occupied = new Set();
  const checkUnit = (u, label) => {
    const t = UNIT_TYPES[u.t];
    if (!t) { err(`${label}: unknown type '${u.t}'`); return; }
    if (u.c === undefined) return; // cargo
    const h = { c: u.c, r: u.r };
    if (!map.inBounds(h)) { err(`${label} '${u.n}' out of bounds at ${u.c},${u.r}`); return; }
    const cost = map.terrain(h).cost[t.moveClass];
    if (!isFinite(cost)) err(`${label} '${u.n}' (${u.t}) on impassable ${map.terrain(h).id} at ${u.c},${u.r}`);
    const key = u.c + "," + u.r;
    if (occupied.has(key)) err(`${label} '${u.n}' stacked at ${u.c},${u.r}`);
    occupied.add(key);
  };
  s.units.forEach(u => { checkUnit(u, "unit"); (u.cargo || []).forEach(c => { if (!UNIT_TYPES[c.t]) err(`cargo type '${c.t}'`); }); });

  for (const o of s.objectives) {
    if (!map.inBounds(o)) { err(`objective '${o.name}' out of bounds`); continue; }
    if (map.isWater(o) && map.ch(o) !== "u") {
      // objectives must be capturable by land units
      err(`objective '${o.name}' on water at ${o.c},${o.r}`);
    }
    if (!isFinite(map.terrain(o).cost.foot)) err(`objective '${o.name}' unreachable on foot`);
    if (o.owner && !["BLUE", "RED"].includes(o.owner)) err(`objective '${o.name}' bad owner`);
  }
  const crit = s.objectives.filter(o => o.critical);
  if (!crit.length) warn(`no decisive objective`);

  for (const R of s.reinforcements || []) {
    if (!["BLUE", "RED"].includes(R.side)) err("reinforcement bad side");
    if (R.turn > s.turns) err("reinforcement after game end");
    for (const e of R.entries) checkUnit(e, `T${R.turn} reinforcement`);
  }
  // starting supply coverage (mirrors Game.computeSupply)
  for (const side of ["BLUE", "RED"]) {
    const sources = [];
    for (const u of s.units.filter(x => x.s === side)) {
      const sup = UNIT_TYPES[u.t] && UNIT_TYPES[u.t].traits.supply;
      if (sup) sources.push({ h: u, range: sup });
    }
    for (const o of s.objectives) if (o.owner === side) sources.push({ h: o, range: 4 });
    for (const u of s.units.filter(x => x.s === side)) {
      const t = UNIT_TYPES[u.t];
      if (!t || t.moveClass === "naval" || t.traits.forager) continue;
      const reach = t.moveClass === "heli" ? 1.5 : 1;
      if (!sources.some(src => HEX.dist(u, src.h) <= src.range * reach)) {
        warn(`${side} '${u.n}' starts OUT OF SUPPLY at ${u.c},${u.r}`);
      }
    }
  }

  if (!s.sides || !s.sides.BLUE || !s.sides.RED) err("missing side names");
  if (!s.cpIncome || !s.cpStart) err("missing CP config");
  const blues = s.units.filter(u => u.s === "BLUE").length;
  const reds = s.units.filter(u => u.s === "RED").length;
  console.log(`  ${blues} BLUE / ${reds} RED starting units, ${s.objectives.length} objectives, ${s.turns} turns`);
  if (!blues || !reds) err("a side has no units");
}

console.log(`\n${errors} errors, ${warnings} warnings`);
process.exit(errors ? 1 : 0);
