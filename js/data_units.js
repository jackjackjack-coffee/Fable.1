/* data_units.js — modern-era unit type catalog.
 * cls: target class the unit presents ('soft' | 'hard' | 'air' | 'naval')
 * att: attack values used against each target class
 * moveClass: keys into TERRAIN cost tables
 * symbol: NATO-style symbol drawn on the counter
 * traits: umbrella (air-defense radius), supply (supply projection radius),
 *         stealth (spotted only when adjacent), transport (cargo slots),
 *         amphib (may cross coastal water), noZoc (ignores enemy ZOC),
 *         indirect (no return fire when bombarding), entrenchMax override
 */
"use strict";

const UNIT_TYPES = {
  inf: {
    name: "Infantry", short: "INF", cls: "soft", symbol: "inf",
    att: { soft: 5, hard: 3, air: 1, naval: 1 }, def: 6, mp: 3, sight: 2, range: 1,
    moveClass: "foot", traits: { entrenchMax: 3 },
    desc: "Rifle battalion. Tough in cover and cities; slow in the open.",
  },
  mil: {
    name: "Territorial Militia", short: "MIL", cls: "soft", symbol: "inf",
    att: { soft: 4, hard: 1, air: 1, naval: 1 }, def: 5, mp: 3, sight: 2, range: 1,
    moveClass: "foot", traits: { entrenchMax: 3, militia: true },
    desc: "Light reserve troops. Cheap manpower for holding ground.",
  },
  sf: {
    name: "Special Forces", short: "SOF", cls: "soft", symbol: "sf",
    att: { soft: 7, hard: 4, air: 1, naval: 2 }, def: 7, mp: 4, sight: 3, range: 1,
    moveClass: "foot", traits: { stealth: true, noZoc: true, entrenchMax: 3, forager: true },
    desc: "Commandos. Hidden until adjacent, slip through enemy lines, live off the land.",
  },
  mech: {
    name: "Mechanized Infantry", short: "MECH", cls: "hard", symbol: "mech",
    att: { soft: 7, hard: 5, air: 2, naval: 2 }, def: 7, mp: 5, sight: 2, range: 1,
    moveClass: "track", traits: {},
    desc: "IFV-mounted infantry. The flexible backbone of a modern force.",
  },
  armor: {
    name: "Main Battle Tanks", short: "MBT", cls: "hard", symbol: "armor",
    att: { soft: 8, hard: 9, air: 1, naval: 2 }, def: 9, mp: 5, sight: 2, range: 1,
    moveClass: "track", traits: {},
    desc: "Armored spearhead. Dominates open terrain; wary of cities.",
  },
  recon: {
    name: "Recon Cavalry", short: "RCN", cls: "hard", symbol: "recon",
    att: { soft: 4, hard: 3, air: 1, naval: 1 }, def: 5, mp: 7, sight: 4, range: 1,
    moveClass: "wheel", traits: { noZoc: true, forager: true },
    desc: "Fast scouts operating on their own logistics. Eyes of the army.",
  },
  arty: {
    name: "SP Artillery", short: "ART", cls: "hard", symbol: "arty",
    att: { soft: 9, hard: 6, air: 0, naval: 3 }, def: 3, mp: 4, sight: 2, range: 3,
    moveClass: "track", traits: { indirect: true },
    desc: "Self-propelled guns. Bombards at range without reply.",
  },
  mlrs: {
    name: "Rocket Artillery", short: "MLRS", cls: "hard", symbol: "mlrs",
    att: { soft: 11, hard: 7, air: 0, naval: 4 }, def: 2, mp: 4, sight: 2, range: 4,
    moveClass: "wheel", traits: { indirect: true },
    desc: "Long-range saturation fire. Devastating but fragile.",
  },
  sam: {
    name: "SAM Battery", short: "SAM", cls: "hard", symbol: "sam",
    att: { soft: 2, hard: 1, air: 12, naval: 1 }, def: 4, mp: 3, sight: 3, range: 1,
    moveClass: "wheel", traits: { umbrella: 2 },
    desc: "Area air defense. Blunts enemy air missions within its umbrella.",
  },
  aa: {
    name: "SPAA Guns", short: "AA", cls: "hard", symbol: "aa",
    att: { soft: 4, hard: 2, air: 8, naval: 1 }, def: 5, mp: 5, sight: 2, range: 1,
    moveClass: "track", traits: { umbrella: 1 },
    desc: "Short-range air defense. Shreds helicopters and drones.",
  },
  heli: {
    name: "Attack Helicopters", short: "ATKH", cls: "air", symbol: "heli",
    att: { soft: 9, hard: 10, air: 3, naval: 5 }, def: 5, mp: 8, sight: 3, range: 1,
    moveClass: "heli", traits: { flying: true },
    desc: "Gunships. Ignore terrain, murder armor — but AA is lethal to them.",
  },
  eng: {
    name: "Combat Engineers", short: "ENG", cls: "soft", symbol: "eng",
    att: { soft: 5, hard: 6, air: 1, naval: 1 }, def: 6, mp: 4, sight: 2, range: 1,
    moveClass: "track", traits: { entrenchMax: 3, sapper: true },
    desc: "Sappers. +50% assaulting cities and fortifications; cross rivers easily.",
  },
  hq: {
    name: "HQ & Logistics", short: "HQ", cls: "soft", symbol: "hq",
    att: { soft: 2, hard: 1, air: 1, naval: 1 }, def: 4, mp: 4, sight: 3, range: 1,
    moveClass: "wheel", traits: { supply: 6, cpBonus: 1 },
    desc: "Command post. Projects supply 6 hexes and generates +1 CP per turn. Protect it.",
  },
  dd: {
    name: "Destroyer", short: "DDG", cls: "naval", symbol: "ship",
    att: { soft: 7, hard: 7, air: 9, naval: 8 }, def: 8, mp: 6, sight: 4, range: 2,
    moveClass: "naval", traits: { umbrella: 1, indirect: true },
    desc: "Guided-missile destroyer. Shore bombardment and fleet air defense.",
  },
  cru: {
    name: "Missile Cruiser", short: "CG", cls: "naval", symbol: "ship",
    att: { soft: 9, hard: 8, air: 11, naval: 9 }, def: 9, mp: 5, sight: 4, range: 3,
    moveClass: "naval", traits: { umbrella: 2, indirect: true },
    desc: "Flagship. Long-range land-attack missiles and a wide SAM umbrella.",
  },
  lst: {
    name: "Landing Ship", short: "LST", cls: "naval", symbol: "lst",
    att: { soft: 3, hard: 2, air: 3, naval: 2 }, def: 5, mp: 5, sight: 2, range: 1,
    moveClass: "naval", traits: { transport: 2, supply: 2 },
    desc: "Amphibious assault ship. Carries two ground units and sustains the beachhead nearby.",
  },
};

const EXP_NAMES = ["Green", "Regular", "Veteran", "Elite"];
const EXP_MOD = [0.85, 1.0, 1.15, 1.3];

if (typeof module !== "undefined") module.exports = { UNIT_TYPES, EXP_NAMES, EXP_MOD };
