// Landmark overlay: shows the committed points on the face and lets the PO drag them.
import { formatLandmarks, type BroSonnetFace, type FaceLandmarks, type Point } from '../src/index';

const SVG = 'http://www.w3.org/2000/svg';

interface Line {
  name: string;
  color: string;
  points: (landmarks: FaceLandmarks) => Point[];
}

const LINES: Line[] = [
  { name: 'lip seam', color: '#00d84a', points: (l) => l.mouth.seam },
  { name: 'upper lip', color: '#ff2bd6', points: (l) => l.mouth.upperOuter },
  { name: 'lower lip', color: '#00c8ff', points: (l) => l.mouth.lowerOuter },
  { name: 'jaw', color: '#ffd400', points: (l) => l.jaw },
  { name: 'nose base', color: '#ffffff', points: (l) => [l.noseBase] },
  { name: 'chin', color: '#ff8a00', points: (l) => [l.chin] },
  { name: 'left upper lid', color: '#ff3030', points: (l) => l.eyes.left.upper },
  { name: 'left lower lid', color: '#4060ff', points: (l) => l.eyes.left.lower },
  { name: 'right upper lid', color: '#ff3030', points: (l) => l.eyes.right.upper },
  { name: 'right lower lid', color: '#4060ff', points: (l) => l.eyes.right.lower },
];

export function setUpCalibration(face: BroSonnetFace, stage: HTMLElement): void {
  const toggle = document.querySelector<HTMLInputElement>('#overlay')!;
  const save = document.querySelector<HTMLButtonElement>('#save-landmarks')!;
  const download = document.querySelector<HTMLButtonElement>('#download-landmarks')!;
  const reset = document.querySelector<HTMLButtonElement>('#reset-landmarks')!;
  const status = document.querySelector<HTMLParagraphElement>('#calibration-status')!;
  const original = face.debug.getLandmarks();
  let landmarks = face.debug.getLandmarks();
  let svg: SVGSVGElement | null = null;

  const setDirty = (dirty: boolean) => {
    save.disabled = reset.disabled = !dirty;
  };

  function draw(): void {
    if (!svg) return;
    svg.replaceChildren();
    for (const line of LINES) {
      const points = line.points(landmarks);
      const placed = points.map((p) => face.debug.imageToContainer(p));
      const path = document.createElementNS(SVG, 'polyline');
      path.setAttribute('points', placed.map((p) => p.join(',')).join(' '));
      path.setAttribute('stroke', line.color);
      svg.append(path);
      placed.forEach(([x, y], index) => {
        const dot = document.createElementNS(SVG, 'circle');
        dot.setAttribute('cx', String(x));
        dot.setAttribute('cy', String(y));
        dot.setAttribute('r', '2.5');
        dot.setAttribute('fill', line.color);
        const title = document.createElementNS(SVG, 'title');
        title.textContent = `${line.name} ${index + 1}`;
        dot.append(title);
        dot.addEventListener('pointerdown', (event) => drag(event, line, index));
        svg!.append(dot);
      });
    }
  }

  function drag(start: PointerEvent, line: Line, index: number): void {
    start.preventDefault();
    const from: Point = [...line.points(landmarks)[index]];
    // Container pixels per image pixel.
    const scale = face.debug.imageToContainer([1, 0])[0] - face.debug.imageToContainer([0, 0])[0];
    const move = (event: PointerEvent) => {
      const next = structuredClone(landmarks);
      line.points(next)[index].splice(
        0,
        2,
        Math.round((from[0] + (event.clientX - start.clientX) / scale) * 10) / 10,
        Math.round((from[1] + (event.clientY - start.clientY) / scale) * 10) / 10,
      );
      try {
        face.debug.setLandmarks(next);
      } catch (error) {
        // E.g. dragged past a neighbouring point: keep the last valid position.
        status.textContent = String(error);
        return;
      }
      landmarks = next;
      status.textContent = '';
      setDirty(true);
      draw();
    };
    const stop = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', stop);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', stop);
  }

  const idle = document.querySelector<HTMLInputElement>('#idle')!;
  toggle.addEventListener('change', () => {
    // The points describe the still photograph, so the head holds still while they are shown.
    face.setIdle(!toggle.checked && idle.checked);
    if (toggle.checked) {
      svg = document.createElementNS(SVG, 'svg');
      svg.classList.add('overlay');
      stage.append(svg);
      draw();
    } else {
      svg?.remove();
      svg = null;
    }
  });
  new ResizeObserver(() => requestAnimationFrame(draw)).observe(stage);

  save.addEventListener('click', async () => {
    const response = await fetch('/__landmarks', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: formatLandmarks(landmarks),
    });
    status.textContent = response.ok
      ? 'Saved to assets/face/base.landmarks.json'
      : `Save failed: ${await response.text()}`;
    if (response.ok) setDirty(false);
  });

  download.addEventListener('click', () => {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(
      new Blob([formatLandmarks(landmarks)], { type: 'application/json' }),
    );
    link.download = 'base.landmarks.json';
    link.click();
    URL.revokeObjectURL(link.href);
  });

  reset.addEventListener('click', () => {
    landmarks = structuredClone(original);
    face.debug.setLandmarks(landmarks);
    setDirty(false);
    draw();
  });
}
