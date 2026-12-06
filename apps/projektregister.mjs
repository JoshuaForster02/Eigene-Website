const publicHosts = new Set(['joshuaforster.de', 'github.com', 'aeon-pearl-one.vercel.app']);
const idPattern = /^[a-z0-9][a-z0-9-]{0,62}$/;

const clean = (value, max) => typeof value === 'string' ? value.trim().slice(0, max) : '';

function parseBlock(markdown) {
  if (typeof markdown !== 'string' || markdown.length > 200_000) return null;
  const block = /^```json[ \t]*\r?\n([\s\S]*?)^```[ \t]*\r?$/m.exec(markdown);
  if (!block) return null;
  try { return JSON.parse(block[1]); }
  catch { return null; }
}

export function projectNote(markdown) {
  const value = parseBlock(markdown);
  const title = clean(value?.title, 100);
  if (!title) return null;
  return {title, description: clean(value.description, 320),
    version: clean(value.version, 40), updated: clean(value.updated, 10)};
}

function downloadUrl(input) {
  try {
    const url = new URL(input);
    if (url.protocol !== 'https:' || !publicHosts.has(url.host) || url.username || url.password || url.search || url.hash) return '';
    if (url.host === 'github.com' && !/^\/JoshuaForster02\/[a-z\d_.-]+\/releases\/(?:latest\/download|download\/[a-z\d_.-]+)\//i.test(url.pathname)) return '';
    return /\.(?:zip|dmg|pkg|ipa)$/i.test(url.pathname) ? url.href : '';
  } catch { return ''; }
}

function otaUrl(input) {
  try {
    const url = new URL(input);
    if (url.protocol !== 'https:' || url.host !== 'joshuaforster.de' || url.username || url.password || url.search || url.hash) return '';
    return /\.(?:plist|xml)$/i.test(url.pathname) ? `itms-services://?action=download-manifest&url=${encodeURIComponent(url.href)}` : '';
  } catch { return ''; }
}

export function publicReleases(markdown) {
  const entries = parseBlock(markdown)?.apps;
  if (!Array.isArray(entries)) return [];
  const seen = new Set();
  return entries.slice(0, 100).flatMap(entry => {
    const id = clean(entry?.id, 63), title = clean(entry?.title, 100);
    const description = clean(entry?.description, 360), download = downloadUrl(entry?.download);
    const ota = otaUrl(entry?.manifest);
    const category = clean(entry?.category, 60) || 'creative';
    const label = clean(entry?.label, 40);
    if (!idPattern.test(id) || seen.has(id) || !title || !description || !download || entry.published !== true) return [];
    seen.add(id);
    return [{id, title, description, download, ota, label, category, version: clean(entry.version, 40),
      platform: clean(entry.platform, 90), type: 'download', aliases: [id]}];
  });
}
