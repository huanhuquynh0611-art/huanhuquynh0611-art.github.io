(() => {
  const svgNamespace = 'http://www.w3.org/2000/svg';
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
  let active;
  let scrollTimer;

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

  function sentenceLines(element, width, height) {
    const section = element.closest('section');
    const step = element.closest('.step');
    const evidence = step?.querySelector('.evidence');
    const evidenceBox = evidence?.getBoundingClientRect();
    const evidenceVisible = evidenceBox && evidenceBox.top >= 62 && evidenceBox.bottom < height - 12;
    const passage = section?.querySelector('[data-underline]');
    const sentence = passage || (evidenceVisible ? evidence : step?.querySelector('.takeaway span') ||
      section?.querySelector('.conclusion strong, .ending-line, p'));
    if (!sentence || sentence === element) return null;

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
      if (right <= left || !rect.height) continue;
      const y = rect.bottom + 2;
      const current = lines.at(-1);
      if (current && Math.abs(current.y - y) < 5) {
        current.left = Math.min(current.left, left);
        current.right = Math.max(current.right, right);
      } else {
        lines.push({ left, right, y });
      }
    }
    const anchor = sentence.closest('p, .takeaway') || sentence;
    return { anchor, lines };
  }

  function svgElement(tag, attributes) {
    const node = document.createElementNS(svgNamespace, tag);
    for (const [name, value] of Object.entries(attributes)) {
      node.setAttribute(name, value);
    }
    return node;
  }

  function attachStrokes(anchor, makeStrokes, color, width, fadeDelay, fadeDuration) {
    if (getComputedStyle(anchor).position === 'static') {
      anchor.classList.add('annotation-anchor');
    }
    const { left, top } = anchor.getBoundingClientRect();
    const overlay = svgElement('svg', {
      class: 'text-annotation',
      'aria-hidden': 'true',
      fill: 'none',
      stroke: color,
      'stroke-width': width,
      'stroke-linecap': 'round',
    });
    for (const { path, delay, duration } of makeStrokes(left, top)) {
      path.setAttribute('pathLength', '1');
      path.setAttribute('stroke-dasharray', '1');
      path.setAttribute('stroke-dashoffset', '1');
      overlay.append(path);
      path.animate({ strokeDashoffset: ['1', '0'] }, {
        delay,
        duration,
        fill: 'forwards',
      });
    }
    anchor.append(overlay);
    overlay.animate({ opacity: [1, 0] }, {
      delay: fadeDelay,
      duration: fadeDuration,
      fill: 'forwards',
    }).onfinish = () => overlay.remove();
  }

  function showCircle(ring) {
    attachStrokes(ring.element, (left, top) => [{
      path: svgElement('ellipse', {
        cx: ring.x - left,
        cy: ring.y - top,
        rx: ring.rx,
        ry: ring.ry,
      }),
      delay: 0,
      duration: drawingTime,
    }], '#cf6e91', 1.8, drawingTime, circleFadeTime);
  }

  function showUnderline({ anchor, lines }) {
    const startDelay = drawingTime + moveTime;
    const length = lines.reduce((sum, line) => sum + line.right - line.left, 0);
    if (!length) return;

    attachStrokes(anchor, (left, top) => {
      let delay = startDelay;
      return lines.map(line => {
        const duration = (line.right - line.left) / length * readingTime;
        const stroke = {
          path: svgElement('line', {
            x1: line.left - left,
            y1: line.y - top,
            x2: line.right - left,
            y2: line.y - top,
          }),
          delay,
          duration,
        };
        delay += duration;
        return stroke;
      });
    }, '#d27a9a', 1.7, startDelay + readingTime, fadeTime);
  }

  function showCurrentAnnotation() {
    if (reducedMotion.matches) return;
    const { clientWidth: width, clientHeight: height } = document.documentElement;
    const ring = findFocus(width, height);
    if (ring?.element === active) return;
    clearAnnotations();
    active = ring?.element;
    if (!ring) return;

    const underline = sentenceLines(ring.element, width, height);
    showCircle(ring);
    if (underline) showUnderline(underline);
  }

  function scheduleAnnotation() {
    window.clearTimeout(scrollTimer);
    scrollTimer = window.setTimeout(showCurrentAnnotation, scrollSettleTime);
  }

  function clearAnnotations() {
    document.querySelectorAll('.text-annotation').forEach(overlay => overlay.remove());
  }

  function refreshLayout() {
    clearAnnotations();
    active = undefined;
    scheduleAnnotation();
  }

  window.addEventListener('scroll', scheduleAnnotation, { passive: true });
  window.addEventListener('resize', refreshLayout);
  window.addEventListener('pageshow', scheduleAnnotation);
  document.addEventListener('toggle', scheduleAnnotation, true);
  document.fonts?.ready.then(refreshLayout);
  reducedMotion.addEventListener('change', refreshLayout);
  scheduleAnnotation();
})();
