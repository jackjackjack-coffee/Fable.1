/* render.js — canvas renderer: terrain, fog of war, NATO-style unit counters,
 * overlays, weather, and combat effects. */
"use strict";

const Render = {
  canvas: null, ctx: null,
  view: { x: 0, y: 0, scale: 1 },
  size: 30, // hex radius in world units
  time: 0,
  overlay: { reach: null, targets: [], spots: [], missionTargets: null, path: null, hover: null },
  selected: null,
  fx: [],

  init(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.resize();
    window.addEventListener("resize", () => this.resize());
  },

  resize() {
    const dpr = window.devicePixelRatio || 1;
    const rect = this.canvas.getBoundingClientRect();
    this.canvas.width = rect.width * dpr;
    this.canvas.height = rect.height * dpr;
    this.dpr = dpr;
  },

  mapPixelSize() {
    const s = this.size;
    return {
      w: s * HEX.SQRT3 * (Game.map.w + 0.5) + s,
      h: s * 1.5 * Game.map.h + s,
    };
  },

  centerOn(hex, instant) {
    const p = HEX.pixel(hex, this.size);
    const rect = this.canvas.getBoundingClientRect();
    const tx = p.x - rect.width / 2 / this.view.scale;
    const ty = p.y - rect.height / 2 / this.view.scale;
    if (instant) { this.view.x = tx; this.view.y = ty; }
    else { this.panTarget = { x: tx, y: ty, t: 0 }; }
  },

  fitMap() {
    const rect = this.canvas.getBoundingClientRect();
    const mp = this.mapPixelSize();
    this.view.scale = Math.min(rect.width / mp.w, rect.height / mp.h) * 0.96;
    this.view.scale = Math.max(0.4, Math.min(2.2, this.view.scale));
    this.view.x = (mp.w - rect.width / this.view.scale) / 2 - this.size;
    this.view.y = (mp.h - rect.height / this.view.scale) / 2 - this.size;
  },

  hexAt(sx, sy) {
    const wx = sx / this.view.scale + this.view.x;
    const wy = sy / this.view.scale + this.view.y;
    const h = HEX.fromPixel(wx, wy, this.size);
    return Game.map.inBounds(h) ? h : null;
  },

  sideColor(side, dim) {
    if (side === "BLUE") return dim ? "#28517e" : "#3272b5";
    return dim ? "#7e3028" : "#b54032";
  },

  /* ---------------- main frame ---------------- */

  frame(dt) {
    this.time += dt;
    const ctx = this.ctx;
    const rect = this.canvas.getBoundingClientRect();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = "#0b0e12";
    ctx.fillRect(0, 0, rect.width, rect.height);
    if (!Game.active) return;

    if (this.panTarget) {
      const pt = this.panTarget;
      this.view.x += (pt.x - this.view.x) * Math.min(1, dt * 8);
      this.view.y += (pt.y - this.view.y) * Math.min(1, dt * 8);
      if (Math.abs(pt.x - this.view.x) < 2 && Math.abs(pt.y - this.view.y) < 2) this.panTarget = null;
    }

    const v = this.view;
    ctx.setTransform(this.dpr * v.scale, 0, 0, this.dpr * v.scale, -v.x * this.dpr * v.scale, -v.y * this.dpr * v.scale);

    const fog = Game.fog[Game.playerSide];
    for (let r = 0; r < Game.map.h; r++) {
      for (let c = 0; c < Game.map.w; c++) {
        this.drawHex({ c, r }, fog);
      }
    }
    this.drawRoads(fog);
    this.drawObjectives(fog);
    this.drawOverlays();
    for (const u of Game.units) {
      if (u.embarked) continue;
      if (!Game.unitVisibleTo(u, Game.playerSide)) continue;
      this.drawUnit(u);
    }
    this.drawFx(dt);
    this.drawWeather(rect);
  },

  hexPoly(ctx, cx, cy, size) {
    const pts = HEX.corners(cx, cy, size);
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < 6; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.closePath();
  },

  drawHex(h, fog) {
    // The commander always has the map — fog hides enemy units, and hexes
    // outside friendly observation are dimmed (standard operational-wargame style).
    const ctx = this.ctx;
    const k = HEX.key(h);
    const visible = fog.visible.has(k);
    const p = HEX.pixel(h, this.size);
    const terr = Game.map.terrain(h);
    const theme = Game.map.theme;
    const cols = theme[terr.id] || ["#555", "#666"];
    const n = Game.map.noise(h);
    this.hexPoly(ctx, p.x, p.y, this.size + 0.5);
    ctx.fillStyle = n > 0.5 ? cols[0] : cols[1];
    ctx.fill();
    ctx.strokeStyle = theme.grid;
    ctx.lineWidth = 1;
    ctx.stroke();
    this.drawTerrainDetail(h, p, terr, n);
    if (!visible) {
      this.hexPoly(ctx, p.x, p.y, this.size + 0.5);
      ctx.fillStyle = "rgba(8,10,14,0.38)";
      ctx.fill();
    }
  },

  drawTerrainDetail(h, p, terr, n) {
    const ctx = this.ctx;
    const s = this.size;
    ctx.save();
    ctx.translate(p.x, p.y);
    const dark = "rgba(0,0,0,0.35)", light = "rgba(255,255,255,0.18)";
    switch (terr.id) {
      case "forest": {
        ctx.fillStyle = dark;
        for (let i = 0; i < 3; i++) {
          const ox = (n * 13 + i * 41) % 20 - 10, oy = ((n * 29 + i * 17) % 16) - 8;
          ctx.beginPath();
          ctx.moveTo(ox, oy - 6); ctx.lineTo(ox - 4, oy + 3); ctx.lineTo(ox + 4, oy + 3);
          ctx.closePath(); ctx.fill();
        }
        break;
      }
      case "mountain": {
        ctx.strokeStyle = dark; ctx.lineWidth = 2; ctx.beginPath();
        ctx.moveTo(-10, 7); ctx.lineTo(-3, -7); ctx.lineTo(2, 2); ctx.lineTo(6, -4); ctx.lineTo(11, 7);
        ctx.stroke();
        ctx.strokeStyle = light; ctx.lineWidth = 1; ctx.beginPath();
        ctx.moveTo(-3, -7); ctx.lineTo(-1, -3); ctx.stroke();
        break;
      }
      case "hills": {
        ctx.strokeStyle = dark; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(-5, 4, 6, Math.PI, 0); ctx.stroke();
        ctx.beginPath(); ctx.arc(6, 6, 5, Math.PI, 0); ctx.stroke();
        break;
      }
      case "urban": {
        ctx.fillStyle = dark;
        ctx.fillRect(-9, -7, 6, 6); ctx.fillRect(0, -9, 5, 8);
        ctx.fillRect(-4, 2, 7, 5); ctx.fillRect(6, -2, 5, 7);
        ctx.fillStyle = light;
        ctx.fillRect(-8, -6, 2, 2); ctx.fillRect(1, -7, 2, 2); ctx.fillRect(-2, 3, 2, 2);
        break;
      }
      case "marsh": {
        ctx.strokeStyle = dark; ctx.lineWidth = 1;
        for (let i = -1; i <= 1; i++) {
          ctx.beginPath(); ctx.moveTo(i * 8 - 4, i * 4 + 2); ctx.lineTo(i * 8 + 4, i * 4 + 2); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(i * 8, i * 4 - 2); ctx.lineTo(i * 8, i * 4 + 2); ctx.stroke();
        }
        break;
      }
      case "river": case "coast": case "sea": {
        ctx.strokeStyle = terr.id === "river" ? "rgba(190,220,240,0.35)" : "rgba(190,220,240,0.22)";
        ctx.lineWidth = 1.2;
        const t = this.time * 1.2 + n * 6.28;
        for (let i = -1; i <= 1; i++) {
          const y = i * 8 + Math.sin(t + i) * 1.5;
          ctx.beginPath();
          ctx.moveTo(-10, y);
          ctx.quadraticCurveTo(-5, y - 2.5, 0, y);
          ctx.quadraticCurveTo(5, y + 2.5, 10, y);
          ctx.stroke();
        }
        break;
      }
    }
    ctx.restore();
  },

  drawRoads(fog) {
    const ctx = this.ctx;
    ctx.strokeStyle = "rgba(35,32,25,0.8)";
    ctx.lineWidth = this.size * 0.28;
    ctx.lineCap = "round";
    for (let r = 0; r < Game.map.h; r++) {
      for (let c = 0; c < Game.map.w; c++) {
        const h = { c, r };
        if (Game.map.ch(h) !== "r") continue;
        const p = HEX.pixel(h, this.size);
        let linked = false;
        for (const nb of HEX.neighbors(h)) {
          if (!Game.map.inBounds(nb) || Game.map.ch(nb) !== "r") continue;
          if (nb.r < r || (nb.r === r && nb.c < c)) continue; // draw each edge once
          const q = HEX.pixel(nb, this.size);
          ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke();
          linked = true;
        }
        if (!linked) { ctx.beginPath(); ctx.arc(p.x, p.y, this.size * 0.15, 0, 7); ctx.stroke(); }
      }
    }
    // center dashes
    ctx.strokeStyle = "rgba(210,200,150,0.35)";
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 5]);
    for (let r = 0; r < Game.map.h; r++) {
      for (let c = 0; c < Game.map.w; c++) {
        const h = { c, r };
        if (Game.map.ch(h) !== "r") continue;
        const p = HEX.pixel(h, this.size);
        for (const nb of HEX.neighbors(h)) {
          if (!Game.map.inBounds(nb) || Game.map.ch(nb) !== "r") continue;
          if (nb.r < r || (nb.r === r && nb.c < c)) continue;
          const q = HEX.pixel(nb, this.size);
          ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke();
        }
      }
    }
    ctx.setLineDash([]);
  },

  drawObjectives(fog) {
    const ctx = this.ctx;
    for (const o of Game.objectives) {
      const p = HEX.pixel(o, this.size);
      const col = o.owner ? this.sideColor(o.owner) : "#8a8f96";
      // banner pole
      ctx.strokeStyle = "rgba(0,0,0,0.6)";
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(p.x - 8, p.y + 4); ctx.lineTo(p.x - 8, p.y - 14); ctx.stroke();
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(p.x - 8, p.y - 14); ctx.lineTo(p.x + 6, p.y - 11); ctx.lineTo(p.x - 8, p.y - 7);
      ctx.closePath(); ctx.fill();
      if (o.critical) {
        ctx.strokeStyle = "#e8c35a"; ctx.lineWidth = 1.2; ctx.stroke();
      }
      // name plate
      ctx.font = "600 9px system-ui, sans-serif";
      const wTxt = ctx.measureText(o.name).width;
      ctx.fillStyle = "rgba(10,12,16,0.72)";
      ctx.fillRect(p.x - wTxt / 2 - 4, p.y + this.size * 0.52, wTxt + 8, 12);
      ctx.fillStyle = o.critical ? "#e8c35a" : "#cfd6dd";
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(o.name, p.x, p.y + this.size * 0.52 + 6);
    }
  },

  /* ---------------- overlays ---------------- */

  drawOverlays() {
    const ctx = this.ctx;
    const ov = this.overlay;
    if (ov.reach) {
      for (const [k] of ov.reach) {
        const h = HEX.fromKey(k);
        if (!Game.canStopAt(this.selected, h)) continue;
        const p = HEX.pixel(h, this.size);
        this.hexPoly(ctx, p.x, p.y, this.size - 2);
        ctx.fillStyle = "rgba(120,190,255,0.18)";
        ctx.fill();
        ctx.strokeStyle = "rgba(120,190,255,0.35)";
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }
    const pulse = 0.6 + Math.sin(this.time * 5) * 0.25;
    for (const t of ov.targets || []) {
      const p = HEX.pixel(t, this.size);
      this.hexPoly(ctx, p.x, p.y, this.size - 3);
      ctx.strokeStyle = `rgba(255,90,70,${pulse})`;
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }
    for (const h of ov.spots || []) {
      const p = HEX.pixel(h, this.size);
      this.hexPoly(ctx, p.x, p.y, this.size - 3);
      ctx.strokeStyle = `rgba(110,230,140,${pulse})`;
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }
    if (ov.missionTargets) {
      for (const t of ov.missionTargets) {
        const p = HEX.pixel(t, this.size);
        ctx.strokeStyle = `rgba(255,180,60,${pulse})`;
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(p.x, p.y, this.size * 0.62, 0, 7); ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(p.x - this.size * 0.8, p.y); ctx.lineTo(p.x - this.size * 0.45, p.y);
        ctx.moveTo(p.x + this.size * 0.45, p.y); ctx.lineTo(p.x + this.size * 0.8, p.y);
        ctx.moveTo(p.x, p.y - this.size * 0.8); ctx.lineTo(p.x, p.y - this.size * 0.45);
        ctx.moveTo(p.x, p.y + this.size * 0.45); ctx.lineTo(p.x, p.y + this.size * 0.8);
        ctx.stroke();
      }
    }
    if (ov.path && ov.path.length) {
      ctx.strokeStyle = "rgba(220,240,255,0.75)";
      ctx.lineWidth = 2.5;
      ctx.setLineDash([6, 5]);
      ctx.beginPath();
      const st = HEX.pixel(this.selected, this.size);
      ctx.moveTo(st.x, st.y);
      for (const h of ov.path) { const p = HEX.pixel(h, this.size); ctx.lineTo(p.x, p.y); }
      ctx.stroke();
      ctx.setLineDash([]);
      const end = HEX.pixel(ov.path[ov.path.length - 1], this.size);
      ctx.fillStyle = "rgba(220,240,255,0.85)";
      ctx.beginPath(); ctx.arc(end.x, end.y, 3.5, 0, 7); ctx.fill();
    }
    if (this.selected && !this.selected.embarked) {
      const p = HEX.pixel(this.selected, this.size);
      this.hexPoly(ctx, p.x, p.y, this.size - 1.5);
      ctx.strokeStyle = `rgba(255,255,255,${0.55 + Math.sin(this.time * 4) * 0.25})`;
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }
    if (ov.hover) {
      const p = HEX.pixel(ov.hover, this.size);
      this.hexPoly(ctx, p.x, p.y, this.size - 1);
      ctx.strokeStyle = "rgba(255,255,255,0.35)";
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  },

  /* ---------------- units ---------------- */

  unitPos(u) {
    if (u.anim) {
      const t = (performance.now() - u.anim.t0) / u.anim.dur;
      if (t >= 1) { u.anim = null; }
      else {
        const path = u.anim.path;
        const ft = t * (path.length - 1);
        const i = Math.min(path.length - 2, Math.floor(ft));
        const f = ft - i;
        return {
          x: path[i].x + (path[i + 1].x - path[i].x) * f,
          y: path[i].y + (path[i + 1].y - path[i].y) * f,
        };
      }
    }
    return HEX.pixel(u, this.size);
  },

  drawUnit(u) {
    const ctx = this.ctx;
    const p = this.unitPos(u);
    const s = this.size;
    const w = s * 1.42, hgt = s * 1.08;
    const t = Game.type(u);
    const own = u.side === Game.playerSide;
    const done = own && (u.fired || (u.moved && u.mp <= 0)) && Game.phase === "player";

    ctx.save();
    ctx.translate(p.x, p.y);
    if (done) ctx.globalAlpha = 0.72;

    // counter plate
    ctx.fillStyle = this.sideColor(u.side, done);
    ctx.strokeStyle = "rgba(12,14,18,0.9)";
    ctx.lineWidth = 1.5;
    this.roundRect(ctx, -w / 2, -hgt / 2, w, hgt, 4);
    ctx.fill(); ctx.stroke();
    ctx.strokeStyle = "rgba(255,255,255,0.75)";
    ctx.lineWidth = 1;
    if (t.traits.stealth) ctx.setLineDash([3, 2]);
    this.roundRect(ctx, -w / 2 + 1.5, -hgt / 2 + 1.5, w - 3, hgt - 3, 3);
    ctx.stroke();
    ctx.setLineDash([]);

    this.drawSymbol(ctx, t.symbol, w * 0.62, hgt * 0.5);

    // short designator
    ctx.font = `600 ${Math.max(6, s * 0.22)}px system-ui, sans-serif`;
    ctx.fillStyle = "rgba(255,255,255,0.9)";
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(t.short, 0, hgt * 0.28);

    // hp bar
    const bw = w * 0.74;
    ctx.fillStyle = "rgba(0,0,0,0.45)";
    ctx.fillRect(-bw / 2, hgt / 2 - 4, bw, 3);
    const frac = u.hp / 10;
    ctx.fillStyle = frac > 0.6 ? "#7ed07e" : frac > 0.3 ? "#e0c060" : "#e06050";
    ctx.fillRect(-bw / 2, hgt / 2 - 4, bw * frac, 3);

    // experience pips
    ctx.fillStyle = "#f2d67c";
    for (let i = 0; i < u.exp; i++) {
      ctx.beginPath(); ctx.arc(-w / 2 + 5 + i * 5, -hgt / 2 + 5, 1.6, 0, 7); ctx.fill();
    }
    // entrench chevrons
    if (u.entrench > 0) {
      ctx.strokeStyle = "#d8e2ea"; ctx.lineWidth = 1.4;
      for (let i = 0; i < u.entrench; i++) {
        const y = hgt / 2 + 3 + i * 3;
        ctx.beginPath(); ctx.moveTo(-6, y + 2); ctx.lineTo(0, y); ctx.lineTo(6, y + 2); ctx.stroke();
      }
    }
    // out of supply
    if (!u.supplied) {
      ctx.fillStyle = "#f2c14e";
      ctx.font = `bold ${s * 0.4}px system-ui, sans-serif`;
      ctx.fillText("!", w / 2 - 4, -hgt / 2 + 5);
    }
    // cargo count
    if (u.cargo && u.cargo.length) {
      ctx.fillStyle = "rgba(255,255,255,0.92)";
      ctx.font = `bold ${s * 0.26}px system-ui, sans-serif`;
      ctx.fillText("▲" + u.cargo.length, w / 2 - 7, hgt / 2 - 9);
    }
    ctx.restore();
  },

  roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  },

  /* NATO-style symbols inside a box of width bw, height bh, centered slightly above middle */
  drawSymbol(ctx, sym, bw, bh) {
    const x = -bw / 2, y = -bh / 2 - bh * 0.14, w = bw, h = bh * 0.8;
    ctx.strokeStyle = "rgba(255,255,255,0.95)";
    ctx.fillStyle = "rgba(255,255,255,0.95)";
    ctx.lineWidth = 1.6;
    const oval = () => {
      ctx.beginPath();
      ctx.ellipse(x + w / 2, y + h / 2, w * 0.32, h * 0.34, 0, 0, 7);
      ctx.stroke();
    };
    const cross = () => {
      ctx.beginPath();
      ctx.moveTo(x + w * 0.12, y + h * 0.1); ctx.lineTo(x + w * 0.88, y + h * 0.9);
      ctx.moveTo(x + w * 0.88, y + h * 0.1); ctx.lineTo(x + w * 0.12, y + h * 0.9);
      ctx.stroke();
    };
    switch (sym) {
      case "inf": cross(); break;
      case "mech": cross(); oval(); break;
      case "armor": oval(); break;
      case "recon":
        ctx.beginPath();
        ctx.moveTo(x + w * 0.12, y + h * 0.9); ctx.lineTo(x + w * 0.88, y + h * 0.1);
        ctx.stroke();
        break;
      case "arty":
        ctx.beginPath(); ctx.arc(x + w / 2, y + h / 2, h * 0.18, 0, 7); ctx.fill();
        break;
      case "mlrs":
        ctx.beginPath(); ctx.arc(x + w / 2, y + h * 0.62, h * 0.16, 0, 7); ctx.fill();
        ctx.beginPath();
        ctx.moveTo(x + w * 0.3, y + h * 0.42); ctx.lineTo(x + w * 0.5, y + h * 0.12); ctx.lineTo(x + w * 0.7, y + h * 0.42);
        ctx.stroke();
        break;
      case "sam":
        ctx.beginPath();
        ctx.arc(x + w / 2, y + h * 1.05, h * 0.85, Math.PI * 1.15, Math.PI * 1.85);
        ctx.stroke();
        break;
      case "aa":
        ctx.beginPath();
        ctx.arc(x + w / 2, y + h * 1.05, h * 0.85, Math.PI * 1.15, Math.PI * 1.85);
        ctx.stroke();
        ctx.beginPath(); ctx.arc(x + w / 2, y + h * 0.55, h * 0.13, 0, 7); ctx.fill();
        break;
      case "heli":
        ctx.beginPath();
        ctx.moveTo(x + w * 0.15, y + h * 0.2); ctx.lineTo(x + w * 0.5, y + h * 0.5);
        ctx.lineTo(x + w * 0.15, y + h * 0.8); ctx.closePath(); ctx.fill();
        ctx.beginPath();
        ctx.moveTo(x + w * 0.85, y + h * 0.2); ctx.lineTo(x + w * 0.5, y + h * 0.5);
        ctx.lineTo(x + w * 0.85, y + h * 0.8); ctx.closePath(); ctx.fill();
        break;
      case "sf":
        ctx.beginPath();
        ctx.moveTo(x + w / 2, y + h * 0.08); ctx.lineTo(x + w / 2, y + h * 0.92);
        ctx.moveTo(x + w * 0.3, y + h * 0.3); ctx.lineTo(x + w * 0.7, y + h * 0.3);
        ctx.stroke();
        cross();
        break;
      case "eng":
        ctx.beginPath();
        ctx.moveTo(x + w * 0.2, y + h * 0.3); ctx.lineTo(x + w * 0.8, y + h * 0.3);
        ctx.moveTo(x + w * 0.2, y + h * 0.3); ctx.lineTo(x + w * 0.2, y + h * 0.75);
        ctx.moveTo(x + w * 0.5, y + h * 0.3); ctx.lineTo(x + w * 0.5, y + h * 0.75);
        ctx.moveTo(x + w * 0.8, y + h * 0.3); ctx.lineTo(x + w * 0.8, y + h * 0.75);
        ctx.stroke();
        break;
      case "hq":
        ctx.font = `bold ${h * 0.62}px system-ui, sans-serif`;
        ctx.textAlign = "center"; ctx.textBaseline = "middle";
        ctx.fillText("HQ", x + w / 2, y + h / 2);
        break;
      case "ship":
        ctx.beginPath();
        ctx.moveTo(x + w * 0.1, y + h * 0.45);
        ctx.lineTo(x + w * 0.9, y + h * 0.45);
        ctx.lineTo(x + w * 0.72, y + h * 0.8);
        ctx.lineTo(x + w * 0.28, y + h * 0.8);
        ctx.closePath(); ctx.stroke();
        ctx.fillRect(x + w * 0.42, y + h * 0.15, w * 0.16, h * 0.3);
        break;
      case "lst":
        ctx.beginPath();
        ctx.moveTo(x + w * 0.08, y + h * 0.45);
        ctx.lineTo(x + w * 0.92, y + h * 0.45);
        ctx.lineTo(x + w * 0.74, y + h * 0.8);
        ctx.lineTo(x + w * 0.26, y + h * 0.8);
        ctx.closePath(); ctx.stroke();
        ctx.strokeRect(x + w * 0.3, y + h * 0.12, w * 0.4, h * 0.3);
        break;
    }
  },

  /* ---------------- effects ---------------- */

  animMove(u, pathHexes) {
    const px = [HEX.pixel({ c: u.animFromC !== undefined ? u.animFromC : u.c, r: u.animFromR !== undefined ? u.animFromR : u.r }, this.size)];
    const path = pathHexes.map(h => HEX.pixel(h, this.size));
    u.anim = { path: px.concat(path), t0: performance.now(), dur: Math.max(180, 110 * path.length) };
  },

  addTracer(from, to, color) {
    const a = HEX.pixel(from, this.size), b = HEX.pixel(to, this.size);
    this.fx.push({ kind: "tracer", a, b, t: 0, dur: 0.28, color: color || "#ffd27c" });
  },

  addBoom(hex, big) {
    const p = HEX.pixel(hex, this.size);
    const parts = [];
    const n = big ? 26 : 14;
    for (let i = 0; i < n; i++) {
      const ang = Math.random() * 6.283, sp = 30 + Math.random() * (big ? 120 : 70);
      parts.push({ x: p.x, y: p.y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, life: 0.5 + Math.random() * 0.4 });
    }
    this.fx.push({ kind: "boom", p, parts, t: 0, dur: big ? 1.0 : 0.7, big });
  },

  addFloat(hex, text, color) {
    const p = HEX.pixel(hex, this.size);
    this.fx.push({ kind: "float", x: p.x, y: p.y - this.size * 0.5, text, color, t: 0, dur: 1.2 });
  },

  drawFx(dt) {
    const ctx = this.ctx;
    for (const f of this.fx) {
      f.t += dt;
      const k = f.t / f.dur;
      if (k >= 1) continue;
      if (f.kind === "tracer") {
        const x = f.a.x + (f.b.x - f.a.x) * k, y = f.a.y + (f.b.y - f.a.y) * k;
        ctx.strokeStyle = f.color;
        ctx.lineWidth = 2;
        ctx.globalAlpha = 1 - k * 0.4;
        ctx.beginPath();
        ctx.moveTo(x - (f.b.x - f.a.x) * 0.06, y - (f.b.y - f.a.y) * 0.06);
        ctx.lineTo(x, y);
        ctx.stroke();
        ctx.globalAlpha = 1;
      } else if (f.kind === "boom") {
        ctx.globalAlpha = 1 - k;
        ctx.strokeStyle = f.big ? "#ffb45a" : "#ffd27c";
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(f.p.x, f.p.y, k * (f.big ? 34 : 20), 0, 7); ctx.stroke();
        for (const pt of f.parts) {
          pt.x += pt.vx * dt; pt.y += pt.vy * dt;
          pt.vx *= 0.92; pt.vy *= 0.92;
          if (f.t < pt.life) {
            ctx.fillStyle = Math.random() > 0.4 ? "#ffcf7a" : "#e86a3a";
            ctx.fillRect(pt.x - 1.5, pt.y - 1.5, 3, 3);
          }
        }
        ctx.globalAlpha = 1;
      } else if (f.kind === "float") {
        ctx.globalAlpha = 1 - k * k;
        ctx.font = "bold 13px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.fillStyle = "rgba(0,0,0,0.7)";
        ctx.fillText(f.text, f.x + 1, f.y - k * 22 + 1);
        ctx.fillStyle = f.color;
        ctx.fillText(f.text, f.x, f.y - k * 22);
        ctx.globalAlpha = 1;
      }
    }
    this.fx = this.fx.filter(f => f.t < f.dur);
  },

  drawWeather(rect) {
    const ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    if (Game.weather === "overcast") {
      ctx.fillStyle = "rgba(90,100,115,0.12)";
      ctx.fillRect(0, 0, rect.width, rect.height);
    } else if (Game.weather === "storm") {
      ctx.fillStyle = "rgba(40,48,62,0.25)";
      ctx.fillRect(0, 0, rect.width, rect.height);
      ctx.strokeStyle = "rgba(180,200,225,0.25)";
      ctx.lineWidth = 1;
      const t = (this.time * 500) % 40;
      for (let i = 0; i < 60; i++) {
        const x = (i * 97 + t * 2) % rect.width;
        const y = (i * 61 + t * 9) % rect.height;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 3, y + 12); ctx.stroke();
      }
    }
  },
};
