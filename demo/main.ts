// Demo harness. It only uses the public API of the module (src/index.ts).
import portraitUrl from '../assets/source/bromita_1.png?url';

const stage = document.querySelector<HTMLDivElement>('#stage')!;
const portrait = new Image();
portrait.src = portraitUrl;
portrait.alt = 'BroSonnet base portrait';
stage.append(portrait);
