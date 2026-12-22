import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { chromium } from 'playwright';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const script = readFileSync(path.join(root, 'js/09-states.js'), 'utf8');
const styles = readFileSync(path.join(root, 'css/10-admin-dash-polish.css'), 'utf8');

class FakeElement {
    constructor() {
        this.style = {};
        this.children = [];
        this.attributes = {};
        this.className = '';
        this.textContent = '';
        this.id = '';
        this._innerHTML = '';
    }

    appendChild(child) {
        this.children.push(child);
        return child;
    }

    insertBefore(child, before) {
        const index = this.children.indexOf(before);
        if (index < 0) this.children.push(child);
        else this.children.splice(index, 0, child);
        return child;
    }

    querySelector() { return null; }

    setAttribute(name, value) {
        this.attributes[name] = value;
    }

    set innerHTML(value) {
        this._innerHTML = value;
        if (value === '') this.children = [];
    }

    get innerHTML() {
        return this._innerHTML;
    }

    get classList() {
        return { contains: name => this.className.split(/\s+/).includes(name) };
    }
}

function createEnvironment(isOnline, readyState = 'complete') {
    const listeners = new Map();
    const timers = new Map();
    let nextTimerId = 1;
    const document = { body: new FakeElement(), readyState, createElement: () => new FakeElement(), querySelector: () => null };
    const window = {
        addEventListener(name, handler) {
            const handlers = listeners.get(name) || [];
            handlers.push(handler);
            listeners.set(name, handlers);
        }
    };
    const environment = {
        document,
        window,
        navigator: { onLine: isOnline },
        setTimeout(handler, delay) {
            const id = nextTimerId++;
            timers.set(id, { handler, delay });
            return id;
        },
        clearTimeout(id) {
            timers.delete(id);
        }
    };
    vm.runInNewContext(script, environment, { filename: 'js/09-states.js' });
    return {
        document,
        timers,
        fire(name, event = {}) {
            for (const handler of listeners.get(name) || []) handler(event);
        },
        runTimers() {
            const pending = [...timers.values()];
            timers.clear();
            pending.forEach(timer => timer.handler());
            return pending;
        }
    };
}

const online = createEnvironment(true);
assert.equal(online.document.body.children.length, 0);
online.fire('online');
assert.equal(online.document.body.children.length, 0);
online.fire('offline');
const pill = online.document.body.children[0];
assert.equal(pill.id, 'skhNetPill');
assert.equal(pill.attributes.role, 'status');
assert.equal(pill.attributes['aria-live'], 'polite');
assert.equal(pill.attributes['aria-atomic'], 'true');
assert.equal(pill.className, 'skh-offline');
assert.equal(pill.children[1].textContent.trim(), 'Bila mtandao');
assert.equal(pill.style.display, 'flex');
online.fire('offline');
online.fire('skh:native-network', { detail: { online: false } });
assert.equal(online.document.body.children.length, 1);
assert.equal(pill.children[1].textContent.trim(), 'Bila mtandao');
online.fire('online');
assert.equal(pill.className, 'skh-online');
assert.equal(pill.children[1].textContent.trim(), 'Muunganisho umerudi');
assert.equal([...online.timers.values()][0].delay, 2500);
assert.equal(online.runTimers().length, 1);
assert.equal(pill.style.display, 'none');
online.fire('online');
assert.equal(pill.style.display, 'none');
assert.equal(online.timers.size, 0);
online.fire('skh:native-network', { detail: { online: false } });
assert.equal(pill.className, 'skh-offline');
online.fire('skh:native-network', { detail: { online: true } });
assert.equal(pill.className, 'skh-online');
assert.equal(online.runTimers().length, 1);

const initiallyOffline = createEnvironment(false);
assert.equal(initiallyOffline.document.body.children.length, 1);
assert.equal(initiallyOffline.document.body.children[0].className, 'skh-offline');
assert.equal(initiallyOffline.document.body.children[0].style.display, 'flex');

