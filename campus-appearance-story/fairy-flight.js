(() => {
  const fairy = document.querySelector('.scroll-fairy');
  const canvas = document.querySelector('.fairy-magic');
  const cue = document.querySelector('.fairy-cue');
  const [symbol, caption] = cue.children;
  const ink = canvas.getContext('2d');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const focusPoints = [...document.querySelectorAll(
    '#top h1, #story h2, .step .takeaway strong, #related > .wrap > h2, ' +
    '.conclusion h2, section:not([id]):not([class]) h2, #sources h2, .ending-line'
  )];
  const themes = {
    start: { icon: '👀', label: '외모를 보는 시선', mood: 'curious' },
    story: { icon: '💬', label: '친구의 한마디', mood: 'curious' },
    0: { icon: '💬', label: '일상 속 외모 평가', mood: 'surprised' },
    1: { icon: '📏💔', label: '체형 평가와 감정', mood: 'concerned' },
    2: { icon: '💔🪞', label: '흔들리는 자신감', mood: 'concerned' },
    3: { icon: '💼⚖️', label: '채용과 외모', mood: 'weighing' },
    4: { icon: '🪞💗', label: '나를 위한 외모 관리', mood: 'warm' },
    5: { icon: '📷✨', label: '사진·영상 보정', mood: 'playful' },
    related: { icon: '🔎', label: '관련 데이터', mood: 'curious' },
    sources: { icon: '📚', label: '조사와 출처', mood: 'weighing' },
    ending: { icon: '💬💗', label: '다정한 한마디', mood: 'warm' },
  };
  const gestures = {
    curious: { brows: [-14, -29], browTop: 24.5, hand: -12, lean: 7, rhythm: 4 },
    surprised: { brows: [-3, -11], browTop: 23.7, hand: -24, lean: -8, rhythm: 6 },
    concerned: { brows: [-24, 12], browTop: 25.1, hand: 21, lean: 9, rhythm: 2 },
    weighing: { brows: [-13, -34], browTop: 24.8, hand: -9, lean: 0, rhythm: 7 },
    warm: { brows: [-12, -18], browTop: 25, hand: -20, lean: -5, rhythm: 4 },
    playful: { brows: [-9, -26], browTop: 24.2, hand: -17, lean: -9, rhythm: 9 },
  };

  function themeFor(element) {
    const step = element.closest('.step');
    if (step) return themes[step.dataset.i];
    const section = element.closest('section');
    if (section?.id === 'top') return themes.start;
    return themes[section?.id] || themes.ending;
  }

  // The tip of the wand, as fractions of the original image dimensions.
  const wand = { x: 0.744, y: 0.54 };
  const shoulder = { x: 0.535, y: 0.394 };
  const flightTime = 420;
  const drawingTime = 1050;
  const turn = 2 * Math.PI;
  const fadeTime = 850;
  const circleFadeTime = 650;
  const moveTime = 340;
  const readingTime = 1350;
  let geometryDirty = true;
  let ring;
  let lines = [];
  let active;
  let started = 0;
  let frame = 0;
  let tip;
  let origin;
  let gesture = gestures.curious;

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
    let point;
    ink.save();
    ink.globalAlpha = opacity;
    ink.strokeStyle = '#d27a9a';
    ink.lineWidth = 1.7;
    ink.lineCap = 'round';
    ink.beginPath();
    for (const { left, right, y } of lines) {
      point = { x: left + Math.min(remaining, right - left), y };
      ink.moveTo(left, y);
      ink.lineTo(point.x, y);
      remaining -= right - left;
      if (remaining <= 0) break;
    }
    ink.stroke();
    ink.restore();
    return point;
  }

  function glide(from, to, progress, lift) {
    const t = Math.max(0, Math.min(progress, 1));
    const ease = t * t * (3 - 2 * t);
    return {
      x: from.x + (to.x - from.x) * ease,
      y: from.y + (to.y - from.y) * ease - Math.sin(Math.PI * t) * lift,
    };
  }

  function rotate(x, y, degrees) {
    const angle = degrees * Math.PI / 180;
    return {
      x: x * Math.cos(angle) - y * Math.sin(angle),
      y: x * Math.sin(angle) + y * Math.cos(angle),
    };
  }

  function poseFairy(elapsed, approach, angle, flipped) {
    const width = fairy.offsetWidth;
    const height = fairy.offsetHeight;
    const flutter = Math.sin(elapsed / 68);
    const sway = Math.sin(elapsed / 175);
    const arm = 9 * Math.sin(angle - 0.4) + 3 * sway;
    const lean = gesture.lean - 8 * Math.sin(approach * Math.PI) + 5 * Math.sin(angle) + 3 * sway;
    fairy.style.setProperty('--wing-back', `${-13 * flutter}deg`);
    fairy.style.setProperty('--wing-front', `${16 * flutter}deg`);
    fairy.style.setProperty('--wing-width', 0.82 + 0.18 * flutter);
    fairy.style.setProperty('--legs', `${7 * Math.sin(elapsed / 175 - 0.9)}deg`);
    fairy.style.setProperty('--free-arm', `${gesture.hand + gesture.rhythm * sway}deg`);
    fairy.style.setProperty('--wand-arm', `${arm}deg`);

    // Follow the animated wrist and body so the sparkle stays on the wand tip.
    const wrist = rotate((wand.x - shoulder.x) * width, (wand.y - shoulder.y) * height, arm);
    const facing = flipped ? -1 : 1;
    const localX = wrist.x + (shoulder.x - 0.5) * width;
    const localY = wrist.y + (shoulder.y - 0.5) * height;
    const offset = rotate(localX * facing, localY, lean);
    fairy.style.transform = `translate3d(${tip.x - width / 2 - offset.x}px, ${tip.y - height / 2 - offset.y}px, 0) rotate(${lean}deg) scaleX(${facing})`;
  }

  function render(now) {
    frame = 0;
    if (reducedMotion.matches) return;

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
    if (ring?.element !== active || !tip) {
      active = ring?.element;
      origin = tip || { x: width - 32, y: Math.min(height - 24, 150) };
      started = now;
      if (ring) {
        const theme = themeFor(ring.element);
        gesture = gestures[theme.mood];
        symbol.textContent = theme.icon;
        caption.textContent = theme.label;
        fairy.style.setProperty('--brow-left', `${gesture.brows[0]}deg`);
        fairy.style.setProperty('--brow-right', `${gesture.brows[1]}deg`);
        fairy.style.setProperty('--brow-top', `${gesture.browTop}%`);
      }
    }

    const elapsed = now - started;
    const approach = Math.min(elapsed / flightTime, 1);
    const circleElapsed = elapsed - flightTime - drawingTime;
    const trace = Math.max(0, Math.min((elapsed - flightTime) / drawingTime, 1));
    const angle = trace * turn;
    const rest = {
      x: width - Math.max(16, fairy.offsetWidth * 0.29) + 3 * Math.sin(now / 620),
      y: Math.min(height - 36, Math.max(124, (ring?.y ?? height * 0.48))) + 5 * Math.sin(now / 430),
    };

    if (ring) {
      const circleEnd = { x: ring.x + ring.rx, y: ring.y };
      const circlePoint = { x: ring.x + ring.rx * Math.cos(angle), y: ring.y + ring.ry * Math.sin(angle) };
      tip = glide(origin, circlePoint, approach, 22);
      const circleOpacity = Math.max(0, 1 - Math.max(0, circleElapsed) / circleFadeTime);
      if (trace > 0 && circleOpacity > 0) drawMagic(ring, trace, circleOpacity);

      if (circleElapsed >= 0 && lines.length) {
        const first = { x: lines[0].left, y: lines[0].y };
        const readingElapsed = circleElapsed - moveTime;
        if (readingElapsed < 0) {
          tip = glide(circleEnd, first, circleElapsed / moveTime, 14);
        } else {
          const progress = Math.min(readingElapsed / readingTime, 1);
          const finishedFor = Math.max(0, readingElapsed - readingTime);
          const point = pointAlongSentence(lines, progress, Math.max(0, 1 - finishedFor / fadeTime));
          tip = glide(point, rest, finishedFor / moveTime, 16);
        }
      } else if (circleElapsed >= 0) {
        tip = glide(circleEnd, rest, circleElapsed / moveTime, 12);
      }
    } else {
      tip = glide(origin, rest, approach, 16);
    }

    poseFairy(now, approach, angle, tip.x < fairy.offsetWidth * wand.x);
    fairy.setAttribute('data-ready', '');
    if (ring) {
      const x = Math.max(8, Math.min(width - cue.offsetWidth - 8, tip.x - cue.offsetWidth / 2));
      const y = Math.max(62, Math.min(height - cue.offsetHeight - 8, tip.y - fairy.offsetHeight * 0.67 - cue.offsetHeight));
      cue.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      cue.setAttribute('data-ready', '');
    } else {
      cue.removeAttribute('data-ready');
    }
    schedule();
  }

  function schedule() {
    if (!frame) frame = window.requestAnimationFrame(render);
  }

  function refreshGeometry() {
    geometryDirty = true;
    schedule();
  }

  window.addEventListener('scroll', refreshGeometry, { passive: true });
  window.addEventListener('resize', refreshGeometry);
  window.addEventListener('pageshow', refreshGeometry);
  document.addEventListener('toggle', refreshGeometry, true);
  document.fonts?.ready.then(refreshGeometry);
  reducedMotion.addEventListener('change', refreshGeometry);
  schedule();
})();
