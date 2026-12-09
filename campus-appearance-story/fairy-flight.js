(() => {
  const canvas = document.querySelector('.fairy-magic');
  const ink = canvas.getContext('2d');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const focusPoints = [...document.querySelectorAll(
    '#top h1, #story h2, .step .takeaway strong, #related > .wrap > h2, ' +
    '.conclusion h2, section:not([id]):not([class]) h2, #sources h2, .ending-line'
  )];
  const drawingTime = 1050;
  const circleFadeTime = 650;
  const moveTime = 340;
  const readingTime = 1350;
  const fadeTime = 850;
  const scrollSettleTime = 130;
  const turn = 2 * Math.PI;
  let geometryDirty = true;
  let ring;
  let lines = [];
  let active;
  let started = 0;
  let frame = 0;
  let scrollTimer = 0;

  function findFocus(width, height) {
    const readingLine = height * 0.47;
    let nearest;
    let distance = Infinity;
    for (const element of focusPoints) {
      const range = document.createRange();
      range.selectNodeContents(element);
      const box = range.getBoundingClientRect();
      if (!box.width || box.bottom < 62 || box.top > height - 20) continue;
      const centerY = (box.top + box.bottom) / 2;
      const gap = Math.abs(centerY - readingLine);
      if (gap >= distance) continue;
      const rx = Math.min(box.width / 2 + 10, width / 2 - 7);
      nearest = {
        element,
        x: Math.max(rx + 5, Math.min(width - rx - 5, (box.left + box.right) / 2)),
        y: centerY,
        rx,
        ry: box.height / 2 + 8,
      };
      distance = gap;
    }
    return nearest;
  }

  function drawMagic(ring, progress, opacity) {
    ink.save();
    ink.globalAlpha = opacity;
    ink.strokeStyle = '#cf6e91';
    ink.lineWidth = 1.8;
    ink.lineCap = 'round';
    ink.beginPath();
    ink.ellipse(ring.x, ring.y, ring.rx, ring.ry, 0, 0, progress * turn);
    ink.stroke();
    ink.restore();
  }

  function sentenceLines(element, width, height) {
    const section = element.closest('section');
    const step = element.closest('.step');
    const evidence = step?.querySelector('.evidence');
    const evidenceBox = evidence?.getBoundingClientRect();
    const evidenceVisible = evidenceBox && evidenceBox.top >= 62 && evidenceBox.bottom < height - 12;
    const passage = section?.querySelector('[data-underline]');
    const sentence = passage || (evidenceVisible ? evidence : step?.querySelector('.takeaway span') ||
      section?.querySelector('.conclusion strong, .ending-line, p'));
    if (!sentence || sentence === element) return [];

    const range = document.createRange();
    range.selectNodeContents(sentence);
    // Stop at the first Korean sentence ending, including across inline number spans.
    const text = sentence.textContent;
    const first = text.match(/[.!?。](?=\s|$)/);
    if (!passage && first) {
      const words = document.createTreeWalker(sentence, NodeFilter.SHOW_TEXT);
      let remaining = first.index + 1;
      for (let node = words.nextNode(); node; node = words.nextNode()) {
        if (remaining <= node.length) {
          range.setEnd(node, remaining);
          break;
        }
        remaining -= node.length;
      }
    }

    const lines = [];
    for (const rect of range.getClientRects()) {
      const left = Math.max(6, rect.left);
      const right = Math.min(width - 6, rect.right);
      if (right <= left || rect.top < 60 || rect.bottom > height - 8) continue;
      const y = rect.bottom + 2;
      const current = lines.at(-1);
      if (current && Math.abs(current.y - y) < 5) {
        current.left = Math.min(current.left, left);
        current.right = Math.max(current.right, right);
      } else {
        lines.push({ left, right, y });
      }
    }
    return lines;
  }

  function pointAlongSentence(lines, progress, opacity) {
    const length = lines.reduce((sum, line) => sum + line.right - line.left, 0);
    let remaining = length * progress;
    ink.save();
    ink.globalAlpha = opacity;
    ink.strokeStyle = '#d27a9a';
    ink.lineWidth = 1.7;
    ink.lineCap = 'round';
    ink.beginPath();
    for (const { left, right, y } of lines) {
      const endpoint = left + Math.min(remaining, right - left);
      ink.moveTo(left, y);
      ink.lineTo(endpoint, y);
      remaining -= right - left;
      if (remaining <= 0) break;
    }
    ink.stroke();
    ink.restore();
  }

  function render(now) {
    frame = 0;
    if (reducedMotion.matches || scrollTimer) return;

    const { clientWidth: width, clientHeight: height } = document.documentElement;
    const scale = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(width * scale) || canvas.height !== Math.round(height * scale)) {
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(height * scale);
    }
    ink.setTransform(scale, 0, 0, scale, 0, 0);
    ink.clearRect(0, 0, width, height);

    if (geometryDirty) {
      ring = findFocus(width, height);
      lines = ring ? sentenceLines(ring.element, width, height) : [];
      geometryDirty = false;
    }
    if (ring?.element !== active) {
      active = ring?.element;
      started = now;
    }
    if (!ring) return;

    const elapsed = now - started;
    const circleElapsed = elapsed - drawingTime;
    const trace = Math.min(elapsed / drawingTime, 1);
    const circleOpacity = Math.max(0, 1 - Math.max(0, circleElapsed) / circleFadeTime);
    if (trace > 0 && circleOpacity > 0) drawMagic(ring, trace, circleOpacity);

    const readingElapsed = circleElapsed - moveTime;
    if (lines.length && readingElapsed >= 0 && readingElapsed < readingTime + fadeTime) {
      const progress = Math.min(readingElapsed / readingTime, 1);
      const opacity = 1 - Math.max(0, readingElapsed - readingTime) / fadeTime;
      pointAlongSentence(lines, progress, opacity);
    }
    if (circleOpacity > 0 || (lines.length && readingElapsed < readingTime + fadeTime)) {
      schedule();
    }
  }

  function schedule() {
    if (!frame && !scrollTimer && !reducedMotion.matches) {
      frame = window.requestAnimationFrame(render);
    }
  }

  function refreshGeometry() {
    geometryDirty = true;
    schedule();
  }

  function pauseDuringScroll() {
    if (!scrollTimer) {
      if (frame) {
        window.cancelAnimationFrame(frame);
        frame = 0;
        active = undefined;
      }
      ink.save();
      ink.resetTransform();
      ink.clearRect(0, 0, canvas.width, canvas.height);
      ink.restore();
    }
    window.clearTimeout(scrollTimer);
    scrollTimer = window.setTimeout(() => {
      scrollTimer = 0;
      refreshGeometry();
    }, scrollSettleTime);
  }

  window.addEventListener('scroll', pauseDuringScroll, { passive: true });
  window.addEventListener('resize', refreshGeometry);
  window.addEventListener('pageshow', refreshGeometry);
  document.addEventListener('toggle', refreshGeometry, true);
  document.fonts?.ready.then(refreshGeometry);
  reducedMotion.addEventListener('change', refreshGeometry);
  schedule();
})();
