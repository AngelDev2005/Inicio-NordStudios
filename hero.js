const header = document.querySelector('.site-header');
const ambient = document.querySelector('.ambient');
const velarisCanvas = ambient.querySelector('.velaris-canvas');
const light = ambient.querySelector('.cursor-light');
const arrowFillButtons = document.querySelectorAll('.arrow-fill-btn');
const revealElements = document.querySelectorAll('[data-reveal]');

const motionQuery = matchMedia('(prefers-reduced-motion: no-preference)');
const mouseQuery = matchMedia('(hover: hover) and (pointer: fine)');
const compactQuery = matchMedia('(max-width: 1279px)');

function initLogoLoop(loop) {
  const viewport = loop.querySelector('.logo-loop__window');
  const track = loop.querySelector('.logo-loop__track');
  const group = track.firstElementChild;
  const toggle = loop.querySelector('button');
  const copy = group.cloneNode(true);
  copy.setAttribute('aria-hidden', 'true');

  const speed = 100; // píxeles por segundo
  let animation;
  let duration;
  let paused = false;
  let hovering = false;
  let drag = null;

  function updatePlayback() {
    if (!animation) return;
    if (paused || hovering || drag || document.hidden) animation.pause();
    else animation.play();
  }

  function configure() {
    animation?.cancel();
    animation = null;
    drag = null;
    copy.remove();
    loop.classList.toggle('is-running', motionQuery.matches);
    toggle.hidden = !motionQuery.matches;
    if (!motionQuery.matches) return;

    track.append(copy);
    const distance = group.offsetWidth;
    duration = distance / speed * 1000;
    animation = track.animate(
      [{ transform: 'translateX(0)' }, { transform: `translateX(-${distance}px)` }],
      { duration, iterations: Infinity, easing: 'linear' }
    );
    updatePlayback();
  }

  viewport.addEventListener('pointerenter', event => {
    hovering = event.pointerType === 'mouse';
    updatePlayback();
  });
  viewport.addEventListener('pointerleave', () => {
    hovering = false;
    updatePlayback();
  });
  viewport.addEventListener('pointerdown', event => {
    if (!animation || !event.isPrimary || event.button !== 0) return;
    drag = { id: event.pointerId, x: event.clientX, time: animation.currentTime ?? 0 };
    viewport.setPointerCapture(event.pointerId);
    updatePlayback();
  });
  viewport.addEventListener('pointermove', event => {
    if (drag?.id !== event.pointerId) return;
    const time = drag.time + (drag.x - event.clientX) / speed * 1000;
    animation.currentTime = ((time % duration) + duration) % duration;
  });
  function finishDrag(event) {
    if (drag?.id !== event.pointerId) return;
    drag = null;
    updatePlayback();
  }
  viewport.addEventListener('pointerup', finishDrag);
  viewport.addEventListener('pointercancel', finishDrag);
  viewport.addEventListener('lostpointercapture', finishDrag);
  toggle.addEventListener('click', () => {
    paused = !paused;
    toggle.classList.toggle('is-paused', paused);
    toggle.setAttribute('aria-label', paused ? 'Reanudar desplazamiento de marcas' : 'Pausar desplazamiento de marcas');
    updatePlayback();
  });
  motionQuery.addEventListener('change', configure);
  document.addEventListener('visibilitychange', updatePlayback);
  configure();
}

const logoLoop = document.querySelector('.logo-loop');
if (logoLoop && typeof Element.prototype.animate === 'function') initLogoLoop(logoLoop);

let visible = true;
let pointerRaf = 0;

const pointer = {
  targetX: 0,
  targetY: 0,
  currentX: 0,
  currentY: 0,
  normX: 0,
  normY: 0,
  curNormX: 0,
  curNormY: 0,
  active: false,
};

