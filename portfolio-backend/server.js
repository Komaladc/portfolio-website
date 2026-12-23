require('dotenv').config();
const express = require('express'), path = require('path'), fs = require('fs'), crypto = require('crypto');
const { DatabaseSync } = require('node:sqlite'), multer = require('multer'), cheerio = require('cheerio');

const PORT = process.env.PORT || 3000;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;
if (!ADMIN_PASSWORD || ADMIN_PASSWORD.length < 8) { console.error('Set ADMIN_PASSWORD (8+ chars) in .env'); process.exit(1); }
const SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

// ---------- DATABASE ----------
const DB_PATH = path.resolve(process.env.DB_PATH || path.join(__dirname, 'data', 'portfolio.db'));
const UPLOAD_DIR = path.join(path.dirname(DB_PATH), 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });
const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL');
db.exec(`CREATE TABLE IF NOT EXISTS content(
  key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT DEFAULT CURRENT_TIMESTAMP)`);
db.exec(`CREATE TABLE IF NOT EXISTS blog_posts(
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  featured_image TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  content TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('draft','published')),
  seo_title TEXT NOT NULL DEFAULT '',
  seo_description TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  published_at TEXT
)`);
db.exec(`CREATE TABLE IF NOT EXISTS external_blog_links(
  id TEXT PRIMARY KEY,
  source_url TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  featured_image TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
)`);
const getAll = () => Object.fromEntries(db.prepare('SELECT key,value FROM content').all().map(r => [r.key, r.value]));
const setKey = db.prepare(`INSERT INTO content(key,value,updated_at) VALUES(?,?,CURRENT_TIMESTAMP)
  ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=CURRENT_TIMESTAMP`);
const deleteKey = db.prepare('DELETE FROM content WHERE key=?');

// ---------- EDITABLE FIELDS (mapped onto your untouched aboutme.html) ----------
const P = '.text-panel p:not(.about-eyebrow):not(.about-tagline)';
const FIELDS = {
  pageTitle: { sel: 'title' },
  metaDescription: { sel: 'meta[name="description"]', attr: 'content' },
  eyebrow: { sel: '.about-eyebrow' },
  tagline: { sel: '.about-tagline' },
  heading: { sel: '.text-panel h1' },
  paragraph1: { sel: P, idx: 0 },
  paragraph2: { sel: P, idx: 1 },
  paragraph3: { sel: P, idx: 2 },
  facebook: { sel: 'a[aria-label="Facebook"]', attr: 'href', url: true },
  linkedin: { sel: 'a[aria-label="LinkedIn"]', attr: 'href', url: true },
  instagram: { sel: 'a[aria-label="Instagram"]', attr: 'href', url: true },
  badge: { sel: '.profile-badge' },
  footer: { sel: '.site-footer' },
  monogram: { virtual: true, def: 'KA' },   // letters shown when no photo is set
  photo: { virtual: true, def: '' }          // URL of uploaded photo
};
const HTML_FILE = path.join(__dirname, 'public', 'aboutme.html');
const pick = ($, f) => { let el = $(f.sel); if (f.idx !== undefined) el = el.eq(f.idx); return el; };
const MAIN_HTML_FILE = path.resolve(__dirname, '..', 'index.html');

const PAGE_DEFS = {
  home: { label: 'Home', file: MAIN_HTML_FILE, routes: ['/', '/index.html'] },
  about: { label: 'About', file: HTML_FILE, routes: ['/aboutme.html', '/about'] },
  experience: { label: 'Experience', file: 'experience/index.html', routes: ['/experience', '/experience/index.html'] },
  projects: { label: 'Projects & Initiatives', file: 'projects/index.html', routes: ['/projects', '/projects/index.html'] },
  contact: { label: 'Contact', file: 'contact/index.html', routes: ['/contact', '/contact/index.html'] },
  research: { label: 'Research', file: 'research/index.html', routes: ['/research', '/research/index.html'] },
  certifications: { label: 'Certifications', file: 'certifications/index.html', routes: ['/certifications', '/certifications/index.html'] },
  gallery: { label: 'Gallery', file: 'gallery/index.html', routes: ['/gallery', '/gallery/index.html'] },
  blog: { label: 'Blog', file: 'blog/index.html', routes: ['/blog', '/blog/index.html'] },
  resume: { label: 'Resume', file: 'resume/index.html', routes: ['/resume', '/resume/index.html'] }
};
const DEFAULT_HEADER_BUTTONS = [
  { id: 'home', label: 'Home', href: '/index.html', placement: 'main' },
  { id: 'about', label: 'About', href: '/aboutme.html#about', placement: 'main' },
  { id: 'experience', label: 'Experience', href: '/experience/index.html', placement: 'main' },
  { id: 'projects', label: 'Projects & Initiatives', href: '/projects/index.html', placement: 'main' },
  { id: 'contact', label: 'Contact', href: '/contact/index.html', placement: 'main' },
  { id: 'research', label: 'Research', href: '/research/index.html', placement: 'more' },
  { id: 'certifications', label: 'Certifications', href: '/certifications/index.html', placement: 'more' },
  { id: 'gallery', label: 'Gallery', href: '/gallery/index.html', placement: 'more' },
  { id: 'blog', label: 'Blog', href: '/blog/index.html', placement: 'more' },
  { id: 'resume', label: 'Resume', href: '/resume/index.html', placement: 'more' }
];
const DEFAULT_FOOTER_BUTTONS = [];
const FOOTER_BUTTONS_MIGRATION_KEY = 'migration:remove-default-footer-buttons-v1';
const HOME_STRAY_BOX_MIGRATION_KEY = 'migration:remove-stray-home-box-v1';
const STRAY_HOME_BOX_ID = 'added:b306e6294df20c52bbb52f7f';
const BOX_COLLECTIONS = {
  home: [
    { id: 'mission', label: 'Home · Mission cards', selector: '.hero-mini-grid', item: '.mini-card', className: 'mini-card', titleTag: 'h3' },
    { id: 'journey', label: 'Home · Journey timeline', selector: '#journey .journey-timeline', item: '.journey-item', className: 'panel-card journey-item', titleTag: 'h3', metaClass: 'journey-year', kind: 'journey' },
    { id: 'initiatives', label: 'Home · Projects & Initiatives', selector: '#services .projects-grid', item: '.project-card', className: 'project-card', titleTag: 'h4', metaClass: 'project-meta' },
    { id: 'experience', label: 'Home · Experience cards', selector: '#experience .cards-grid', item: '.experience-card', className: 'experience-card', titleTag: 'h3', metaClass: 'experience-meta' },
    { id: 'contact', label: 'Home · Contact cards', selector: '#contact .contact-grid', item: '.contact-item', className: 'panel-card contact-item', titleTag: 'strong', kind: 'contact' },
    { id: 'logos', label: 'Home · Logo carousel', selector: '#logo-carousel .logo-carousel-set', item: '.logo-marquee-slot', className: 'logo-marquee-slot', titleTag: 'span', kind: 'logo' }
  ],
  about: [
    { id: 'about', label: 'About · Profile card', selector: '.about-page', item: '.about-card', className: 'card', titleTag: 'h2' }
  ],
  experience: [
    { id: 'experience', label: 'Experience · Work history', selector: '.page-shell > .cards-grid', item: '.card', className: 'card', titleTag: 'h2', metaClass: 'meta' }
  ],
  projects: [
    { id: 'areas', label: 'Projects · Areas of work', selector: '#project-area-cards', item: '.card', className: 'card', titleTag: 'h2' },
    { id: 'featured', label: 'Projects · Featured initiatives', selector: '#project-featured-cards', item: '.card', className: 'card', titleTag: 'h2', metaClass: 'meta' },
    { id: 'technical', label: 'Projects · Technical projects', selector: '#project-technical-cards', item: '.card', className: 'card', titleTag: 'h2' }
  ],
  contact: [
    { id: 'contact', label: 'Contact · Information cards', selector: '.page-shell > .cards-grid', item: '.card', className: 'card', titleTag: 'h2' }
  ],
  research: [
    { id: 'research', label: 'Research · Topics and work', selector: '.page-shell > .cards-grid', item: '.card', className: 'card', titleTag: 'h2' }
  ],
  certifications: [
    { id: 'certifications', label: 'Certifications · Certificate cards', selector: '.certificate-grid', item: '.certification-card', className: 'card certification-card', titleTag: 'h2', kind: 'certificate' }
  ],
  gallery: [
    { id: 'gallery', label: 'Gallery · Photos', selector: '#galleryGrid', item: '.gallery-item', className: 'gallery-item', titleTag: 'strong', kind: 'gallery' }
  ],
  blog: [],
  resume: [
    { id: 'summary', label: 'Resume · Main column', selector: '#resume-main', item: '.card', className: 'card', titleTag: 'h2' },
    { id: 'details', label: 'Resume · Details column', selector: '#resume-details', item: '.card', className: 'card', titleTag: 'h2' }
  ]
};
const pageFile = page => {
  if (path.isAbsolute(page.file)) return page.file;
  const publicFile = path.join(__dirname, 'public', page.file);
  return fs.existsSync(publicFile) ? publicFile : path.resolve(__dirname, '..', page.file);
};
const ROUTE_PAGES = new Map();
for (const [key, page] of Object.entries(PAGE_DEFS)) {
  for (const route of page.routes) {
    ROUTE_PAGES.set(route, key);
    ROUTE_PAGES.set(route.replace(/\/$/, '') || '/', key);
    ROUTE_PAGES.set(route.endsWith('/') ? route + 'index.html' : route + '/', key);
  }
}
const TEXT_TARGETS = [
  'main h1', 'main h2', 'main h3', 'main h4', 'main h5', 'main h6',
  'main p', 'main li', 'main a', 'main button', 'main time', 'main strong',
  'main label', 'main .brand', 'main .eyebrow', 'main .about-tagline',
  'main span', 'main .profile-badge', 'main .stats-title', 'main .section-head span',
  'main .subpage-head span', 'main .what-subtitle', 'main .journey-subtitle',
  'main .what-label', 'main .focus-box', 'main .project-link',
  'main .home-name', 'main .home-hero-title', 'main .home-quote', 'main .home-intro',
  'main .meta', 'main .category', 'main .experience-meta', 'main .project-meta',
  'main .journey-year', 'main .stat-value', 'main .stat-label',
  'main .logo-slot-placeholder', 'main .certificate-placeholder',
  'footer', 'footer p', 'footer a', 'footer span'
].join(', ');
const IMAGE_TARGETS = [
  'main img:not(.admin-page-image)', 'main article', 'main .gallery-item',
  'main .blog-cover', 'main .certificate-image-slot', 'main .logo-marquee-slot',
  'main .profile-panel', 'main .mini-card', 'main .stat-card',
  'footer img:not(.admin-page-image)'
].join(', ');

