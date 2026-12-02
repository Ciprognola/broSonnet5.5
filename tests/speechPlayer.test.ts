import { describe, expect, it, vi } from 'vitest';
import { createCatalog } from '../src/speech/catalog';
import { SpeechPlayer, type SpeechEvents } from '../src/speech/SpeechPlayer';
import { timelineFromVisemes } from '../src/speech/timeline';
import { AudioFileVoice, type AudioLike } from '../src/speech/voices/AudioFileVoice';
import { SilentVoice } from '../src/speech/voices/SilentVoice';
import type { SpeechRequest, Voice, VoiceEvents } from '../src/speech/voices/Voice';

const catalog = createCatalog([
  {
    id: 'mama',
    text: 'mama',
    visemes: [
      { viseme: 'MBP', start: 0, end: 0.1 },
      { viseme: 'AI', start: 0.1, end: 0.4 },
      { viseme: 'MBP', start: 0.4, end: 0.5 },
      { viseme: 'AI', start: 0.5, end: 0.8 },
    ],
  },
  { id: 'recorded', text: 'Recorded.', audio: 'audio/recorded.mp3' },
]);

/** A voice that is driven by hand. */
class FakeVoice implements Voice {
  readonly spoken: Array<{ request: SpeechRequest; events: VoiceEvents; stopped: boolean }> = [];
  time = 0;

  speak(request: SpeechRequest, events: VoiceEvents) {
    const entry = { request, events, stopped: false };
    this.spoken.push(entry);
    const timeline = timelineFromVisemes([{ viseme: 'O', start: 0, end: 1 }]);
    timeline.words = [
      { text: 'one', charIndex: 0, charLength: 3, start: 0, end: 0.5 },
      { text: 'two', charIndex: 4, charLength: 3, start: 0.5, end: 1 },
    ];
    return {
      position: () => ({ timeline, time: this.time }),
      stop: () => (entry.stopped = true),
    };
  }
}

function setUp(voice: Voice = new FakeVoice()) {
  const player = new SpeechPlayer({ catalog, voiceFor: () => voice, lead: 0 });
  const log: string[] = [];
  const seen: { [K in keyof SpeechEvents]?: SpeechEvents[K][] } = {};
  for (const type of ['start', 'viseme', 'word', 'end', 'error'] as const) {
    player.on(type, (payload) => {
      (seen[type] ??= [] as never[]).push(payload as never);
      if (type === 'viseme') log.push(`viseme:${(payload as SpeechEvents['viseme']).viseme}`);
      else if (type === 'word') log.push(`word:${(payload as SpeechEvents['word']).word}`);
      else log.push(type);
    });
  }
  return { player, log, seen };
}

describe('SpeechPlayer', () => {
  it('fires start, viseme, word and end in order and resolves', async () => {
    const voice = new FakeVoice();
    const { player, log } = setUp(voice);
    const done = player.speak({ text: 'one two' });
    voice.spoken[0].events.start();
    player.update(0);
    voice.time = 0.6;
    player.update(0.6);
    voice.spoken[0].events.end();
    await expect(done).resolves.toBe('finished');
    expect(log).toEqual(['start', 'viseme:O', 'word:one', 'word:two', 'viseme:rest', 'end']);
    expect(player.speaking).toBe(false);
    expect(player.update(1)).toEqual({ rest: 1 });
  });

  it('queues lines and speaks them one at a time', async () => {
    const voice = new FakeVoice();
    const { player } = setUp(voice);
    const first = player.speak({ text: 'first' });
    const second = player.speak('mama');
    expect(voice.spoken.map((s) => s.request.text)).toEqual(['first']);
    voice.spoken[0].events.end();
    await first;
    expect(voice.spoken.map((s) => s.request.text)).toEqual(['first', 'mama']);
    expect(voice.spoken[1].request.line?.id).toBe('mama');
    voice.spoken[1].events.end();
    await expect(second).resolves.toBe('finished');
  });

  it('stop() silences the current line and drops the queue', async () => {
    const voice = new FakeVoice();
    const { player, seen } = setUp(voice);
    const first = player.speak({ text: 'first' });
    const second = player.speak({ text: 'second' });
    voice.spoken[0].events.start();
    player.stop();
    await expect(Promise.all([first, second])).resolves.toEqual(['stopped', 'stopped']);
    expect(voice.spoken).toHaveLength(1);
    expect(voice.spoken[0].stopped).toBe(true);
    expect(seen.end).toMatchObject([{ text: 'first', outcome: 'stopped' }]);
    // A late callback from the stopped voice changes nothing.
    voice.spoken[0].events.end();
    expect(seen.end).toHaveLength(1);
  });

  it('interrupt cuts in', async () => {
    const voice = new FakeVoice();
    const { player } = setUp(voice);
    const first = player.speak({ text: 'first' });
    player.speak({ text: 'urgent' }, { interrupt: true });
    await expect(first).resolves.toBe('stopped');
    expect(voice.spoken.map((s) => s.request.text)).toEqual(['first', 'urgent']);
  });

  it('reports an unknown line', async () => {
    const { player, seen } = setUp();
    await expect(player.speak('nope')).resolves.toBe('error');
    expect(seen.error?.[0].error.message).toContain('"nope"');
  });

  it('reports a failing voice and carries on with the queue', async () => {
    const voice = new FakeVoice();
    const { player, seen } = setUp(voice);
    const first = player.speak({ text: 'first' });
    player.speak({ text: 'second' });
    voice.spoken[0].events.error(new Error('boom'));
    await expect(first).resolves.toBe('error');
    expect(seen.error?.[0].error.message).toBe('boom');
    expect(voice.spoken).toHaveLength(2);
  });

  it('survives a voice that throws', async () => {
    const { player, seen } = setUp({
      speak() {
        throw new Error('no engine');
      },
    });
    await expect(player.speak({ text: 'hi' })).resolves.toBe('error');
    expect(seen.error).toHaveLength(1);
    expect(player.speaking).toBe(false);
  });

  it('does nothing for empty text', async () => {
    const voice = new FakeVoice();
    const { player } = setUp(voice);
    await expect(player.speak({ text: '  ' })).resolves.toBe('finished');
    expect(voice.spoken).toHaveLength(0);
  });

  it('keeps going when a listener throws', async () => {
    const voice = new FakeVoice();
    const { player } = setUp(voice);
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    player.on('start', () => {
      throw new Error('listener bug');
    });
    const done = player.speak({ text: 'hi' });
    voice.spoken[0].events.start();
    voice.spoken[0].events.end();
    await expect(done).resolves.toBe('finished');
    quiet.mockRestore();
  });
});