// ============================================================================
// Velaris WebGL Shader Background (adaptado a la paleta Nord Studios)
// ============================================================================
function initVelarisShader(canvas, container) {
  if (!canvas || !container) return null;
  const gl = canvas.getContext('webgl', { alpha: false, antialias: false });
  if (!gl) return null;

  const vertexShaderGLSL = `
    attribute vec2 position;
    varying vec2 vUv;
    void main() {
      vUv = position * 0.5 + 0.5;
      gl_Position = vec4(position, 0.0, 1.0);
    }
  `;

  const fragmentShaderGLSL = `
    precision highp float;
    varying vec2 vUv;

    uniform vec2  u_resolution;
    uniform vec2  u_mouse;
    uniform float u_time;
    uniform float u_grain;
    uniform vec3  u_colors[4];
    uniform vec3  u_bg;

    vec3 permute(vec3 x) { return mod(((x*34.0)+1.0)*x, 289.0); }

    float snoise(vec2 v){
      const vec4 C = vec4(0.211324865405187, 0.366025403784439,
               -0.577350269189626, 0.024390243902439);
      vec2 i  = floor(v + dot(v, C.yy) );
      vec2 x0 = v -   i + dot(i, C.xx);
      vec2 i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
      vec4 x12 = x0.xyxy + C.xxzz;
      x12.xy -= i1;
      i = mod(i, 289.0);
      vec3 p = permute( permute( i.y + vec3(0.0, i1.y, 1.0 ))
      + i.x + vec3(0.0, i1.x, 1.0 ));
      vec3 m = max(0.5 - vec3(dot(x0,x0), dot(x12.xy,x12.xy),
        dot(x12.zw,x12.zw)), 0.0);
      m = m*m ;
      m = m*m ;
      vec3 x = 2.0 * fract(p * C.www) - 1.0;
      vec3 h = abs(x) - 0.5;
      vec3 ox = floor(x + 0.5);
      vec3 a0 = x - ox;
      m *= 1.79284291400159 - 0.85373472095314 * ( a0*a0 + h*h );
      vec3 g;
      g.x  = a0.x  * x0.x  + h.x  * x0.y;
      g.yz = a0.yz * x12.xz + h.yz * x12.yw;
      return 130.0 * dot(m, g);
    }

    void main() {
      vec2 uv = vUv;
      float ratio = u_resolution.x / max(u_resolution.y, 1.0);
      vec2 p = uv - 0.5;
      p.x *= ratio;

      // Flujo continuo perceptible + sutil respuesta al puntero
      float t = u_time * 0.42;
      vec2 drift = u_mouse * 0.14;

      float n1 = snoise(p * 0.52 + drift + vec2(t * 0.36, -t * 0.42));
      float n2 = snoise(p * 0.78 - drift * 0.6 + vec2(-t * 0.28, t * 0.34) + n1 * 0.38);
      float n3 = snoise(p * 1.05 + vec2(t * 0.22, -t * 0.31) + n2 * 0.3);

      vec3 col = u_bg;

      float dist = length(p - u_mouse * 0.08) * 1.45;
      float vignette = 1.0 - smoothstep(0.24, 1.18, dist);

      // Mayor presencia de negro profundo y crestas exactas en naranja Nord (#f36c2e)
      col = mix(col, u_colors[0], smoothstep(0.0, 0.65, n1) * 0.62);
      col = mix(col, u_colors[1], smoothstep(0.2, 0.72, n2) * 0.56);
      col = mix(col, u_colors[2], smoothstep(0.32, 0.82, n3) * 0.36);
      col = mix(col, u_colors[3], smoothstep(-0.25, 0.45, n1 * n2) * 0.78);

      float glow = smoothstep(0.75, 0.0, dist) * (0.11 + 0.03 * sin(t * 1.2));
      col += u_colors[1] * glow;

      col = mix(col * 0.12, col, vignette);

      float grain = fract(sin(dot(uv, vec2(12.9898, 78.233))) * 43758.5453 + u_time);
      col += (grain - 0.5) * u_grain * 0.1;

      gl_FragColor = vec4(col, 1.0);
    }
  `;

  function createShader(type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    return s;
  }

  const program = gl.createProgram();
  gl.attachShader(program, createShader(gl.VERTEX_SHADER, vertexShaderGLSL));
  gl.attachShader(program, createShader(gl.FRAGMENT_SHADER, fragmentShaderGLSL));
  gl.linkProgram(program);
  gl.useProgram(program);

  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

  const pos = gl.getAttribLocation(program, 'position');
  gl.enableVertexAttribArray(pos);
  gl.vertexAttribPointer(pos, 2, gl.FLOAT, false, 0, 0);

  const locs = {
    res: gl.getUniformLocation(program, 'u_resolution'),
    mouse: gl.getUniformLocation(program, 'u_mouse'),
    time: gl.getUniformLocation(program, 'u_time'),
    grain: gl.getUniformLocation(program, 'u_grain'),
    colors: gl.getUniformLocation(program, 'u_colors'),
    bg: gl.getUniformLocation(program, 'u_bg'),
  };

  const hexToRgb = hex => {
    const h = hex.replace('#', '');
    return [
      parseInt(h.slice(0, 2), 16) / 255,
      parseInt(h.slice(2, 4), 16) / 255,
      parseInt(h.slice(4, 6), 16) / 255,
    ];
  };

  // Paleta oficial Nord Studios: predominio de negro profundo y tonalidad exacta #f36c2e
  const config = {
    bg: hexToRgb('#070504'),
    colors: new Float32Array(['#1b0b05', '#fa580dff', '#ffa033ff', '#090605'].flatMap(hexToRgb)),
    speed: 2.2,
    grain: 0.26,
  };

  const resize = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.floor(container.clientWidth * dpr));
    canvas.height = Math.max(1, Math.floor(container.clientHeight * dpr));
    gl.viewport(0, 0, canvas.width, canvas.height);
  };

  new ResizeObserver(resize).observe(container);
  resize();

  let raf = 0;
  let lastTime = 2400;
  let smoothMouseX = 0;
  let smoothMouseY = 0;

  const drawFrame = t => {
    lastTime = t;
    smoothMouseX += (pointer.normX - smoothMouseX) * 0.05;
    smoothMouseY += (-pointer.normY - smoothMouseY) * 0.05;

    gl.uniform2f(locs.res, canvas.width, canvas.height);
    gl.uniform2f(locs.mouse, smoothMouseX, smoothMouseY);
    gl.uniform1f(locs.time, t * 0.001 * config.speed);
    gl.uniform1f(locs.grain, config.grain);
    gl.uniform3f(locs.bg, config.bg[0], config.bg[1], config.bg[2]);
    gl.uniform3fv(locs.colors, config.colors);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  };

  const loop = t => {
    drawFrame(t);
    raf = requestAnimationFrame(loop);
  };

  drawFrame(lastTime);
  canvas.classList.add('ready');

  return {
    start() {
      if (!raf) raf = requestAnimationFrame(loop);
    },
    stop() {
      if (raf) {
        cancelAnimationFrame(raf);
        raf = 0;
      }
    },
    renderStatic() {
      this.stop();
      drawFrame(lastTime);
    },
  };
}