function elementSelector(node, rootName) {
  const parts = [];
  let current = node;
  while (current && current.name !== rootName) {
    const parent = current.parent;
    if (!parent || !parent.children) return null;
    const siblings = parent.children.filter(child => child.type === 'tag' && child.name === current.name);
    const index = siblings.indexOf(current) + 1;
    if (!index) return null;
    parts.unshift(`${current.name}:nth-of-type(${index})`);
    current = parent;
  }
  return current ? `${rootName}${parts.length ? ` > ${parts.join(' > ')}` : ''}` : null;
}

function pageLabelFor($, node, pageKey) {
  const container = $(node).closest('article, .card, .page-heading, .gallery-item, .blog-cover, .certificate-image-slot, .logo-marquee-slot, .profile-core, section').first();
  const title = container.find('h1, h2, h3, h4, strong, .logo-slot-placeholder').first().text().trim();
  return `${PAGE_DEFS[pageKey].label}${title ? ` · ${title}` : ''}`;
}

function pageEditorFields($, pageKey, saved) {
  const texts = [];
  $(TEXT_TARGETS).each((_, node) => {
    if ($(node).closest('[data-admin-added-box]').length) return;
    if ($(node).closest('.admin-footer-buttons').length) return;
    if (pageKey === 'blog' && $(node).closest('.blog-card').length) return;
    const selector = elementSelector(node, 'main') || elementSelector(node, 'footer');
    if (!selector) return;
    const tag = node.name;
    $(node).contents().each((nodeIndex, child) => {
      if (child.type !== 'text' || !child.data.trim()) return;
      const id = `text:${selector}:${nodeIndex}`;
      const value = saved.texts && Object.prototype.hasOwnProperty.call(saved.texts, id)
        ? saved.texts[id]
        : child.data.trim();
      texts.push({
        id,
        label: `${pageLabelFor($, node, pageKey)} · ${tag.toUpperCase()}`,
        value
      });
    });
  });

  const images = [];
  $(IMAGE_TARGETS).each((_, node) => {
    if ($(node).closest('[data-admin-added-box]').length) return;
    if (pageKey === 'blog' && $(node).closest('.blog-card').length) return;
    const rootName = $(node).closest('footer').length ? 'footer' : 'main';
    const selector = elementSelector(node, rootName);
    if (!selector) return;
    const logoSlot = $(node).hasClass('logo-marquee-slot') ? $(node).attr('data-logo-slot') : '';
    const isProfileImage = $(node).hasClass('profile-panel');
    const isProfilePortrait = $(node).hasClass('profile-foreground-image');
    const id = logoSlot
      ? `image:logo:${logoSlot}`
      : isProfileImage
      ? 'image:profile-panel'
      : isProfilePortrait
      ? 'image:profile-portrait'
      : `image:${selector}`;
    const image = node.name === 'img' ? $(node) : $(node).children('.admin-page-image').first();
    const legacyProfileImage = isProfileImage && saved.images
      ? Object.entries(saved.images).find(([savedId]) => savedId.includes('.profile-core'))
      : null;
    const savedImage = saved.images && (saved.images[id] || legacyProfileImage && legacyProfileImage[1]);
    const label = isProfileImage
      ? `${PAGE_DEFS[pageKey].label} · Background image`
      : isProfilePortrait
      ? `${PAGE_DEFS[pageKey].label} · Profile portrait`
      : `${pageLabelFor($, node, pageKey)} · Image`;
    images.push({
      id,
      label,
      src: savedImage ? savedImage.src : image.attr('src') || (isProfileImage ? getAll().photo || '' : ''),
      alt: savedImage ? savedImage.alt : image.attr('alt') || (isProfileImage ? 'Komal Adhikari' : ''),
      visible: savedImage ? savedImage.visible !== false : true
    });
  });
  const links = [];
  $('main a[href], footer a[href]').each((_, node) => {
    if ($(node).closest('[data-admin-added-box]').length) return;
    if ($(node).closest('.admin-footer-buttons').length) return;
    if (pageKey === 'blog' && $(node).closest('.blog-card').length) return;
    const rootName = $(node).closest('footer').length ? 'footer' : 'main';
    const selector = elementSelector(node, rootName);
    const href = $(node).attr('href') || '';
    if (!selector || /^\s*javascript:/i.test(href)) return;
    const id = `link:${selector}`;
    links.push({
      id,
      label: `${pageLabelFor($, node, pageKey)} · Link (${$(node).text().trim() || 'unnamed'})`,
      href: saved.links && Object.prototype.hasOwnProperty.call(saved.links, id) ? saved.links[id] : href
    });
  });
  const metadata = {
    title: saved.metadata && Object.prototype.hasOwnProperty.call(saved.metadata, 'title')
      ? saved.metadata.title
      : $('title').first().text(),
    description: saved.metadata && Object.prototype.hasOwnProperty.call(saved.metadata, 'description')
      ? saved.metadata.description
      : $('meta[name="description"]').attr('content') || ''
  };
  return { texts, images, links, metadata };
}

function getPageEdits(pageKey) {
  const raw = getAll()[`page:${pageKey}`];
  if (!raw) return { texts: {}, images: {}, links: {}, metadata: {}, boxes: { removed: [], added: [] } };
  try {
    const parsed = JSON.parse(raw);
    return {
      texts: parsed && parsed.texts && typeof parsed.texts === 'object' ? parsed.texts : {},
      images: parsed && parsed.images && typeof parsed.images === 'object' ? parsed.images : {},
      links: parsed && parsed.links && typeof parsed.links === 'object' ? parsed.links : {},
      metadata: parsed && parsed.metadata && typeof parsed.metadata === 'object' ? parsed.metadata : {},
      boxes: parsed && parsed.boxes && typeof parsed.boxes === 'object'
        ? {
          removed: Array.isArray(parsed.boxes.removed) ? parsed.boxes.removed : [],
          added: Array.isArray(parsed.boxes.added) ? parsed.boxes.added : []
        }
        : { removed: [], added: [] }
    };
  } catch (error) {
    console.error(`Saved edits for "${pageKey}" are invalid JSON.`, error);
    throw new Error(`Saved edits for "${pageKey}" could not be loaded.`);
  }
}

function pageBoxDraftKey(pageKey) {
  return `page:${pageKey}:box-draft`;
}

function getPageBoxDrafts(pageKey) {
  const raw = getAll()[pageBoxDraftKey(pageKey)];
  if (!raw) return getPageEdits(pageKey).boxes;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') throw new Error('Expected an object.');
    return {
      removed: Array.isArray(parsed.removed) ? parsed.removed : [],
      added: Array.isArray(parsed.added) ? parsed.added : []
    };
  } catch (error) {
    console.error(`Saved box drafts for "${pageKey}" are invalid JSON.`, error);
    throw new Error(`Saved box drafts for "${pageKey}" could not be loaded.`);
  }
}

function hasPageBoxDrafts(pageKey) {
  return Object.prototype.hasOwnProperty.call(getAll(), pageBoxDraftKey(pageKey));
}

function existingBoxId(collection, node, index) {
  return node.attribs && node.attribs['data-admin-original-box-id'] || `existing:${collection.id}:${index}`;
}

function journeyFields(meta, date) {
  const savedMeta = typeof meta === 'string' ? meta.trim() : '';
  if (typeof date === 'string' && date.trim()) return { date: date.trim(), meta: savedMeta };
  const match = /^((?:19|20)\d{2}(?:\s*[-\u2013\u2014]\s*(?:19|20)\d{2})?)\s*[-\u2013\u2014]?\s*(.*)$/.exec(savedMeta);
  return match ? { date: match[1].trim(), meta: match[2].trim() } : { date: '', meta: savedMeta };
}

function journeyBoxDate(box) {
  const subtitleDate = journeyFields(box.meta, box.date).date;
  return subtitleDate || journeyFields(box.title).date;
}

function journeyYears(value) {
  const years = String(value || '').match(/(?:19|20)\d{2}/g) || [];
  return years.map(Number);
}

function compareJourneyDates(a, b) {
  const yearsA = journeyYears(a);
  const yearsB = journeyYears(b);
  const latestA = Math.max(0, ...yearsA);
  const latestB = Math.max(0, ...yearsB);
  const earliestA = yearsA.length ? Math.min(...yearsA) : 0;
  const earliestB = yearsB.length ? Math.min(...yearsB) : 0;
  return latestB - latestA || earliestB - earliestA;
}

function boxFields($, pageKey, saved) {
  const boxes = [];
  for (const collection of BOX_COLLECTIONS[pageKey] || []) {
    $(collection.selector).each((_, container) => {
      $(container).children(collection.item).each((index, node) => {
        if ($(node).attr('data-admin-added-box')) return;
        const id = existingBoxId(collection, node, index);
        if (!id || saved.boxes.removed.includes(id)) return;
        const heading = $(node).find(collection.titleTag).first();
        const image = collection.kind === 'logo'
          ? $(node).children('.admin-page-image').first()
          : $(node).find('img').filter((___, img) => !$(img).hasClass('admin-page-image') || $(img).closest('[data-admin-added-box]').length).first();
        const meta = collection.metaClass ? $(node).find(`.${collection.metaClass}`).first() : $();
        const body = $(node).find('p').not('.field-label').first();
        const link = $(node).find('a[href]').first();
        const savedMeta = meta.text().trim();
        boxes.push({
          id,
          collection: collection.id,
          collectionLabel: collection.label,
          title: heading.text().trim(),
          meta: savedMeta,
          body: body.text().trim(),
          linkText: link.text().trim(),
          href: link.attr('href') || '',
          imageSrc: image.attr('src') || '',
          imageAlt: image.attr('alt') || '',
          imageVisible: collection.kind === 'logo' ? !image.attr('hidden') : true,
          isNew: false
        });
      });
    });
  }
  for (const box of saved.boxes.added) {
    const collection = (BOX_COLLECTIONS[pageKey] || []).find(item => item.id === box.collection);
    if (!collection) continue;
    const journey = collection.kind === 'journey' ? journeyFields(box.meta, box.date) : null;
    const savedBox = { ...box };
    if (journey) {
      savedBox.meta = [journey.date, journey.meta].filter(Boolean).join(' - ');
      delete savedBox.date;
    }
    boxes.push({
      ...savedBox,
      collectionLabel: collection.label,
      isNew: true
    });
  }
  const journeyCollection = (BOX_COLLECTIONS[pageKey] || []).find(collection => collection.kind === 'journey');
  if (journeyCollection) {
    const journeyBoxes = boxes
      .filter(box => box.collection === journeyCollection.id)
      .sort((a, b) => compareJourneyDates(
        journeyBoxDate(a),
        journeyBoxDate(b)
      ));
    let journeyIndex = 0;
    return boxes.map(box => box.collection === journeyCollection.id ? journeyBoxes[journeyIndex++] : box);
  }
  return boxes;
}

