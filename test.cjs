const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const { readFile } = require('node:fs/promises');
const { extname, resolve, sep } = require('node:path');
const { chromium, devices, expect, webkit } = require('playwright/test');

const dist = resolve(__dirname, 'dist');
const types = {
  '.css': 'text/css',
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json',
};

const server = createServer(async (request, response) => {
  const { pathname } = new URL(request.url, 'http://localhost');
  const file = resolve(dist, pathname === '/' ? 'index.html' : `.${pathname}`);
  try {
    if (!file.startsWith(dist + sep)) throw new Error('Outside dist');
    response.setHeader('Content-Type', types[extname(file)] || 'application/octet-stream');
    response.end(await readFile(file));
  } catch {
    response.writeHead(404).end();
  }
});

async function verifyLayout(page, keypad) {
  const layout = await page.evaluate(() => {
    const box = (element) => element.getBoundingClientRect().toJSON();
    return {
      width: window.innerWidth,
      height: window.innerHeight,
      scrollWidth: document.documentElement.scrollWidth,
      scrollHeight: document.documentElement.scrollHeight,
      input: box(document.querySelector('#expression')),
      nav: box(document.querySelector('nav')),
      tape: box(document.querySelector('#tape')),
      pad: box(document.querySelector('#pad')),
      keys: [...document.querySelectorAll('#pad button')].map(box),
    };
  });

  assert.ok(layout.scrollWidth <= layout.width + 1, 'Page fits viewport width');
  assert.ok(layout.scrollHeight <= layout.height + 1, 'Page fits viewport height');
  assert.ok(layout.input.bottom <= layout.nav.top + 1, 'Input fits above mode controls');
  assert.ok(layout.tape.bottom <= layout.input.top + 1, 'Tape fits above input');
  if (!keypad) {
    assert.ok(layout.tape.height >= layout.height / 3, 'Tape has room for work in keyboard mode');
    assert.equal(layout.pad.height, 0, 'Hidden keypad takes up no keyboard-mode space');
    return layout.tape.height;
  }

  assert.ok(layout.nav.bottom <= layout.pad.top + 1, 'Mode controls fit above keypad');
  assert.ok(layout.keys.length >= 16, 'Keypad is populated');
  for (const [index, key] of layout.keys.entries()) {
    assert.ok(key.width >= 44 && key.height >= 44, `Key ${index + 1} has a usable touch target`);
    assert.ok(key.left >= 0 && key.right <= layout.width + 1, `Key ${index + 1} fits horizontally`);
    assert.ok(key.top >= 0 && key.bottom <= layout.height + 1, `Key ${index + 1} fits vertically`);
    for (const other of layout.keys.slice(index + 1)) {
      const horizontalGap = Math.max(key.left - other.right, other.left - key.right);
      const verticalGap = Math.max(key.top - other.bottom, other.top - key.bottom);
      assert.ok(Math.max(horizontalGap, verticalGap) >= 5, `Key ${index + 1} has space around it`);
    }
  }
  return layout.tape.height;
}