const velaris = initVelarisShader(velarisCanvas, ambient);

function lerp(start, end, factor) {
  return start + (end - start) * factor;
}

function animateAmbient() {
  const isPlaying = motionQuery.matches && visible && !document.hidden;
  if (!isPlaying) {
    pointerRaf = 0;
    return;
  }

  pointer.currentX = lerp(pointer.currentX, pointer.targetX, 0.12);
  pointer.currentY = lerp(pointer.currentY, pointer.targetY, 0.12);
  pointer.curNormX = lerp(pointer.curNormX, pointer.normX, 0.07);
  pointer.curNormY = lerp(pointer.curNormY, pointer.normY, 0.07);
  ambient.style.setProperty('--px', `${(pointer.curNormX * -18).toFixed(2)}px`);
  ambient.style.setProperty('--py', `${(pointer.curNormY * -14).toFixed(2)}px`);

  if (light && pointer.active) {
    light.style.transform = `translate3d(${pointer.currentX.toFixed(2)}px, ${pointer.currentY.toFixed(2)}px, 0)`;
  }

  const settled =
    Math.abs(pointer.targetX - pointer.currentX) < 0.05 &&
    Math.abs(pointer.targetY - pointer.currentY) < 0.05 &&
    Math.abs(pointer.normX - pointer.curNormX) < 0.001 &&
    Math.abs(pointer.normY - pointer.curNormY) < 0.001;

  if (!settled) {
    pointerRaf = requestAnimationFrame(animateAmbient);
  } else {
    pointerRaf = 0;
  }
}

function kickLoop() {
  if (!pointerRaf && motionQuery.matches && visible && !document.hidden) {
    pointerRaf = requestAnimationFrame(animateAmbient);
  }
}

function syncMotion() {
  const playing = motionQuery.matches && !document.hidden;
  document.body.classList.toggle('resting', !playing);

  if (playing) {
    if (velaris) velaris.start();
    kickLoop();
  } else {
    if (velaris) {
      if (!motionQuery.matches) velaris.renderStatic();
      else velaris.stop();
    }
    ambient.classList.remove('tracking');
    if (pointerRaf) {
      cancelAnimationFrame(pointerRaf);
      pointerRaf = 0;
    }
  }
}

document.addEventListener('visibilitychange', syncMotion);
motionQuery.addEventListener('change', syncMotion);

window.addEventListener('pointermove', event => {
  if (!motionQuery.matches || !mouseQuery.matches || event.pointerType !== 'mouse') return;
  const x = event.clientX;
  const y = event.clientY;

  if (!pointer.active) {
    pointer.currentX = x;
    pointer.currentY = y;
    pointer.active = true;
  }

  pointer.targetX = x;
  pointer.targetY = y;
  pointer.normX = (x / window.innerWidth - 0.5) * 2;
  pointer.normY = (y / window.innerHeight - 0.5) * 2;

  ambient.classList.add('tracking');
  kickLoop();
});

document.addEventListener('mouseleave', () => {
  ambient.classList.remove('tracking');
  pointer.normX = 0;
  pointer.normY = 0;
  kickLoop();
});

