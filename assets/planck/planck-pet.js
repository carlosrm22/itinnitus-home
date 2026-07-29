const FRAME_WIDTH = 192;
const FRAME_HEIGHT = 208;
const ATLAS_COLUMNS = 10;
const LATERAL_SCALE = 1.3;
const JUMP_SCALE = 1.2;
const STORAGE_KEY = "itinnitus-planck-paused";

const SEQUENCES = {
  idle: {
    start: 0,
    count: 6,
    interval: 260,
  },
  "look-a": {
    start: 6,
    count: 9,
    intervals: [300, 180, 150, 140, 130, 130, 140, 160, 420],
    pingPong: true,
  },
  "look-b": {
    start: 15,
    count: 9,
    intervals: [300, 150, 150, 140, 130, 140, 150, 180, 400],
    pingPong: true,
  },
  "running-left": {
    start: 24,
    count: 8,
    interval: 90,
  },
  "running-right": {
    start: 32,
    count: 8,
    interval: 90,
  },
  running: {
    start: 40,
    count: 6,
    interval: 120,
  },
  waiting: {
    start: 46,
    count: 6,
    interval: 220,
  },
  review: {
    start: 52,
    count: 6,
    intervals: [240, 180, 260, 180, 140, 320],
  },
  "thinking-work": {
    start: 58,
    count: 17,
    intervals: [
      100, 140, 140, 1600, 150, 1500, 150, 2000, 150,
      1500, 150, 1350, 150, 1320, 140, 160, 100,
    ],
    loop: false,
  },
  failed: {
    start: 75,
    count: 8,
    intervals: [230, 190, 170, 170, 18000, 230, 220, 290],
    loop: false,
  },
  waving: {
    start: 83,
    count: 4,
    intervals: [180, 140, 250, 150],
  },
  jumping: {
    start: 87,
    count: 5,
    intervals: [170, 100, 110, 100, 170],
  },
};

const randomBetween = (minimum, maximum) =>
  Math.floor(Math.random() * (maximum - minimum + 1)) + minimum;

const cycleDuration = (name, cycles = 1) => {
  const sequence = SEQUENCES[name];
  const duration = Array.from(
    { length: sequence.count },
    (_, index) => intervalForFrame(name, index),
  ).reduce((sum, interval) => sum + interval, 0);
  return duration * Math.max(1, cycles);
};

const pingPongDuration = (name) => {
  const sequence = SEQUENCES[name];
  if (sequence.count === 1) return intervalForFrame(name, 0);

  let duration =
    intervalForFrame(name, 0) +
    intervalForFrame(name, sequence.count - 1);
  for (let index = 1; index < sequence.count - 1; index += 1) {
    duration += intervalForFrame(name, index) * 2;
  }
  return duration;
};

function intervalForFrame(name, index) {
  const sequence = SEQUENCES[name];
  if ((name === "idle" || name === "waiting") && index === 2) {
    return 120;
  }
  return sequence.intervals?.[index] ?? sequence.interval ?? 180;
}

function atlasCoordinates(frameNumber) {
  return {
    x: (frameNumber % ATLAS_COLUMNS) * FRAME_WIDTH,
    y: Math.floor(frameNumber / ATLAS_COLUMNS) * FRAME_HEIGHT,
  };
}

function geometryForSequence(name) {
  if (name === "running-left" || name === "running-right") {
    return {
      width: FRAME_WIDTH * LATERAL_SCALE,
      height: FRAME_HEIGHT,
      drawX: 0,
      drawY: FRAME_HEIGHT - FRAME_HEIGHT * LATERAL_SCALE,
      drawWidth: FRAME_WIDTH * LATERAL_SCALE,
      drawHeight: FRAME_HEIGHT * LATERAL_SCALE,
    };
  }

  if (name === "jumping") {
    return {
      width: FRAME_WIDTH * JUMP_SCALE,
      height: FRAME_HEIGHT * JUMP_SCALE,
      drawX: 0,
      drawY: 0,
      drawWidth: FRAME_WIDTH * JUMP_SCALE,
      drawHeight: FRAME_HEIGHT * JUMP_SCALE,
    };
  }

  return {
    width: FRAME_WIDTH,
    height: FRAME_HEIGHT,
    drawX: 0,
    drawY: 0,
    drawWidth: FRAME_WIDTH,
    drawHeight: FRAME_HEIGHT,
  };
}

