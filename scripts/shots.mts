import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { bySel, byText, chatNode, click, completeSession, fixtureText, menuItem, moveAway, openSessionMenu, sessionRow, type Pilot } from '@miorin/dsh-plugin-shots'

const badge = bySel('[data-asv-badge]')

export default {
  locales: ['zh', 'en'],
  async seed({ home }, { pick }) {
    const patch = join(home, 'profiles/web/cordis.patch.yml')
    await writeFile(patch, (await readFile(patch, 'utf8')).replace('name: Fixture model', `name: ${pick('演示模型', 'Demo model')}`))
  },
  scenes: [{
    id: 'main',
    async capture(page, { locale, pick }) {
      // The runner doubles pixels for desktop frames, so a compact window at 1x stays crisp.
      await page.session.send('Emulation.setDeviceMetricsOverride', { width: 1180, height: 620, deviceScaleFactor: 1, mobile: false })
      const { title, reply } = fixtureText(locale)
      if (!await page.eval(`Boolean(${badge})`)) {
        await completeSession(page, undefined, locale)
        await openSessionMenu(page, sessionRow(title))
        await click(page, menuItem(pick('归档会话', 'Archive session')))
        await page.waitFor(`!(${chatNode(reply)})`)
        await click(page, bySel(`button[aria-label=${JSON.stringify(pick('视图选项', 'View options'))}]`), 'View options')
        await click(page, byText(pick('全部对话', 'All conversations'), '[role^="menuitem"]'), 'Show archived sessions')
        await page.key('Escape')
        await click(page, sessionRow(title), 'Archived session')
      }
      await moveAway(page)
      const witness = await page.waitFor(`(() => {
        const label = (${badge})?.innerText.trim()
        return label === ${JSON.stringify(pick('已归档 · 只读', 'Archived · Read only'))} && Boolean(${chatNode(reply)})
          && !document.querySelector('[role="menu"]') && { label }
      })()`)
      return { finder: 'document.documentElement', padding: 0, witness }
    },
  }],
} satisfies Pilot