// Header sticky con fondo translúcido al deslizar
const syncHeaderScroll = () => {
  if (!header) return;
  header.classList.toggle('scrolled', window.scrollY > 32);
};
window.addEventListener('scroll', syncHeaderScroll, { passive: true });
syncHeaderScroll();

// La cifra original reserva su ancho y sigue disponible para lectores de pantalla.
function prepareStatCount(number) {
  const finalText = number.textContent;
  const target = Number(finalText);
  const [integer, fraction = ''] = finalText.split('.');
  const minDigits = integer.startsWith('0') ? integer.length : 1;
  const format = value => value.toFixed(fraction.length).padStart(
    minDigits + (fraction.length ? fraction.length + 1 : 0), '0'
  );
  const frame = document.createElement('span');
  frame.className = 'stat-frame';
  frame.setAttribute('aria-hidden', 'true');
  frame.textContent = format(0);
  number.append(frame);
  number.classList.add('is-counting');

  let request = 0;
  function finish() {
    cancelAnimationFrame(request);
    observer.disconnect();
    motionQuery.removeEventListener('change', finish);
    frame.remove();
    number.classList.remove('is-counting');
  }

  const observer = new IntersectionObserver(entries => {
    if (!entries.some(entry => entry.isIntersecting)) return;
    observer.disconnect();
    const start = performance.now();
    const duration = 400;

    function tick(now) {
      const progress = Math.min(1, Math.max(0, (now - start) / duration));
      if (progress === 1) {
        finish();
        return;
      }
      const eased = 1 - (1 - progress) ** 2;
      frame.textContent = format(target * eased);
      request = requestAnimationFrame(tick);
    }

    request = requestAnimationFrame(tick);
  });
  motionQuery.addEventListener('change', finish);
  observer.observe(number);
}

if (motionQuery.matches && 'IntersectionObserver' in window) {
  document.querySelectorAll('.presentation .stat-number').forEach(prepareStatCount);
}

// Entrada de las secciones al aparecer en pantalla
if (revealElements.length) {
  if (motionQuery.matches && 'IntersectionObserver' in window) {
    const revealObserver = new IntersectionObserver(
      entries => {
        entries.forEach(entry => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            revealObserver.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.14, rootMargin: '0px 0px -6% 0px' }
    );
    revealElements.forEach(el => revealObserver.observe(el));
  } else {
    revealElements.forEach(el => el.classList.add('is-visible'));
  }
}

// Deslizamiento suave con curva cubic-bezier para enlaces internos
document.querySelectorAll('a[href^="#"]').forEach(anchor => {
  anchor.addEventListener('click', event => {
    const id = anchor.getAttribute('href');
    if (!id || id === '#') return;
    const target = document.querySelector(id);
    if (!target) return;

    event.preventDefault();
    if (!motionQuery.matches) {
      target.scrollIntoView();
      return;
    }

    const startY = window.scrollY;
    const scrollMargin = parseFloat(getComputedStyle(target).scrollMarginTop) || 0;
    const targetY = Math.max(0, target.getBoundingClientRect().top + startY - scrollMargin);
    const distance = targetY - startY;
    const duration = Math.min(950, Math.max(480, Math.abs(distance) * 0.55));
    let startTime = 0;

    // Easing fuerte (easeInOutCubic) para un deslizamiento sedoso
    const easeInOutCubic = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

    const step = now => {
      if (!startTime) startTime = now;
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / duration);
      window.scrollTo(0, startY + distance * easeInOutCubic(progress));
      if (progress < 1) requestAnimationFrame(step);
    };

    requestAnimationFrame(step);
  });
});

// Estado táctil de ArrowFillButton para pantallas compactas (450ms como en el componente)
arrowFillButtons.forEach(button => {
  let releaseTimer = null;

  const clearPressed = () => {
    if (releaseTimer) clearTimeout(releaseTimer);
    releaseTimer = setTimeout(() => {
      button.dataset.pressed = 'false';
      releaseTimer = null;
    }, 450);
  };

  button.addEventListener('pointerdown', event => {
    if (!compactQuery.matches || event.pointerType === 'mouse') return;
    if (releaseTimer) {
      clearTimeout(releaseTimer);
      releaseTimer = null;
    }
    button.dataset.pressed = 'true';
  });

  button.addEventListener('pointerup', event => {
    if (!compactQuery.matches || event.pointerType === 'mouse') return;
    clearPressed();
  });

  button.addEventListener('pointercancel', event => {
    if (!compactQuery.matches || event.pointerType === 'mouse') return;
    clearPressed();
  });
});

compactQuery.addEventListener('change', event => {
  if (!event.matches) {
    arrowFillButtons.forEach(btn => { btn.dataset.pressed = 'false'; });
  }
});

syncMotion();
