const readyRows = `(() => {
  const links = [...document.querySelectorAll('main a[href]')].filter(link => link.getBoundingClientRect().width > 0);
  const paths = links.map(link => link.getAttribute('href'));
  return paths.includes('/chat/33333333-3333-4333-8333-333333333333') &&
    paths.includes('/cowork/local_11111111-1111-4111-8111-111111111111') &&
    paths.includes('/cowork/local_22222222-2222-4222-8222-222222222222');
})()`;

export async function historyEntry(cdp) {
  return cdp.waitFor(`(() => {
    const button = document.querySelector('[data-row-key="label:viewall:recents"] button');
    if (!button?.innerText.trim()) return;
    const r = button.getBoundingClientRect();
    if (!r.width || !r.height) return;
    return { x: r.x + r.width / 2, y: r.y + r.height / 2, label: button.innerText.trim(), locale: document.documentElement.lang };
  })()`);
}

export async function verifyUnifiedHistory(cdp) {
  const entry = await historyEntry(cdp);
  await cdp.mouseClick(entry.x, entry.y);
  await cdp.waitFor(readyRows);
  const link = await cdp.eval(`(() => {
    const r = document.querySelector('main a[href="/chat/33333333-3333-4333-8333-333333333333"]').getBoundingClientRect();
    return [r.x + r.width / 2, r.y + r.height / 2];
  })()`);
  await cdp.mouseClick(...link);
  await cdp.waitFor(`document.querySelector('main')?.innerText.includes('这是一个用于验证侧边栏统一样式的历史对话。')`);
}
