/**
 * input/pointer-events.js
 * Mouse movement, LMB hold multi-photo webbing, click hit-testing, and visibility/resize listeners.
 */
let lmbDownTime = 0;
let lmbDownX = 0;
let lmbDownY = 0;
let lmbHoldActive = false;
let lmbHoldTimerId = 0;
let lmbDragPrevX = 0;
let lmbDragPrevY = 0;
let lmbDragHoverCard = -1;

function hitTestCardAt(clientX, clientY) {
  for (let i = CARD_COUNT - 1; i >= 0; i--) {
    const idx = drawOrder[i];
    const c = cards[idx];
    const currentScale = c.scale * (1 + audioEnergy * 0.025);
    const halfW = (c.baseW * currentScale) * 0.5;
    const halfH = (c.baseH * currentScale) * 0.5;
    const dx = clientX - (c.cx + c.offsetX);
    const dy = clientY - (c.cy + c.offsetY);
    if (Math.abs(dx) <= halfW && Math.abs(dy) <= halfH) {
      return idx;
    }
  }
  return -1;
}

function hitTestCardAndQueue(clientX, clientY) {
  const idx = hitTestCardAt(clientX, clientY);
  if (idx !== -1 && idx !== lmbDragHoverCard) {
    lmbDragHoverCard = idx;
    enqueueLmbCard(idx);
  } else if (idx === -1) {
    lmbDragHoverCard = -1;
  }
}

/**
 * Samples along the drag segment (x0, y0) -> (x1, y1) so fast mouse sweeps
 * enqueue every numbered card crossed in exact order without skipping.
 */
function sweepDragSegmentAndQueue(x0, y0, x1, y1) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const dist = Math.hypot(dx, dy);
  const step = Math.max(10, 14 * uniformScale);
  const steps = Math.max(1, Math.min(32, Math.ceil(dist / step)));
  for (let s = 1; s <= steps; s++) {
    const t = s / steps;
    hitTestCardAndQueue(x0 + dx * t, y0 + dy * t);
  }
}

function activateLmbHold(clientX, clientY) {
  if (lmbHoldActive) return;
  lmbHoldActive = true;
  isLmbHeld = true;
  lmbDragHoverCard = -1;
  lmbDragPrevX = clientX;
  lmbDragPrevY = clientY;
  clearLmbCardQueue();
  clickEffect.active = false; // Do not show "THWIP!" when holding LMB

  if (config.showSpidey && spidey.initialized) {
    // If LMB is held while Spider-Man is already mid-swing between two cards, attach them
    if (spidey.isSwinging && spidey.originCard >= 0 && spidey.originCard !== spidey.currentCard && activeDragConnIdx < 0) {
      startPhotoWebConnection(spidey.originCard, spidey.currentCard);
    }
    hitTestCardAndQueue(lmbDownX, lmbDownY);
    if (clientX !== lmbDownX || clientY !== lmbDownY) {
      sweepDragSegmentAndQueue(lmbDownX, lmbDownY, clientX, clientY);
    }
  }
}

function triggerSingleClickAction(clickX, clickY) {
  if (!config.showSpidey || !spidey.initialized) return;
  const s = uniformScale * config.spideyScale;

  // 1. Check if the user clicked directly on Chibi Spider-Man
  const distToSpidey = Math.hypot(clickX - spidey.x, clickY - (spidey.y - 12 * s));
  if (distToSpidey <= 28 * s) {
    spidey.flipTimer = 1.0;
    spidey.idleTime = 0;
    spidey.sassyBlend = 0;
    spidey.sitBlend = 0;
    spidey.deepIdleBlend = 0;
    clickEffect.active = true;
    clickEffect.timer = 0;
    clickEffect.isSpideyClick = true;
    return;
  }

  // 2. Check if the user clicked on any image card -> shoot "THWIP!" web & swing there (and done)
  for (let i = CARD_COUNT - 1; i >= 0; i--) {
    const idx = drawOrder[i];
    const c = cards[idx];
    const currentScale = c.scale * (1 + audioEnergy * 0.025);
    const halfW = (c.baseW * currentScale) * 0.5;
    const halfH = (c.baseH * currentScale) * 0.5;
    const dx = clickX - (c.cx + c.offsetX);
    const dy = clickY - (c.cy + c.offsetY);

    if (Math.abs(dx) <= halfW && Math.abs(dy) <= halfH) {
      spidey.facing = (clickX - spidey.x) >= 0 ? 1 : -1;
      clickEffect.active = true;
      clickEffect.timer = 0;
      clickEffect.isSpideyClick = false;
      clickEffect.targetX = clickX;
      clickEffect.targetY = clickY;
      clickEffect.cardIdx = idx;
      clickEffect.relX = dx / Math.max(1, c.baseW * currentScale);
      clickEffect.relY = dy / Math.max(1, c.baseH * currentScale);

      if (idx !== spidey.currentCard) {
        requestSwingToCard(idx);
      }
      return;
    }
  }
}

