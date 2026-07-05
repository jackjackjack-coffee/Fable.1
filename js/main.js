/* main.js — boot: wire up UI, start the render loop. */
"use strict";

window.addEventListener("DOMContentLoaded", () => {
  const canvas = document.getElementById("game-canvas");
  Render.init(canvas);
  UI.initMenus();
  UI.initGameControls();
  UI.initCanvas(canvas);

  let last = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    Render.frame(dt);
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
});