describe('SilentVoice', () => {
  it('plays the timing of a catalog line against the frame clock', async () => {
    const { player, log } = setUp(new SilentVoice());
    const done = player.speak('mama');
    const seen: number[] = [];
    for (let now = 10; now < 11.2 && player.speaking; now += 0.02) {
      seen.push(player.update(now).AI ?? 0);
    }
    await expect(done).resolves.toBe('finished');
    expect(Math.max(...seen)).toBe(1);
    expect(log.filter((l) => l === 'viseme:MBP')).toHaveLength(2);
  });

  it('reports text it has no timing for', async () => {
    const { player } = setUp(new SilentVoice());
    const done = player.speak({ text: 'hello' });
    player.update(0);
    await expect(done).resolves.toBe('error');
  });
});

describe('AudioFileVoice', () => {
  function fakeAudio() {
    const audio: AudioLike & { paused: boolean; url?: string } = {
      currentTime: 0,
      duration: 2,
      paused: true,
      onplaying: null,
      onended: null,
      onerror: null,
      play: async () => void (audio.paused = false),
      pause: () => void (audio.paused = true),
    };
    return audio;
  }
  const estimate = () => timelineFromVisemes([{ viseme: 'AI', start: 0, end: 1 }]);

  it('follows the audio clock and stretches an estimate over the recording', async () => {
    const audio = fakeAudio();
    const voice = new AudioFileVoice({
      baseUrl: 'https://app.example/',
      estimate,
      createAudio: (url) => Object.assign(audio, { url }),
    });
    const { player, log } = setUp(voice);
    const done = player.speak('recorded');
    expect(audio.url).toBe('https://app.example/audio/recorded.mp3');
    expect(player.update(0)).toEqual({ rest: 1 });
    audio.onplaying!(new Event('playing'));
    audio.currentTime = 1.5; // past the 1 s estimate, inside the 2 s recording
    expect(player.update(5)).toEqual({ AI: 1 });
    audio.onended!(new Event('ended'));
    await expect(done).resolves.toBe('finished');
    expect(player.update(6)).toEqual({ rest: 1 });
    expect(log[0]).toBe('start');
  });

  it('pauses the audio on stop', async () => {
    const audio = fakeAudio();
    const { player } = setUp(new AudioFileVoice({ createAudio: () => audio }));
    const done = player.speak('recorded');
    player.stop();
    await expect(done).resolves.toBe('stopped');
    expect(audio.paused).toBe(true);
  });

  it('reports audio that cannot be played', async () => {
    const audio = fakeAudio();
    audio.play = () => Promise.reject(new Error('blocked'));
    const { player, seen } = setUp(new AudioFileVoice({ createAudio: () => audio }));
    await expect(player.speak('recorded')).resolves.toBe('error');
    expect(seen.error?.[0].error.message).toContain('blocked');
  });
});
