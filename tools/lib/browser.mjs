// Shared by the dev tools: drive the Chrome (or Edge) already installed on the machine.
import { chromium } from 'playwright-core';

export async function launchBrowser() {
  const args = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--mute-audio'];
  let lastError;
  for (const channel of ['chrome', 'msedge']) {
    try {
      return await chromium.launch({ channel, headless: true, args });
    } catch (error) {
      lastError = error;
    }
  }
  throw new Error(`Neither Chrome nor Edge could be started: ${lastError}`);
}
