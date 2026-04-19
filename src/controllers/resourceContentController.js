const Resource = require('../models/Resource');
const BorrowRecord = require('../models/BorrowRecord');

const MAX_TEXT_BYTES = 4 * 1024 * 1024;
/** Guest preview: ~first screen of text, cut at sentence boundary when possible */
const PREVIEW_CHAR_TARGET = 780;
const PREVIEW_CHAR_MIN = 380;

function truncateTextForGuest(fullText, options = {}) {
  const forcePreview = Boolean(options.forcePreview);
  const t = String(fullText || '');
  if (!forcePreview && t.length <= PREVIEW_CHAR_TARGET) {
    return { text: t, isPreview: false };
  }
  if (forcePreview && t.length <= PREVIEW_CHAR_TARGET) {
    return { text: t, isPreview: true };
  }
  let slice = t.slice(0, PREVIEW_CHAR_TARGET);
  const cutAt = Math.max(
    slice.lastIndexOf('. '),
    slice.lastIndexOf('.\n'),
    slice.lastIndexOf('。'),
    slice.lastIndexOf('！'),
    slice.lastIndexOf('？'),
    slice.lastIndexOf('…')
  );
  if (cutAt >= PREVIEW_CHAR_MIN) {
    slice = slice.slice(0, cutAt + 1);
  }
  return { text: slice.trimEnd(), isPreview: true };
}
const MAX_BINARY_BYTES = 15 * 1024 * 1024;

function blockedUrl(url) {
  const s = String(url || '').toLowerCase();
  return !url || s.includes('example.com') || s.includes('example.org');
}

function inferFormatFromUrl(urlStr) {
  const pathOnly = String(urlStr || '')
    .trim()
    .split(/[?#]/)[0]
    .toLowerCase();
  if (pathOnly.endsWith('.pdf')) return 'PDF';
  if (pathOnly.endsWith('.txt')) return 'TXT';
  return '';
}

/** Use stored file_format, or guess PDF/TXT from file_url when admins leave format blank. */
function effectiveResourceFormat(resource) {
  const declared = String(resource?.file_format || '')
    .trim()
    .toUpperCase();
  if (declared) return declared;
  return inferFormatFromUrl(String(resource?.file_url || ''));
}

function allowedHost(hostname) {
  const h = String(hostname || '').toLowerCase();
  const exact = [
    'www.gutenberg.org',
    'gutenberg.org',
    'mozilla.github.io',
    'arxiv.org',
    'www.learningcontainer.com',
    'learningcontainer.com',
    'pdfobject.com',
    'raw.githubusercontent.com'
  ];
  if (exact.includes(h)) {
    return true;
  }
  return h.endsWith('.gutenberg.org');
}

function safeFilename(title, ext) {
  const base = String(title || 'book')
    .replace(/[^\w\u4e00-\u9fff\- ]+/gu, '')
    .trim()
    .slice(0, 80);
  return `${base || 'book'}.${ext}`;
}

async function fetchRemoteBuffer(urlStr, maxBytes) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 45000);
  let res;
  try {
    res = await fetch(urlStr, {
      signal: controller.signal,
      redirect: 'follow',
      headers: { 'User-Agent': 'LibraryCatalogBot/1.0 (educational)' }
    });
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) {
    throw new Error(`upstream ${res.status}`);
  }
  const ab = await res.arrayBuffer();
  if (ab.byteLength > maxBytes) {
    throw new Error('too large');
  }
  return Buffer.from(ab);
}

const readText = async (req, res) => {
  try {
    const resource = await Resource.findById(req.params.id);
    if (!resource) {
      resource = await Resource.findByISBN(req.params.id);
  }
    if (!resource || Number(resource.status) !== 1) {
      return res.status(404).json({ error: 'Resource not found' });
    }
    const url = String(resource.file_url || '').trim();
    if (blockedUrl(url)) {
      return res.status(400).json({ error: 'No text file available' });
    }
    const fmt = effectiveResourceFormat(resource);
    if (fmt !== 'TXT' && fmt !== 'TEXT') {
      return res.status(400).json({ error: 'In-library reading is only available for plain text' });
    }
    let host;
    try {
      host = new URL(url).hostname;
    } catch {
      return res.status(400).json({ error: 'Invalid file URL' });
    }
    if (!allowedHost(host)) {
      return res.status(403).json({ error: 'Text source host not allowed' });
    }

    const buf = await fetchRemoteBuffer(url, MAX_TEXT_BYTES);
    let text = buf.toString('utf8');
    if (/\uFFFD/.test(text) && /[\x80-\xff]/.test(buf.toString('binary'))) {
      text = buf.toString('latin1');
    }
    const loggedIn = req.userId != null;
    const staffBypass = loggedIn && [1, 2].includes(Number(req.userRole));
    let hasBorrow = false;
    if (loggedIn && !staffBypass) {
      hasBorrow = await BorrowRecord.hasActiveBorrow(req.userId, Number(req.params.id));
    }
    const allowFull = loggedIn && (staffBypass || hasBorrow);

    if (!allowFull) {
      const forcePreview = loggedIn && !staffBypass;
      const { text: out, isPreview } = truncateTextForGuest(text, { forcePreview });
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      if (isPreview || forcePreview) {
        res.setHeader('X-Library-Text-Preview', '1');
      }
      if (loggedIn && !staffBypass && !hasBorrow) {
        res.setHeader('X-Library-Borrow-Required', '1');
      }
      res.send(out);
      return;
    }
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.send(text);
  } catch (err) {
    console.error('read-text:', err.message || err);
    res.status(502).json({ error: 'Could not load text from source' });
  }
};

const downloadFile = async (req, res) => {
  try {
    if (req.userId == null) {
      return res.status(401).json({ error: 'Sign in to download the full file' });
    }
    const staffBypass = [1, 2].includes(Number(req.userRole));
    if (!staffBypass) {
      const ok = await BorrowRecord.hasActiveBorrow(req.userId, Number(req.params.id));
      if (!ok) {
        return res.status(403).json({ error: 'Borrow this book to download the file' });
      }
    }
    const resource = await Resource.findById(req.params.id);
    if (!resource) {
      resource = await Resource.findByISBN(req.params.id);
  }
    if (!resource || Number(resource.status) !== 1) {
      return res.status(404).json({ error: 'Resource not found' });
    }
    const url = String(resource.file_url || '').trim();
    if (blockedUrl(url)) {
      return res.status(400).json({ error: 'No file available' });
    }
    let host;
    try {
      host = new URL(url).hostname;
    } catch {
      return res.status(400).json({ error: 'Invalid file URL' });
    }
    if (!allowedHost(host)) {
      return res.status(403).json({ error: 'Download source host not allowed' });
    }

    const buf = await fetchRemoteBuffer(url, MAX_BINARY_BYTES);
    const fmt = effectiveResourceFormat(resource);
    const ext = fmt === 'PDF' ? 'pdf' : fmt === 'TXT' || fmt === 'TEXT' ? 'txt' : 'bin';
    const mime =
      ext === 'pdf'
        ? 'application/pdf'
        : ext === 'txt'
          ? 'text/plain; charset=utf-8'
          : 'application/octet-stream';
    const fname = safeFilename(resource.title, ext);
    res.setHeader('Content-Type', mime);
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(fname)}`);
    res.send(buf);
  } catch (err) {
    console.error('file-download:', err.message || err);
    res.status(502).json({ error: 'Could not download file from source' });
  }
};

module.exports = { readText, downloadFile };