function buildBox($, collection, box) {
  const tag = collection.kind === 'gallery' ? 'button' : collection.kind === 'logo' ? 'div' : 'article';
  const item = $(`<${tag}>`).addClass(collection.className).attr('data-admin-added-box', box.id);
  const journey = collection.kind === 'journey' ? journeyFields(box.meta, box.date) : null;
  const journeyDate = journey && (journey.date || journeyFields(box.title).date);
  if (journeyDate) item.attr('data-journey-date', journeyDate);
  if (tag === 'button') item.attr({ type: 'button', 'data-caption': box.title });
  if (collection.kind === 'logo') item.attr('data-logo-slot', box.id);
  if (box.imageSrc && box.imageVisible) {
    const image = $('<img class="admin-page-image">').attr({ src: box.imageSrc, alt: box.imageAlt || '' });
    if (collection.kind === 'blog') {
      item.append($('<div class="blog-cover">').append(image));
    } else if (collection.kind === 'certificate') {
      const slot = $('<div class="certificate-image-slot has-admin-image">').append(image);
      item.append(slot);
    } else {
      item.append(image);
    }
  }
  if (collection.kind === 'blog') item.append($('<time>').text(box.meta || ''));
  if (box.title) {
    const title = $(`<${collection.titleTag}>`).text(box.title);
    if (collection.kind === 'logo') title.addClass('logo-slot-placeholder');
    item.append(title);
  }
  if (collection.kind === 'logo' && box.imageSrc && box.imageVisible) item.addClass('has-admin-logo');
  const metaText = journey ? [journey.date, journey.meta].filter(Boolean).join(' - ') : box.meta;
  if (metaText && !['blog', 'logo'].includes(collection.kind)) {
    item.append($(`<${collection.kind === 'journey' ? 'span' : 'div'}>`).addClass(collection.metaClass || 'meta').text(metaText));
  }
  if (box.body && !['gallery', 'logo'].includes(collection.kind)) item.append($('<p>').text(box.body));
  if (box.linkText && box.href && !['gallery', 'logo'].includes(collection.kind)) {
    item.append($('<a class="button">').attr('href', box.href).text(box.linkText));
  }
  return item;
}

function applySavedBoxes($, pageKey, saved) {
  const removed = new Set(saved.boxes.removed);
  $('main [data-admin-added-box]').remove();
  for (const collection of BOX_COLLECTIONS[pageKey] || []) {
    $(collection.selector).each((_, container) => {
      $(container).children(collection.item).each((index, node) => {
        if ($(node).attr('data-admin-added-box')) return;
        const id = existingBoxId(collection, node, index);
        $(node).attr('data-admin-original-box-id', id);
        if (id && removed.has(id)) $(node).remove();
      });
    });
  }
  for (const box of saved.boxes.added) {
    const collection = (BOX_COLLECTIONS[pageKey] || []).find(item => item.id === box.collection);
    if (!collection) continue;
    $(collection.selector).first().append(buildBox($, collection, box));
  }
  const journeyCollection = (BOX_COLLECTIONS[pageKey] || []).find(collection => collection.kind === 'journey');
  if (journeyCollection) {
    $(journeyCollection.selector).each((_, container) => {
      const items = $(container).children(journeyCollection.item).toArray();
      items
        .map((node, index) => ({
          node,
          index,
          date: $(node).attr('data-journey-date') ||
            journeyFields($(node).find(`.${journeyCollection.metaClass}`).first().text()).date ||
            journeyFields($(node).find(journeyCollection.titleTag).first().text()).date
        }))
        .sort((a, b) => compareJourneyDates(a.date, b.date) || a.index - b.index)
        .forEach((entry, index) => {
          const item = $(entry.node);
          const style = (item.attr('style') || '').split(';')
            .filter(declaration => !/^\s*--step\s*:/i.test(declaration))
            .join(';');
          item.attr('style', `${style}${style && !style.trim().endsWith(';') ? ';' : ''}--step:${index};`);
          $(container).append(entry.node);
        });
    });
  }
}

function validateBoxInput(body, collection, current) {
  const currentJourney = collection.kind === 'journey' && current
    ? journeyFields(current.meta, current.date)
    : null;
  const box = {
    title: typeof body.title === 'string' ? body.title.trim() : current && current.title || '',
    meta: typeof body.meta === 'string'
      ? body.meta.trim()
      : currentJourney
        ? [currentJourney.date, currentJourney.meta].filter(Boolean).join(' - ')
        : current && current.meta || '',
    body: typeof body.body === 'string' ? body.body.trim() : current && current.body || '',
    linkText: typeof body.linkText === 'string' ? body.linkText.trim() : current && current.linkText || '',
    href: typeof body.href === 'string' ? body.href.trim() : current && current.href || '',
    imageSrc: typeof body.imageSrc === 'string' ? body.imageSrc.trim() : current && current.imageSrc || '',
    imageAlt: typeof body.imageAlt === 'string' ? body.imageAlt.trim() : current && current.imageAlt || '',
    imageVisible: typeof body.imageVisible === 'boolean' ? body.imageVisible : current ? current.imageVisible !== false : true
  };
  const errors = [];
  if (!box.title || box.title.length > 200) errors.push('Box title is required and must be 200 characters or fewer.');
  if (box.meta.length > 300) errors.push('Box subtitle must be 300 characters or fewer.');
  if (box.body.length > 5000) errors.push('Box description must be 5,000 characters or fewer.');
  if (box.linkText.length > 100) errors.push('Button text must be 100 characters or fewer.');
  if (box.href.length > 2000 || /[\u0000-\u001f]/.test(box.href)) errors.push('Link address is invalid.');
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(box.href);
  if ((scheme && !/^(https?|mailto|tel):/i.test(box.href)) || box.href.startsWith('//')) {
    errors.push('Links must be safe web, email, phone, or site-relative addresses.');
  }
  if (Boolean(box.linkText) !== Boolean(box.href)) errors.push('Enter both button text and link address, or leave both blank.');
  if (!isValidImageSource(box.imageSrc)) errors.push('Use an HTTP(S) image URL or an uploaded site image.');
  if (box.imageAlt.length > 500) errors.push('Image description must be 500 characters or fewer.');
  if (collection.kind === 'gallery' && box.body) errors.push('Gallery items use a caption instead of a description.');
  return { box, errors };
}

function isValidImageSource(src) {
  if (!src) return true;
  if (/^\/uploads\/[a-f0-9]{24}\.(?:jpg|png|webp)$/i.test(src)) return true;
  if (src.length > 2000 || /[\u0000-\u0020]/.test(src)) return false;
  try {
    const url = new URL(src);
    return ['http:', 'https:'].includes(url.protocol) && Boolean(url.hostname) &&
      !url.username && !url.password;
  } catch {
    return false;
  }
}

function getHeaderButtons() {
  const raw = getAll()['header:buttons'];
  if (!raw) return DEFAULT_HEADER_BUTTONS.map(button => ({ ...button }));
  try {
    const buttons = JSON.parse(raw);
    if (!Array.isArray(buttons)) throw new Error('Expected an array.');
    return buttons;
  } catch (error) {
    console.error('Saved header buttons are invalid JSON.', error);
    throw new Error('Saved header buttons could not be loaded.');
  }
}

function validateHeaderButton(body) {
  const button = {
    label: typeof body.label === 'string' ? body.label.trim() : '',
    href: typeof body.href === 'string' ? body.href.trim() : '',
    placement: body.placement
  };
  const errors = [];
  if (!button.label || button.label.length > 50) errors.push('Button label is required and must be 50 characters or fewer.');
  if (!button.href || button.href.length > 2000 || /[\u0000-\u001f]/.test(button.href)) {
    errors.push('Enter a valid button link of 2,000 characters or fewer.');
  }
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(button.href);
  if ((scheme && !/^(https?|mailto|tel):/i.test(button.href)) || button.href.startsWith('//')) {
    errors.push('Links must be safe web, email, phone, or site-relative addresses.');
  }
  if (!['main', 'more'].includes(button.placement)) errors.push('Choose where the button should appear.');
  return { button, errors };
}

function getFooterButtons() {
  const raw = getAll()['footer:buttons'];
  if (!raw) return DEFAULT_FOOTER_BUTTONS.map(button => ({ ...button }));
  try {
    const buttons = JSON.parse(raw);
    if (!Array.isArray(buttons)) throw new Error('Expected an array.');
    return buttons;
  } catch (error) {
    console.error('Saved footer buttons are invalid JSON.', error);
    throw new Error('Saved footer buttons could not be loaded.');
  }
}

function validateFooterButton(body) {
  const button = {
    label: typeof body.label === 'string' ? body.label.trim() : '',
    href: typeof body.href === 'string' ? body.href.trim() : ''
  };
  const errors = [];
  if (!button.label || button.label.length > 50) errors.push('Button label is required and must be 50 characters or fewer.');
  if (!button.href || button.href.length > 2000 || /[\u0000-\u001f]/.test(button.href)) {
    errors.push('Enter a valid button link of 2,000 characters or fewer.');
  }
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(button.href);
  if ((scheme && !/^(https?|mailto|tel):/i.test(button.href)) || button.href.startsWith('//')) {
    errors.push('Links must be safe web, email, phone, or site-relative addresses.');
  }
  return { button, errors };
}

function applyFooterButtons($) {
  const buttons = getFooterButtons();
  $('footer.site-footer').each((_, node) => {
    const footer = $(node);
    footer.children('.admin-footer-buttons').remove();
    const legacy = footer.children('p').filter((___, paragraph) => $(paragraph).find('a[href]').length).first();
    if (legacy.length) {
      legacy.replaceWith('<p class="admin-footer-legacy" hidden aria-hidden="true"></p>');
    }
    if (!buttons.length) return;
    const container = $('<div class="admin-footer-buttons" aria-label="Footer buttons">');
    buttons.forEach(button => {
      container.append($('<a class="button">').attr('href', button.href).text(button.label));
    });
    const placeholder = footer.children('.admin-footer-legacy').first();
    if (placeholder.length) placeholder.before(container);
    else footer.prepend(container);
  });
  $('head #admin-footer-button-styles').remove();
  if (buttons.length) $('head').append(`<style id="admin-footer-button-styles">
    .admin-footer-buttons{display:flex;justify-content:center;flex-wrap:wrap;gap:10px;margin:0 auto 16px}
    .admin-footer-buttons a{display:inline-flex;align-items:center;padding:10px 18px;border:0;border-radius:999px;background:#0b5ed7;color:#fff;font-weight:700;text-decoration:none}
    .admin-footer-buttons a:hover{background:#d62839;color:#fff}
  </style>`);
}