async function verifyCalculator(engine, options, origin) {
  const browser = await engine.launch(options);
  try {
    const { defaultBrowserType, ...iphone } = devices['iPhone 13'];
    const context = await browser.newContext(iphone);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));

    const expression = page.locator('#expression');
    const dialog = page.locator('dialog');
    const tape = page.locator('#tape');
    const pad = page.locator('#pad');
    const key = (label) => page.locator('#pad').getByRole('button', { name: label, exact: true });

    async function expectCommitted(input, result) {
      await expect(tape).toBeVisible();
      await expect(tape.locator('.entry').last().getByRole('button')).toHaveText([input, result]);
      await expect(expression).toHaveValue('');
    }

    async function calculate(input, result) {
      await expression.fill(input);

      await expression.press('Enter');
      await expectCommitted(input, result);
    }

    assert.equal((await page.goto(origin)).status(), 200);
    await expect(page).toHaveTitle('Cloudy Calculator');
    await expect(tape).toBeVisible();
    await expect(pad).toBeHidden();
    await expect(page.locator('header,h1,#go,#func,#unit')).toHaveCount(0);
    await expect(expression).toHaveCSS('font-family', /Courier/);
    await expect(tape).toHaveCSS('background-color','rgb(5, 5, 5)');
    const keyboardTapeHeight = await verifyLayout(page, false);

    await expect(page.locator('nav button')).toHaveText(['Clear','Keypad','Ans','Help']);
    for (const width of [320,375,390,430]) {
      await page.setViewportSize({width,height:844});
      assert.ok(await page.locator('nav button').evaluateAll(buttons => buttons.every(b =>
        b.scrollWidth<=b.clientWidth && b.clientHeight>=44 && b.clientWidth>=44)));
    }
    await page.setViewportSize({width:390,height:844});
    const caret = page.locator('.empty-caret');
    await expect(caret).toBeHidden();
    await expression.tap();
    await expect(expression).toBeFocused();
    await expect(caret).toBeVisible();
    await expect(caret).toHaveCSS('background-color','rgb(255, 255, 255)');
    await expression.press('1');
    await expect(caret).toBeHidden();
    await expect(expression).toHaveCSS('caret-color','rgb(255, 255, 255)');
    await expression.fill('123');
    await expression.evaluate(el=>el.setSelectionRange(2,2));
    await page.locator('.composer #back').tap();
    await expect(expression).toHaveValue('13');
    await expression.evaluate(el=>el.select());
    await page.locator('#back').tap();
    await expect(expression).toHaveValue('');
    await page.locator('#ans').tap();
    await expect(expression).toHaveValue('ans');
    await expression.fill('tempo = 120');
    await page.waitForTimeout(400);
    assert.equal(page.workers().length, 0, 'No evaluation while typing');
    await expect(tape.locator('.entry')).toHaveCount(0);
    await expect(page.locator('#errorMessage')).toHaveText('');
    await calculate('2 + 3 * 4', '14');
    await calculate('sqrt(81) + 2^3', '17');
    await calculate('2 inch to cm', /^5\.08\s*cm$/);
    await calculate('cloudTest = 12', '12');
    await calculate('cloudTest / 3', '4');

    const row = tape.locator('.entry').first().locator('button');
    await expression.fill('2 * ()');
    await expression.evaluate(el => el.setSelectionRange(5, 5));
    await row.last().tap();
    await expect(expression).toHaveValue('2 * (14)');
    assert.deepEqual(await expression.evaluate(el => [el.selectionStart,el.selectionEnd]),[7,7]);
    await expression.fill('3 * () + 10');
    await expression.evaluate(el => el.setSelectionRange(5,5));
    await row.first().tap();
    await expect(expression).toHaveValue('3 * (2 + 3 * 4) + 10');
    assert.deepEqual(await expression.evaluate(el => [el.selectionStart,el.selectionEnd]),[14,14]);
    await calculate('+7', '7');
    await tape.locator('.entry').last().locator('button').first().tap();
    await expect(expression).toHaveValue('+7');
    await expression.fill('');
    await page.locator('#type').tap();
    await expect(page.locator('#type')).toHaveText('Keypad');
    await expect(key('7')).toBeVisible();
    for (const label of ['=', '(', ')', '+', '×']) {
      await expect(key(label)).toHaveCSS('background-color','rgb(48, 48, 48)');
    }
    for (const label of ['%', '0', '7']) {
      await expect(key(label)).toHaveCSS('background-color','rgb(27, 27, 27)');
    }
    await expect(row.first()).toHaveCSS('color','rgb(188, 188, 188)');
    await expect(row.last()).toHaveCSS('color','rgb(255, 255, 255)');
    await expect(row.last()).toHaveCSS('font-family', /Courier/);
    const keypadTapeHeight = await verifyLayout(page, true);
    assert.ok(keypadTapeHeight < keyboardTapeHeight, 'Keyboard mode leaves more room for the tape');

    await expression.tap();
    await expect(pad).toBeVisible();
    await expect(expression).toBeFocused();
    // Emulate the visual viewport remaining above an on-screen keyboard.
    await page.evaluate(() => {
      Object.defineProperty(visualViewport,'height',{configurable:true,value:375});
      visualViewport.dispatchEvent(new Event('resize'));
    });
    await expect(page.locator('body')).toHaveClass(/typing/);
    await expect(caret).toBeVisible();
    await expect(caret).toHaveCSS('background-color','rgb(255, 255, 255)');
    const caretBox = await caret.boundingBox(), inputBox = await expression.boundingBox();
    assert.ok(caretBox.y>=inputBox.y && caretBox.y+caretBox.height<=inputBox.y+inputBox.height);
    assert.ok(Math.abs(caretBox.x-inputBox.x-14)<1);
    assert.ok((await pad.boundingBox()).y + (await pad.boundingBox()).height <= 375);
    assert.ok((await expression.boundingBox()).y >= 0);
    await expression.press('2');
    await key('7').tap();
    await expect(expression).toHaveValue('27');
    await expect(expression).toBeFocused();
    await page.locator('#type').tap();
    await expect(pad).toBeHidden();
    await expect(expression).toBeFocused();
    await page.locator('#type').tap();
    await expect(expression).toBeFocused();
    await page.evaluate(() => {
      delete visualViewport.height;
      visualViewport.dispatchEvent(new Event('resize'));
    });
    await key('AC').tap();
    await key('7').tap();
    await expect(expression).toHaveValue('7');
    await key('AC').tap();
    await expect(expression).toHaveValue('');
    for (const label of ['7', '×', '6', '=']) {
      await key(label).tap();
    }
    await expectCommitted(/7\s*[*×]\s*6/, '42');

    await expect(tape).toContainText('cloudTest');
    await expect(page.locator('#history,#searchHistory')).toHaveCount(0);
    await page.locator('#guide').tap();
    await expect(dialog).toBeVisible();
    await expect(dialog.locator('#sheet')).toHaveText(/\S/);
    await expect(dialog.locator('#sheet')).toContainText(/Build [a-f0-9]{8}/);
    await dialog.getByText('Use classic theme').tap();
    await expect(page.locator('html')).toHaveClass(/classic/);
    await Promise.all([
      page.waitForURL(origin+'update.html',{waitUntil:'commit'}),
      dialog.getByText('Check for updates').tap(),
    ]);
    await page.waitForURL(origin);
    await expect(page.locator('html')).toHaveClass(/classic/);
    await page.locator('#guide').tap();
    await dialog.getByText('Use dark theme').tap();
    await dialog.locator('#close').tap();
    await expect(page.locator('header,h1,#go,#func,#unit')).toHaveCount(0);
    await expect(tape.locator('.entry').last().locator('button').last()).toHaveText('42');

    await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
    await page.reload();
    await calculate('cloudTest + 5', '17');

    await context.setOffline(true);
    await page.reload();
    await expectCommitted('cloudTest + 5', '17');
    await calculate('cloudTest + 6', '18');
    for (const [source, answer] of [
      ['1 cup to tablespoon', '16 tablespoon'],
      ['1 cup to tablespoons', '16 tablespoons'],
      ['1 cup to tbsp', '16 tbsp'],
      ['1 cup to tbl', '16 tbl'],
      ['1 cup to teaspoons', '48 teaspoons'],
      ['1 cup to tsp', '48 tsp'],
      ['1 tablespoon to teaspoon', '3 teaspoon'],
      ['3 tsp to tbsp', '1 tbsp'],
      ['16 tbsp to cup', '1 cup'],
      ['48 teaspoons to cups', '1 cups'],
      ['1 cup to ml', '236.5882365 ml'],
      ['1 tbsp to ml', '14.78676478125 ml'],
    ]) await calculate(source,answer);
    await calculate('triple(x)=3*x','triple(x)=3*x');
    await calculate('speedTest=5 m','5 m');
    const inspect = async () => {
      await page.locator('#guide').tap();
      await dialog.getByText('Variables and functions',{exact:true}).tap();
      await expect(dialog.locator('h2')).toHaveText('Variables and functions');
    };
    const remove = async name => {
      const b=dialog.getByRole('button',{name:'Remove '+name,exact:true});
      await b.tap();
      await expect(b).toHaveText('Confirm');
      await b.tap();
      await expect(b).toHaveCount(0);
    };
    await inspect();
    await expect(dialog.getByText('speedTest = 5 m')).toBeVisible();
    await remove('speedTest');
    await dialog.getByText('triple(x)=3*x',{exact:true}).tap();
    await expect(expression).toHaveValue('triple(');
    await page.reload();
    await calculate('triple(cloudTest)','36');
    await inspect();
    await expect(dialog.getByText('speedTest = 5 m')).toHaveCount(0);
    await remove('triple');
    await dialog.locator('#close').tap();
    await page.reload();
    await expectCommitted('triple(cloudTest)','36');
    await inspect();
    await expect(dialog.getByText('triple(x)=3*x')).toHaveCount(0);
    await dialog.getByText('Reset variables, functions and Ans').tap();
    await dialog.getByText('Confirm reset').tap();
    await expect(dialog).toBeHidden();
    await page.reload();
    await expectCommitted('triple(cloudTest)','36');
    await inspect();
    await expect(dialog.getByText(/Nothing saved/)).toBeVisible();
    assert.deepEqual(errors, [], 'No uncaught browser errors');
    console.log(`${engine.name()}: mobile layout, calculator, history, persistence, and offline reload passed`);
  } finally {
    await browser.close();
  }
}

async function main() {
  await readFile(resolve(dist, 'index.html'));
  await new Promise((done, fail) => {
    server.once('error', fail);
    server.listen(0, '127.0.0.1', done);
  });

  try {
    const origin = process.env.TARGET || `http://127.0.0.1:${server.address().port}/`;
    if (!process.env.TEST_TAILNET_IP) await verifyCalculator(webkit, {}, origin);
    if (process.argv.includes('--chrome')) {
      await verifyCalculator(chromium, {
        args: process.env.TEST_TAILNET_IP ? ['--host-resolver-rules=MAP '+new URL(origin).hostname+' '+process.env.TEST_TAILNET_IP] : [],
        executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      }, origin);
    }
  } finally {
    server.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
