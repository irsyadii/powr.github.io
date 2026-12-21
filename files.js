// @ts-check
/** Hand a generated file to the user: Web Share (files) when available, else a download link.
 * [K] iOS standalone download behaviour is inconsistent; both paths need a device test. */

/** @param {string} name @param {string} text @param {string} mime @returns {Promise<'shared'|'downloaded'|'cancelled'>} */
export async function deliverFile(name, text, mime) {
  const blob = new Blob([text], { type: mime });
  try {
    const file = new File([blob], name, { type: mime });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: name });
      return 'shared';
    }
  } catch (e) {
    if (/** @type {any} */ (e)?.name === 'AbortError') return 'cancelled';
    // fall through to download
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.rel = 'noopener';
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return 'downloaded';
}

/** Open a file picker and read a text file. @param {string} accept @returns {Promise<string|null>} */
export function pickTextFile(accept) {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.addEventListener('change', async () => {
      const f = input.files?.[0];
      if (!f) { resolve(null); return; }
      if (f.size > 100 * 1024 * 1024) { resolve(null); return; }
      resolve(await f.text());
    });
    input.click();
  });
}

/** @param {string} prefix @param {string} ext */
export function stampedName(prefix, ext) {
  const d = new Date();
  const p = (/** @type {number} */ n) => String(n).padStart(2, '0');
  return `${prefix}-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}.${ext}`;
}