const BLOG_RICH_TAGS = new Set([
  'p', 'h2', 'h3', 'h4', 'strong', 'b', 'em', 'i', 'u', 'ul', 'ol', 'li',
  'a', 'img', 'pre', 'code', 'blockquote', 'br', 'hr'
]);
const BLOG_REMOVE_TAGS = new Set([
  'script', 'style', 'iframe', 'object', 'embed', 'form', 'input', 'button',
  'video', 'audio', 'source', 'link', 'meta', 'svg', 'math'
]);

function isSafeBlogLink(value) {
  const href = String(value || '').trim();
  if (!href || href.length > 2000 || /[\u0000-\u0020\\]/.test(href) || href.startsWith('//')) return false;
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(href);
  return scheme ? /^(https?|mailto|tel):/i.test(href) : true;
}

function isSafeBlogImage(value) {
  const src = String(value || '').trim();
  return Boolean(src) && isValidImageSource(src);
}

function sanitizeBlogContent(value) {
  const $ = cheerio.load(String(value || ''), {}, false);
  $('*').toArray().forEach(node => {
    const tag = node.name.toLowerCase();
    const element = $(node);
    if (BLOG_REMOVE_TAGS.has(tag)) {
      element.remove();
      return;
    }
    if (!BLOG_RICH_TAGS.has(tag)) {
      element.replaceWith(element.contents());
      return;
    }
    Object.keys(node.attribs || {}).forEach(attribute => {
      const allowed = (tag === 'a' && ['href', 'title', 'target', 'rel'].includes(attribute)) ||
        (tag === 'img' && ['src', 'alt', 'title'].includes(attribute)) ||
        (['code', 'pre'].includes(tag) && attribute === 'class');
      if (!allowed) {
        element.removeAttr(attribute);
      } else if (attribute === 'href' && !isSafeBlogLink(element.attr(attribute))) {
        element.removeAttr(attribute);
      } else if (attribute === 'src' && !isSafeBlogImage(element.attr(attribute))) {
        element.remove();
      } else if (attribute === 'class' && !/^language-[a-z0-9_-]{1,32}$/i.test(element.attr(attribute))) {
        element.removeAttr(attribute);
      }
    });
    if (tag === 'a' && element.attr('target') === '_blank') element.attr('rel', 'noopener noreferrer');
    else if (tag === 'a') element.removeAttr('target').removeAttr('rel');
    if (tag === 'img' && !element.attr('src')) element.remove();
    if (tag === 'img' && !element.attr('alt')) element.attr('alt', '');
  });
  return $.root().html() || '';
}

function slugifyBlogTitle(value) {
  return String(value || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 120).replace(/-+$/g, '');
}

function validateBlogPost(body) {
  const post = {
    title: typeof body.title === 'string' ? body.title.trim() : '',
    slug: typeof body.slug === 'string' ? body.slug.trim().toLowerCase() : '',
    category: typeof body.category === 'string' ? body.category.trim() : '',
    featuredImage: typeof body.featuredImage === 'string' ? body.featuredImage.trim() : '',
    description: typeof body.description === 'string' ? body.description.trim() : '',
    content: typeof body.content === 'string' ? body.content : '',
    status: body.status,
    seoTitle: typeof body.seoTitle === 'string' ? body.seoTitle.trim() : '',
    seoDescription: typeof body.seoDescription === 'string' ? body.seoDescription.trim() : ''
  };
  const errors = [];
  if (!post.title || post.title.length > 200) errors.push('Blog title is required and must be 200 characters or fewer.');
  if (!post.category || post.category.length > 80) errors.push('Choose a category of 80 characters or fewer.');
  if (!post.description || post.description.length > 500) errors.push('Short description is required and must be 500 characters or fewer.');
  if (!post.content.trim() || post.content.length > 100000) errors.push('Blog content is required and must be 100,000 characters or fewer.');
  if (!['draft', 'published'].includes(post.status)) errors.push('Choose Draft or Published.');
  if (post.featuredImage && !isSafeBlogImage(post.featuredImage)) errors.push('Featured image must be an HTTP(S) URL or an uploaded site image.');
  if (post.seoTitle.length > 200) errors.push('SEO title must be 200 characters or fewer.');
  if (post.seoDescription.length > 320) errors.push('SEO description must be 320 characters or fewer.');
  post.slug = post.slug || slugifyBlogTitle(post.title);
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(post.slug) || post.slug.length > 120) {
    errors.push('URL slug may contain lowercase letters, numbers, and single hyphens only.');
  }
  post.content = sanitizeBlogContent(post.content);
  if (!post.content.trim()) errors.push('Blog content must include supported text or formatting.');
  return { post, errors };
}

const blogPostFromRow = row => row && ({
  id: row.id,
  slug: row.slug,
  title: row.title,
  category: row.category,
  featuredImage: row.featured_image,
  description: row.description,
  content: row.content,
  status: row.status,
  seoTitle: row.seo_title,
  seoDescription: row.seo_description,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
  publishedAt: row.published_at
});
const findBlogPostById = db.prepare('SELECT * FROM blog_posts WHERE id=?');
const findBlogPostBySlug = db.prepare('SELECT * FROM blog_posts WHERE slug=? AND status=?');
const listBlogPosts = db.prepare(`SELECT * FROM blog_posts ORDER BY
  CASE status WHEN 'published' THEN 0 ELSE 1 END,
  COALESCE(published_at, updated_at) DESC, created_at DESC`);
const listPublishedBlogPosts = db.prepare(`SELECT * FROM blog_posts WHERE status='published'
  ORDER BY COALESCE(published_at, updated_at) DESC, created_at DESC`);
const externalBlogLinkFromRow = row => row && ({
  id: row.id,
  sourceUrl: row.source_url,
  title: row.title,
  category: row.category,
  description: row.description,
  featuredImage: row.featured_image,
  createdAt: row.created_at,
  updatedAt: row.updated_at
});
const findExternalBlogLinkById = db.prepare('SELECT * FROM external_blog_links WHERE id=?');
const listExternalBlogLinks = db.prepare('SELECT * FROM external_blog_links ORDER BY created_at DESC, id');

function validateExternalBlogLink(body) {
  const sourceUrl = typeof body.sourceUrl === 'string' ? body.sourceUrl.trim() : '';
  const category = typeof body.category === 'string' ? body.category.trim() : '';
  const description = typeof body.description === 'string' ? body.description.trim() : '';
  const featuredImage = typeof body.featuredImage === 'string' ? body.featuredImage.trim() : '';
  let title = typeof body.title === 'string' ? body.title.trim() : '';
  const errors = [];
  let parsedUrl;
  try {
    parsedUrl = new URL(sourceUrl);
  } catch {
    errors.push('Enter a complete external article URL starting with http:// or https://.');
  }
  if (parsedUrl && (!['http:', 'https:'].includes(parsedUrl.protocol) ||
      !parsedUrl.hostname || parsedUrl.username || parsedUrl.password)) {
    errors.push('External article links must be public HTTP(S) URLs without login credentials.');
  }
  if (sourceUrl.length > 2000 || /[\u0000-\u0020\\]/.test(sourceUrl)) {
    errors.push('External article URL is too long or contains invalid characters.');
  }
  if (!title && parsedUrl) title = parsedUrl.hostname.replace(/^www\./i, '');
  if (!title || title.length > 200) errors.push('Card title must be 200 characters or fewer.');
  if (category.length > 80) errors.push('Category must be 80 characters or fewer.');
  if (description.length > 500) errors.push('Description must be 500 characters or fewer.');
  if (featuredImage && !isValidImageSource(featuredImage)) {
    errors.push('Cover image must be an HTTP(S) URL or an uploaded site image.');
  }
  return {
    link: { sourceUrl, title, category: category || 'External article', description, featuredImage },
    errors
  };
}

function blogPostDate(post) {
  const value = post.publishedAt || post.updatedAt || post.createdAt;
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? ''
    : new Intl.DateTimeFormat('en', { year: 'numeric', month: 'long', day: 'numeric' }).format(date);
}

function renderBlogCard($, post) {
  const card = $('<article class="card blog-card">');
  const cover = $('<div class="blog-cover">');
  if (post.featuredImage) {
    cover.append($('<img>').attr({ src: post.featuredImage, alt: '' }));
  }
  card.append(cover);
  card.append($('<time>').attr('datetime', (post.publishedAt || post.updatedAt || '').slice(0, 10)).text(blogPostDate(post)));
  card.append($('<h2>').text(post.title));
  card.append($('<div class="category">').text(post.category));
  card.append($('<p>').text(post.description));
  card.append($('<a class="button">').attr('href', `/blog/${encodeURIComponent(post.slug)}`).text('Read Article'));
  return card;
}

function renderExternalBlogCard($, link) {
  const card = $('<article class="card blog-card external-blog-card">');
  const cover = $('<div class="blog-cover">');
  if (link.featuredImage) {
    cover.append($('<img>').attr({ src: link.featuredImage, alt: link.title }));
  }
  card.append(cover);
  card.append($('<time>').attr('datetime', (link.createdAt || '').slice(0, 10)).text(blogPostDate(link)));
  card.append($('<h2>').text(link.title));
  const sourceHost = new URL(link.sourceUrl).hostname.replace(/^www\./i, '');
  card.append($('<div class="category">').text(`${link.category} · ${sourceHost}`));
  if (link.description) card.append($('<p>').text(link.description));
  card.append($('<a class="button" target="_blank" rel="noopener noreferrer">')
    .attr('href', link.sourceUrl).text('Read on external site'));
  return card;
}

function renderBlogIndex() {
  const $ = cheerio.load(fs.readFileSync(pageFile(PAGE_DEFS.blog), 'utf8'));
  const grid = $('.blog-grid').first().empty();
  const localPosts = listPublishedBlogPosts.all().map(blogPostFromRow)
    .map(post => ({ kind: 'post', publishedAt: post.publishedAt || post.updatedAt, post }));
  const externalLinks = listExternalBlogLinks.all().map(externalBlogLinkFromRow)
    .map(link => ({ kind: 'external', publishedAt: link.createdAt, link }));
  [...localPosts, ...externalLinks]
    .sort((a, b) => new Date(b.publishedAt) - new Date(a.publishedAt))
    .forEach(entry => grid.append(entry.kind === 'post'
      ? renderBlogCard($, entry.post)
      : renderExternalBlogCard($, entry.link)));
  applyPageEdits($, 'blog');
  return $.html();
}