const networkStyles = styles.match(/#skhNetPill\s*\{([^}]+)\}/)?.[1] || '';
assert.match(networkStyles, /position:\s*relative/);
assert.match(networkStyles, /margin:\s*calc\(env\(safe-area-inset-top/);
assert.match(networkStyles, /width:\s*fit-content/);
assert.match(networkStyles, /max-width:\s*calc\(100vw\s*-\s*16px\)/);
assert.match(networkStyles, /pointer-events:\s*none/);
assert.match(networkStyles, /font-size:\s*11px/);

const browser = await chromium.launch({ args: ['--no-sandbox'] });
try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.setContent('<header class="sticky-top-section"><div class="top-nav-row" style="height:52px"><button id="cart" onclick="window.cartClicks=(window.cartClicks||0)+1">Cart</button></div></header><main id="content" style="height:1800px">Cached marketplace</main>');
    await page.addStyleTag({ content: styles });
    await page.addScriptTag({ content: script });
    const before = await page.locator('#content').boundingBox();
    const cartBefore = await page.locator('#cart').boundingBox();
    await page.context().setOffline(true);
    const pill = page.locator('#skhNetPill');
    await pill.waitFor({ state: 'visible' });
    assert.equal(await pill.evaluate(element => element.textContent.trim()), 'Bila mtandao');
    const offlineAppearance = await pill.evaluate(element => {
        const style = getComputedStyle(element);
        return { position: style.position, pointerEvents: style.pointerEvents, fontSize: style.fontSize };
    });
    assert.equal(offlineAppearance.position, 'relative');
    assert.equal(offlineAppearance.pointerEvents, 'none');
    assert.equal(offlineAppearance.fontSize, '11px');
    const pillBox = await pill.boundingBox();
    const cartBox = await page.locator('#cart').boundingBox();
    assert.ok(pillBox.y + pillBox.height <= cartBox.y || cartBox.y + cartBox.height <= pillBox.y);
    assert.ok((await page.locator('#content').boundingBox()).y >= before.y);
    assert.ok((await page.locator('#content').boundingBox()).y - before.y < 40);
    await page.locator('#cart').click();
    assert.equal(await page.evaluate(() => window.cartClicks), 1);
    assert.ok(cartBox.y >= cartBefore.y);
    await page.context().setOffline(false);
    await page.waitForFunction(() => document.querySelector('#skhNetPill')?.textContent.includes('Muunganisho umerudi'));
    await page.waitForFunction(() => document.querySelector('#skhNetPill')?.style.display === 'none', { timeout: 5000 });
    await page.context().setOffline(true);
    await pill.waitFor({ state: 'visible' });
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('skh:native-network', { detail: { online: true } })));
    await page.waitForFunction(() => document.querySelector('#skhNetPill')?.classList.contains('skh-online'));
    await page.waitForFunction(() => document.querySelector('#skhNetPill')?.style.display === 'none', { timeout: 5000 });
    await page.context().setOffline(false);
    for (const width of [320, 390, 768, 1280]) {
        await page.setViewportSize({ width, height: 844 });
        await page.context().setOffline(true);
        await page.waitForFunction(() => document.querySelector('#skhNetPill')?.classList.contains('skh-offline'));
        const pillBounds = await pill.boundingBox();
        const cartBounds = await page.locator('#cart').boundingBox();
        assert.ok(pillBounds.x >= 0 && pillBounds.x + pillBounds.width <= width);
        assert.ok(pillBounds.y + pillBounds.height <= cartBounds.y || cartBounds.y + cartBounds.height <= pillBounds.y);
        if (width !== 1280) {
            await page.context().setOffline(false);
            await page.waitForFunction(() => document.querySelector('#skhNetPill')?.classList.contains('skh-online'));
        }
    }
    console.log('NETWORK STATUS INDICATOR BROWSER: mobile/tablet/desktop offline/online/native recovery passed; inline pill stays in viewport and leaves cart clickable');
} finally {
    await browser.close();
}

console.log('NETWORK STATUS INDICATOR: 32 mocked assertions and browser transitions passed');
