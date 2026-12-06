import {publicReleases} from './projektregister.mjs';

function text(tag, value, className) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  element.textContent = value;
  return element;
}

function addRelease(container, release) {
  const article = text('article', '', 'project project--registered');
  article.dataset.category = release.category || 'creative';
  article.dataset.search = `${release.title} ${release.description} ${release.platform}`;
  const title = text('div', '', 'project-title');
  title.append(text('h3', release.title));
  if (release.version) title.append(text('span', release.version, 'release'));
  const description = text('div', '', 'project-copy');
  description.append(title, text('p', release.description, 'description'));
  if (release.platform) {
    const meta = text('div', '', 'project-meta');
    meta.append(text('span', release.platform));
    description.append(meta);
  }
  const actions = text('div', '', 'project-actions');
  if (release.ota) {
    const install = text('a', release.label || 'In Safari installieren ↓', 'download');
    install.href = release.ota;
    install.setAttribute('aria-label', `${release.title} direkt installieren`);
    actions.append(install);
    const ipa = text('a', 'IPA laden ↗', 'source');
    ipa.href = release.download;
    actions.append(ipa);
  } else {
    const download = text('a', release.label || 'Für Mac laden ↓', 'download');
    download.href = release.download;
    download.setAttribute('aria-label', `${release.title} herunterladen`);
    actions.append(download);
  }
  const spacer = text('span', '', 'project-index');
  spacer.setAttribute('aria-hidden', 'true');
  const preview = text('div', release.title.slice(0, 1), 'project-icon');
  preview.setAttribute('aria-hidden', 'true');
  article.append(spacer, preview, description, actions);
  container.append(article);
}

async function updateDownloads() {
  const response = await fetch(new URL('./projekte.md', import.meta.url), {cache: 'no-cache'});
  if (!response.ok) return;
  const releases = publicReleases(await response.text());
  const container = document.querySelector('#downloads article.project')?.parentElement;
  if (!container || !releases.length) return;
  const existing = new Map(Array.from(container.querySelectorAll('article.project')).map(article => [
    article.querySelector('h3')?.textContent?.trim().toLowerCase(), article
  ]));
  for (const release of releases) {
    const article = existing.get(release.title.toLowerCase());
    if (!article) { addRelease(container, release); continue; }
    const link = article.querySelector('.download');
    if (link) link.href = release.download;
    const version = article.querySelector('.release');
    if (version && release.version) version.textContent = release.version;
  }
  document.dispatchEvent(new Event('project-register-ready'));
}

updateDownloads().catch(() => {});
