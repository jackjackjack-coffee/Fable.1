/* game.js — core simulation engine: turns, movement, combat, fog of war,
 * supply, amphibious transport, off-map support missions, weather, victory. */
"use strict";

const SIDES = ["BLUE", "RED"];
function opp(side) { return side === "BLUE" ? "RED" : "BLUE"; }

const MISSIONS = {
  airstrike: { name: "Airstrike",       cp: 4, desc: "Strike aircraft hit a spotted enemy unit. Degraded by enemy air defense and bad weather." },
  sead:      { name: "SEAD Strike",     cp: 3, desc: "Wild Weasels target a spotted enemy air-defense unit, punching a hole in the SAM umbrella." },
  cruise:    { name: "Cruise Missiles", cp: 5, desc: "Stand-off missiles hit any spotted enemy. All-weather; only partly stopped by air defense." },
  recon:     { name: "Drone Recon",     cp: 2, desc: "A UAV orbits the target hex, revealing a 3-hex radius for two turns." },
  resupply:  { name: "Emergency Resupply", cp: 2, desc: "Airlifted supplies restore 2 strength to a friendly unit and put it back in supply." },
};

const DIFFICULTY = {
  cadet:   { label: "Cadet",   aiCp: 0.6, playerCp: 1.25, aiRoll: 0    },
  regular: { label: "Regular", aiCp: 1.0, playerCp: 1.0,  aiRoll: 0    },
  veteran: { label: "Veteran", aiCp: 1.5, playerCp: 0.85, aiRoll: 0.12 },
};

