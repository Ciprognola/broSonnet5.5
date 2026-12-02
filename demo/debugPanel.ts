import {
  POSE_KEYS,
  POSE_RANGES,
  REST_POSE,
  VISEME_IDS,
  VISEME_POSES,
  type BroSonnetFace,
  type MouthPose,
  type PoseKey,
  type VisemeId,
} from '../src/index';

export function setUpDebugPanel(face: BroSonnetFace): void {
  const buttons = document.querySelector<HTMLDivElement>('#visemes')!;
  const sliders = document.querySelector<HTMLDivElement>('#sliders')!;
  const pose: MouthPose = { ...REST_POSE };
  const inputs = new Map<PoseKey, { input: HTMLInputElement; output: HTMLOutputElement }>();
  const pressed = new Map<VisemeId, HTMLButtonElement>();

  const showPose = (next: Readonly<MouthPose>) => {
    Object.assign(pose, next);
    for (const [key, { input, output }] of inputs) {
      input.value = String(pose[key]);
      output.value = pose[key].toFixed(2);
    }
  };
  const mark = (id: VisemeId | null) => {
    for (const [name, button] of pressed) button.setAttribute('aria-pressed', String(name === id));
  };

  for (const id of VISEME_IDS) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = id;
    button.dataset.viseme = id;
    button.addEventListener('click', () => {
      showPose(VISEME_POSES[id]);
      mark(id);
      face.debug.holdViseme(id);
    });
    pressed.set(id, button);
    buttons.append(button);
  }

  for (const key of POSE_KEYS) {
    const row = document.createElement('label');
    row.className = 'slider';
    const input = document.createElement('input');
    input.type = 'range';
    [input.min, input.max] = POSE_RANGES[key].map(String);
    input.step = '0.01';
    input.dataset.pose = key;
    const output = document.createElement('output');
    input.addEventListener('input', () => {
      pose[key] = Number(input.value);
      output.value = pose[key].toFixed(2);
      mark(null);
      face.debug.setPose(pose);
    });
    row.append(key, input, output);
    inputs.set(key, { input, output });
    sliders.append(row);
  }

  let cycle = 0;
  const cycleButton = document.querySelector<HTMLButtonElement>('#cycle')!;
  const stopCycle = () => {
    window.clearInterval(cycle);
    cycle = 0;
    cycleButton.setAttribute('aria-pressed', 'false');
  };
  cycleButton.addEventListener('click', () => {
    if (cycle) return stopCycle();
    let index = 0;
    const step = () => {
      const id = VISEME_IDS[index++ % VISEME_IDS.length];
      showPose(VISEME_POSES[id]);
      mark(id);
      face.debug.holdViseme(id);
    };
    step();
    cycle = window.setInterval(step, 600);
    cycleButton.setAttribute('aria-pressed', 'true');
  });
  for (const control of [...pressed.values(), ...[...inputs.values()].map((i) => i.input)]) {
    control.addEventListener('pointerdown', stopCycle);
  }

  const idle = document.querySelector<HTMLInputElement>('#idle')!;
  idle.addEventListener('change', () => face.setIdle(idle.checked));
  document.querySelector('#blink')!.addEventListener('click', () => face.debug.blink());
  const lids = document.querySelector<HTMLInputElement>('#lids')!;
  const lidsValue = document.querySelector<HTMLOutputElement>('#lids-value')!;
  lids.addEventListener('input', () => {
    const closure = Number(lids.value);
    face.debug.holdBlink(closure > 0 ? closure : null);
    lidsValue.value = closure > 0 ? closure.toFixed(2) : 'free';
  });

  const viseme = document.querySelector<HTMLElement>('#current-viseme')!;
  const fps = document.querySelector<HTMLElement>('#fps')!;
  const renderer = document.querySelector<HTMLElement>('#renderer')!;
  window.setInterval(() => {
    const state = face.debug.getState();
    viseme.textContent = state.viseme;
    fps.textContent = state.fps.toFixed(0);
    renderer.textContent = state.renderer;
  }, 100);

  // Speech takes over the mouth.
  face.on('start', () => {
    stopCycle();
    mark(null);
    showPose(REST_POSE);
  });

  showPose(REST_POSE);
}