function renderBlogArticle(post) {
  const $ = cheerio.load(`<!doctype html><html lang="en"><head>
    <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <title></title><meta name="description"><meta property="og:type" content="article">
    <meta property="og:title"><meta property="og:description">
    <link rel="stylesheet" href="/assets/site.css">
  </head><body><header class="site-header"></header><main class="page-main">
    <article class="page-shell blog-article"><div class="page-heading"><h1></h1><p class="blog-article-meta"></p><div class="divider"></div></div>
    <div class="card blog-article-content"></div></article></main>
    <footer class="site-footer"><p>&copy; ${new Date().getFullYear()} Komal Adhikari</p></footer>
    <script src="/assets/site.js"></script></body></html>`);
  const description = post.seoDescription || post.description;
  $('title').text(post.seoTitle || `${post.title} | Komal Adhikari`);
  $('meta[name="description"]').attr('content', description);
  $('meta[property="og:title"]').attr('content', post.seoTitle || post.title);
  $('meta[property="og:description"]').attr('content', description);
  $('.page-heading h1').text(post.title);
  $('.blog-article-meta').text(`${post.category}${blogPostDate(post) ? ` · ${blogPostDate(post)}` : ''}`);
  const content = $('.blog-article-content');
  if (post.featuredImage) {
    content.append($('<img class="blog-featured-image">').attr({ src: post.featuredImage, alt: post.title }));
  }
  content.append(post.content);
  content.append($('<p class="blog-back-link">').append($('<a class="button">').attr('href', '/blog/').text('Back to Blog')));
  $('head').append(`<style>
    .blog-article-content{line-height:1.8}
    .blog-article-content h2,.blog-article-content h3,.blog-article-content h4{margin:1.5em 0 .5em;color:#0b5ed7}
    .blog-article-content pre{overflow:auto;padding:16px;border-radius:10px;background:#10213b;color:#f8fafc}
    .blog-article-content code{font-family:ui-monospace,SFMono-Regular,Consolas,monospace}
    .blog-article-content blockquote{margin:1.2em 0;padding:8px 18px;border-left:4px solid #d62839;color:#52617a}
    .blog-article-content img{max-width:100%;height:auto;border-radius:12px}
    .blog-featured-image{display:block;width:100%;max-height:460px;margin:0 0 24px;object-fit:cover}
    .blog-back-link{margin-top:32px}
  </style>`);
  applyFooterButtons($);
  return $.html();
}

function seedLegacyBlogPosts() {
  const migrationKey = 'migration:legacy-blog-posts-v1';
  if (getAll()[migrationKey]) return;
  const listing = cheerio.load(fs.readFileSync(pageFile(PAGE_DEFS.blog), 'utf8'));
  const cards = new Map();
  listing('.blog-card').each((_, node) => {
    const href = listing(node).find('a[href]').last().attr('href') || '';
    const slug = href.replace(/\/+$/, '').split('/').pop();
    if (slug) cards.set(slug, listing(node));
  });
  const insert = db.prepare(`INSERT OR IGNORE INTO blog_posts
    (id,slug,title,category,featured_image,description,content,status,seo_title,seo_description,published_at)
    VALUES(?,?,?,?,?,?,?,'published',?,?,?)`);
  for (const slug of ['digital-resilience', 'ai-public-safety']) {
    if (findBlogPostBySlug.get(slug, 'published')) continue;
    const file = path.resolve(__dirname, '..', 'blog', slug, 'index.html');
    if (!fs.existsSync(file)) continue;
    const article = cheerio.load(fs.readFileSync(file, 'utf8'));
    const card = cards.get(slug);
    const title = article('.page-heading h1').first().text().trim();
    const headingMeta = article('.page-heading p').first().text().trim();
    const category = headingMeta.split('·')[0].trim() || 'General';
    const body = article('.page-shell .card').first();
    body.find('a').remove();
    const date = card && card.find('time').attr('datetime') || '';
    const publishedAt = date ? `${date}T00:00:00.000Z` : new Date().toISOString();
    const description = card && card.find('p').first().text().trim() ||
      article('meta[name="description"]').attr('content') || title;
    const content = sanitizeBlogContent(body.html() || '');
    insert.run(
      `legacy-${slug}`,
      slug,
      title,
      category,
      '',
      description.slice(0, 500),
      content,
      title,
      article('meta[name="description"]').attr('content') || description,
      publishedAt
    );
  }
  setKey.run(migrationKey, 'complete');
}

function applyPageEdits($, pageKey) {
  const saved = getPageEdits(pageKey);
  const fields = pageEditorFields($, pageKey, saved);
  if (Object.prototype.hasOwnProperty.call(saved.metadata, 'title')) $('title').text(saved.metadata.title);
  if (Object.prototype.hasOwnProperty.call(saved.metadata, 'description')) {
    $('meta[name="description"]').attr('content', saved.metadata.description);
  }
  for (const field of fields.texts) {
    if (!Object.prototype.hasOwnProperty.call(saved.texts, field.id)) continue;
    const match = /^text:(.*):(\d+)$/.exec(field.id);
    const index = Number(match[2]);
    const node = $(match[1]).contents().eq(index);
    if (!node.length || node[0].type !== 'text') throw new Error(`Editable text target is missing on "${pageKey}".`);
    node[0].data = saved.texts[field.id];
  }
  for (const field of fields.links) {
    const selector = field.id.slice('link:'.length);
    const link = $(selector).first();
    if (!link.length) throw new Error(`Editable link target is missing on "${pageKey}".`);
    link.attr('href', saved.links[field.id]);
  }
  for (const field of fields.images) {
    const match = /^image:(.*)$/.exec(field.id);
    const selector = match[1] === 'profile-panel'
      ? '.profile-panel'
      : match[1] === 'profile-portrait'
      ? '.profile-foreground-image'
      : match[1].startsWith('logo:')
      ? `[data-logo-slot="${match[1].slice('logo:'.length)}"]`
      : match[1];
    const target = $(selector).first();
    if (!target.length) throw new Error(`Editable image target is missing on "${pageKey}".`);
    const legacyProfileImage = field.id === 'image:profile-panel'
      ? Object.entries(saved.images).find(([savedId]) => savedId.includes('.profile-core'))
      : null;
    const image = saved.images[field.id] || legacyProfileImage && legacyProfileImage[1];
    if (target.is('img')) {
        if (image && image.src) {
          target.attr('src', image.src).attr('alt', image.alt || '');
          if (image.visible === false) target.attr('hidden', true);
          else target.removeAttr('hidden');
        }
        else if (image) target.removeAttr('src').attr('alt', '').attr('hidden', true);
      continue;
    }
    target.children('.admin-page-image').remove();
    const hasVisibleImage = Boolean(image && image.src && image.visible !== false);
    target.toggleClass('has-admin-image', hasVisibleImage);
    if (target.hasClass('logo-marquee-slot')) target.toggleClass('has-admin-logo', hasVisibleImage);
    if (image && image.src) {
      const img = $('<img class="admin-page-image">').attr({ src: image.src, alt: image.alt || '' });
      if (image.visible === false) img.attr('hidden', true);
      target.prepend(img);
    }
  }
  applySavedBoxes($, pageKey, saved);
  applyFooterButtons($);
  $('head #admin-page-image-styles').remove();
  $('head').append(`<style id="admin-page-image-styles">
    .admin-page-image{display:block;width:100%;max-height:280px;margin:0 0 16px;border-radius:10px;object-fit:cover}
    .gallery-item{position:relative;background-size:cover;background-position:center}
    .gallery-item>.admin-page-image{position:absolute;inset:0;width:100%;height:100%;max-height:none;margin:0;border-radius:inherit}
    .gallery-item>strong{position:relative;z-index:1}
    .blog-cover>.admin-page-image,.certificate-image-slot>.admin-page-image,.logo-marquee-slot>.admin-page-image{height:100%;max-height:none;margin:0;object-fit:contain}
    .certificate-image-slot.has-admin-image .certificate-placeholder{display:none}
    .logo-marquee-slot>.admin-page-image{position:absolute;inset:12px;z-index:1;width:calc(100% - 24px);height:calc(100% - 24px)}
    .profile-panel::before{z-index:1}
    .profile-panel>.admin-page-image{position:absolute;inset:0;z-index:0;width:100%;height:100%;max-height:none;margin:0;border-radius:inherit;opacity:.32;object-fit:cover}
    .profile-panel>.profile-foreground-image{position:relative;z-index:2;width:min(78%,360px);height:clamp(180px,32vw,360px);max-height:none;margin:0;border:5px solid rgba(255,255,255,.9);border-radius:22px;box-shadow:0 20px 50px rgba(2,6,23,.28);object-fit:cover;object-position:center}
    .profile-panel>.profile-foreground-image[hidden]{display:none!important}
  </style>`);
}

function renderPage(pageKey) {
  if (pageKey === 'home') return renderMain();
  if (pageKey === 'about') return renderAbout();
  if (pageKey === 'blog') return renderBlogIndex();
  const $ = cheerio.load(fs.readFileSync(pageFile(PAGE_DEFS[pageKey]), 'utf8'));
  applyPageEdits($, pageKey);
  return $.html();
}

