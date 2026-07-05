/* map.js — terrain definitions, theme palettes, and the MapGrid built from ASCII scenario maps. */
"use strict";

const TERRAIN = {
  ".": { id: "plains",   name: "Plains",        def: 0.00, sightBonus: 0, water: false,
         cost: { foot: 1,   track: 1,   wheel: 1,   heli: 1, naval: Infinity } },
  "r": { id: "road",     name: "Highway",       def: -0.10, sightBonus: 0, water: false,
         cost: { foot: 0.5, track: 0.5, wheel: 0.5, heli: 1, naval: Infinity } },
  "f": { id: "forest",   name: "Forest",        def: 0.25, sightBonus: 0, water: false,
         cost: { foot: 1.5, track: 2,   wheel: 2.5, heli: 1, naval: Infinity } },
  "h": { id: "hills",    name: "Hills",         def: 0.25, sightBonus: 1, water: false,
         cost: { foot: 1.5, track: 2,   wheel: 2,   heli: 1, naval: Infinity } },
  "m": { id: "mountain", name: "Mountains",     def: 0.50, sightBonus: 2, water: false,
         cost: { foot: 2.5, track: 4,   wheel: Infinity, heli: 1, naval: Infinity } },
  "u": { id: "urban",    name: "Urban",         def: 0.40, sightBonus: 0, water: false,
         cost: { foot: 1,   track: 1.5, wheel: 1,   heli: 1, naval: Infinity } },
  "w": { id: "marsh",    name: "Marshland",     def: -0.10, sightBonus: 0, water: false,
         cost: { foot: 2,   track: 3,   wheel: 3,   heli: 1, naval: Infinity } },
  "R": { id: "river",    name: "River Crossing", def: -0.25, sightBonus: 0, water: false,
         cost: { foot: 2.5, track: 3,   wheel: 3,   heli: 1, naval: Infinity } },
  "s": { id: "coast",    name: "Coastal Waters", def: -0.15, sightBonus: 0, water: true,
         cost: { foot: Infinity, track: Infinity, wheel: Infinity, heli: 1, naval: 1 } },
  "~": { id: "sea",      name: "Open Sea",      def: 0.00, sightBonus: 0, water: true,
         cost: { foot: Infinity, track: Infinity, wheel: Infinity, heli: 1, naval: 1 } },
};

/* Color palettes per scenario theme: [base fill, accent detail]. */
const THEMES = {
  temperate: {
    plains: ["#4a5d3a", "#54683f"], road: ["#5d6247", "#6a6f52"], forest: ["#31452c", "#263a22"],
    hills: ["#5c6247", "#6b7253"], mountain: ["#6d6a5e", "#87847a"], urban: ["#5a5f66", "#484c52"],
    marsh: ["#41543f", "#3a5e52"], river: ["#3d6472", "#356070"], coast: ["#2d5a70", "#356a82"],
    sea: ["#1e3f52", "#24485c"], grid: "rgba(0,0,0,0.22)",
  },
  winter: {
    plains: ["#8d9494", "#9aa1a0"], road: ["#7d8283", "#8b9091"], forest: ["#5a7062", "#4c6154"],
    hills: ["#98a0a2", "#a8b0b2"], mountain: ["#aeb6ba", "#c4ccd0"], urban: ["#6a7076", "#585e64"],
    marsh: ["#7d8a84", "#71827a"], river: ["#5b7d8c", "#527585"], coast: ["#4a7085", "#548098"],
    sea: ["#2e4f62", "#35586c"], grid: "rgba(0,0,0,0.15)",
  },
  desert: {
    plains: ["#a08b5f", "#ac9769"], road: ["#8f8058", "#9d8d62"], forest: ["#6e7a4a", "#5f6b3f"],
    hills: ["#a89465", "#b7a373"], mountain: ["#8a7a5e", "#a19070"], urban: ["#7d7568", "#6a6357"],
    marsh: ["#7d8a5e", "#718253"], river: ["#4a7a80", "#417278"], coast: ["#2f6a7d", "#38798e"],
    sea: ["#1f4a5e", "#265468"], grid: "rgba(60,40,10,0.2)",
  },
  tropical: {
    plains: ["#4e6b35", "#58773b"], road: ["#63684a", "#717655"], forest: ["#2c4d28", "#22401f"],
    hills: ["#5f7040", "#6d804a"], mountain: ["#5e6352", "#75796a"], urban: ["#5c6168", "#4a4e54"],
    marsh: ["#3e5c44", "#356355"], river: ["#357080", "#2d6878"], coast: ["#20647e", "#2a7492"],
    sea: ["#123f57", "#194963"], grid: "rgba(0,0,0,0.22)",
  },
};

class MapGrid {
  constructor(rows, theme, pad) {
    pad = pad || "~";
    this.rows = rows.map(s => s.split(""));
    this.h = this.rows.length;
    this.w = Math.max(...this.rows.map(r => r.length));
    // pad ragged rows with the scenario's edge terrain
    this.rows.forEach(r => { while (r.length < this.w) r.push(pad); });
    this.theme = THEMES[theme] || THEMES.temperate;
    this.themeName = theme;
  }

  inBounds(h) { return h.c >= 0 && h.r >= 0 && h.r < this.h && h.c < this.w; }

  ch(h) { return this.inBounds(h) ? this.rows[h.r][h.c] : "~"; }

  terrain(h) { return TERRAIN[this.ch(h)] || TERRAIN["."]; }

  isWater(h) { return this.terrain(h).water; }

  // Deterministic per-hex jitter for rendering variety.
  noise(h) {
    let n = Math.sin(h.c * 127.1 + h.r * 311.7) * 43758.5453;
    return n - Math.floor(n);
  }
}

if (typeof module !== "undefined") module.exports = { TERRAIN, THEMES, MapGrid };