export class PlanckPet {
  constructor(options = {}) {
    this.options = {
      atlasUrl: new URL("planck-sprites.webp", import.meta.url).href,
      desktopHeight: 112,
      mobileHeight: 88,
      ...options,
    };

    this.host = document.createElement("div");
    this.host.className = "planck-pet";
    this.host.dataset.planckPet = "";
    this.host.dataset.sequence = "idle";

    this.character = document.createElement("button");
    this.character.type = "button";
    this.character.className = "planck-pet__character";
    this.character.setAttribute(
      "aria-label",
      "Bulldog Planck, mascota de itinnitus. Haz clic para saludar.",
    );
    this.character.title = "Planck · clic para saludar · doble clic para saltar";

    this.canvas = document.createElement("canvas");
    this.canvas.className = "planck-pet__canvas";
    this.canvas.setAttribute("aria-hidden", "true");
    this.character.appendChild(this.canvas);

    this.control = document.createElement("button");
    this.control.type = "button";
    this.control.className = "planck-pet__control";

    this.host.append(this.character, this.control);
    this.context = this.canvas.getContext("2d", { alpha: true });
    this.image = new Image();
    this.image.decoding = "async";

    this.currentSequence = "idle";
    this.frameIndex = 0;
    this.frameDirection = 1;
    this.frameTimer = 0;
    this.stateTimer = 0;
    this.motionFrame = 0;
    this.motionDirection = 0;
    this.lastMotionTime = 0;
    this.clickTimer = 0;
    this.displayWidth = 0;
    this.displayHeight = 0;
    this.left = Number.NaN;
    this.paused = false;

    this.reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    );
    this.onResize = this.handleResize.bind(this);
    this.onMotionPreference = this.handleMotionPreference.bind(this);
  }

  async mount(parent = document.body) {
    parent.appendChild(this.host);
    this.bindEvents();

    try {
      await this.loadAtlas();
    } catch {
      this.destroy();
      return this;
    }

    const storedPreference = this.readPausedPreference();
    this.paused =
      storedPreference === null ? this.reducedMotion.matches : storedPreference;

    this.applyGeometry("idle");
    this.draw();
    this.updateControl();
    this.host.classList.add("is-ready");

    if (!this.paused) {
      this.beginQuietPause();
    }

    return this;
  }

  loadAtlas() {
    return new Promise((resolve, reject) => {
      this.image.onload = resolve;
      this.image.onerror = reject;
      this.image.src = this.options.atlasUrl;
      if (this.image.complete && this.image.naturalWidth) resolve();
    });
  }

  bindEvents() {
    this.character.addEventListener("click", () => {
      if (this.paused) return;
      window.clearTimeout(this.clickTimer);
      this.clickTimer = window.setTimeout(() => {
        this.setSequence("waving", cycleDuration("waving"));
      }, 220);
    });

    this.character.addEventListener("dblclick", (event) => {
      event.preventDefault();
      if (this.paused) return;
      window.clearTimeout(this.clickTimer);
      this.setSequence("jumping", cycleDuration("jumping"));
    });

    this.control.addEventListener("click", () => {
      this.setPaused(!this.paused, true);
    });

    window.addEventListener("resize", this.onResize, { passive: true });
    this.reducedMotion.addEventListener?.("change", this.onMotionPreference);
  }

  handleMotionPreference(event) {
    if (this.readPausedPreference() === null) {
      this.setPaused(event.matches, false);
    }
  }

  handleResize() {
    this.applyGeometry(this.currentSequence);
  }

  readPausedPreference() {
    try {
      const value = window.localStorage.getItem(STORAGE_KEY);
      if (value === null) return null;
      return value === "true";
    } catch {
      return null;
    }
  }

  writePausedPreference() {
    try {
      window.localStorage.setItem(STORAGE_KEY, String(this.paused));
    } catch {
      // La mascota sigue funcionando aunque el almacenamiento esté bloqueado.
    }
  }

  setPaused(paused, persist) {
    this.paused = paused;
    this.clearAnimation();
    this.currentSequence = "idle";
    this.host.dataset.sequence = "idle";
    this.frameIndex = 0;
    this.frameDirection = 1;
    this.applyGeometry("idle");
    this.draw();
    this.updateControl();

    if (persist) this.writePausedPreference();
    if (!paused) this.beginQuietPause();
  }

  updateControl() {
    this.host.classList.toggle("is-paused", this.paused);
    this.control.textContent = this.paused ? "▶" : "Ⅱ";
    this.control.setAttribute(
      "aria-label",
      this.paused ? "Animar a Planck" : "Pausar a Planck",
    );
    this.control.title = this.paused ? "Animar a Planck" : "Pausar a Planck";
  }

  setSequence(name, duration) {
    if (!SEQUENCES[name] || this.paused) return;

    this.clearAnimation();
    this.currentSequence = name;
    this.host.dataset.sequence = name;
    this.frameIndex = 0;
    this.frameDirection = 1;
    this.applyGeometry(name);
    this.draw();
    this.scheduleFrame();

    if (name === "running-left" || name === "running-right") {
      this.motionDirection = name === "running-left" ? -1 : 1;
      this.lastMotionTime = performance.now();
      this.motionFrame = requestAnimationFrame((time) => this.move(time));
    }

    if (duration > 0) {
      this.stateTimer = window.setTimeout(
        () => this.finishCurrentState(),
        duration,
      );
    }
  }

  clearAnimation() {
    window.clearTimeout(this.frameTimer);
    window.clearTimeout(this.stateTimer);
    cancelAnimationFrame(this.motionFrame);
    this.frameTimer = 0;
    this.stateTimer = 0;
    this.motionFrame = 0;
    this.motionDirection = 0;
  }

  scheduleFrame() {
    const interval = intervalForFrame(
      this.currentSequence,
      this.frameIndex,
    );
    this.frameTimer = window.setTimeout(() => {
      if (this.advanceFrame()) this.scheduleFrame();
    }, interval);
  }

  advanceFrame() {
    const sequence = SEQUENCES[this.currentSequence];
    const lastFrame = sequence.count - 1;
    let nextFrame = this.frameIndex;

    if (sequence.pingPong && sequence.count > 1) {
      nextFrame = this.frameIndex + this.frameDirection;
      if (nextFrame >= sequence.count) {
        this.frameDirection = -1;
        nextFrame = lastFrame - 1;
      } else if (nextFrame < 0) {
        this.frameDirection = 1;
        nextFrame = 1;
      }
    } else if (this.frameIndex < lastFrame) {
      nextFrame += 1;
    } else if (sequence.loop !== false) {
      nextFrame = 0;
    } else {
      window.clearTimeout(this.frameTimer);
      this.frameTimer = 0;
      return false;
    }

    const blinking =
      (this.currentSequence === "idle" ||
        this.currentSequence === "waiting") &&
      nextFrame === 2;
    const blinkChance = this.currentSequence === "waiting" ? 20 : 12;
    if (blinking && Math.random() * 100 >= blinkChance) {
      nextFrame = 3;
    }

    this.frameIndex = nextFrame;
    this.draw();
    return true;
  }

  draw() {
    if (!this.image.naturalWidth) return;

    const sequence = SEQUENCES[this.currentSequence];
    const frameNumber = sequence.start + this.frameIndex;
    const source = atlasCoordinates(frameNumber);
    const geometry = geometryForSequence(this.currentSequence);

    this.context.clearRect(0, 0, geometry.width, geometry.height);
    this.context.drawImage(
      this.image,
      source.x,
      source.y,
      FRAME_WIDTH,
      FRAME_HEIGHT,
      geometry.drawX,
      geometry.drawY,
      geometry.drawWidth,
      geometry.drawHeight,
    );
    this.host.dataset.frame = String(this.frameIndex);
  }

  applyGeometry(name) {
    const geometry = geometryForSequence(name);
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    const baseHeight =
      window.innerWidth <= 600
        ? this.options.mobileHeight
        : this.options.desktopHeight;
    const cssRatio = baseHeight / FRAME_HEIGHT;
    const nextWidth = geometry.width * cssRatio;
    const nextHeight = geometry.height * cssRatio;

    const oldCenter = Number.isFinite(this.left)
      ? this.left + this.displayWidth / 2
      : window.innerWidth - nextWidth / 2 - 16;

    this.canvas.width = Math.ceil(geometry.width * pixelRatio);
    this.canvas.height = Math.ceil(geometry.height * pixelRatio);
    this.context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);

    this.displayWidth = nextWidth;
    this.displayHeight = nextHeight;
    this.host.style.width = `${nextWidth}px`;
    this.host.style.height = `${nextHeight}px`;

    this.left = oldCenter - nextWidth / 2;
    this.left = Math.max(
      0,
      Math.min(this.left, Math.max(0, window.innerWidth - nextWidth)),
    );
    this.paintPosition();
    this.draw();
  }

  paintPosition() {
    this.host.style.transform = `translate3d(${this.left}px, 0, 0)`;
  }

  move(time) {
    if (
      this.paused ||
      (this.currentSequence !== "running-left" &&
        this.currentSequence !== "running-right")
    ) {
      return;
    }

    const elapsed = Math.min(50, time - this.lastMotionTime);
    const speed = window.innerWidth <= 600 ? 32 : 45;
    this.lastMotionTime = time;
    this.left += this.motionDirection * speed * (elapsed / 1000);

    const maximumLeft = Math.max(0, window.innerWidth - this.displayWidth);
    if (this.left <= 0) {
      this.left = 0;
      this.changeWalkDirection(1);
    } else if (this.left >= maximumLeft) {
      this.left = maximumLeft;
      this.changeWalkDirection(-1);
    }

    this.paintPosition();
    this.motionFrame = requestAnimationFrame((nextTime) => this.move(nextTime));
  }

  changeWalkDirection(direction) {
    const nextSequence =
      direction < 0 ? "running-left" : "running-right";
    if (nextSequence === this.currentSequence) return;

    window.clearTimeout(this.frameTimer);
    this.currentSequence = nextSequence;
    this.host.dataset.sequence = nextSequence;
    this.motionDirection = direction;
    this.frameIndex = 0;
    this.frameDirection = 1;
    this.draw();
    this.scheduleFrame();
  }

  finishCurrentState() {
    if (this.currentSequence === "idle") {
      this.chooseNextState();
    } else {
      this.beginQuietPause();
    }
  }

  beginQuietPause() {
    this.setSequence("idle", randomBetween(3000, 5000));
  }

  chooseNextState() {
    const roll = randomBetween(0, 99);
    if (roll < 28) {
      this.beginWalk();
    } else if (roll < 32) {
      this.setSequence("idle", randomBetween(4000, 7000));
    } else if (roll < 44) {
      this.setSequence("waving", cycleDuration("waving"));
    } else if (roll < 50) {
      this.setSequence("look-a", pingPongDuration("look-a"));
    } else if (roll < 56) {
      this.setSequence("look-b", pingPongDuration("look-b"));
    } else if (roll < 70) {
      this.setSequence("waiting", randomBetween(6000, 10000));
    } else if (roll < 77) {
      this.setSequence("review", cycleDuration("review", 2));
    } else if (roll < 86) {
      this.setSequence(
        "thinking-work",
        cycleDuration("thinking-work"),
      );
    } else if (roll < 91) {
      this.setSequence("running", cycleDuration("running", randomBetween(2, 4)));
    } else if (roll < 96) {
      this.setSequence("failed", cycleDuration("failed"));
    } else {
      this.setSequence("jumping", cycleDuration("jumping"));
    }
  }

  beginWalk() {
    const roomOnLeft = this.left;
    const roomOnRight =
      window.innerWidth - (this.left + this.displayWidth);
    let direction = Math.random() < 0.5 ? -1 : 1;

    if (roomOnLeft < this.displayWidth) direction = 1;
    if (roomOnRight < this.displayWidth) direction = -1;

    this.setSequence(
      direction < 0 ? "running-left" : "running-right",
      randomBetween(2600, 7200),
    );
  }

  destroy() {
    this.clearAnimation();
    window.clearTimeout(this.clickTimer);
    window.removeEventListener("resize", this.onResize);
    this.reducedMotion.removeEventListener?.(
      "change",
      this.onMotionPreference,
    );
    this.host.remove();
  }
}

export async function createPlanckPet(options) {
  const pet = new PlanckPet(options);
  await pet.mount();
  return pet;
}

if (!document.documentElement.hasAttribute("data-planck-pet-off")) {
  createPlanckPet();
}
