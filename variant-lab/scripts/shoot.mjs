// Screenshot variant-lab variants at desktop and phone widths.
//
//   node shoot.mjs --base https://app.test/settings-lab --out .context/lab/shots current a b c d e
//
// For each letter, loads <base>?<param>=<letter> (param defaults to `v`), hides the picker and any
// page-level or sticky header outside the scope (they land mid-capture otherwise), hides the
// inline-comments overlay (#lab-comments: its bar and pins), scrolls the page top to bottom so
// lazy-loaded images load, and screenshots the element matching --scope (default #lab-scope), or
// the full page if nothing matches, into <out>/<letter>-{desktop,mobile}.png. Uses a real 390px
// viewport, which headless Chrome's --window-size can't do.
// Options: --param <key> changes the query key; --scope <css> changes the captured element;
// --hide <css> overrides what is hidden (the comments overlay stays hidden regardless);
// --wait <ms> adds a pause after load (motion, hydration); --dark renders with
// prefers-color-scheme: dark and writes <letter>-{desktop,mobile}-dark.png; --show-comments
// keeps the comment pins in the capture.
// For a lab varied in separate parts: --param header --scope '#lab-header' a b c d e.
// Exits 1 if any page fails to load.
//
// Run from the project root so `playwright` resolves from its node_modules. If Playwright's own
// Chromium build isn't downloaded, it falls back to the installed Google Chrome.
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const require = createRequire(join(process.cwd(), 'noop.js'));
const { chromium } = require('playwright');

const opts = {
  base: null,
  out: '.context/lab/shots',
  param: 'v',
  scope: '#lab-scope',
  hide: '#lab-picker, #landing-lab-picker, body > header, header.sticky, header.fixed',
  wait: 300,
  dark: false,
  showComments: false,
};
const letters = [];
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) {
  const arg = argv[i];
  if (arg === '--base') opts.base = argv[++i];
  else if (arg === '--out') opts.out = argv[++i];
  else if (arg === '--param') opts.param = argv[++i];
  else if (arg === '--scope') opts.scope = argv[++i];
  else if (arg === '--hide') opts.hide = argv[++i];
  else if (arg === '--wait') opts.wait = Number(argv[++i]);
  else if (arg === '--dark') opts.dark = true;
  else if (arg === '--show-comments') opts.showComments = true;
  else letters.push(arg);
}
if (!opts.base || letters.length === 0) {
  console.error('usage: node shoot.mjs --base <lab-url> [--out dir] [--param v] [--scope css] [--hide css] [--wait ms] [--dark] [--show-comments] <letter> [...]');
  process.exit(2);
}
mkdirSync(opts.out, { recursive: true });

const viewports = [
  ['desktop', { width: 1440, height: 900 }, 1],
  ['mobile', { width: 390, height: 844 }, 2],
];

let browser;
try {
  browser = await chromium.launch();
} catch (err) {
  console.error(`Playwright's Chromium failed to launch, trying installed Chrome: ${err.message.split('\n')[0]}`);
  browser = await chromium.launch({ channel: 'chrome' });
}
try {
  for (const letter of letters) {
    const url = new URL(opts.base);
    url.searchParams.set(opts.param, letter);
    const prefix = opts.param === 'v' ? '' : `${opts.param}-`;
    for (const [name, viewport, scale] of viewports) {
      const page = await browser.newPage({
        viewport,
        deviceScaleFactor: scale,
        colorScheme: opts.dark ? 'dark' : 'light',
        reducedMotion: 'reduce',
        ignoreHTTPSErrors: true,
      });
      const res = await page.goto(url.toString(), { waitUntil: 'networkidle' });
      if (!res || !res.ok()) {
        console.error(`${opts.param}=${letter} ${name}: HTTP ${res ? res.status() : 'no response'}`);
        process.exitCode = 1;
        await page.close();
        continue;
      }
      // Hide only what sits outside the scope: a sticky header inside a whole-page variant is
      // part of the variant.
      await page.evaluate(({ hide, scope, showComments }) => {
        const root = document.querySelector(scope);
        for (const el of document.querySelectorAll(hide)) {
          if (!root || !root.contains(el)) el.style.setProperty('display', 'none', 'important');
        }
        // The comments overlay is never part of a variant, wherever the scope is.
        if (!showComments) document.getElementById('lab-comments')?.style.setProperty('display', 'none', 'important');
      }, { hide: opts.hide, scope: opts.scope, showComments: opts.showComments });
      // Lazy images (loading="lazy", IntersectionObserver) only load once scrolled near, and a
      // capture taken from the top leaves them blank. Scroll through, wait for them, scroll back.
      await page.evaluate(async () => {
        const pause = (ms) => new Promise((r) => setTimeout(r, ms));
        for (let y = 0; y < document.documentElement.scrollHeight; y += innerHeight / 2) {
          scrollTo(0, y);
          await pause(60);
        }
        scrollTo(0, 0);
        const pending = [...document.images].filter((img) => !img.complete);
        await Promise.race([
          Promise.all(pending.map((img) => new Promise((r) => {
            img.addEventListener('load', r, { once: true });
            img.addEventListener('error', r, { once: true });
          }))),
          pause(5000),
        ]);
      });
      await page.waitForLoadState('networkidle');
      if (opts.wait) await page.waitForTimeout(opts.wait);
      const path = join(opts.out, `${prefix}${letter}-${name}${opts.dark ? '-dark' : ''}.png`);
      const scoped = page.locator(opts.scope).first();
      if (await scoped.count()) await scoped.screenshot({ path });
      else await page.screenshot({ path, fullPage: true });
      console.log(path);
      await page.close();
    }
  }
} finally {
  await browser.close();
}
