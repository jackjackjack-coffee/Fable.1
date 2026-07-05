/* ai.js — the opposing commander. Decides one action at a time so the UI can
 * animate each move. Plays either side, honors fog of war, runs support
 * missions, artillery doctrine, amphibious landings, and objective play. */
"use strict";

const AI = {
  acted: new Set(),
  strikesThisTurn: 0,

  beginTurn() {
    this.acted = new Set();
    this.strikesThisTurn = 0;
  },

  visibleEnemies(side) {
    return Game.units.filter(u => u.side !== side && !u.embarked && Game.unitVisibleTo(u, side));
  },

  /* Returns an event object when it acted, or null when the turn is done. */
  step(side) {
    if (Game.over) return null;
    const mission = this.trySupport(side);
    if (mission) return mission;

    const unit = this.nextUnit(side);
    if (!unit) return null;
    this.acted.add(unit.id);

    const t = Game.type(unit);
    let evt = null;
    if (t.traits.transport) evt = this.actTransport(unit);
    else if (t.traits.supply) evt = this.actHQ(unit);
    else if (t.traits.indirect || t.range > 1) evt = this.actIndirect(unit);
    else evt = this.actManeuver(unit);
    return evt || { kind: "pass", unit };
  },

  nextUnit(side) {
    const mine = Game.sideUnits(side).filter(u => !this.acted.has(u.id));
    if (!mine.length) return null;
    const prio = u => {
      const t = Game.type(u);
      if (t.traits.indirect && !t.traits.transport) return 0; // shoot first
      if (Game.isAir(u)) return 1;
      if (t.traits.transport) return 2;
      if (t.traits.supply) return 4;
      return 3;
    };
    mine.sort((a, b) => prio(a) - prio(b));
    return mine[0];
  },

  /* ---- support missions ---- */

  trySupport(side) {
    if (this.strikesThisTurn >= 3) return null;
    const enemies = this.visibleEnemies(side);
    if (!enemies.length) {
      // buy eyes if blind and rich
      if (Game.cp[side] >= MISSIONS.recon.cp + 4 && this.strikesThisTurn === 0) {
        const tgt = this.reconTarget(side);
        if (tgt) {
          this.strikesThisTurn++;
          const res = Game.runMission("recon", side, tgt);
          return { kind: "mission", mission: "recon", hex: tgt, res };
        }
      }
      return null;
    }
    const score = u => Game.unitValue(u) * (0.5 + u.hp / 12);
    const targets = enemies.slice().sort((a, b) => score(b) - score(a));
    const best = targets[0];
    if (!best || score(best) < 4) return null;

    const umb = Game.umbrellaAt(best, side);
    let kind = null;
    if (Game.weather !== "storm" && umb === 0 && Game.cp[side] >= MISSIONS.airstrike.cp) kind = "airstrike";
    else if (Game.weather !== "storm" && umb > 0 && Game.cp[side] >= MISSIONS.sead.cp) {
      const sam = enemies.filter(u => Game.type(u).traits.umbrella)
        .sort((a, b) => HEX.dist(a, best) - HEX.dist(b, best))[0];
      if (sam) { kind = "sead"; return this.fireMission(kind, side, sam); }
    }
    else if (Game.cp[side] >= MISSIONS.cruise.cp + 2) kind = "cruise";
    if (!kind) return null;
    return this.fireMission(kind, side, best);
  },

  fireMission(kind, side, target) {
    this.strikesThisTurn++;
    const hex = { c: target.c, r: target.r };
    const res = Game.runMission(kind, side, target);
    return { kind: "mission", mission: kind, hex, res };
  },

  reconTarget(side) {
    const objs = Game.objectives.filter(o => o.owner !== side);
    if (!objs.length) return null;
    return objs[Math.floor(Game.rng() * objs.length)];
  },

  /* ---- objective selection ---- */

  targetObjective(u) {
    const side = u.side;
    let best = null, bestScore = -Infinity;
    for (const o of Game.objectives) {
      let s;
      const d = HEX.dist(u, o);
      if (o.owner !== side) {
        s = o.vp * 3 - d + (o.critical ? 4 : 0);
      } else {
        // defend own objectives that are threatened
        const threat = this.visibleEnemies(side).filter(e => HEX.dist(e, o) <= 4).length;
        s = threat > 0 ? o.vp * 2 + threat * 2 - d : -Infinity;
      }
      if (s > bestScore) { bestScore = s; best = o; }
    }
    return best;
  },

  /* ---- action: indirect fire units (artillery, MLRS, warships) ---- */

  actIndirect(u) {
    const shot = this.bestShot(u);
    if (shot) return this.doAttack(u, shot);
    // reposition toward the fight but keep range
    const obj = this.targetObjective(u);
    if (!obj) return null;
    const want = Math.max(2, Game.type(u).range - 1);
    if (HEX.dist(u, obj) > want + 3) return this.moveToward(u, obj, want);
    return null;
  },

  /* ---- action: transports ---- */

  actTransport(u) {
    if (u.cargo.length) {
      const obj = this.landingObjective(u);
      const spots = Game.disembarkTargets(u);
      if (spots.length && obj && HEX.dist(u, obj) <= 5) {
        // storm the beach — unload as many as fit
        const cu = u.cargo[0];
        const spot = spots.sort((a, b) => HEX.dist(a, obj) - HEX.dist(b, obj))[0];
        Game.disembark(u, cu, spot);
        return { kind: "disembark", unit: cu, from: u };
      }
      if (obj) return this.moveTowardWater(u, obj);
      return null;
    }
    // empty transport: hang back
    return null;
  },

  landingObjective(u) {
    const side = u.side;
    let best = null, bd = Infinity;
    for (const o of Game.objectives) {
      if (o.owner === side) continue;
      const d = HEX.dist(u, o);
      if (d < bd) { bd = d; best = o; }
    }
    return best;
  },

  moveTowardWater(u, target) {
    const reach = Game.computeReach(u);
    let best = null, bs = -Infinity;
    for (const [k] of reach) {
      const h = HEX.fromKey(k);
      if (!Game.canStopAt(u, h)) continue;
      const s = -HEX.dist(h, target);
      if (s > bs) { bs = s; best = h; }
    }
    if (best && HEX.dist(best, target) < HEX.dist(u, target)) {
      Game.moveUnit(u, best);
      return { kind: "move", unit: u, dest: best };
    }
    return null;
  },

  /* ---- action: HQ ---- */

  actHQ(u) {
    const enemies = this.visibleEnemies(u.side);
    const nearest = enemies.sort((a, b) => HEX.dist(a, u) - HEX.dist(b, u))[0];
    const friends = Game.sideUnits(u.side).filter(f => f !== u && !Game.type(f).traits.supply);
    if (!friends.length) return null;
    const cx = friends.reduce((s, f) => s + f.c, 0) / friends.length;
    const cr = friends.reduce((s, f) => s + f.r, 0) / friends.length;
    const centroid = { c: Math.round(cx), r: Math.round(cr) };
    const tooClose = nearest && HEX.dist(nearest, u) <= 3;
    const tooFar = HEX.dist(u, centroid) > 4;
    if (!tooClose && !tooFar) return null;
    const reach = Game.computeReach(u);
    let best = null, bs = -Infinity;
    for (const [k] of reach) {
      const h = HEX.fromKey(k);
      if (!Game.canStopAt(u, h)) continue;
      let s = -HEX.dist(h, centroid);
      if (nearest) s += Math.min(HEX.dist(h, nearest), 6) * 2;
      if (s > bs) { bs = s; best = h; }
    }
    if (best) {
      Game.moveUnit(u, best);
      return { kind: "move", unit: u, dest: best };
    }
    return null;
  },

  /* ---- action: maneuver units ---- */

  actManeuver(u) {
    // 1) direct attack from current position
    const shot = this.bestShot(u);
    if (shot && shot.score > 0) return this.doAttack(u, shot);

    // 2) move-and-attack
    const reach = Game.computeReach(u);
    const range = Game.type(u).range;
    let bestPlan = null, bestScore = 0.5;
    for (const e of this.visibleEnemies(u.side)) {
      // find a reachable hex adjacent (or in range) to the enemy
      for (const [k] of reach) {
        const h = HEX.fromKey(k);
        if (HEX.dist(h, e) > range || !Game.canStopAt(u, h)) continue;
        const est = this.estimateFrom(u, h, e);
        let s = est.toDef * Game.unitValue(e) / 10 - est.toAtt * Game.unitValue(u) / 10;
        const obj = Game.objAt(e.c, e.r);
        if (obj && obj.owner !== u.side) s += 2.5;
        if (Game.isAir(u) && (Game.type(e).att.air || 0) >= 6) s -= 4; // helis avoid AA
        s += Game.map.terrain(h).def * 2;
        if (s > bestScore) { bestScore = s; bestPlan = { hex: h, enemy: e }; }
      }
    }
    if (bestPlan) {
      Game.moveUnit(u, bestPlan.hex);
      if (!Game.over && bestPlan.enemy.hp > 0) {
        const rep = Game.resolveCombat(u, bestPlan.enemy);
        return { kind: "attack", unit: u, target: bestPlan.enemy, report: rep, moved: bestPlan.hex };
      }
      return { kind: "move", unit: u, dest: bestPlan.hex };
    }

    // 3) hold a contested objective we own
    const onObj = Game.objAt(u.c, u.r);
    if (onObj && onObj.owner === u.side &&
        this.visibleEnemies(u.side).some(e => HEX.dist(e, u) <= 4)) {
      return { kind: "hold", unit: u };
    }

    // 4) advance on the target objective
    const obj = this.targetObjective(u);
    if (obj) return this.moveToward(u, obj, 0);
    return null;
  },

  bestShot(u) {
    const targets = Game.attackTargets(u);
    let best = null;
    for (const e of targets) {
      const est = Game.estimateCombat(u, e);
      let s = est.toDef * Game.unitValue(e) / 10 - est.toAtt * Game.unitValue(u) / 10;
      if (e.hp <= est.toDef) s += 4; // likely kill
      if (!best || s > best.score) best = { enemy: e, score: s };
    }
    return best && best.score > -1 ? best : null;
  },

  doAttack(u, shot) {
    const rep = Game.resolveCombat(u, shot.enemy);
    return { kind: "attack", unit: u, target: shot.enemy, report: rep };
  },

  estimateFrom(u, hex, enemy) {
    const oc = u.c, or = u.r;
    u.c = hex.c; u.r = hex.r;
    const est = Game.estimateCombat(u, enemy);
    u.c = oc; u.r = or;
    return est;
  },

  moveToward(u, target, standoff) {
    const reach = Game.computeReach(u);
    if (!reach.size) return null;
    const enemies = this.visibleEnemies(u.side);
    let best = null, bs = -Infinity;
    for (const [k, rec] of reach) {
      const h = HEX.fromKey(k);
      if (!Game.canStopAt(u, h)) continue;
      const d = HEX.dist(h, target);
      let s = -(Math.abs(d - standoff) * 2) - rec.cost * 0.05;
      s += Game.map.terrain(h).def * 1.5;
      // don't wander alone into visible enemy clusters
      const closeEnemies = enemies.filter(e => HEX.dist(e, h) <= 1).length;
      s -= closeEnemies * 1.5;
      if (s > bs) { bs = s; best = h; }
    }
    const curD = Math.abs(HEX.dist(u, target) - standoff);
    if (best && Math.abs(HEX.dist(best, target) - standoff) < curD) {
      Game.moveUnit(u, best);
      return { kind: "move", unit: u, dest: best };
    }
    return null;
  },
};
