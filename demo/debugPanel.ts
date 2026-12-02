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

  showPose(REST_POSE);
}
