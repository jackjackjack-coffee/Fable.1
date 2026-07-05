/* ui.js — screens, HUD panels, input handling, AI turn pacing, tutorial tips. */
"use strict";

const UI = {
  sel: null,            // selected unit
  mode: "normal",       // 'normal' | 'mission' | 'disembark'
  missionKind: null,
  disembarkUnit: null,
  busy: false,          // AI turn in progress
  hoverHex: null,

  $(id) { return document.getElementById(id); },

  show(screen) {
    for (const s of document.querySelectorAll(".screen")) s.classList.remove("active");
    this.$("screen-" + screen).classList.add("active");
    if (screen === "game") Render.resize();
  },

  /* ================= menu & scenario select ================= */

  initMenus() {
    this.$("btn-campaign").onclick = () => { SFX.play("click"); this.buildScenarioCards(); this.show("select"); };
    this.$("btn-continue").onclick = () => {
      SFX.play("click");
      if (Game.loadSave()) { this.enterGame(true); }
    };
    this.$("btn-help-menu").onclick = () => { SFX.play("click"); this.$("help-modal").classList.add("open"); };
    this.$("btn-back-menu").onclick = () => { SFX.play("click"); this.refreshMenu(); this.show("menu"); };
    this.$("btn-back-select").onclick = () => { SFX.play("click"); this.show("select"); };
    this.$("btn-help-close").onclick = () => this.$("help-modal").classList.remove("open");
    this.$("help-modal").addEventListener("click", e => {
      if (e.target === this.$("help-modal")) this.$("help-modal").classList.remove("open");
    });
    this.refreshMenu();
  },

  refreshMenu() {
    this.$("btn-continue").style.display = Game.hasSave() ? "" : "none";
  },

  buildScenarioCards() {
    const wrap = this.$("scenario-cards");
    wrap.innerHTML = "";
    SCENARIOS.forEach((s, i) => {
      const card = document.createElement("div");
      card.className = "scn-card";
      const nUnits = side => s.units.filter(u => u.s === side).length;
      card.innerHTML = `
        <div class="scn-num">${String(i + 1).padStart(2, "0")}</div>
        <h3>${s.name}</h3>
        <div class="scn-sub">${s.sub}</div>
        <p>${s.briefing.slice(0, 130)}…</p>
        <div class="scn-meta">
          <span>${s.turns} turns</span>
          <span>${nUnits("BLUE")}v${nUnits("RED")} units</span>
          <span>${s.theme}</span>
          ${i === 0 ? '<span class="tag-tut">TUTORIAL</span>' : ""}
        </div>`;
      card.onclick = () => { SFX.play("click"); this.openBriefing(s); };
      wrap.appendChild(card);
    });
  },

  openBriefing(s) {
    this.briefScn = s;
    this.chosenSide = s.recommended || "BLUE";
    this.chosenDiff = "regular";
    const oob = side => {
      const counts = {};
      const add = t => { const st = UNIT_TYPES[t].short; counts[st] = (counts[st] || 0) + 1; };
      for (const u of s.units.filter(x => x.s === side)) { add(u.t); (u.cargo || []).forEach(c => add(c.t)); }
      return Object.entries(counts).map(([k, v]) => `${v}× ${k}`).join(", ");
    };
    this.$("briefing-content").innerHTML = `
      <h2>${s.name}</h2>
      <div class="scn-sub">${s.sub}</div>
      <p class="brief-text">${s.briefing}</p>
      <div class="brief-cols">
        <div>
          <h4 class="side-blue">${s.sides.BLUE.name}</h4>
          <div class="oob">${oob("BLUE")}</div>
        </div>
        <div>
          <h4 class="side-red">${s.sides.RED.name}</h4>
          <div class="oob">${oob("RED")}</div>
        </div>
      </div>
      <h4>Objectives</h4>
      <ul class="brief-objs">
        ${s.objectives.map(o => `<li><b>${o.name}</b> — ${o.vp} VP${o.cp ? `, +${o.cp} CP/turn` : ""}${o.critical ? ' <span class="crit">DECISIVE</span>' : ""}</li>`).join("")}
      </ul>`;
    this.renderSideToggle();
    this.renderDiffToggle();
    this.show("briefing");
    this.$("btn-begin").onclick = () => {
      SFX.play("click");
      Game.newGame(s.id, this.chosenSide, this.chosenDiff);
      this.enterGame(false);
    };
  },

  renderSideToggle() {
    const s = this.briefScn;
    const el = this.$("side-toggle");
    el.innerHTML = "";
    for (const side of SIDES) {
      const b = document.createElement("button");
      b.className = "toggle-btn " + (side === "BLUE" ? "tb-blue" : "tb-red") + (this.chosenSide === side ? " on" : "");
      b.textContent = s.sides[side].name + (s.recommended === side ? " ★" : "");
      b.onclick = () => { SFX.play("click"); this.chosenSide = side; this.renderSideToggle(); };
      el.appendChild(b);
    }
  },

  renderDiffToggle() {
    const el = this.$("difficulty-sel");
    el.innerHTML = "";
    for (const [key, d] of Object.entries(DIFFICULTY)) {
      const b = document.createElement("button");
      b.className = "toggle-btn" + (this.chosenDiff === key ? " on" : "");
      b.textContent = d.label;
      b.onclick = () => { SFX.play("click"); this.chosenDiff = key; this.renderDiffToggle(); };
      el.appendChild(b);
    }
  },

  /* ================= entering / leaving the game ================= */

  enterGame(fromSave) {
    clearTimeout(this._overTimer);
    this.sel = null;
    this.mode = "normal";
    this.busy = false;
    this.show("game");
    Render.resize();
    Render.fitMap();
    Render.selected = null;
    Render.overlay = { reach: null, targets: [], spots: [], missionTargets: null, path: null, hover: null };
    this.refreshAll();
    this.showTip();
    // center on our forces only when the map doesn't already fit the screen
    const rect = Render.canvas.getBoundingClientRect();
    const mp = Render.mapPixelSize();
    if (mp.w * Render.view.scale > rect.width || mp.h * Render.view.scale > rect.height) {
      const first = Game.sideUnits(Game.playerSide)[0];
      if (first) Render.centerOn(first, true);
    }
    // if the player commands RED, the BLUE AI moves first on a fresh game
    if (!fromSave && Game.playerSide === "RED") {
      this.runAiTurn(() => { /* player turn begins */ });
    } else {
      Game.save();
    }
  },

  quitToMenu() {
    if (Game.active && !Game.over) Game.save();
    Game.active = false;
    this.refreshMenu();
    this.show("menu");
  },

  /* ================= HUD refresh ================= */

  refreshAll() {
    this.refreshTopBar();
    this.refreshUnitPanel();
    this.refreshObjectives();
    this.refreshSupport();
    this.refreshLog();
  },

  refreshTopBar() {
    if (!Game.active) return;
    const s = Game.scenario;
    this.$("turn-label").textContent = `TURN ${Math.min(Game.turn, s.turns)} / ${s.turns}`;
    const wIcon = Game.weather === "clear" ? "☀" : Game.weather === "overcast" ? "☁" : "⛈";
    this.$("weather-label").textContent = `${wIcon} ${Game.weather.toUpperCase()}`;
    this.$("cp-label").textContent = `CP ${Game.cp[Game.playerSide]}`;
    this.$("vp-label").innerHTML =
      `<span class="side-blue">${Game.vp("BLUE")}</span> VP <span class="side-red">${Game.vp("RED")}</span>`;
    this.$("btn-endturn").disabled = this.busy || !!Game.over;
    this.$("btn-endturn").textContent = this.busy ? "ENEMY TURN…" : "END TURN";
  },

  refreshUnitPanel() {
    const el = this.$("unit-panel");
    const u = this.sel;
    if (!u || u.hp <= 0) {
      el.innerHTML = `<div class="panel-empty">No unit selected.<br><span>Click one of your units.</span></div>`;
      return;
    }
    const t = Game.type(u);
    const rows = [
      ["vs Soft / Hard", `${t.att.soft} / ${t.att.hard}`],
      ["vs Air / Naval", `${t.att.air} / ${t.att.naval}`],
      ["Defense", t.def],
      ["Range", t.range], ["Movement", `${u.mp.toFixed(1)} / ${t.mp}`],
      ["Sight", t.sight],
      ["Experience", EXP_NAMES[u.exp]],
      ["Dug in", u.entrench > 0 ? "+" + (u.entrench * 10) + "%" : "—"],
      ["Supply", u.supplied ? "In supply" : "CUT OFF (-40%)"],
    ];
    let cargoHtml = "";
    if (t.traits.transport) {
      cargoHtml = `<div class="cargo-box"><b>Cargo ${u.cargo.length}/${t.traits.transport}</b>`;
      for (const cu of u.cargo) {
        cargoHtml += `<button class="cargo-chip" data-cid="${cu.id}">▲ ${cu.name} — land</button>`;
      }
      cargoHtml += `</div>`;
    }
    el.innerHTML = `
      <div class="up-name ${u.side === "BLUE" ? "side-blue" : "side-red"}">${u.name}</div>
      <div class="up-type">${t.name} · ${Game.scenario.sides[u.side].name}</div>
      <div class="hp-row"><div class="hp-bar"><div style="width:${u.hp * 10}%"></div></div><span>${u.hp}/10</span></div>
      <table class="up-stats">${rows.map(r => `<tr><td>${r[0]}</td><td>${r[1]}</td></tr>`).join("")}</table>
      <div class="up-desc">${t.desc}</div>
      ${cargoHtml}
      ${u.fired ? '<div class="up-flag">Has attacked this turn</div>' : ""}`;
    el.querySelectorAll(".cargo-chip").forEach(btn => {
      btn.onclick = () => {
        const cu = u.cargo.find(x => x.id === +btn.dataset.cid);
        if (cu) this.startDisembark(u, cu);
      };
    });
  },

  refreshTerrainPanel(hex) {
    const el = this.$("terrain-panel");
    if (!hex || !Game.hexExplored(Game.playerSide, hex)) { el.innerHTML = ""; return; }
    const t = Game.map.terrain(hex);
    const o = Game.objAt(hex.c, hex.r);
    let html = `<b>${t.name}</b> <span class="dim">(${hex.c},${hex.r})</span>`;
    html += `<div class="dim">Defense ${t.def >= 0 ? "+" : ""}${Math.round(t.def * 100)}%</div>`;
    if (o) html += `<div>⚑ <b>${o.name}</b> — ${o.vp} VP${o.cp ? `, +${o.cp} CP` : ""} · ${o.owner ? Game.scenario.sides[o.owner].name : "uncontrolled"}</div>`;
    const enemy = Game.unitAt(hex.c, hex.r);
    if (enemy && enemy.side !== Game.playerSide && Game.unitVisibleTo(enemy, Game.playerSide)) {
      html += `<div class="side-red">${enemy.name} (${Game.type(enemy).short}) — str ${enemy.hp}</div>`;
      if (this.sel && !this.sel.fired && Game.attackTargets(this.sel).includes(enemy)) {
        const est = Game.estimateCombat(this.sel, enemy);
        html += `<div class="dim">Est: ~${est.toDef.toFixed(1)} dmg dealt, ~${est.toAtt.toFixed(1)} taken</div>`;
      }
    }
    el.innerHTML = html;
  },

  refreshObjectives() {
    const el = this.$("objectives-list");
    el.innerHTML = Game.objectives.map(o => {
      const cls = o.owner === "BLUE" ? "obj-blue" : o.owner === "RED" ? "obj-red" : "obj-neutral";
      return `<div class="obj-row ${cls}"><span class="obj-dot"></span>${o.name}<span class="obj-vp">${o.vp}${o.critical ? "★" : ""}</span></div>`;
    }).join("");
  },

  refreshSupport() {
    const el = this.$("support-buttons");
    el.innerHTML = "";
    for (const [kind, m] of Object.entries(MISSIONS)) {
      const btn = document.createElement("button");
      btn.className = "support-btn" + (this.mode === "mission" && this.missionKind === kind ? " on" : "");
      const blocked = (kind === "airstrike" || kind === "sead") && Game.weather === "storm";
      btn.disabled = this.busy || !!Game.over || Game.cp[Game.playerSide] < m.cp || blocked;
      btn.innerHTML = `<b>${m.name}</b><span>${m.cp} CP${blocked ? " · grounded by storm" : ""}</span>`;
      btn.title = m.desc;
      btn.onclick = () => { SFX.play("click"); this.startMission(kind); };
      el.appendChild(btn);
    }
  },

  refreshLog() {
    const el = this.$("combat-log");
    el.innerHTML = Game.log.slice(-30).map(l => {
      const cls = l.side === "BLUE" ? "log-blue" : l.side === "RED" ? "log-red" : "log-sys";
      return `<div class="${cls}"><span>T${l.turn}</span> ${l.text}</div>`;
    }).join("");
    el.scrollTop = el.scrollHeight;
  },

  hint(text) { this.$("hint-bar").textContent = text; },

  toast(text, cls) {
    const el = this.$("toast");
    el.textContent = text;
    el.className = "show " + (cls || "");
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => el.className = "", 2600);
  },

  showTip() {
    const s = Game.scenario;
    const box = this.$("tip-box");
    if (s && s.tips && s.tips[Game.turn] && !Game.over) {
      this.$("tip-text").textContent = s.tips[Game.turn];
      box.classList.add("open");
    } else {
      box.classList.remove("open");
    }
  },

  /* ================= selection & orders ================= */

  select(u) {
    this.cancelModes();
    this.sel = u;
    Render.selected = u;
    if (u && !u.embarked) {
      const reach = u.mp > 0 && !this.busy ? Game.computeReach(u) : null;
      Render.overlay.reach = reach;
      Render.overlay.targets = this.busy ? [] : Game.attackTargets(u);
      Render.overlay.spots = [];
      this._reach = reach;
    } else {
      Render.overlay.reach = null;
      Render.overlay.targets = [];
      Render.overlay.spots = [];
      this._reach = null;
    }
    this.refreshUnitPanel();
    if (u) {
      const t = Game.type(u);
      let h = `${u.name}: click a highlighted hex to move, a red-ringed enemy to attack.`;
      if (t.traits.transport && u.cargo.length) h = `${u.name}: use the cargo buttons to land troops on adjacent shores.`;
      this.hint(h);
    } else this.hint("Click a unit to select it. E = end turn, N = next unit.");
  },

  cancelModes() {
    this.mode = "normal";
    this.missionKind = null;
    this.disembarkUnit = null;
    Render.overlay.missionTargets = null;
    Render.overlay.spots = [];
    Render.overlay.path = null;
    this.refreshSupport();
  },

  startMission(kind) {
    if (this.busy || Game.over) return;
    const m = MISSIONS[kind];
    if (Game.cp[Game.playerSide] < m.cp) return;
    this.mode = "mission";
    this.missionKind = kind;
    const targets = Game.missionTargets(kind, Game.playerSide);
    if (kind === "recon") {
      Render.overlay.missionTargets = null;
      this.hint(`${m.name}: click any hex to put a drone on station (${m.cp} CP). Right-click to cancel.`);
    } else if (!targets || !targets.length) {
      this.toast("No valid targets for " + m.name, "warn");
      this.cancelModes();
      return;
    } else {
      Render.overlay.missionTargets = targets;
      this.hint(`${m.name}: click a marked target (${m.cp} CP). Right-click to cancel.`);
    }
    this.refreshSupport();
  },

  startDisembark(lst, cu) {
    const spots = Game.disembarkTargets(lst);
    if (!spots.length) { this.toast("No adjacent landing hex", "warn"); return; }
    this.mode = "disembark";
    this.disembarkUnit = cu;
    Render.overlay.spots = spots;
    this.hint(`Landing ${cu.name}: click a green hex to go ashore. Right-click to cancel.`);
  },

  /* ================= canvas input ================= */

  initCanvas(canvas) {
    let dragging = false, moved = false, lx = 0, ly = 0;

    canvas.addEventListener("mousedown", e => {
      dragging = true; moved = false;
      lx = e.clientX; ly = e.clientY;
    });
    window.addEventListener("mousemove", e => {
      if (dragging) {
        const dx = e.clientX - lx, dy = e.clientY - ly;
        if (Math.abs(dx) + Math.abs(dy) > 4) moved = true;
        if (moved) {
          Render.view.x -= dx / Render.view.scale;
          Render.view.y -= dy / Render.view.scale;
          Render.panTarget = null;
          lx = e.clientX; ly = e.clientY;
        }
      } else if (Game.active) {
        const rect = canvas.getBoundingClientRect();
        const hex = Render.hexAt(e.clientX - rect.left, e.clientY - rect.top);
        this.hoverHex = hex;
        Render.overlay.hover = hex;
        this.refreshTerrainPanel(hex);
        // path preview
        if (hex && this.sel && this._reach && this.mode === "normal" && !this.busy) {
          const k = HEX.key(hex);
          if (this._reach.has(k) && Game.canStopAt(this.sel, hex)) {
            Render.overlay.path = HEX.pathTo(this._reach, this.sel, hex);
          } else Render.overlay.path = null;
        } else Render.overlay.path = null;
      }
    });
    window.addEventListener("mouseup", e => {
      if (!dragging) return;
      dragging = false;
      if (moved) return;
      if (e.target !== canvas) return;
      if (e.button === 2) return;
      const rect = canvas.getBoundingClientRect();
      const hex = Render.hexAt(e.clientX - rect.left, e.clientY - rect.top);
      if (hex && Game.active) this.clickHex(hex);
    });
    canvas.addEventListener("contextmenu", e => {
      e.preventDefault();
      if (this.mode !== "normal") { this.cancelModes(); this.select(this.sel); this.hint("Cancelled."); }
      else this.select(null);
    });
    canvas.addEventListener("wheel", e => {
      e.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const mx = e.clientX - rect.left, my = e.clientY - rect.top;
      const before = { x: mx / Render.view.scale + Render.view.x, y: my / Render.view.scale + Render.view.y };
      Render.view.scale = Math.max(0.4, Math.min(2.4, Render.view.scale * (e.deltaY < 0 ? 1.12 : 0.9)));
      Render.view.x = before.x - mx / Render.view.scale;
      Render.view.y = before.y - my / Render.view.scale;
      Render.panTarget = null;
    }, { passive: false });
  },

  clickHex(hex) {
    if (Game.over || this.busy) return;

    if (this.mode === "mission") {
      this.resolveMissionClick(hex);
      return;
    }
    if (this.mode === "disembark") {
      const spots = Render.overlay.spots;
      if (spots.some(h => h.c === hex.c && h.r === hex.r)) {
        const lst = this.sel;
        Game.disembark(lst, this.disembarkUnit, hex);
        SFX.play("shot");
        Render.addFloat(hex, "LANDED", "#9fe3a8");
        this.cancelModes();
        this.select(lst);
        this.afterAction();
      } else {
        this.cancelModes(); this.select(this.sel);
      }
      return;
    }

    const clicked = Game.unitAt(hex.c, hex.r);

    // attack?
    if (this.sel && clicked && clicked.side !== Game.playerSide &&
        Game.unitVisibleTo(clicked, Game.playerSide) &&
        Game.attackTargets(this.sel).includes(clicked)) {
      this.playerAttack(this.sel, clicked);
      return;
    }
    // select own unit
    if (clicked && clicked.side === Game.playerSide) {
      SFX.play("click");
      this.select(clicked);
      return;
    }
    // move / embark
    if (this.sel && this.sel.side === Game.playerSide && this._reach) {
      const k = HEX.key(hex);
      if (this._reach.has(k) && Game.canStopAt(this.sel, hex)) {
        this.playerMove(this.sel, hex);
        return;
      }
      // embark: clicking an adjacent friendly transport
      if (clicked && Game.canEmbark(this.sel, clicked)) {
        const lst = clicked;
        Game.embark(this.sel, lst);
        SFX.play("click");
        this.select(lst);
        this.afterAction();
        return;
      }
    }
    this.select(null);
  },

  playerMove(u, hex) {
    const from = { c: u.c, r: u.r };
    const events = [];
    const reach = this._reach;
    const path = HEX.pathTo(reach, from, hex);
    const rec = reach.get(HEX.key(hex));
    u.mp = Math.max(0, u.mp - rec.cost);
    if (rec.zoc) u.mp = 0;
    Game.executeMove(u, path, events);
    Render.animMove(Object.assign(u, { animFromC: from.c, animFromR: from.r }), path);
    delete u.animFromC; delete u.animFromR;
    SFX.play("click");
    const contact = events.find(e => e.kind === "contact");
    if (contact) { SFX.play("alert"); this.toast("Contact! Hidden enemy unit spotted.", "warn"); }
    this.select(u);
    this.afterAction();
  },

  playerAttack(att, def) {
    const defHex = { c: def.c, r: def.r };
    Render.addTracer(att, defHex);
    const rep = Game.resolveCombat(att, def);
    SFX.play("shot");
    setTimeout(() => {
      SFX.play("boom");
      Render.addBoom(defHex, rep.killDef);
      Render.addFloat(defHex, "-" + rep.dmgDef, "#ff9078");
      if (rep.dmgAtt > 0) Render.addFloat(att, "-" + rep.dmgAtt, "#ffd27c");
      if (rep.killDef) Render.addFloat(defHex, "DESTROYED", "#ff6a50");
      else if (rep.retreat) Render.addFloat(defHex, "RETREAT", "#ffcf7a");
    }, 200);
    this.select(att.hp > 0 ? att : null);
    this.afterAction();
  },

  resolveMissionClick(hex) {
    const kind = this.missionKind;
    const side = Game.playerSide;
    if (kind === "recon") {
      Game.runMission("recon", side, hex);
      Render.addFloat(hex, "UAV ON STATION", "#9fd6ff");
      SFX.play("click");
    } else if (kind === "resupply") {
      const u = Game.unitAt(hex.c, hex.r);
      if (!u || u.side !== side) { this.toast("Pick a friendly unit", "warn"); return; }
      Game.runMission("resupply", side, u);
      Render.addFloat(hex, "+2 SUPPLY", "#9fe3a8");
      SFX.play("click");
    } else {
      const targets = Render.overlay.missionTargets || [];
      const tgt = targets.find(t => t.c === hex.c && t.r === hex.r);
      if (!tgt) { this.toast("Not a valid target", "warn"); return; }
      const res = Game.runMission(kind, side, tgt);
      SFX.play("boom");
      Render.addBoom(hex, true);
      if (res) Render.addFloat(hex, res.dmg > 0 ? "-" + res.dmg : "MISS", "#ffb45a");
    }
    this.cancelModes();
    this.select(this.sel);
    this.afterAction();
  },

  afterAction() {
    this.refreshAll();
    if (Game.over) this.showGameOver();
  },

  nextUnit() {
    const mine = Game.sideUnits(Game.playerSide)
      .filter(u => (u.mp > 0 && !u.moved) || !u.fired && Game.attackTargets(u).length);
    if (!mine.length) { this.toast("All units have orders", ""); return; }
    const idx = this.sel ? (mine.indexOf(this.sel) + 1) % mine.length : 0;
    const u = mine[idx] || mine[0];
    this.select(u);
    Render.centerOn(u);
  },

  /* ================= turn cycle ================= */

  endTurn() {
    if (this.busy || !Game.active || Game.over) return;
    SFX.play("turn");
    this.select(null);
    this.cancelModes();
    Game.endSide(Game.playerSide);
    this.refreshAll();
    if (Game.over) { this.showGameOver(); return; }
    this.runAiTurn(() => {
      Game.save();
      this.toast(`Turn ${Game.turn} — your orders, Commander.`);
      this.showTip();
    });
  },

  runAiTurn(done) {
    this.busy = true;
    this.refreshTopBar();
    this.hint("Enemy forces are moving…");
    AI.beginTurn();
    const aiSide = Game.aiSide;
    const step = () => {
      if (Game.over) { this.finishAiTurn(done); return; }
      const evt = AI.step(aiSide);
      if (!evt) {
        Game.endSide(aiSide);
        this.finishAiTurn(done);
        return;
      }
      let delay = 50;
      const visible = evt.unit && Game.unitVisibleTo(evt.unit, Game.playerSide);
      if (evt.kind === "attack") {
        const tgtVisible = Game.playerSide !== aiSide; // target is a player unit or visible
        if (visible || tgtVisible) {
          Render.centerOn(evt.target || evt.unit);
          Render.addTracer(evt.unit, evt.target);
          setTimeout(() => {
            SFX.play("boom");
            Render.addBoom({ c: evt.target.c, r: evt.target.r }, evt.report.killDef);
            Render.addFloat({ c: evt.target.c, r: evt.target.r }, "-" + evt.report.dmgDef, "#ff9078");
          }, 180);
          delay = 700;
        }
      } else if (evt.kind === "mission") {
        if (evt.mission !== "recon" && Game.hexExplored(Game.playerSide, evt.hex)) {
          Render.centerOn(evt.hex);
          SFX.play("boom");
          Render.addBoom(evt.hex, true);
          delay = 700;
        }
      } else if (evt.kind === "move" && visible) {
        delay = 260;
      } else if (evt.kind === "disembark" && Game.unitVisibleTo(evt.unit, Game.playerSide)) {
        Render.centerOn(evt.unit);
        Render.addFloat(evt.unit, "LANDING", "#ffb45a");
        SFX.play("alert");
        delay = 600;
      }
      this.refreshAll();
      setTimeout(step, delay);
    };
    setTimeout(step, 350);
  },

  finishAiTurn(done) {
    this.busy = false;
    this.refreshAll();
    if (Game.over) { this.showGameOver(); return; }
    this.hint("Click a unit to select it. E = end turn, N = next unit.");
    if (done) done();
  },

  /* ================= game over ================= */

  showGameOver() {
    try { localStorage.removeItem("flashpoint_save"); } catch (e) {}
    const o = Game.over;
    const win = o.winner === Game.playerSide;
    const draw = !o.winner;
    clearTimeout(this._overTimer);
    this._overTimer = setTimeout(() => {
      if (Game.over !== o) return; // a different game started in the meantime
      this.$("over-title").textContent = draw ? "STALEMATE" : win ? "VICTORY" : "DEFEAT";
      this.$("over-title").className = draw ? "over-draw" : win ? "over-win" : "over-loss";
      const vt = !draw && Game.scenario.victoryText ? Game.scenario.victoryText[o.winner] : "";
      this.$("over-reason").innerHTML = `${o.reason}${vt ? `<br><em>${vt}</em>` : ""}`;
      const st = Game.stats;
      this.$("over-stats").innerHTML = `
        <table>
          <tr><th></th><th class="side-blue">${Game.scenario.sides.BLUE.name}</th><th class="side-red">${Game.scenario.sides.RED.name}</th></tr>
          <tr><td>Units lost</td><td>${st.BLUE.lost}</td><td>${st.RED.lost}</td></tr>
          <tr><td>Damage inflicted</td><td>${st.BLUE.inflicted}</td><td>${st.RED.inflicted}</td></tr>
          <tr><td>Support missions</td><td>${st.BLUE.strikes}</td><td>${st.RED.strikes}</td></tr>
          <tr><td>Victory points</td><td>${Game.vp("BLUE")}</td><td>${Game.vp("RED")}</td></tr>
        </table>`;
      SFX.play(win ? "victory" : "alert");
      this.show("over");
    }, 900);
  },

  /* ================= global wiring ================= */

  initGameControls() {
    this.$("btn-endturn").onclick = () => this.endTurn();
    this.$("btn-next-unit").onclick = () => { SFX.play("click"); this.nextUnit(); };
    this.$("btn-menu").onclick = () => {
      if (confirm("Return to main menu? Progress is auto-saved.")) this.quitToMenu();
    };
    this.$("btn-help").onclick = () => this.$("help-modal").classList.add("open");
    this.$("btn-sound").onclick = () => {
      SFX.enabled = !SFX.enabled;
      this.$("btn-sound").textContent = SFX.enabled ? "🔊" : "🔇";
      if (SFX.enabled) SFX.play("click");
    };
    this.$("tip-close").onclick = () => this.$("tip-box").classList.remove("open");
    this.$("btn-again").onclick = () => {
      SFX.play("click");
      Game.newGame(Game.scenario.id, Game.playerSide, Game.difficulty);
      this.enterGame(false);
    };
    this.$("btn-select2").onclick = () => { SFX.play("click"); this.buildScenarioCards(); this.show("select"); };
    this.$("btn-menu2").onclick = () => { SFX.play("click"); this.quitToMenu(); };

    window.addEventListener("keydown", e => {
      if (!Game.active || !this.$("screen-game").classList.contains("active")) return;
      if (e.key === "Escape") {
        if (this.mode !== "normal") { this.cancelModes(); this.select(this.sel); }
        else this.select(null);
      }
      if (e.key === "e" || e.key === "E") this.endTurn();
      if (e.key === "n" || e.key === "N") this.nextUnit();
      if (e.key === "h" || e.key === "H") this.$("help-modal").classList.toggle("open");
    });
  },
};