// First run: read the original values from your HTML so nothing changes visually.
(function seed() {
  const $ = cheerio.load(fs.readFileSync(HTML_FILE, 'utf8'));
  const main = cheerio.load(fs.readFileSync(MAIN_HTML_FILE, 'utf8'));
  const ins = db.prepare('INSERT OR IGNORE INTO content(key,value) VALUES(?,?)');
  for (const [k, f] of Object.entries(FIELDS)) {
    let v = '';
    if (!f.virtual) {
      const mainSelectors = {
        pageTitle: 'title',
        metaDescription: 'meta[name="description"]',
        eyebrow: '.about-card .eyebrow',
        tagline: '.about-card .about-tagline',
        heading: '.about-card .text-panel h1',
        paragraph1: '.about-card .text-panel > p',
        paragraph2: '.about-card .text-panel > p',
        paragraph3: '.about-card .text-panel > p',
        facebook: '.social-link[aria-label="Facebook"]',
        linkedin: '.social-link[aria-label="LinkedIn"]',
        instagram: '.social-link[aria-label="Instagram"]',
        badge: '.profile-badge',
        footer: '.site-footer'
      };
      if (mainSelectors[k]) {
        let el = main(mainSelectors[k]);
        if (k.startsWith('paragraph')) el = el.eq({ paragraph1: 0, paragraph2: 1, paragraph3: 2 }[k]);
        v = f.attr ? el.attr(f.attr) : el.text().trim();
      } else {
        v = f.attr ? pick($, f).attr(f.attr) : pick($, f).text().trim();
      }
    } else {
      v = f.def;
    }
    ins.run(k, v || '');
  }
  ins.run('header:buttons', JSON.stringify(DEFAULT_HEADER_BUTTONS));
  ins.run('footer:buttons', JSON.stringify(DEFAULT_FOOTER_BUTTONS));
  if (!getAll()[FOOTER_BUTTONS_MIGRATION_KEY]) {
    setKey.run('footer:buttons', JSON.stringify(DEFAULT_FOOTER_BUTTONS));
    setKey.run(FOOTER_BUTTONS_MIGRATION_KEY, 'done');
  }
  if (!getAll()[HOME_STRAY_BOX_MIGRATION_KEY]) {
    const home = getPageEdits('home');
    home.boxes.added = home.boxes.added.filter(box => box.id !== STRAY_HOME_BOX_ID);
    setKey.run('page:home', JSON.stringify(home));
    setKey.run(HOME_STRAY_BOX_MIGRATION_KEY, 'done');
  }
})();
seedLegacyBlogPosts();

