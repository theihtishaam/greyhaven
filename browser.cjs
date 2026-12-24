'use strict';
// Optional QA dependency only. Run with Playwright and local Chrome installed.
const test = require('node:test');
const assert = require('node:assert/strict');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');

test('Offline browser edition', { timeout: 60000 }, async t => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  t.after(() => browser.close());
  const context = await browser.newContext({ offline: true, reducedMotion: 'reduce' });
  const page = await context.newPage();
  const errors = [],
    requests = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('request', r => { if (!r.url().startsWith('file:')) requests.push(r.url()) });
  page.setDefaultTimeout(4500);
  page.setDefaultNavigationTimeout(15000);
  const quick = name => page.locator('#quick').getByText(name, { exact: true }).click();
  const say = async text => {
    await page.fill('#say', text);
    await page.press('#say', 'Enter')
  };
  const load = () => page.goto(pathToFileURL(process.env.CALL_ENTRY||resolve(__dirname,'classic.html')).href);
  await t.test('Desktop, tablet and narrow layouts fit with sound controls and labels', async () => {
    for (const [width, height] of [
        [320, 680],
        [375, 812],
        [412, 915],
        [768, 1024],
        [801, 760],
        [1024, 768],
        [1280, 720],
        [1440, 900]
      ]) {
      await page.setViewportSize({ width, height });
      await load();
      const layout = await page.evaluate(() => {
        const el = q => document.querySelector(q);
        return {
          width: document.documentElement.scrollWidth,
          unread: el('.history').scrollHeight - el('.history').clientHeight,
          buttonOverflow: [...document.querySelectorAll('button')].some(b => b.scrollWidth > b
            .clientWidth + 1)
        };
      });
      assert.equal(layout.width, width, 'Horizontal overflow at ' + width);
      assert.ok(layout.unread < 2, 'Opening speech needs scrolling at ' + width + ' by ' + layout
        .unread + 'px');
      assert.equal(layout.buttonOverflow, false, 'Button overflow at ' + width);
    }
  });
  await t.test('Listen, cancel, redirect and confirm from the paper chart', async () => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await load();
    await page.click('#recording');
    assert.equal(await page.getAttribute('#sound', 'aria-pressed'), 'true');
    assert.equal(await page.textContent('#tape'), 'Two bells');
    await page.click('#sound');
    await quick('Compare');
    assert.match(await page.textContent('.message:last-child p'), /Both have two bells/);
    assert.equal(await page.textContent('#log'), 'Unchecked');
    await quick('Check power log');
    assert.equal(await page.textContent('#log'), 'Steam only');
    await say('Why Dry Dock over Ferry Gate?');
    assert.match(await page.textContent('.message:last-child p'), /Dry Dock fits better/);
    assert.equal(await page.isDisabled('#dispatch'), true);
    await page.locator('.site').nth(3).click();
    await page.click('#dispatch');
    assert.match(await page.textContent('.message:last-child p'), /against our evidence/);
    await quick('Cancel');
    assert.equal(await page.isDisabled('#dispatch'), true);
    await page.locator('.site').nth(2).click();
    await page.click('#dispatch');
    await quick('Confirm');
    assert.equal(await page.textContent('#selection'), 'Eli rescued at Dry Dock');
    await quick('New case');
    assert.equal(await page.textContent('#tape'), 'Unheard');
    assert.equal(await page.textContent('#log'), 'Unchecked');
  });
  await t.test('Mobile chart navigation, typed dialogue, restart dialog and alternate ending', async () => {
    await page.setViewportSize({ width: 375, height: 812 });
    await load();
    await say('Who is Eli?');
    await quick('Tell me more');
    assert.match(await page.textContent('.message:last-child p'), /yellow coat/);
    await page.click('#reset');
    await page.click('#keep');
    await page.click('#to-chart');
    await page.click('#to-line');
    await say('Send to Ferry Gate');
    await say('confirm');
    assert.equal(await page.textContent('#selection'), 'Eli was at Dry Dock');
    await quick('New case');
    await quick('Play tape');
    await quick('Check power log');
    assert.equal(await page.textContent('#log'), 'Battery only');
    await page.click('#reset');
    await page.click('#clear');
    assert.match(await page.textContent('#folio'), /03/);
    assert.equal(await page.textContent('#tape'), 'Unheard');
  });
  await t.test('Caller taps and typed rhythm share state on eight widths', async () => {
    for (const width of [320, 375, 412, 768, 801, 1024, 1280, 1440]) {
      await page.setViewportSize({width, height: 805});
      await load();
      await quick('Play tape');
      await quick('Knock back');
      assert.equal(await page.getAttribute('#target-beats', 'aria-label'), 'short, long, short');
      const sizes = await page.evaluate(() => ({
        width: document.documentElement.scrollWidth,
        overflow: [...document.querySelectorAll('#quick button, #taps')].some(b => b.scrollWidth > b.clientWidth + 1),
        hit: Math.min(...Array.from(document.querySelectorAll('#quick button'), b => b.getBoundingClientRect().height))
      }));
      assert.deepEqual(sizes, {width, overflow: false, hit: 44});
      await page.keyboard.press('1');
      assert.equal(await page.getAttribute('#your-beats', 'aria-label'), 'short');
      await quick('2 · Long');
      await quick('1 · Short');
      assert.match(await page.textContent('#status'), /SIGNAL RETURNED/);
      assert.equal(await page.isVisible('#taps'), false);
      assert.equal(await page.textContent('#log'), 'Unchecked');
      await quick('Check power log');
      await quick('Send to Dry Dock');
      await quick('Confirm');
      assert.match(await page.textContent('.message:last-child p'), /tapping twice/);
      await quick('New case');
      await say('knock back');
      await say('111');
      assert.match(await page.textContent('.message:last-child p'), /Only static/);
      await say('long short long');
      assert.match(await page.textContent('.message:last-child p'), /I hear you/);
    }
  });
  await t.test('Ask Eli about a shore, solve without the log, replay and reset', async () => {
    for (const width of [320,375,768,820,1440]) {
      await page.setViewportSize({width,height:800});
      await load();
      await quick('Play tape');
      await quick('Knock back');
      await say('short long short');
      // Number shortcuts never steal the typed reply. Leave the composer first.
      await page.keyboard.press('6');
      assert.equal(await page.inputValue('#say'),'6');
      await page.fill('#say','');
      await page.focus('#quick button');
      await page.keyboard.press('6');
      assert.equal(await page.textContent('#log'),'Unchecked');
      assert.match(await page.textContent('#wire-reply'),/WEST SHORE.*long knock/);
      assert.match(await page.textContent('#remaining'),/1 MATCH/);
      assert.equal(await page.isDisabled('#dispatch'),true);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
      await quick('Replay knocks');
      await page.focus('#quick button');
      await page.keyboard.press('7');
      assert.match(await page.textContent('#status'),/YOUR RETURN SIGNAL/);
      assert.equal(await page.getAttribute('#target-beats','aria-label'),'Waiting for your taps');
      for(const digit of '222')await page.keyboard.press(digit);
      assert.equal(await page.isDisabled('#dispatch'),true);
      assert.match(await page.textContent('.message:last-child p'),/has your signal/);
      await quick('Send to Dry Dock');
      await quick('Confirm');
      assert.match(await page.textContent('.message:last-child p'),/west shore and two bells/);
      assert.match(await page.textContent('#wire-reply'),/YOUR SIGNAL.*long, long, long/);
      await quick('Hear my signal');
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
      await quick('New case');
      assert.equal(await page.isVisible('#wire-reply'),false);
      assert.equal(await page.isVisible('.banks'),false);
    }
  });
  assert.deepEqual(errors, []);
  assert.deepEqual(requests, []);
});