function resetPointerInteraction(clearQueue) {
  if (lmbHoldTimerId) {
    clearTimeout(lmbHoldTimerId);
    lmbHoldTimerId = 0;
  }
  lmbDownTime = 0;
  lmbHoldActive = false;
  isLmbHeld = false;
  lastLmbClickCard = -1;
  lmbDragHoverCard = -1;
  if (clearQueue !== false) {
    clearLmbCardQueue();
  }
}

window.addEventListener('mousemove', function (e) {
  if (isWallpaperSuspended()) return;
  if (isPointerActive) {
    const mdx = e.clientX - rawMouseX;
    mouseTravel += Math.abs(mdx) + Math.abs(e.clientY - rawMouseY);
    mouseTravelX += mdx;
  }
  wakeNow();
  rawMouseX = e.clientX;
  rawMouseY = e.clientY;
  timeSinceMouseMove = 0;
  if (!isPointerActive) {
    smoothMouseX = rawMouseX;
    smoothMouseY = rawMouseY;
    isPointerActive = true;
  }

  // Promote LMB press to LMB hold immediately if dragged > 8px
  if (lmbDownTime > 0 && !lmbHoldActive) {
    if (Math.hypot(e.clientX - lmbDownX, e.clientY - lmbDownY) > 8) {
      if (lmbHoldTimerId) {
        clearTimeout(lmbHoldTimerId);
        lmbHoldTimerId = 0;
      }
      activateLmbHold(e.clientX, e.clientY);
    }
  }

  // While holding LMB, sweep along the drag path so fast drags queue every crossed card in exact order
  if (isLmbHeld && config.showSpidey && spidey.initialized) {
    sweepDragSegmentAndQueue(lmbDragPrevX, lmbDragPrevY, e.clientX, e.clientY);
    lmbDragPrevX = e.clientX;
    lmbDragPrevY = e.clientY;
  }
}, { passive: true });

window.addEventListener('mousedown', function (e) {
  if (isWallpaperSuspended()) return;
  wakeNow();
  if (!config.showSpidey || !spidey.initialized) return;
  if (e.button === 0) {
    lmbDownTime = performance.now();
    lmbDownX = e.clientX;
    lmbDownY = e.clientY;
    lmbHoldActive = false;
    if (lmbHoldTimerId) clearTimeout(lmbHoldTimerId);
    lmbHoldTimerId = setTimeout(function () {
      lmbHoldTimerId = 0;
      if (lmbDownTime > 0 && !isWallpaperSuspended()) {
        activateLmbHold(rawMouseX, rawMouseY);
      }
    }, 170);
  }
}, { passive: true });

window.addEventListener('mouseup', function (e) {
  if (e.button === 0) {
    const wasQuickClick = !isWallpaperSuspended() && lmbDownTime > 0 && !lmbHoldActive;
    const wasLmbHold = lmbHoldActive;
    resetPointerInteraction(false);

    if (wasLmbHold && (lmbQueueCount > 0 || spidey.isSwinging || spidey.preJumpTimer > 0)) {
      isWebQueueDraining = true;
    }

    if (wasQuickClick) {
      clearLmbCardQueue();
      triggerSingleClickAction(e.clientX, e.clientY);
    }
  }
}, { passive: true });

window.addEventListener('blur', function () {
  const wasLmbHold = lmbHoldActive;
  resetPointerInteraction(false);
  if (wasLmbHold && (lmbQueueCount > 0 || spidey.isSwinging || spidey.preJumpTimer > 0)) {
    isWebQueueDraining = true;
  }
}, { passive: true });

window.addEventListener('mouseleave', function () {
  const wasLmbHold = lmbHoldActive;
  isPointerActive = false;
  resetPointerInteraction(false);
  if (wasLmbHold && (lmbQueueCount > 0 || spidey.isSwinging || spidey.preJumpTimer > 0)) {
    isWebQueueDraining = true;
  }
}, { passive: true });

document.addEventListener('visibilitychange', function () {
  isPageHidden = document.hidden;
  syncWallpaperPlayback();
});

window.addEventListener('pagehide', function () {
  isPageHidden = true;
  syncWallpaperPlayback();
}, { passive: true });

window.addEventListener('pageshow', function () {
  isPageHidden = document.hidden;
  syncWallpaperPlayback();
}, { passive: true });

document.addEventListener('freeze', function () {
  isPageHidden = true;
  syncWallpaperPlayback();
});

document.addEventListener('resume', function () {
  isPageHidden = document.hidden;
  syncWallpaperPlayback();
});

window.addEventListener('resize', function () {
  handleResize();
  wakeNow();
}, { passive: true });