// ---------- PUBLIC PAGE (original file on disk is never modified) ----------
const cssStr = s => s.replace(/[\\"\n\r<]/g, c => '\\' + c.charCodeAt(0).toString(16) + ' ');
function renderAbout() {
  const c = getAll(), $ = cheerio.load(fs.readFileSync(HTML_FILE, 'utf8'));
  for (const [k, f] of Object.entries(FIELDS)) {
    if (f.virtual || c[k] === undefined) continue;
    const el = pick($, f);
    f.attr ? el.attr(f.attr, c[k]) : el.text(c[k]);
  }
  let css = '';
  if (c.photo) css += `.profile-panel{background:url("${cssStr(c.photo)}") center/cover no-repeat !important}.profile-panel::before{content:none !important}`;
  if (css) $('head').append(`<style id="admin-overrides">${css}</style>`);
  applyPageEdits($, 'about');
  return $.html();
}

function renderMain() {
  const c = getAll(), $ = cheerio.load(fs.readFileSync(MAIN_HTML_FILE, 'utf8'));
  const mainFields = {
    pageTitle: ['title', null],
    metaDescription: ['meta[name="description"]', 'content'],
    eyebrow: ['.about-card .eyebrow', null],
    tagline: ['.about-card .about-tagline', null],
    heading: ['.about-card .text-panel h1', null],
    paragraph1: ['.about-card .text-panel > p', null, 0],
    paragraph2: ['.about-card .text-panel > p', null, 1],
    paragraph3: ['.about-card .text-panel > p', null, 2],
    facebook: ['.social-link[aria-label="Facebook"]', 'href'],
    linkedin: ['.social-link[aria-label="LinkedIn"]', 'href'],
    instagram: ['.social-link[aria-label="Instagram"]', 'href'],
    badge: ['.profile-badge', null]
  };
  for (const [k, spec] of Object.entries(mainFields)) {
    if (c[k] === undefined) continue;
    let el = $(spec[0]);
    if (spec[2] !== undefined) el = el.eq(spec[2]);
    spec[1] ? el.attr(spec[1], c[k]) : el.text(c[k]);
  }
  let css = '';
  if (c.photo) css += `.profile-panel{background:url("${cssStr(c.photo)}") center/cover no-repeat !important}.profile-panel::before{content:none !important}`;
  $('head #admin-overrides').remove();
  if (css) $('head').append(`<style id="admin-overrides">${css}</style>`);
  applyPageEdits($, 'home');
  return $.html();
}

function writeHtmlFile(file, html) {
  const temporaryFile = `${file}.${process.pid}.${crypto.randomBytes(8).toString('hex')}.tmp`;
  try {
    fs.writeFileSync(temporaryFile, html, { encoding: 'utf8', flag: 'wx' });
    fs.renameSync(temporaryFile, file);
  } catch (error) {
    try {
      fs.unlinkSync(temporaryFile);
    } catch (cleanupError) {
      if (cleanupError.code !== 'ENOENT') console.error('Unable to clean up temporary published HTML.', cleanupError);
    }
    throw error;
  }
}

// ---------- AUTH (signed, httpOnly cookie; only you hold the password) ----------
const sha = s => crypto.createHash('sha256').update(s).digest();
const sign = v => crypto.createHmac('sha256', SECRET).update(v).digest('hex');
const makeToken = () => { const exp = String(Date.now() + 12 * 3600e3); return exp + '.' + sign(exp); };
function isAuthed(req) {
  const m = /(?:^|;\s*)admin=([^;]+)/.exec(req.headers.cookie || ''); if (!m) return false;
  const [exp, sig] = m[1].split('.'); if (!exp || !sig || Date.now() > +exp) return false;
  const a = Buffer.from(sig), b = Buffer.from(sign(exp));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
const requireAuth = (req, res, next) => isAuthed(req) ? next() : res.status(401).json({ error: 'Not logged in' });
const fails = new Map();
const tooMany = ip => { const f = fails.get(ip); return f && f.n >= 5 && Date.now() - f.t < 15 * 60e3; };

// ---------- APP ----------
const app = express();
app.disable('x-powered-by');
app.use((req, res, next) => {
  res.set({ 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'SAMEORIGIN', 'Referrer-Policy': 'same-origin' });
  next();
});
app.use(express.json({ limit: '1mb' }));

app.get(['/aboutme.html', '/about'], (req, res) => res.type('html').send(renderAbout()));
app.get(['/','/index.html'], (req, res) => res.type('html').send(renderMain()));
app.get(['/blog/:slug', '/blog/:slug/index.html'], (req, res, next) => {
  if (req.params.slug === 'index.html') return next();
  const post = blogPostFromRow(findBlogPostBySlug.get(req.params.slug, 'published'));
  if (!post) return res.sendStatus(404);
  res.type('html').send(renderBlogArticle(post));
});
app.use((req, res, next) => {
  if (req.method !== 'GET') return next();
  const route = req.path.replace(/\/$/, '') || '/';
  const pageKey = ROUTE_PAGES.get(route);
  if (!pageKey || pageKey === 'home' || pageKey === 'about') return next();
  try {
    res.type('html').send(pageKey === 'blog' ? renderBlogIndex() : renderPage(pageKey));
  } catch (error) {
    next(error);
  }
});
app.use('/uploads', express.static(UPLOAD_DIR, { maxAge: '7d' }));
app.use(express.static(path.join(__dirname, 'public'), { index: false }));
app.use('/portfolio-backend/admin', (req, res) => res.sendStatus(404));
app.use(express.static(path.join(__dirname, '..'), { index: false }));

// Admin
const LOGIN = `<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><meta name=robots content=noindex>
<title>Sign in</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;font:16px system-ui,sans-serif;background:#f3f7ff}
form{background:#fff;padding:32px;border-radius:16px;box-shadow:0 18px 50px rgba(9,47,99,.12);width:min(340px,90vw);display:grid;gap:14px}
h1{margin:0;font-size:1.3rem;color:#D62839}input,button{font:inherit;padding:12px;border-radius:10px;border:1px solid #c9d8f2}
label{display:flex;align-items:center;gap:8px;font-size:.9rem}label input{margin:0}
button{background:#0B5ED7;color:#fff;border:0;font-weight:700;cursor:pointer}input:focus,button:focus-visible{outline:3px solid #0B5ED766}#e{color:#D62839;min-height:1.2em;margin:0;font-size:.9rem}</style>
<form id=f><h1>Admin sign in</h1><input id=p type=password placeholder=Password autocomplete=current-password required autofocus><label><input id=show-password type=checkbox>Show password</label><p id=e role=alert></p><button>Sign in</button></form>
<script>document.getElementById('show-password').onchange=event=>{p.type=event.target.checked?'text':'password'};
f.onsubmit=async event=>{event.preventDefault();const r=await fetch('/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password:p.value})});
if(r.ok)location.reload();else document.getElementById('e').textContent=(await r.json()).error}</script>`;
app.get('/admin', (req, res) => {
  res.set('Cache-Control', 'no-store');
  isAuthed(req) ? res.sendFile(path.join(__dirname, 'admin', 'admin.html')) : res.type('html').send(LOGIN);
});

app.post('/api/login', (req, res) => {
  const ip = req.ip;
  if (tooMany(ip)) return res.status(429).json({ error: 'Too many attempts. Try again in 15 minutes.' });
  const ok = crypto.timingSafeEqual(sha(String(req.body.password || '')), sha(ADMIN_PASSWORD));
  if (!ok) { const f = fails.get(ip) || { n: 0 }; fails.set(ip, { n: f.n + 1, t: Date.now() }); return res.status(401).json({ error: 'Wrong password.' }); }
  fails.delete(ip);
  res.cookie('admin', makeToken(), { httpOnly: true, sameSite: 'strict', secure: process.env.COOKIE_SECURE === 'true', maxAge: 12 * 3600e3, path: '/' });
  res.json({ ok: true });
});
app.post('/api/logout', (req, res) => { res.clearCookie('admin', { path: '/' }); res.json({ ok: true }); });

app.get('/api/content/public', (req, res) => {
  const content = getAll();
  res.json(Object.fromEntries(Object.keys(FIELDS).map(key => [key, content[key] || ''])));
});
app.get('/api/header-buttons/public', (req, res) => {
  try {
    res.json(getHeaderButtons());
  } catch (error) {
    console.error('Unable to load public header buttons.', error);
    res.status(500).json({ error: error.message });
  }
});
app.get('/api/header-buttons', requireAuth, (req, res) => {
  try {
    res.json(getHeaderButtons());
  } catch (error) {
    console.error('Unable to load header buttons for the dashboard.', error);
    res.status(500).json({ error: error.message });
  }
});
app.post('/api/header-buttons', requireAuth, (req, res) => {
  const buttons = getHeaderButtons();
  if (buttons.length >= 30) return res.status(400).json({ error: 'The header can contain at most 30 buttons.' });
  const { button, errors } = validateHeaderButton(req.body || {});
  if (errors.length) return res.status(400).json({ error: errors.join(' ') });
  const savedButton = { id: `added:${crypto.randomBytes(12).toString('hex')}`, ...button };
  buttons.push(savedButton);
  setKey.run('header:buttons', JSON.stringify(buttons));
  res.json({ ok: true, button: savedButton });
});
app.put('/api/header-buttons/:buttonId', requireAuth, (req, res) => {
  const buttons = getHeaderButtons();
  const index = buttons.findIndex(button => button.id === req.params.buttonId);
  if (index === -1) return res.status(404).json({ error: 'Header button not found.' });
  const { button, errors } = validateHeaderButton(req.body || {});
  if (errors.length) return res.status(400).json({ error: errors.join(' ') });
  buttons[index] = { ...buttons[index], ...button };
  setKey.run('header:buttons', JSON.stringify(buttons));
  res.json({ ok: true });
});
app.delete('/api/header-buttons/:buttonId', requireAuth, (req, res) => {
  const buttons = getHeaderButtons();
  const index = buttons.findIndex(button => button.id === req.params.buttonId);
  if (index === -1) return res.status(404).json({ error: 'Header button not found.' });
  buttons.splice(index, 1);
  setKey.run('header:buttons', JSON.stringify(buttons));
  res.json({ ok: true });
});
app.get('/api/footer-buttons/public', (req, res) => {
  try {
    res.json(getFooterButtons());
  } catch (error) {
    console.error('Unable to load public footer buttons.', error);
    res.status(500).json({ error: error.message });
  }
});
app.get('/api/footer-buttons', requireAuth, (req, res) => {
  try {
    res.json(getFooterButtons());
  } catch (error) {
    console.error('Unable to load footer buttons for the dashboard.', error);
    res.status(500).json({ error: error.message });
  }
});
app.post('/api/footer-buttons', requireAuth, (req, res) => {
  const buttons = getFooterButtons();
  if (buttons.length >= 30) return res.status(400).json({ error: 'The footer can contain at most 30 buttons.' });
  const { button, errors } = validateFooterButton(req.body || {});
  if (errors.length) return res.status(400).json({ error: errors.join(' ') });
  const savedButton = { id: `added:${crypto.randomBytes(12).toString('hex')}`, ...button };
  buttons.push(savedButton);
  setKey.run('footer:buttons', JSON.stringify(buttons));
  res.json({ ok: true, button: savedButton });
});
app.put('/api/footer-buttons/:buttonId', requireAuth, (req, res) => {
  const buttons = getFooterButtons();
  const index = buttons.findIndex(button => button.id === req.params.buttonId);
  if (index === -1) return res.status(404).json({ error: 'Footer button not found.' });
  const { button, errors } = validateFooterButton(req.body || {});
  if (errors.length) return res.status(400).json({ error: errors.join(' ') });
  buttons[index] = { ...buttons[index], ...button };
  setKey.run('footer:buttons', JSON.stringify(buttons));
  res.json({ ok: true });
});
app.delete('/api/footer-buttons/:buttonId', requireAuth, (req, res) => {
  const buttons = getFooterButtons();
  const index = buttons.findIndex(button => button.id === req.params.buttonId);
  if (index === -1) return res.status(404).json({ error: 'Footer button not found.' });
  buttons.splice(index, 1);
  setKey.run('footer:buttons', JSON.stringify(buttons));
  res.json({ ok: true });
});
app.get('/api/external-blog-links', requireAuth, (req, res) => {
  res.json(listExternalBlogLinks.all().map(externalBlogLinkFromRow));
});
app.post('/api/external-blog-links', requireAuth, (req, res) => {
  const { link, errors } = validateExternalBlogLink(req.body || {});
  if (errors.length) return res.status(400).json({ error: errors.join(' ') });
  if (db.prepare('SELECT id FROM external_blog_links WHERE source_url=?').get(link.sourceUrl)) {
    return res.status(409).json({ error: 'This external article URL is already listed.' });
  }
  const id = crypto.randomUUID();
  db.prepare(`INSERT INTO external_blog_links
    (id,source_url,title,category,description,featured_image)
    VALUES(?,?,?,?,?,?)`)
    .run(id, link.sourceUrl, link.title, link.category, link.description, link.featuredImage);
  res.status(201).json({ ok: true, link: externalBlogLinkFromRow(findExternalBlogLinkById.get(id)) });
});
app.put('/api/external-blog-links/:linkId', requireAuth, (req, res) => {
  const current = findExternalBlogLinkById.get(req.params.linkId);
  if (!current) return res.status(404).json({ error: 'External blog link not found.' });
  const { link, errors } = validateExternalBlogLink(req.body || {});
  if (errors.length) return res.status(400).json({ error: errors.join(' ') });
  if (db.prepare('SELECT id FROM external_blog_links WHERE source_url=? AND id<>?').get(link.sourceUrl, current.id)) {
    return res.status(409).json({ error: 'This external article URL is already listed.' });
  }
  db.prepare(`UPDATE external_blog_links SET source_url=?,title=?,category=?,description=?,
    featured_image=?,updated_at=CURRENT_TIMESTAMP WHERE id=?`)
    .run(link.sourceUrl, link.title, link.category, link.description, link.featuredImage, current.id);
  res.json({ ok: true, link: externalBlogLinkFromRow(findExternalBlogLinkById.get(current.id)) });
});
app.delete('/api/external-blog-links/:linkId', requireAuth, (req, res) => {
  const result = db.prepare('DELETE FROM external_blog_links WHERE id=?').run(req.params.linkId);
  if (!result.changes) return res.status(404).json({ error: 'External blog link not found.' });
  res.json({ ok: true });
});
app.get('/api/blog-posts/public', (req, res) => {
  const posts = listPublishedBlogPosts.all().map(blogPostFromRow).map(post => ({
    type: 'post',
    slug: post.slug,
    title: post.title,
    category: post.category,
    featuredImage: post.featuredImage,
    description: post.description,
    seoTitle: post.seoTitle,
    seoDescription: post.seoDescription,
    publishedAt: post.publishedAt
  }));
  const externalLinks = listExternalBlogLinks.all().map(externalBlogLinkFromRow).map(link => ({
    type: 'external',
    sourceUrl: link.sourceUrl,
    title: link.title,
    category: link.category,
    description: link.description,
    featuredImage: link.featuredImage,
    publishedAt: link.createdAt
  }));
  res.json([...posts, ...externalLinks].sort((a, b) => new Date(b.publishedAt) - new Date(a.publishedAt)));
});
app.get('/api/blog-posts', requireAuth, (req, res) => {
  res.json(listBlogPosts.all().map(blogPostFromRow));
});
app.post('/api/blog-posts/preview', requireAuth, (req, res) => {
  const { post, errors } = validateBlogPost({ ...(req.body || {}), status: (req.body || {}).status || 'draft' });
  if (errors.length) return res.status(400).json({ error: errors.join(' ') });
  res.json({ html: renderBlogArticle({ ...post, publishedAt: new Date().toISOString() }) });
});
app.post('/api/blog-posts', requireAuth, (req, res) => {
  const { post, errors } = validateBlogPost(req.body || {});
  if (errors.length) return res.status(400).json({ error: errors.join(' ') });
  if (db.prepare('SELECT id FROM blog_posts WHERE slug=?').get(post.slug)) {
    return res.status(409).json({ error: 'That URL slug is already in use.' });
  }
  const id = crypto.randomUUID();
  db.prepare(`INSERT INTO blog_posts
    (id,slug,title,category,featured_image,description,content,status,seo_title,seo_description,published_at)
    VALUES(?,?,?,?,?,?,?,?,?,?,CASE WHEN ?='published' THEN CURRENT_TIMESTAMP ELSE NULL END)`)
    .run(id, post.slug, post.title, post.category, post.featuredImage, post.description, post.content,
      post.status, post.seoTitle, post.seoDescription, post.status);
  res.status(201).json({ ok: true, post: blogPostFromRow(findBlogPostById.get(id)) });
});
app.put('/api/blog-posts/:postId', requireAuth, (req, res) => {
  const current = findBlogPostById.get(req.params.postId);
  if (!current) return res.status(404).json({ error: 'Blog post not found.' });
  const { post, errors } = validateBlogPost(req.body || {});
  if (errors.length) return res.status(400).json({ error: errors.join(' ') });
  if (db.prepare('SELECT id FROM blog_posts WHERE slug=? AND id<>?').get(post.slug, current.id)) {
    return res.status(409).json({ error: 'That URL slug is already in use.' });
  }
  db.prepare(`UPDATE blog_posts SET slug=?,title=?,category=?,featured_image=?,description=?,content=?,
    status=?,seo_title=?,seo_description=?,updated_at=CURRENT_TIMESTAMP,
    published_at=CASE WHEN ?='published' THEN COALESCE(published_at,CURRENT_TIMESTAMP) ELSE NULL END
    WHERE id=?`)
    .run(post.slug, post.title, post.category, post.featuredImage, post.description, post.content,
      post.status, post.seoTitle, post.seoDescription, post.status, current.id);
  res.json({ ok: true, post: blogPostFromRow(findBlogPostById.get(current.id)) });
});
app.delete('/api/blog-posts/:postId', requireAuth, (req, res) => {
  const result = db.prepare('DELETE FROM blog_posts WHERE id=?').run(req.params.postId);
  if (!result.changes) return res.status(404).json({ error: 'Blog post not found.' });
  res.json({ ok: true });
});
app.get('/api/pages', requireAuth, (req, res) => {
  res.json(Object.entries(PAGE_DEFS).map(([key, page]) => ({
    key,
    label: page.label,
    route: page.routes[0]
  })));
});
app.get('/api/pages/:pageKey', requireAuth, (req, res) => {
  const { pageKey } = req.params;
  if (!PAGE_DEFS[pageKey]) return res.status(404).json({ error: 'Page not found.' });
  try {
    const $ = cheerio.load(renderPage(pageKey));
    const saved = getPageEdits(pageKey);
    const boxDraft = getPageBoxDrafts(pageKey);
    const editorState = { ...saved, boxes: boxDraft };
    res.json({
      key: pageKey,
      label: PAGE_DEFS[pageKey].label,
      route: PAGE_DEFS[pageKey].routes[0],
      boxCollections: BOX_COLLECTIONS[pageKey] || [],
      boxes: boxFields($, pageKey, editorState),
      hasBoxDraft: hasPageBoxDrafts(pageKey),
      ...pageEditorFields($, pageKey, saved)
    });
  } catch (error) {
    console.error(`Unable to load editor fields for "${pageKey}".`, error);
    res.status(500).json({ error: error.message });
  }
});
app.post('/api/pages/:pageKey/boxes', requireAuth, (req, res) => {
  const { pageKey } = req.params;
  if (!PAGE_DEFS[pageKey]) return res.status(404).json({ error: 'Page not found.' });
  const body = req.body || {};
  const state = getPageEdits(pageKey);
  state.boxes = getPageBoxDrafts(pageKey);
  const collection = (BOX_COLLECTIONS[pageKey] || []).find(item => item.id === body.collection);
  if (!collection) return res.status(400).json({ error: 'Choose a content area for this box.' });
  if (state.boxes.added.length >= 100) return res.status(400).json({ error: 'This page already has the maximum of 100 added boxes.' });
  const { box, errors } = validateBoxInput(body, collection);
  if (errors.length) return res.status(400).json({ error: errors.join(' ') });
  const savedBox = {
    id: `added:${crypto.randomBytes(12).toString('hex')}`,
    collection: collection.id,
    ...box
  };
  state.boxes.added.push(savedBox);
  setKey.run(pageBoxDraftKey(pageKey), JSON.stringify(state.boxes));
  res.json({ ok: true, box: savedBox, draft: true });
});
app.put('/api/pages/:pageKey/boxes/:boxId', requireAuth, (req, res) => {
  const { pageKey, boxId } = req.params;
  if (!PAGE_DEFS[pageKey]) return res.status(404).json({ error: 'Page not found.' });
  const body = req.body || {};
  const state = getPageEdits(pageKey);
  state.boxes = getPageBoxDrafts(pageKey);
  const index = state.boxes.added.findIndex(box => box.id === boxId);
  if (index === -1) return res.status(404).json({ error: 'Added box not found.' });
  const collection = (BOX_COLLECTIONS[pageKey] || []).find(item => item.id === state.boxes.added[index].collection);
  if (!collection) return res.status(400).json({ error: 'This box is no longer supported.' });
  const { box, errors } = validateBoxInput(body, collection, state.boxes.added[index]);
  if (errors.length) return res.status(400).json({ error: errors.join(' ') });
  state.boxes.added[index] = { ...state.boxes.added[index], ...box };
  setKey.run(pageBoxDraftKey(pageKey), JSON.stringify(state.boxes));
  res.json({ ok: true, draft: true });
});
app.delete('/api/pages/:pageKey/boxes/:boxId', requireAuth, (req, res) => {
  const { pageKey, boxId } = req.params;
  if (!PAGE_DEFS[pageKey]) return res.status(404).json({ error: 'Page not found.' });
  const state = getPageEdits(pageKey);
  state.boxes = getPageBoxDrafts(pageKey);
  const addedIndex = state.boxes.added.findIndex(box => box.id === boxId);
  if (addedIndex !== -1) {
    state.boxes.added.splice(addedIndex, 1);
  } else {
    const $ = cheerio.load(renderPage(pageKey));
    const existing = boxFields($, pageKey, state).find(box => box.id === boxId && !box.isNew);
    if (!existing) return res.status(404).json({ error: 'Content box not found.' });
    state.boxes.removed.push(boxId);
  }
  setKey.run(pageBoxDraftKey(pageKey), JSON.stringify(state.boxes));
  res.json({ ok: true, draft: true });
});
app.put('/api/pages/:pageKey', requireAuth, (req, res) => {
  const { pageKey } = req.params;
  if (!PAGE_DEFS[pageKey]) return res.status(404).json({ error: 'Page not found.' });
  const body = req.body || {};
  const errors = [];
  let clearsProfilePhoto = false;
  try {
    const $ = cheerio.load(renderPage(pageKey));
    const fields = pageEditorFields($, pageKey, getPageEdits(pageKey));
    const textIds = new Set(fields.texts.map(field => field.id));
    const imageIds = new Set(fields.images.map(field => field.id));
    const next = getPageEdits(pageKey);
    next.boxes = getPageBoxDrafts(pageKey);

    if (body.texts !== undefined) {
      if (!body.texts || typeof body.texts !== 'object' || Array.isArray(body.texts)) {
        errors.push('Text edits must be an object.');
      } else {
        for (const [id, value] of Object.entries(body.texts)) {
          if (!textIds.has(id) || typeof value !== 'string') { errors.push('Invalid text edit.'); continue; }
          if (value.length > 10000) { errors.push('Text is too long.'); continue; }
          next.texts[id] = value;
        }
      }
    }

    if (body.images !== undefined) {
      if (!body.images || typeof body.images !== 'object' || Array.isArray(body.images)) {
        errors.push('Image edits must be an object.');
      } else {
        for (const [id, image] of Object.entries(body.images)) {
          if (!imageIds.has(id) || !image || typeof image !== 'object') { errors.push('Invalid image edit.'); continue; }
          if (typeof image.src !== 'string' || !isValidImageSource(image.src.trim())) {
            errors.push('Images must use an HTTP(S) URL or an uploaded site image.');
            continue;
          }
          if (typeof image.alt !== 'string' || image.alt.length > 500) { errors.push('Image description is too long.'); continue; }
          if (image.visible !== undefined && typeof image.visible !== 'boolean') { errors.push('Image visibility must be enabled or disabled.'); continue; }
          next.images[id] = { src: image.src.trim(), alt: image.alt, visible: image.visible !== false };
          if ((pageKey === 'home' && id === 'image:profile-panel') ||
              (pageKey === 'about' && id.indexOf('.profile-core') !== -1)) {
            clearsProfilePhoto = true;
          }
        }
      }
    }

    if (body.links !== undefined) {
      if (!body.links || typeof body.links !== 'object' || Array.isArray(body.links)) {
        errors.push('Link edits must be an object.');
      } else {
        const linkIds = new Set(fields.links.map(field => field.id));
        for (const [id, value] of Object.entries(body.links)) {
          if (!linkIds.has(id) || typeof value !== 'string') { errors.push('Invalid link edit.'); continue; }
          const href = value.trim();
          const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(href);
          if (href.length > 2000 || /[\u0000-\u001f]/.test(href) ||
              (scheme && !/^(https?|mailto|tel):/i.test(href)) || href.startsWith('//')) {
            errors.push('Links must be safe web, email, phone, or site-relative addresses.');
            continue;
          }
          next.links[id] = href;
        }
      }
    }

    if (body.metadata !== undefined) {
      if (!body.metadata || typeof body.metadata !== 'object' || Array.isArray(body.metadata)) {
        errors.push('Page details must be an object.');
      } else {
        for (const [key, value] of Object.entries(body.metadata)) {
          if (!['title', 'description'].includes(key) || typeof value !== 'string') {
            errors.push('Invalid page detail.');
            continue;
          }
          if (value.length > 500) { errors.push('Page details are too long.'); continue; }
          next.metadata[key] = value;
        }
      }
    }

    if (errors.length) return res.status(400).json({ error: errors.join(' ') });
    const storageKey = `page:${pageKey}`;
    const previous = db.prepare('SELECT value FROM content WHERE key=?').get(storageKey);
    const previousPhoto = getAll().photo;
    if (clearsProfilePhoto) {
      setKey.run('photo', '');
    }
    setKey.run(storageKey, JSON.stringify(next));
    try {
      if (pageKey === 'home') writeHtmlFile(MAIN_HTML_FILE, renderMain());
    } catch (error) {
      if (previous) setKey.run(storageKey, previous.value);
      else deleteKey.run(storageKey);
      if (clearsProfilePhoto) setKey.run('photo', previousPhoto || '');
      throw error;
    }
    deleteKey.run(pageBoxDraftKey(pageKey));
    if (clearsProfilePhoto) removePhoto(previousPhoto);
    res.json({ ok: true, fileUpdated: pageKey === 'home' });
  } catch (error) {
    console.error(`Unable to save edits for "${pageKey}".`, error);
    res.status(500).json({ error: error.message });
  }
});
app.get('/api/content', requireAuth, (req, res) => res.json(getAll()));
app.put('/api/content', requireAuth, (req, res) => {
  const body = req.body || {}, errors = [];
  db.exec('BEGIN');
  try {
    for (const [k, v] of Object.entries(body)) {
      const f = FIELDS[k];
      if (!f || k === 'photo' || typeof v !== 'string') continue;
      const val = v.trim();
      if (val.length > 3000) { errors.push(`${k} is too long`); continue; }
      if (f.url && val && !/^https?:\/\//i.test(val)) { errors.push(`${k} must start with http:// or https://`); continue; }
      if (k === 'monogram' && val.length > 4) { errors.push('monogram: max 4 letters'); continue; }
      setKey.run(k, val);
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
  errors.length ? res.status(400).json({ error: errors.join('; ') }) : res.json({ ok: true });
});

const EXT = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' };
const hasValidImageSignature = file => {
  const buffer = file.buffer;
  if (file.mimetype === 'image/jpeg') return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  if (file.mimetype === 'image/png') return buffer.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'));
  return file.mimetype === 'image/webp' &&
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP';
};
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, f, cb) => cb(EXT[f.mimetype] ? null : new Error('Use a JPG, PNG or WebP image'), !!EXT[f.mimetype]) });
app.post('/api/page-image', requireAuth, (req, res) => upload.single('image')(req, res, err => {
  if (err) return res.status(400).json({ error: err.message });
  if (!req.file) return res.status(400).json({ error: 'No image received.' });
  if (!hasValidImageSignature(req.file)) return res.status(400).json({ error: 'The uploaded file does not match a supported image format.' });
  const name = crypto.randomBytes(12).toString('hex') + EXT[req.file.mimetype];
  fs.writeFileSync(path.join(UPLOAD_DIR, name), req.file.buffer);
  res.json({ ok: true, src: '/uploads/' + name });
}));
const removePhoto = photo => { if (photo && photo.startsWith('/uploads/')) fs.rm(path.join(UPLOAD_DIR, path.basename(photo)), () => {}); };
const removeOldPhoto = () => removePhoto(getAll().photo);
app.post('/api/photo', requireAuth, (req, res) => upload.single('photo')(req, res, err => {
  if (err) return res.status(400).json({ error: err.message });
  if (!req.file) return res.status(400).json({ error: 'No file received' });
  if (!hasValidImageSignature(req.file)) return res.status(400).json({ error: 'The uploaded file does not match a supported image format.' });
  removeOldPhoto();
  const name = crypto.randomBytes(12).toString('hex') + EXT[req.file.mimetype];
  fs.writeFileSync(path.join(UPLOAD_DIR, name), req.file.buffer);
  setKey.run('photo', '/uploads/' + name);
  res.json({ ok: true, photo: '/uploads/' + name });
}));
app.delete('/api/photo', requireAuth, (req, res) => { removeOldPhoto(); setKey.run('photo', ''); res.json({ ok: true }); });

app.listen(PORT, () => console.log(`Site:  http://localhost:${PORT}/aboutme.html\nAdmin: http://localhost:${PORT}/admin\nDB:    ${DB_PATH}`));