const Game = {
  active: false,
  scenario: null, map: null, units: [], objectives: [],
  turn: 1, phase: "player", playerSide: "BLUE", aiSide: "RED",
  difficulty: "regular",
  cp: { BLUE: 0, RED: 0 },
  weather: "clear",
  fog: null, revealTokens: [],
  log: [], nextId: 1,
  stats: null, over: null,
  rng: Math.random,

  /* ---------------- setup ---------------- */

  newGame(scnId, playerSide, difficulty) {
    const scn = SCENARIOS.find(s => s.id === scnId);
    this.scenario = scn;
    this.map = new MapGrid(scn.map, scn.theme, scn.pad);
    this.playerSide = playerSide;
    this.aiSide = opp(playerSide);
    this.difficulty = difficulty || "regular";
    this.turn = 1;
    this.phase = "player";
    this.units = [];
    this.nextId = 1;
    this.log = [];
    this.over = null;
    this.weather = "clear";
    this.revealTokens = [];
    this.stats = {
      BLUE: { lost: 0, inflicted: 0, strikes: 0 },
      RED:  { lost: 0, inflicted: 0, strikes: 0 },
    };
    this.objectives = scn.objectives.map(o => Object.assign({}, o, { originalOwner: o.owner || null }));
    this.cp = {
      BLUE: this.scaledCp("BLUE", scn.cpStart.BLUE),
      RED:  this.scaledCp("RED",  scn.cpStart.RED),
    };
    this.fog = {
      BLUE: { visible: new Set(), explored: new Set() },
      RED:  { visible: new Set(), explored: new Set() },
    };
    for (const def of scn.units) this.spawnUnit(def, def.s);
    this.computeVision("BLUE");
    this.computeVision("RED");
    this.beginSide("BLUE", true);
    this.active = true;
    this.addLog("sys", `${scn.name} — Turn 1 of ${scn.turns}. ${scn.sides[playerSide].name} is under your command.`);
  },

  scaledCp(side, amount) {
    const d = DIFFICULTY[this.difficulty] || DIFFICULTY.regular;
    const mult = side === this.aiSide ? d.aiCp : d.playerCp;
    return Math.round(amount * mult);
  },

  spawnUnit(def, side, nearFree) {
    const type = UNIT_TYPES[def.t];
    if (!type) { console.warn("Unknown unit type", def.t); return null; }
    let c = def.c, r = def.r;
    if (nearFree || this.unitAt(c, r) || !this.passableFor(def.t, { c, r })) {
      const spot = this.findFreeNear({ c, r }, def.t, 3);
      if (!spot) { console.warn("No free spawn hex for", def.n || def.t); return null; }
      c = spot.c; r = spot.r;
    }
    const u = {
      id: this.nextId++, t: def.t, side, c, r,
      hp: 10, exp: def.exp || 0, entrench: 0,
      mp: type.mp, moved: false, fired: false, supplied: true,
      revealed: false, cargo: [], name: def.n || type.name,
      dmgDealt: 0,
    };
    if (def.cargo) {
      for (const cd of def.cargo) {
        const cu = {
          id: this.nextId++, t: cd.t, side, c: -1, r: -1,
          hp: 10, exp: cd.exp || 0, entrench: 0,
          mp: UNIT_TYPES[cd.t].mp, moved: false, fired: false, supplied: true,
          revealed: false, cargo: [], name: cd.n || UNIT_TYPES[cd.t].name,
          dmgDealt: 0, embarked: true,
        };
        u.cargo.push(cu);
        this.units.push(cu);
      }
    }
    this.units.push(u);
    return u;
  },

  passableFor(typeId, hex) {
    const type = UNIT_TYPES[typeId];
    if (!this.map.inBounds(hex)) return false;
    return isFinite(this.map.terrain(hex).cost[type.moveClass]);
  },

  findFreeNear(hex, typeId, radius) {
    for (let d = 0; d <= radius; d++) {
      for (const h of HEX.range(hex, d)) {
        if (HEX.dist(h, hex) !== d) continue;
        if (this.map.inBounds(h) && !this.unitAt(h.c, h.r) && this.passableFor(typeId, h)) return h;
      }
    }
    return null;
  },

  /* ---------------- queries ---------------- */

  type(u) { return UNIT_TYPES[u.t]; },
  isLand(u) { return ["foot", "track", "wheel"].includes(this.type(u).moveClass); },
  isNaval(u) { return this.type(u).moveClass === "naval"; },
  isAir(u) { return this.type(u).moveClass === "heli"; },

  unitAt(c, r) { return this.units.find(u => u.c === c && u.r === r && !u.embarked) || null; },
  sideUnits(side) { return this.units.filter(u => u.side === side && !u.embarked); },
  objAt(c, r) { return this.objectives.find(o => o.c === c && o.r === r) || null; },

  vp(side) {
    return this.objectives.filter(o => o.owner === side).reduce((s, o) => s + o.vp, 0);
  },

  unitValue(u) {
    const t = this.type(u);
    let v = (t.att.soft + t.att.hard + t.def) / 3;
    if (t.traits.supply) v += 6;
    if (t.traits.umbrella) v += 3;
    if (t.traits.indirect) v += 2;
    if (t.traits.transport) v += 3 + u.cargo.length * 4;
    return v * (0.4 + 0.06 * u.hp);
  },

  /* ---------------- fog of war ---------------- */

  computeVision(side) {
    const fog = this.fog[side];
    fog.visible = new Set();
    const see = (hex, range) => {
      for (const h of HEX.range(hex, range)) {
        if (this.map.inBounds(h)) fog.visible.add(HEX.key(h));
      }
    };
    for (const u of this.sideUnits(side)) {
      const bonus = this.isAir(u) ? 1 : this.map.terrain(u).sightBonus;
      see(u, this.type(u).sight + bonus);
    }
    for (const o of this.objectives) if (o.owner === side) see(o, 1);
    for (const tk of this.revealTokens) if (tk.side === side) see(tk, 3);
    for (const k of fog.visible) fog.explored.add(k);
  },

  hexVisible(side, hex) { return this.fog[side].visible.has(HEX.key(hex)); },
  hexExplored(side, hex) { return this.fog[side].explored.has(HEX.key(hex)); },

  unitVisibleTo(u, side) {
    if (u.side === side) return true;
    if (u.embarked) return false;
    if (!this.hexVisible(side, u)) return false;
    if (this.type(u).traits.stealth && !u.revealed) {
      return this.sideUnits(side).some(f => HEX.dist(f, u) <= 1);
    }
    return true;
  },

  /* ---------------- supply ---------------- */

  computeSupply(side) {
    const sources = [];
    for (const u of this.sideUnits(side)) {
      if (this.type(u).traits.supply) sources.push({ h: u, range: this.type(u).traits.supply });
    }
    for (const o of this.objectives) {
      if (o.owner === side) sources.push({ h: o, range: 4 });
    }
    for (const u of this.sideUnits(side)) {
      if (this.isNaval(u) || this.type(u).traits.forager) { u.supplied = true; continue; }
      const reach = this.isAir(u) ? 1.5 : 1; // helicopters resupply further out
      u.supplied = sources.some(s => HEX.dist(u, s.h) <= s.range * reach);
    }
  },

  /* ---------------- movement ---------------- */

  moveCostFor(u, hex) {
    if (!this.map.inBounds(hex)) return Infinity;
    const t = this.map.terrain(hex);
    let cost = t.cost[this.type(u).moveClass];
    if (this.type(u).traits.sapper && this.map.ch(hex) === "R") cost = 1.5;
    return cost;
  },

  zocAt(hex, side) {
    // hostile zone of control from enemy units this side can see
    for (const nb of HEX.neighbors(hex)) {
      const e = this.unitAt(nb.c, nb.r);
      if (e && e.side !== side && this.unitVisibleTo(e, side) && !this.isAir(e)) return true;
    }
    return false;
  },

  computeReach(u) {
    if (u.mp <= 0) return new Map();
    const ignoreZoc = !!this.type(u).traits.noZoc || this.isAir(u);
    return HEX.reachable(
      { c: u.c, r: u.r }, u.mp,
      h => this.moveCostFor(u, h),
      h => ignoreZoc ? false : this.zocAt(h, u.side),
      h => {
        const occ = this.unitAt(h.c, h.r);
        return occ && occ.side !== u.side && this.unitVisibleTo(occ, u.side);
      }
    );
  },

  // destinations must be empty hexes
  canStopAt(u, hex) { return !this.unitAt(hex.c, hex.r); },

  executeMove(u, path, events) {
    for (const step of path) {
      const occ = this.unitAt(step.c, step.r);
      if (occ && occ.side !== u.side) {
        // surprise contact with a hidden unit — stop short and reveal it
        occ.revealed = true;
        u.mp = 0;
        if (events) events.push({ kind: "contact", unit: u, enemy: occ });
        this.addLog(u.side, `${u.name} makes contact with hidden ${occ.name}!`);
        break;
      }
      if (occ) continue; // passing through a friendly unit
      u.c = step.c; u.r = step.r;
      if (events) events.push({ kind: "step", unit: u, hex: { c: step.c, r: step.r } });
      this.captureCheck(u);
    }
    u.moved = true;
    u.entrench = 0;
    this.computeVision(u.side);
    this.computeVision(opp(u.side));
  },

  moveUnit(u, dest, events) {
    const reach = this.computeReach(u);
    const rec = reach.get(HEX.key(dest));
    if (!rec || !this.canStopAt(u, dest)) return false;
    const path = HEX.pathTo(reach, { c: u.c, r: u.r }, dest);
    if (!path) return false;
    u.mp = Math.max(0, u.mp - rec.cost);
    if (rec.zoc) u.mp = 0;
    this.executeMove(u, path, events);
    return true;
  },

  captureCheck(u) {
    if (!this.isLand(u)) return;
    const o = this.objAt(u.c, u.r);
    if (o && o.owner !== u.side) {
      o.owner = u.side;
      this.addLog(u.side, `${this.scenario.sides[u.side].name} captures ${o.name}!`);
      if (o.critical && o.originalOwner && u.side !== o.originalOwner) {
        o.heldSince = this.turn;
        this.addLog("sys", `${o.name} HAS FALLEN — retake it within one turn or the war is decided!`);
      } else if (o.critical && u.side === o.originalOwner) {
        delete o.heldSince;
        this.addLog("sys", `${o.name} retaken — the line holds.`);
      }
    }
  },

  /* ---------------- transport ---------------- */

  canEmbark(u, lst) {
    return lst && this.type(lst).traits.transport && lst.side === u.side &&
      this.isLand(u) && !u.embarked && lst.cargo.length < this.type(lst).traits.transport &&
      HEX.dist(u, lst) === 1 && u.mp > 0;
  },

  embark(u, lst) {
    if (!this.canEmbark(u, lst)) return false;
    u.embarked = true; u.c = -1; u.r = -1; u.mp = 0; u.moved = true; u.entrench = 0;
    lst.cargo.push(u);
    this.addLog(u.side, `${u.name} embarks aboard ${lst.name}.`);
    this.computeVision(u.side);
    return true;
  },

  disembarkTargets(lst) {
    if (!lst.cargo.length) return [];
    return HEX.neighbors(lst).filter(h =>
      this.map.inBounds(h) && !this.map.isWater(h) &&
      !this.unitAt(h.c, h.r) && isFinite(this.map.terrain(h).cost.foot));
  },

  disembark(lst, cargoUnit, hex) {
    const idx = lst.cargo.indexOf(cargoUnit);
    if (idx < 0) return false;
    if (!this.disembarkTargets(lst).some(h => h.c === hex.c && h.r === hex.r)) return false;
    lst.cargo.splice(idx, 1);
    cargoUnit.embarked = false;
    cargoUnit.c = hex.c; cargoUnit.r = hex.r;
    cargoUnit.mp = 0; cargoUnit.moved = true;
    lst.fired = true;
    this.addLog(lst.side, `${cargoUnit.name} storms ashore from ${lst.name}!`);
    this.captureCheck(cargoUnit);
    this.computeVision(lst.side);
    this.computeVision(opp(lst.side));
    return true;
  },

  /* ---------------- combat ---------------- */

  attackTargets(u) {
    if (u.fired || u.embarked) return [];
    const t = this.type(u);
    return this.units.filter(e =>
      e.side !== u.side && !e.embarked &&
      HEX.dist(u, e) <= t.range &&
      this.unitVisibleTo(e, u.side) &&
      this.attackValue(u, e) > 0);
  },

  attackValue(att, def) {
    const t = this.type(att);
    const cls = this.type(def).cls;
    return t.att[cls] || 0;
  },

  weatherAirMod() {
    return this.weather === "storm" ? 0.5 : this.weather === "overcast" ? 0.8 : 1;
  },

  combatPower(att, def, isAttacker) {
    const t = this.type(att);
    if (isAttacker) {
      let p = this.attackValue(att, def) * (att.hp / 10) * EXP_MOD[att.exp];
      if (!att.supplied) p *= 0.6;
      if (this.map.ch(att) === "R" && this.isLand(att)) p *= 0.75;      // attacking out of a river
      if (t.traits.sapper && ["urban"].includes(this.map.terrain(def).id)) p *= 1.5;
      if (this.isAir(att)) p *= this.weatherAirMod();
      return p;
    }
    // defender: att is the defending unit here, def is the aggressor
    const terrDef = this.isAir(att) ? 0 : this.map.terrain(att).def;
    let p = t.def * (att.hp / 10) * EXP_MOD[att.exp] * (1 + terrDef + att.entrench * 0.1);
    if (!att.supplied) p *= 0.6;
    return p;
  },

  estimateCombat(att, def) {
    const ranged = HEX.dist(att, def) > 1;
    const atkPow = this.combatPower(att, def, true);
    const defPow = Math.max(0.1, this.combatPower(def, att, false));
    const ratio = atkPow / defPow;
    let toDef = 3.4 * Math.pow(ratio, 0.75);
    let toAtt;
    const defType = this.type(def);
    const canReply = defType.range >= HEX.dist(att, def) && this.attackValue(def, att) > 0;
    if (ranged && (this.type(att).traits.indirect || !canReply)) toAtt = 0;
    else if (!canReply) toAtt = 0.6;
    else {
      toAtt = 2.6 * Math.pow(1 / Math.max(ratio, 0.1), 0.75);
      // helicopters pressing home attacks on dedicated AA get mauled
      if (this.isAir(att) && (defType.att.air || 0) >= 6) toAtt *= 2;
    }
    return { toDef, toAtt, ratio };
  },

  resolveCombat(att, def) {
    const est = this.estimateCombat(att, def);
    const d = DIFFICULTY[this.difficulty];
    const aiBonus = att.side === this.aiSide ? d.aiRoll : 0;
    const roll = () => 0.75 + this.rng() * 0.5 + aiBonus;
    let dmgDef = Math.max(1, Math.min(10, Math.round(est.toDef * roll())));
    let dmgAtt = est.toAtt <= 0 ? 0 : Math.max(0, Math.min(10, Math.round(est.toAtt * roll())));

    const report = { att, def, dmgDef, dmgAtt, retreat: false, killDef: false, killAtt: false };
    def.hp -= dmgDef;
    att.hp -= dmgAtt;
    att.fired = true;
    att.revealed = true;
    att.mp = 0; // attacking ends the unit's activation

    att.dmgDealt += dmgDef;
    if (att.dmgDealt >= 8 * (att.exp + 1) && att.exp < 3) {
      att.exp++;
      this.addLog(att.side, `${att.name} is now ${EXP_NAMES[att.exp]}.`);
    }
    this.stats[att.side].inflicted += dmgDef;
    this.stats[def.side].inflicted += dmgAtt;

    if (def.hp <= 0) {
      report.killDef = true;
      this.destroyUnit(def);
    } else if (dmgDef >= 4 || def.hp <= 3) {
      // morale check → retreat
      const chance = 0.25 + dmgDef * 0.08 + (def.hp <= 3 ? 0.25 : 0) - def.exp * 0.08 - def.entrench * 0.08;
      if (this.rng() < chance) {
        const spot = this.retreatHex(def, att);
        if (spot) {
          def.c = spot.c; def.r = spot.r;
          def.entrench = 0;
          report.retreat = true;
          this.addLog(def.side, `${def.name} falls back.`);
        } else {
          def.hp -= 2;
          this.addLog(def.side, `${def.name} is pinned with nowhere to fall back!`);
          if (def.hp <= 0) { report.killDef = true; this.destroyUnit(def); }
        }
      }
    }
    if (att.hp <= 0 && !report.killAtt) {
      report.killAtt = true;
      this.destroyUnit(att);
    }
    this.addLog(att.side,
      `${att.name} attacks ${def.name}: ${dmgDef} dmg${dmgAtt ? `, takes ${dmgAtt}` : ""}` +
      `${report.killDef ? " — destroyed!" : report.retreat ? " — enemy retreats!" : ""}`);
    this.computeVision("BLUE");
    this.computeVision("RED");
    this.checkAnnihilation();
    return report;
  },

  retreatHex(def, att) {
    const options = HEX.neighbors(def).filter(h => {
      if (!this.map.inBounds(h) || this.unitAt(h.c, h.r)) return false;
      if (!isFinite(this.moveCostFor(def, h))) return false;
      return HEX.dist(h, att) > HEX.dist(def, att);
    });
    options.sort((a, b) => (this.zocAt(a, def.side) ? 1 : 0) - (this.zocAt(b, def.side) ? 1 : 0));
    return options[0] || null;
  },

  destroyUnit(u) {
    u.hp = 0;
    this.stats[u.side].lost++;
    for (const cu of u.cargo || []) this.stats[u.side].lost++;
    this.units = this.units.filter(x => x !== u && !(u.cargo || []).includes(x));
    this.addLog(opp(u.side), `${u.name} destroyed!`);
  },

  checkAnnihilation() {
    if (this.over) return;
    for (const side of SIDES) {
      if (this.sideUnits(side).length === 0) {
        this.endGame(opp(side), `${this.scenario.sides[side].name} has been annihilated.`);
      }
    }
  },

  /* ---------------- support missions ---------------- */

  umbrellaAt(hex, againstSide) {
    // number of enemy air-defense umbrellas covering this hex
    let n = 0;
    for (const u of this.sideUnits(opp(againstSide))) {
      const um = this.type(u).traits.umbrella;
      if (um && HEX.dist(u, hex) <= um) n++;
    }
    return n;
  },

  missionTargets(kind, side) {
    const enemies = this.units.filter(u => u.side !== side && !u.embarked && this.unitVisibleTo(u, side));
    switch (kind) {
      case "airstrike": return this.weather === "storm" ? [] : enemies;
      case "sead": return this.weather === "storm" ? [] : enemies.filter(u => this.type(u).traits.umbrella);
      case "cruise": return enemies;
      case "recon": return null; // any hex
      case "resupply": return this.sideUnits(side).filter(u => u.hp < 10 || !u.supplied);
    }
    return [];
  },

  runMission(kind, side, target) {
    const m = MISSIONS[kind];
    if (!m || this.cp[side] < m.cp) return null;
    this.cp[side] -= m.cp;
    this.stats[side].strikes++;
    const result = { kind, side, target, dmg: 0, text: "" };

    if (kind === "recon") {
      this.revealTokens.push({ side, c: target.c, r: target.r, ttl: 2 });
      this.computeVision(side);
      result.text = "UAV on station — area revealed.";
      this.addLog(side, `Drone recon over ${target.c},${target.r}.`);
      return result;
    }
    if (kind === "resupply") {
      target.hp = Math.min(10, target.hp + 2);
      target.supplied = true;
      result.text = `${target.name} resupplied (+2).`;
      this.addLog(side, `Emergency resupply reaches ${target.name}.`);
      return result;
    }

    // strike missions against a unit
    let eff = 1;
    const umb = this.umbrellaAt(target, side);
    if (kind === "airstrike") eff = this.weatherAirMod() * Math.pow(0.7, umb);
    if (kind === "sead")      eff = this.weatherAirMod() * Math.pow(0.85, umb);
    if (kind === "cruise")    eff = Math.pow(0.85, umb);
    const base = kind === "cruise" ? 5 : kind === "sead" ? 4 : 5;
    const dmg = Math.max(0, Math.round(base * eff * (0.75 + this.rng() * 0.5)));
    target.hp -= dmg;
    result.dmg = dmg;
    this.stats[side].inflicted += dmg;
    if (target.hp <= 0) {
      result.text = `${m.name} destroys ${target.name}!`;
      this.destroyUnit(target);
    } else {
      result.text = `${m.name} hits ${target.name} for ${dmg}.`;
    }
    if (umb > 0 && kind !== "sead") result.text += ` (air defense degraded the strike)`;
    this.addLog(side, result.text);
    this.checkAnnihilation();
    return result;
  },

  /* ---------------- turn flow ---------------- */

  beginSide(side, first) {
    for (const u of this.sideUnits(side)) {
      const t = this.type(u);
      if (!first) {
        if (!u.moved && !u.fired && this.isLand(u)) {
          u.entrench = Math.min(t.traits.entrenchMax || 2, u.entrench + 1);
        }
      }
      u.mp = t.mp;
      u.moved = false;
      u.fired = false;
      u.revealed = false;
      for (const cu of u.cargo) { cu.mp = 0; cu.moved = false; cu.fired = false; }
    }
    // income
    if (!first) {
      let income = this.scenario.cpIncome[side];
      for (const o of this.objectives) if (o.owner === side) income += o.cp;
      for (const u of this.sideUnits(side)) income += this.type(u).traits.cpBonus || 0;
      this.cp[side] = Math.min(24, this.cp[side] + this.scaledCp(side, income));
    } else {
      for (const u of this.sideUnits(side)) this.cp[side] += this.type(u).traits.cpBonus || 0;
    }
    // reinforcements
    for (const R of this.scenario.reinforcements || []) {
      if (R.turn === this.turn && R.side === side && !R.done) {
        R.done = true;
        for (const e of R.entries) {
          const u = this.spawnUnit(e, side, true);
          if (u) this.addLog(side, `Reinforcements: ${u.name} arrives.`);
        }
      }
    }
    this.computeSupply(side);
    // supply attrition
    for (const u of this.sideUnits(side)) {
      if (!u.supplied && this.rng() < 0.3) {
        u.hp -= 1;
        if (u.hp <= 0) this.destroyUnit(u);
        else this.addLog(side, `${u.name} is out of supply and losing strength.`);
      }
    }
    this.computeVision(side);
    this.computeVision(opp(side));
  },

  endSide(side) {
    if (this.over) return;
    if (side === "RED") {
      // full turn complete
      this.checkVictory();
      if (this.over) return;
      this.turn++;
      this.updateWeather();
      this.revealTokens = this.revealTokens.filter(tk => --tk.ttl > 0);
      this.beginSide("BLUE");
    } else {
      this.beginSide("RED");
    }
  },

  updateWeather() {
    const w = this.scenario.weather;
    const roll = this.rng();
    if (this.weather === "storm") {
      this.weather = roll < 0.5 ? "overcast" : roll < 0.65 ? "clear" : "storm";
    } else if (this.weather === "overcast") {
      this.weather = roll < w.storm * 2 ? "storm" : roll < 0.5 ? "clear" : "overcast";
    } else {
      this.weather = roll < w.storm ? "storm" : roll < w.storm + w.overcast ? "overcast" : "clear";
    }
  },

  checkVictory() {
    if (this.over) return;
    // decisive: a critical objective captured, garrisoned, and held through one full enemy turn
    for (const o of this.objectives) {
      if (o.critical && o.owner && o.originalOwner && o.owner !== o.originalOwner &&
          o.heldSince !== undefined && this.turn > o.heldSince) {
        const holder = this.unitAt(o.c, o.r);
        if (holder && holder.side === o.owner && this.isLand(holder)) {
          this.endGame(o.owner, `${o.name} has fallen — a decisive blow.`);
          return;
        }
      }
    }
    // total control — but only if at least one objective was actually conquered,
    // so a defender who simply starts with everything doesn't win on turn one
    for (const side of SIDES) {
      if (this.objectives.every(o => o.owner === side) &&
          this.objectives.some(o => o.originalOwner !== side)) {
        this.endGame(side, `Every objective is under ${this.scenario.sides[side].name} control.`);
        return;
      }
    }
    if (this.turn >= this.scenario.turns) {
      const b = this.vp("BLUE"), r = this.vp("RED");
      if (b > r) this.endGame("BLUE", `Time expires — ${this.scenario.sides.BLUE.name} holds ${b} VP to ${r}.`);
      else if (r > b) this.endGame("RED", `Time expires — ${this.scenario.sides.RED.name} holds ${r} VP to ${b}.`);
      else {
        const bi = this.stats.BLUE.inflicted, ri = this.stats.RED.inflicted;
        if (bi !== ri) {
          const w = bi > ri ? "BLUE" : "RED";
          this.endGame(w, `A bloody stalemate on the map — ${this.scenario.sides[w].name} won the attrition war.`);
        } else this.endGame(null, "Stalemate. Both commands claim victory; neither earned it.");
      }
    }
  },

  endGame(winner, reason) {
    this.over = { winner, reason };
    this.phase = "over";
    this.addLog("sys", reason);
  },

  addLog(side, text) {
    this.log.push({ side, text, turn: this.turn });
    if (this.log.length > 120) this.log.shift();
  },

  /* ---------------- save / load ---------------- */

  serialize() {
    return JSON.stringify({
      v: 1,
      scnId: this.scenario.id, playerSide: this.playerSide, difficulty: this.difficulty,
      turn: this.turn, cp: this.cp, weather: this.weather, nextId: this.nextId,
      units: this.units.map(u => Object.assign({}, u, { anim: null, cargo: u.cargo.map(c => c.id) })),
      objectives: this.objectives,
      revealTokens: this.revealTokens,
      reinforcementsDone: (this.scenario.reinforcements || []).map(r => !!r.done),
      stats: this.stats, log: this.log.slice(-40),
      explored: { BLUE: [...this.fog.BLUE.explored], RED: [...this.fog.RED.explored] },
    });
  },

  loadFrom(json) {
    const s = JSON.parse(json);
    this.newGame(s.scnId, s.playerSide, s.difficulty);
    this.turn = s.turn; this.cp = s.cp; this.weather = s.weather; this.nextId = s.nextId;
    this.units = s.units;
    for (const u of this.units) {
      u.cargo = (u.cargo || []).map(id => this.units.find(x => x.id === id)).filter(Boolean);
    }
    this.objectives = s.objectives;
    this.revealTokens = s.revealTokens || [];
    (this.scenario.reinforcements || []).forEach((r, i) => r.done = !!(s.reinforcementsDone || [])[i]);
    this.stats = s.stats; this.log = s.log || [];
    this.fog.BLUE.explored = new Set(s.explored.BLUE);
    this.fog.RED.explored = new Set(s.explored.RED);
    this.computeVision("BLUE");
    this.computeVision("RED");
    this.computeSupply("BLUE");
    this.computeSupply("RED");
    this.over = null;
    this.phase = "player";
  },

  save() {
    try { localStorage.setItem("flashpoint_save", this.serialize()); } catch (e) { /* private mode */ }
  },

  hasSave() {
    try { return !!localStorage.getItem("flashpoint_save"); } catch (e) { return false; }
  },

  loadSave() {
    const j = localStorage.getItem("flashpoint_save");
    if (j) { this.loadFrom(j); this.active = true; return true; }
    return false;
  },
};
