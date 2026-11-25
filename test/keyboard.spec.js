import { test, expect } from '@playwright/test'

// Reproduction for https://github.com/julianmateu/light-cmd-palette/issues/1
// "1st Escape unfocuses input and only 2nd time closes dialog".

async function pressShortcut (page) {
  await page.keyboard.down('Control')
  await page.keyboard.down('Shift')
  await page.keyboard.press('H')
  await page.keyboard.up('Shift')
  await page.keyboard.up('Control')
}

// A common site behaviour (GitHub does this, for example): Escape in a text
// field blurs it and stops the event. Registered before the palette's own
// DOMContentLoaded listener, as a page script or userscript manager would be.
function installBlurOnEscape () {
  document.addEventListener('keydown', (event) => {
    const field = document.activeElement
    if (event.key === 'Escape' && field && field.tagName === 'INPUT') {
      field.blur()
      event.stopImmediatePropagation()
    }
  })
}

async function openPalette (page) {
  await pressShortcut(page)
  await expect(page.locator('#command-palette')).toBeVisible()
}

test.describe('A single Escape should close the palette', () => {
  test('right after opening', async ({ page }) => {
    await page.goto('/')
    await openPalette(page)
    await expect(page.locator('#command-input')).toBeFocused()

    await page.keyboard.press('Escape')

    await expect(page.locator('#command-palette')).toBeHidden()
  })

  test('after typing a filter', async ({ page }) => {
    await page.goto('/')
    await openPalette(page)
    await page.keyboard.type('A')

    await page.keyboard.press('Escape')

    await expect(page.locator('#command-palette')).toBeHidden()
  })

  test('after navigating with the arrow keys', async ({ page }) => {
    await page.goto('/')
    await openPalette(page)
    await page.keyboard.press('ArrowDown')

    await page.keyboard.press('Escape')

    await expect(page.locator('#command-palette')).toBeHidden()
  })

  test('when the host page blurs text fields on Escape', async ({ page }) => {
    await page.addInitScript(installBlurOnEscape)
    await page.goto('/')
    await openPalette(page)

    await page.keyboard.press('Escape')

    await expect(page.locator('#command-palette')).toBeHidden()
  })

  test('when the host page stops the event on window in the capture phase', async ({ page }) => {
    await page.addInitScript(() => {
      window.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') event.stopPropagation()
      }, { capture: true })
    })
    await page.goto('/')
    await openPalette(page)

    await page.keyboard.press('Escape')

    await expect(page.locator('#command-palette')).toBeHidden()
  })
})

test('The open shortcut should not trigger the browser default action', async ({ page }) => {
  // Real Firefox opens its History library window on Ctrl+Shift+H unless the
  // page calls preventDefault. Playwright cannot trigger browser-chrome
  // shortcuts, so we dispatch the event ourselves: dispatchEvent returns false
  // exactly when a listener called preventDefault, however far it propagated.
  await page.goto('/')

  const notPrevented = await page.evaluate(() => document.body.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'H', ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true })
  ))

  expect(notPrevented).toBe(false)
  await expect(page.locator('#command-palette')).toBeVisible()
})

test.describe('Keys reach the host page unchanged while the palette is closed', () => {
  // The palette listens on window in the capture phase, ahead of every page
  // handler, so it must not stop or cancel keys it is not using.
  const keys = ['ArrowDown', 'ArrowUp', 'Enter', 'Escape']

  async function recordPageKeys (page) {
    await page.addInitScript(() => {
      window.seenByPage = []
      document.addEventListener('keydown', (event) => {
        window.seenByPage.push({ key: event.key, defaultPrevented: event.defaultPrevented })
      })
    })
  }

  async function pressKeys (page) {
    for (const key of keys) await page.keyboard.press(key)
  }

  const expected = keys.map(key => ({ key, defaultPrevented: false }))

  test('before it was ever opened', async ({ page }) => {
    await recordPageKeys(page)
    await page.goto('/')

    await pressKeys(page)

    expect(await page.evaluate(() => window.seenByPage)).toEqual(expected)
  })

  test('after it was opened and closed', async ({ page }) => {
    await recordPageKeys(page)
    await page.goto('/')
    await openPalette(page)
    await page.keyboard.press('Escape')
    await expect(page.locator('#command-palette')).toBeHidden()
    await page.evaluate(() => { window.seenByPage = [] })

    await pressKeys(page)

    expect(await page.evaluate(() => window.seenByPage)).toEqual(expected)
  })

  test('without running a command on ArrowDown + Enter', async ({ page }) => {
    const alerts = []
    page.on('dialog', async dialog => { alerts.push(dialog.message()); await dialog.dismiss() })
    await page.goto('/')
    await openPalette(page)
    await page.keyboard.press('Escape')
    await expect(page.locator('#command-palette')).toBeHidden()
    // The fixture's first command is window.print(), which would block the test.
    await page.evaluate(() => { window.print = () => window.alert('print ran') })

    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    // Give a wrongly-run command the chance to show its alert.
    await page.evaluate(() => new Promise(resolve => setTimeout(resolve, 100)))

    expect(alerts).toEqual([])
  })
})

test.describe('Keys the open palette handles should not reach the host page', () => {
  async function recordPageKeys (page) {
    await page.addInitScript(() => {
      window.seenByPage = []
      document.addEventListener('keydown', (event) => window.seenByPage.push(event.key))
    })
  }

  test('arrow keys and Escape', async ({ page }) => {
    await recordPageKeys(page)
    await page.goto('/')
    await openPalette(page)
    await page.evaluate(() => { window.seenByPage = [] })

    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('ArrowUp')
    await page.keyboard.press('Escape')

    await expect(page.locator('#command-palette')).toBeHidden()
    expect(await page.evaluate(() => window.seenByPage)).toEqual([])
  })

  test('Enter on a selected command', async ({ page }) => {
    const alerts = []
    page.on('dialog', async dialog => { alerts.push(dialog.message()); await dialog.dismiss() })
    await recordPageKeys(page)
    await page.goto('/')
    await openPalette(page)
    await page.evaluate(() => { window.seenByPage = [] })

    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')

    await expect.poll(() => alerts).toEqual(['Executed Command 2'])
    expect(await page.evaluate(() => window.seenByPage)).toEqual([])
  })
})
