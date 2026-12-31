import { createApp, h, nextTick } from 'vue'
import { expect, it, vi } from 'vitest'
import ConsentForm from './ConsentForm.vue'

const emails = ['jane@example.org', 'other@example.org']

async function testForm(addresses: string[], check: (root: HTMLElement, submit: ReturnType<typeof vi.fn>) => Promise<void>) {
  const root = document.createElement('div')
  document.body.appendChild(root)
  const submit = vi.fn()
  const app = createApp({ render: () => h(ConsentForm, { name: 'Jane', emails: addresses, terms: 'v1.0', onSubmit: submit }) })
  app.mount(root)
  try { await check(root, submit) } finally { app.unmount(); root.remove() }
}

it('requires an explicit choice when staff have multiple addresses', async () => {
  await testForm(emails, async (root, submit) => {
    const save = root.querySelector('button')!
    const [privacy, photo] = Array.from(root.querySelectorAll('input'))
    const select = root.querySelector('select')!
    expect(select.value).toBe('')
    privacy.click()
    await nextTick()
    expect(save.disabled).toBe(true)
    select.value = emails[1]
    select.dispatchEvent(new Event('change'))
    photo.click()
    await nextTick()
    save.click()
    expect(submit).toHaveBeenCalledExactlyOnceWith({
      email: emails[1], terms: 'v1.0', privacyConsent: true, photoConsent: true,
    })
  })
})

it('shows a single address, requires Privacy and allows Photo to be declined', async () => {
  await testForm([emails[0]], async (root, submit) => {
    expect(root.querySelector('select')).toBeNull()
    expect(root.textContent).toContain(emails[0])
    expect(root.textContent).toContain('v1.0')
    const save = root.querySelector('button')!
    expect(save.disabled).toBe(true)
    root.querySelector('input')!.click()
    await nextTick()
    save.click()
    expect(submit).toHaveBeenCalledExactlyOnceWith({
      email: emails[0], terms: 'v1.0', privacyConsent: true, photoConsent: false,
    })
  })
})

it('explains missing email without submitting a guessed address', async () => {
  await testForm([], async root => {
    expect(root.querySelector('[role=alert]')?.textContent).toContain('no email address')
    expect(root.querySelector('button')).toBeNull()
  })
})
