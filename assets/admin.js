(function() {
    if (document.getElementById('portfolioAdminPanel')) return;

    const scriptUrl = document.currentScript ? .src || window.location.href;
    const css = document.createElement('link');
    css.rel = 'stylesheet';
    css.href = new URL('./admin.css', scriptUrl).href;
    document.head.appendChild(css);

    const storageKey = 'komalPortfolioAdmin';
    const pageKey = window.location.pathname.replace(/\/index\.html$/, '/').replace(/\\/g, '/');
    const siteRoot = new URL('../', scriptUrl);
    const pageLinks = [
        ['Home', 'index.html'],
        ['About', 'aboutme.html'],
        ['Experience', 'experience/index.html'],
        ['Projects & Initiatives', 'projects/index.html'],
        ['Research', 'research/index.html'],
        ['Certifications', 'certifications/index.html'],
        ['Gallery', 'gallery/index.html'],
        ['Blog', 'blog/index.html'],
        ['Contact', 'contact/index.html'],
        ['Resume', 'resume/index.html']
    ];
    const defaultTheme = { main: '#D62839', sub: '#0B5ED7', text: '#111111' };
    const supportedText = 'h1,h2,h3,h4,h5,h6,p,li,a,button,label,small,strong,em,time,td,th,figcaption,.brand,.eyebrow,.about-tagline,.stat-label,.meta,.project-meta,.experience-meta,.journey-year,.section-head span';
    let data;

    try {
        data = JSON.parse(localStorage.getItem(storageKey) || '{}');
    } catch (error) {
        console.error('Unable to read saved portfolio admin data.', error);
        window.alert('Saved admin data could not be read. Export or remove the invalid data before continuing.');
        return;
    }

    data.theme = Object.assign({}, defaultTheme, data.theme || {});
    Object.keys(data.theme).forEach(name => {
        if (!/^#[0-9a-f]{6}$/i.test(data.theme[name])) data.theme[name] = defaultTheme[name];
    });
    data.text = Object.assign({}, data.text || {});
    data.styles = Object.assign({}, data.styles || {});
    data.images = Object.assign({}, data.images || {});
    Object.keys(data.images).forEach(key => {
        const photo = data.images[key];
        if (!photo || typeof photo.src !== 'string' || !/^data:image\/(?:webp|png|jpeg|gif);base64,/i.test(photo.src)) {
            delete data.images[key];
            return;
        }
        photo.alt = typeof photo.alt === 'string' ? photo.alt : '';
    });

    const applyTheme = () => {
        let style = document.getElementById('portfolio-admin-theme');
        if (!style) {
            style = document.createElement('style');
            style.id = 'portfolio-admin-theme';
            document.head.appendChild(style);
        }
        style.textContent = `
            :root { --main-heading:${data.theme.main}; --sub-heading:${data.theme.sub}; --body-text:${data.theme.text}; --red:${data.theme.main}; --blue:${data.theme.sub}; --navy:${data.theme.sub}; --charcoal:${data.theme.text}; }
            body > :not(#portfolioAdminPanel) h1, body > :not(#portfolioAdminPanel) .section-head h2, body > :not(#portfolioAdminPanel) .page-heading h1, body > :not(#portfolioAdminPanel) .home-name, body > :not(#portfolioAdminPanel) .contact h2, body > :not(#portfolioAdminPanel) .main-heading { color:${data.theme.main} !important; }
            body > :not(#portfolioAdminPanel) h2, body > :not(#portfolioAdminPanel) h3, body > :not(#portfolioAdminPanel) h4, body > :not(#portfolioAdminPanel) h5, body > :not(#portfolioAdminPanel) h6, body > :not(#portfolioAdminPanel) .section-head span, body > :not(#portfolioAdminPanel) .subpage-head h3, body > :not(#portfolioAdminPanel) .stat-label, body > :not(#portfolioAdminPanel) .sub-heading, body > :not(#portfolioAdminPanel) .home-hero-title, body > :not(#portfolioAdminPanel) .about-tagline, body > :not(#portfolioAdminPanel) .card h3 { color:${data.theme.sub} !important; }
            body > :not(#portfolioAdminPanel) p, body > :not(#portfolioAdminPanel) li, body > :not(#portfolioAdminPanel) span, body > :not(#portfolioAdminPanel) label, body > :not(#portfolioAdminPanel) .card p, body > :not(#portfolioAdminPanel) .text-panel p, body > :not(#portfolioAdminPanel) .home-quote, body > :not(#portfolioAdminPanel) .hero-mini-grid p, body > :not(#portfolioAdminPanel) .panel-card p, body > :not(#portfolioAdminPanel) .experience-card p, body > :not(#portfolioAdminPanel) .project-card p, body > :not(#portfolioAdminPanel) .contact-item p, body > :not(#portfolioAdminPanel) .meta, body > :not(#portfolioAdminPanel) .experience-meta, body > :not(#portfolioAdminPanel) .project-meta { color:${data.theme.text} !important; }
        `;
    };

    const legacyElements = [...document.querySelectorAll('h1,h2,h3,h4,p,li,.brand,.eyebrow,.about-tagline,.stat-label,.button,.nav-links a')]
        .filter(element => element.childElementCount === 0 && element.textContent.trim());
    const legacyTextNodes = new Map();
    legacyElements.forEach((element, index) => {
        const key = `${pageKey}|${element.tagName.toLowerCase()}|${index}`;
        const textNode = [...element.childNodes].find(node => node.nodeType === Node.TEXT_NODE);
        if (!textNode) return;
        legacyTextNodes.set(textNode, key);
        if (Object.prototype.hasOwnProperty.call(data.text, key)) {
            textNode.nodeValue = data.text[key];
        }
    });

    const elementPath = element => {
        const parts = [];
        let current = element;
        while (current && current !== document.body) {
            const siblings = current.parentElement ?
                [...current.parentElement.children].filter(sibling => sibling.tagName === current.tagName) :
                [];
            parts.unshift(`${current.tagName.toLowerCase()}:nth-of-type(${siblings.indexOf(current) + 1})`);
            current = current.parentElement;
        }
        return parts.join('>');
    };

    const rootPath = siteRoot.pathname.replace(/\/+$/, '/');
    const aboutPagePath = new URL('aboutme.html', siteRoot).pathname;
    const projectsPath = new URL('projects/', siteRoot).pathname;
    const researchPath = new URL('research/', siteRoot).pathname;
    const certificationsPath = new URL('certifications/', siteRoot).pathname;
    const galleryPath = new URL('gallery/', siteRoot).pathname;
    const blogPath = new URL('blog/', siteRoot).pathname;
    let photoSelector = '';
    const isCertificationPage = pageKey.startsWith(certificationsPath);
    const profilePanel = pageKey === rootPath || pageKey === aboutPagePath ?
        document.querySelector('.about-card .profile-panel') :
        null;
    if (isCertificationPage) photoSelector = '.certificate-image-slot';
    else if (pageKey !== rootPath && !profilePanel && (pageKey.startsWith(projectsPath) || pageKey.startsWith(researchPath))) photoSelector = '.card';
    else if (pageKey !== rootPath && !profilePanel && pageKey.startsWith(galleryPath)) photoSelector = '.gallery-item';
    else if (pageKey !== rootPath && !profilePanel && pageKey.startsWith(blogPath)) photoSelector = '.blog-card, main .page-shell > .card';

    const photoTargets = [];
    if (profilePanel) {
        photoTargets.push({
            element: profilePanel,
            profile: true,
            rightSide: false,
            key: `${rootPath}|profile-photo`,
            label: "Hi, I'm Komal Adhikari — Profile photo"
        });
    }
    if (pageKey === rootPath) {
        [...document.querySelectorAll('#logo-carousel .logo-carousel-set:not([aria-hidden="true"]) .logo-marquee-slot')].forEach(element => {
            const logoSlot = element.dataset.logoSlot;
            photoTargets.push({
                element,
                logo: true,
                logoSlot,
                rightSide: false,
                key: `${rootPath}|logo|${logoSlot}`,
                label: `Logo ${logoSlot}`
            });
        });
    } else if (photoSelector) {
        photoTargets.push(...[...document.querySelectorAll(photoSelector)].map((element, index) => ({
            element,
            certificate: isCertificationPage,
            rightSide: !isCertificationPage && index === 1,
            key: isCertificationPage ?
                `${pageKey}|certificate|${element.dataset.certificateSlot}` :
                `${pageKey}|image|${elementPath(element)}`,
            label: isCertificationPage ?
                (element.closest('.certification-card') ? .querySelector('h2') ? .textContent || '').trim() || `Certificate ${index + 1}` :
                (element.querySelector('h1,h2,h3,h4,strong') ? .textContent || element.dataset.caption || '').trim() || `Content box ${index + 1}`
        })));
    }
    photoTargets.forEach(target => {
        const savedPhoto = data.images[target.key];
        if (savedPhoto && typeof savedPhoto.src === 'string' && /^data:image\/(?:webp|png|jpeg|gif);base64,/i.test(savedPhoto.src)) {
            renderPhoto(target, savedPhoto);
        } else if (savedPhoto) {
            delete data.images[target.key];
        }
    });

    function renderPhoto(photoTarget, photo) {
        const target = photoTarget.element;
        const hosts = photoTarget.logo ?
            [...document.querySelectorAll('#logo-carousel .logo-marquee-slot')].filter(slot => slot.dataset.logoSlot === photoTarget.logoSlot) :
            [target];
        hosts.forEach(hostElement => {
            const host = photoTarget.profile ?
                hostElement :
                hostElement.matches('.blog-card') && !photoTarget.rightSide ?
                hostElement.querySelector('.blog-cover') || hostElement :
                hostElement;
            if (!photo) {
                hostElement.querySelectorAll('.portfolio-user-photo').forEach(image => image.remove());
                hostElement.classList.remove('has-admin-photo', 'has-admin-photo-right', 'has-admin-profile-photo', 'has-admin-logo');
                return;
            }
            let image = hostElement.querySelector('.portfolio-user-photo');
            if (!image) {
                image = document.createElement('img');
                image.className = 'portfolio-user-photo';
                image.loading = 'lazy';
            }
            image.classList.toggle('profile-user-photo', Boolean(photoTarget.profile));
            image.classList.toggle('logo-user-photo', Boolean(photoTarget.logo));
            if (image.parentElement !== host) host.insertBefore(image, host.firstChild);
            image.src = photo.src;
            image.alt = photo.alt || '';
            hostElement.classList.toggle('has-admin-profile-photo', Boolean(photoTarget.profile));
            hostElement.classList.toggle('has-admin-logo', Boolean(photoTarget.logo));
            hostElement.classList.toggle('has-admin-photo', !photoTarget.profile && !photoTarget.logo);
            hostElement.classList.toggle('has-admin-photo-right', !photoTarget.profile && !photoTarget.logo && Boolean(photoTarget.rightSide));
        });
    }

    const getTextBlock = node => {
        const inlineParent = node.parentElement;
        if (!inlineParent) return null;
        return inlineParent.closest(supportedText) || inlineParent;
    };

    const records = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
        acceptNode(node) {
            if (!node.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
            if (node.parentElement ? .closest('script,style,noscript,svg,#portfolioAdminPanel,.logo-carousel-clone,[data-admin-ignore="true"]')) return NodeFilter.FILTER_REJECT;
            return NodeFilter.FILTER_ACCEPT;
        }
    });
    let textNode;
    const nodeIndexes = new Map();
    while ((textNode = walker.nextNode())) {
        const block = getTextBlock(textNode);
        if (!block) continue;
        const path = elementPath(block);
        const nodeIndex = nodeIndexes.get(path) || 0;
        nodeIndexes.set(path, nodeIndex + 1);
        const legacyKey = legacyTextNodes.get(textNode);
        const key = legacyKey || `${pageKey}|node|${path}|${nodeIndex}`;
        const blockKey = `${pageKey}|style|${path}`;
        if (!legacyKey && Object.prototype.hasOwnProperty.call(data.text, key)) {
            textNode.nodeValue = data.text[key];
        }
        const savedStyle = data.styles[blockKey] || {};
        if (savedStyle.align) block.style.textAlign = savedStyle.align;
        if (savedStyle.fontSize && /^\d+(\.\d+)?(px|rem|em)$/.test(savedStyle.fontSize)) {
            block.style.fontSize = savedStyle.fontSize;
        }
        records.push({ node: textNode, block, key, blockKey });
    }
    document.querySelectorAll('#logo-carousel .logo-carousel-clone .logo-marquee-slot').forEach(cloneSlot => {
        const sourceSlot = document.querySelector(`#logo-carousel .logo-carousel-set:not([aria-hidden="true"]) [data-logo-slot="${cloneSlot.dataset.logoSlot}"]`);
        const cloneLabel = cloneSlot.querySelector('.logo-slot-placeholder');
        const sourceLabel = sourceSlot ? .querySelector('.logo-slot-placeholder');
        if (cloneLabel && sourceLabel) cloneLabel.textContent = sourceLabel.textContent;
    });

    applyTheme();

    const profilePhotoOnly = photoTargets.length === 1 && photoTargets[0].profile;
    const hasLogoTargets = photoTargets.some(target => target.logo);
    const hasCertificateTargets = photoTargets.some(target => target.certificate);
    const panel = document.createElement('div');
    panel.id = 'portfolioAdminPanel';
    panel.innerHTML = `
        <button class="admin-fab" type="button" aria-label="Open portfolio dashboard"><span aria-hidden="true">✎</span><span class="admin-fab-label">Edit site</span></button>
        <aside class="admin-panel" aria-label="Portfolio admin dashboard" aria-hidden="true">
            <header class="admin-head">
                <div><p class="admin-kicker">KOMAL ADHIKARI · PORTFOLIO</p><h2>Admin dashboard</h2></div>
                <button class="admin-close" type="button" aria-label="Close dashboard">×</button>
            </header>
            <div class="admin-layout">
                <nav class="admin-sidebar" aria-label="Dashboard sections">
                    <p class="admin-label">PAGES</p>
                    <div class="admin-pages"></div>
                    <p class="admin-label">EDIT THIS PAGE</p>
                    <button class="admin-nav active" type="button" data-filter="all">All content</button>
                    <button class="admin-nav" type="button" data-filter="headings">Headings</button>
                    <button class="admin-nav" type="button" data-filter="body">Paragraphs &amp; lists</button>
                    <button class="admin-nav" type="button" data-filter="links">Buttons &amp; links</button>
                    <button class="admin-nav admin-photos-nav" type="button" data-filter="photos">Photos</button>
                    <button class="admin-nav" type="button" data-filter="appearance">Appearance</button>
                </nav>
                <div class="admin-main">
                    <div class="admin-toolbar">
                        <div>
                            <p class="admin-kicker">CURRENT PAGE</p>
                            <h3 class="admin-page-title"></h3>
                        </div>
                        <input class="admin-search" type="search" placeholder="Find text on this page" aria-label="Find text on this page">
                    </div>
                    <p class="admin-note">Edits are saved in this browser and appear immediately here. Export a backup to move them to another browser. To publish changes for visitors, update and redeploy the site.</p>
                    <section class="admin-photos admin-view" aria-label="${hasCertificateTargets ? 'Manage certificate photos' : hasLogoTargets ? 'Manage profile and logo photos' : profilePhotoOnly ? 'Upload a profile photo' : 'Add photos to content boxes'}">
                        <div class="admin-photo-heading">
                            <h3>${hasCertificateTargets ? 'Certificate photos' : hasLogoTargets ? 'Profile &amp; logo photos' : profilePhotoOnly ? 'Profile photo' : 'Photos for each box'}</h3>
                            <p>${hasCertificateTargets ? 'Upload an image for any of the six certificate cards. Edit each certificate name and short description under All content.' : hasLogoTargets ? 'Upload your portrait and add or replace logos in the seven scrolling squares. Photos are resized and saved in this browser.' : profilePhotoOnly ? 'Choose your portrait to fill the whole profile box. Photos are resized and saved in this browser.' : 'Choose an image and it will appear at the beginning of that box. Photos are resized and saved in this browser.'}</p>
                        </div>
                        <div class="admin-photo-grid"></div>
                        <p class="admin-empty admin-photo-empty" hidden>No photo slots are available on this page.</p>
                    </section>
                    <section class="admin-theme admin-view" data-view="appearance" aria-label="Theme colors">
                        <h3>Site colors</h3>
                        <div class="admin-color-grid">
                            <label>Main headings<input id="adminMain" type="color"></label>
                            <label>Subheadings<input id="adminSub" type="color"></label>
                            <label>Body text<input id="adminText" type="color"></label>
                        </div>
                    </section>
                    <section class="admin-editor admin-view" data-view="content" aria-label="Edit page content">
                        <div class="admin-content-grid"></div>
                        <p class="admin-empty" hidden>No matching editable text on this page.</p>
                    </section>
                    <footer class="admin-actions">
                        <span class="admin-status" role="status" aria-live="polite">No unsaved changes</span>
                        <div class="admin-buttons">
                            <button class="primary" id="adminSave" type="button">Save changes</button>
                            <button id="adminExport" type="button">Export backup</button>
                            <label class="admin-import">Import backup<input id="adminImport" type="file" accept="application/json"></label>
                            <button class="danger" id="adminReset" type="button">Reset all edits</button>
                        </div>
                    </footer>
                </div>
            </div>
        </aside>`;
    document.body.appendChild(panel);

    const drawer = panel.querySelector('.admin-panel');
    const status = panel.querySelector('.admin-status');
    const photosNavigation = panel.querySelector('.admin-photos-nav');
    photosNavigation.hidden = photoTargets.length === 0;
    let dirty = false;
    let activeFilter = 'all';
    const markDirty = () => {
        dirty = true;
        status.textContent = 'Unsaved changes';
    };

    const photoGrid = panel.querySelector('.admin-photo-grid');
    const updatePhotoStatus = message => {
        status.textContent = message;
    };
    photoTargets.forEach(target => {
        const card = document.createElement('article');
        card.className = target.profile ? 'admin-photo-card admin-profile-photo-card' : 'admin-photo-card';
        card.dataset.search = target.label.toLowerCase();

        const heading = document.createElement('h4');
        heading.textContent = target.label;
        const description = document.createElement('p');
        description.textContent = target.certificate ?
            'This image appears in the certificate photo box for this card.' :
            target.logo ?
            `This logo appears in square ${target.logoSlot} of the scrolling logo strip.` :
            target.profile ?
            'Your portrait fills the entire profile box beside your introduction.' :
            target.rightSide ?
            'This photo appears on the right side of this content box.' :
            'This photo appears at the top of this content box.';
        const preview = document.createElement('img');
        preview.className = target.certificate ?
            'admin-photo-preview admin-certificate-photo-preview' :
            target.logo ?
            'admin-photo-preview admin-logo-photo-preview' :
            target.profile ?
            'admin-photo-preview admin-profile-photo-preview' :
            'admin-photo-preview';
        preview.alt = '';
        preview.hidden = true;

        const uploadLabel = document.createElement('label');
        uploadLabel.className = 'admin-photo-upload';
        uploadLabel.textContent = target.certificate ? 'Choose certificate image' : target.logo ? 'Choose logo' : 'Choose photo';
        const fileInput = document.createElement('input');
        fileInput.className = 'admin-photo-input';
        fileInput.type = 'file';
        fileInput.accept = 'image/jpeg,image/png,image/webp,image/gif';
        fileInput.setAttribute('aria-label', `Choose a ${target.certificate ? 'certificate image' : target.logo ? 'logo' : 'photo'} for ${target.label}`);
        uploadLabel.appendChild(fileInput);

        const altLabel = document.createElement('label');
        altLabel.className = 'admin-photo-alt-label';
        altLabel.textContent = target.certificate ? 'Certificate image description' : target.logo ? 'Logo description' : 'Image description';
        const altInput = document.createElement('input');
        altInput.type = 'text';
        altInput.className = 'admin-photo-alt';
        altInput.placeholder = target.certificate ? 'Describe this certificate image' : target.logo ? 'Describe this logo' : 'Describe this photo';
        altInput.setAttribute('aria-label', `${target.certificate ? 'Certificate image' : target.logo ? 'Logo' : 'Image'} description for ${target.label}`);
        altLabel.appendChild(altInput);

        const removeButton = document.createElement('button');
        removeButton.className = 'admin-photo-remove';
        removeButton.type = 'button';
        removeButton.textContent = target.certificate ? 'Remove certificate image' : target.logo ? 'Remove logo' : 'Remove photo';
        removeButton.hidden = true;

        const existingPhoto = data.images[target.key];
        if (existingPhoto) {
            preview.src = existingPhoto.src;
            preview.hidden = false;
            altInput.value = existingPhoto.alt || '';
            removeButton.hidden = false;
        }

        fileInput.addEventListener('change', () => {
            const file = fileInput.files[0];
            if (!file) return;
            if (!file.type.startsWith('image/')) {
                updatePhotoStatus('Choose an image file.');
                fileInput.value = '';
                return;
            }
            if (file.size > 10 * 1024 * 1024) {
                updatePhotoStatus('That image is larger than 10 MB. Choose a smaller file.');
                fileInput.value = '';
                return;
            }

            const reader = new FileReader();
            reader.addEventListener('load', () => {
                const sourceImage = new Image();
                sourceImage.addEventListener('load', () => {
                    const scale = Math.min(1, 1600 / sourceImage.naturalWidth, 1600 / sourceImage.naturalHeight);
                    const canvas = document.createElement('canvas');
                    canvas.width = Math.max(1, Math.round(sourceImage.naturalWidth * scale));
                    canvas.height = Math.max(1, Math.round(sourceImage.naturalHeight * scale));
                    const context = canvas.getContext('2d');
                    if (!context) {
                        updatePhotoStatus('This browser could not prepare the image. Try another image.');
                        return;
                    }
                    context.drawImage(sourceImage, 0, 0, canvas.width, canvas.height);

                    let src;
                    try {
                        src = canvas.toDataURL('image/webp', 0.82);
                    } catch (error) {
                        console.error('Unable to resize the selected portfolio photo.', error);
                        updatePhotoStatus('This image could not be processed. Try a JPG, PNG, or WebP file.');
                        return;
                    }
                    const otherImageBytes = Object.entries(data.images).reduce((total, [key, photo]) => {
                        return total + (key === target.key ? 0 : photo.src.length);
                    }, 0);
                    if (otherImageBytes + src.length > 4 _000_000) {
                        updatePhotoStatus('Browser photo storage is full. Remove another photo or choose smaller images.');
                        return;
                    }

                    const alt = altInput.value.trim() || file.name.replace(/\.[^.]+$/, '');
                    const photo = { src, alt, name: file.name };
                    data.images[target.key] = photo;
                    renderPhoto(target, photo);
                    preview.src = src;
                    preview.hidden = false;
                    altInput.value = alt;
                    removeButton.hidden = false;
                    markDirty();
                });
                sourceImage.addEventListener('error', () => {
                    updatePhotoStatus('This image could not be opened. Try another image.');
                });
                sourceImage.src = reader.result;
            });
            reader.addEventListener('error', () => {
                updatePhotoStatus('The selected image could not be read.');
            });
            reader.readAsDataURL(file);
        });

        altInput.addEventListener('input', () => {
            const photo = data.images[target.key];
            if (!photo) return;
            photo.alt = altInput.value;
            renderPhoto(target, photo);
            markDirty();
        });

        removeButton.addEventListener('click', () => {
            delete data.images[target.key];
            renderPhoto(target, null);
            preview.removeAttribute('src');
            preview.hidden = true;
            altInput.value = '';
            removeButton.hidden = true;
            fileInput.value = '';
            markDirty();
        });

        card.append(heading, description, preview, uploadLabel, altLabel, removeButton);
        photoGrid.appendChild(card);
    });

    pageLinks.forEach(([label, path]) => {
        const link = document.createElement('a');
        link.className = 'admin-page-link';
        link.href = new URL(path, siteRoot).href;
        link.textContent = label;
        const linkPath = new URL(link.href).pathname.replace(/\/index\.html$/, '/').replace(/\/+$/, '/');
        if (linkPath === pageKey || (label !== 'Home' && pageKey.startsWith(linkPath))) {
            link.classList.add('active');
            panel.querySelector('.admin-page-title').textContent = label;
        }
        panel.querySelector('.admin-pages').appendChild(link);
    });

    const fab = panel.querySelector('.admin-fab');
    const closePanel = () => {
        drawer.classList.remove('open');
        drawer.setAttribute('aria-hidden', 'true');
        fab.focus();
    };
    fab.addEventListener('click', () => {
        drawer.classList.add('open');
        drawer.setAttribute('aria-hidden', 'false');
        panel.querySelector('.admin-search').focus();
    });
    panel.querySelector('.admin-close').addEventListener('click', closePanel);
    document.addEventListener('keydown', event => {
        if (event.key === 'Escape' && drawer.classList.contains('open')) closePanel();
    });

    const editGrid = panel.querySelector('.admin-content-grid');
    const groups = new Map();
    records.forEach(record => {
        if (!groups.has(record.block)) groups.set(record.block, []);
        groups.get(record.block).push(record);
    });

    const categorize = block => {
        if (/^H[1-6]$/.test(block.tagName)) return 'headings';
        if (block.matches('a,button,.button')) return 'links';
        return 'body';
    };

    [...groups.entries()].forEach(([block, blockRecords], blockIndex) => {
        const card = document.createElement('article');
        const kind = categorize(block);
        card.className = 'admin-edit-card';
        card.dataset.kind = kind;
        card.dataset.search = block.textContent.toLowerCase();

        const cardHeader = document.createElement('div');
        cardHeader.className = 'admin-card-heading';
        const tag = document.createElement('span');
        tag.className = `admin-tag ${kind}`;
        tag.textContent = block.tagName.toLowerCase();
        const title = document.createElement('strong');
        title.textContent = block.textContent.trim().replace(/\s+/g, ' ').slice(0, 110) || `Text item ${blockIndex + 1}`;
        cardHeader.append(tag, title);
        card.appendChild(cardHeader);

        blockRecords.forEach((record, textIndex) => {
            const field = document.createElement('textarea');
            field.className = 'admin-text-field';
            field.rows = Math.min(5, Math.max(2, Math.ceil(record.node.nodeValue.length / 80)));
            field.value = record.node.nodeValue;
            field.setAttribute('aria-label', `${block.tagName.toLowerCase()} text ${textIndex + 1}`);
            field.addEventListener('input', () => {
                record.node.nodeValue = field.value;
                data.text[record.key] = field.value;
                const logoSlot = record.node.parentElement ? .closest('.logo-marquee-slot');
                if (logoSlot && !logoSlot.closest('.logo-carousel-clone')) {
                    const cloneSlot = document.querySelector(`#logo-carousel .logo-carousel-clone [data-logo-slot="${logoSlot.dataset.logoSlot}"]`);
                    const cloneLabel = cloneSlot ? .querySelector('.logo-slot-placeholder');
                    const sourceLabel = logoSlot.querySelector('.logo-slot-placeholder');
                    if (cloneLabel && sourceLabel) cloneLabel.textContent = sourceLabel.textContent;
                }
                card.dataset.search = block.textContent.toLowerCase();
                title.textContent = block.textContent.trim().replace(/\s+/g, ' ').slice(0, 110);
                markDirty();
                applyFilter();
            });
            card.appendChild(field);
        });

        const controls = document.createElement('div');
        controls.className = 'admin-format-row';
        const alignLabel = document.createElement('label');
        alignLabel.textContent = 'Alignment';
        const align = document.createElement('select');
        align.setAttribute('aria-label', `Alignment for ${block.tagName.toLowerCase()}`);
        [
            ['', 'Default'],
            ['left', 'Left'],
            ['center', 'Center'],
            ['right', 'Right'],
            ['justify', 'Justify']
        ]
        .forEach(([value, label]) => {
            const option = document.createElement('option');
            option.value = value;
            option.textContent = label;
            align.appendChild(option);
        });
        align.value = data.styles[blockRecords[0].blockKey] ? .align || '';
        align.addEventListener('change', () => {
            block.style.textAlign = align.value;
            data.styles[blockRecords[0].blockKey] = Object.assign({}, data.styles[blockRecords[0].blockKey], { align: align.value });
            markDirty();
        });
        controls.append(alignLabel, align);

        if (/^H[1-6]$/.test(block.tagName)) {
            const sizeLabel = document.createElement('label');
            sizeLabel.textContent = 'Size (px)';
            const size = document.createElement('input');
            size.type = 'number';
            size.min = '10';
            size.max = '120';
            size.step = '1';
            size.value = parseFloat(data.styles[blockRecords[0].blockKey] ? .fontSize || getComputedStyle(block).fontSize);
            size.setAttribute('aria-label', `Font size for ${block.tagName.toLowerCase()}`);
            size.addEventListener('input', () => {
                const pixels = Number(size.value);
                if (!Number.isFinite(pixels) || pixels < 10 || pixels > 120) return;
                block.style.fontSize = `${pixels}px`;
                data.styles[blockRecords[0].blockKey] = Object.assign({}, data.styles[blockRecords[0].blockKey], { fontSize: `${pixels}px` });
                markDirty();
            });
            controls.append(sizeLabel, size);
        }
        card.appendChild(controls);
        editGrid.appendChild(card);
    });

    const filterButtons = panel.querySelectorAll('.admin-nav');
    const applyFilter = () => {
        const search = panel.querySelector('.admin-search').value.trim().toLowerCase();
        let visible = 0;
        let visiblePhotos = 0;
        editGrid.querySelectorAll('.admin-edit-card').forEach(card => {
            const matchesFilter = activeFilter === 'all' || card.dataset.kind === activeFilter || activeFilter === 'body' && card.dataset.kind === 'body';
            const matchesSearch = !search || card.dataset.search.includes(search);
            card.hidden = !matchesFilter || !matchesSearch;
            if (!card.hidden) visible += 1;
        });
        photoGrid.querySelectorAll('.admin-photo-card').forEach(card => {
            card.hidden = Boolean(search) && !card.dataset.search.includes(search);
            if (!card.hidden) visiblePhotos += 1;
        });
        panel.querySelector('.admin-empty').hidden = visible > 0;
        panel.querySelector('.admin-photo-empty').hidden = visiblePhotos > 0 || activeFilter !== 'photos';
        panel.querySelector('.admin-editor').hidden = activeFilter === 'appearance' || activeFilter === 'photos';
        panel.querySelector('.admin-photos').hidden = activeFilter !== 'photos';
        panel.querySelector('.admin-theme').hidden = activeFilter !== 'appearance';
    };
    filterButtons.forEach(button => {
        button.addEventListener('click', () => {
            activeFilter = button.dataset.filter;
            filterButtons.forEach(item => item.classList.toggle('active', item === button));
            applyFilter();
        });
    });
    panel.querySelector('.admin-search').addEventListener('input', applyFilter);
    applyFilter();

    const colorInputs = {
        main: panel.querySelector('#adminMain'),
        sub: panel.querySelector('#adminSub'),
        text: panel.querySelector('#adminText')
    };
    Object.entries(colorInputs).forEach(([name, input]) => {
        input.value = data.theme[name];
        input.addEventListener('input', () => {
            data.theme[name] = input.value;
            applyTheme();
            markDirty();
        });
    });

    const save = () => {
        try {
            localStorage.setItem(storageKey, JSON.stringify(data));
            dirty = false;
            status.textContent = 'Saved in this browser';
            return true;
        } catch (error) {
            console.error('Unable to save portfolio admin data.', error);
            status.textContent = 'Could not save. Check browser storage availability.';
            return false;
        }
    };
    panel.querySelector('#adminSave').addEventListener('click', save);

    panel.querySelector('#adminExport').addEventListener('click', () => {
        const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = 'portfolio-admin-backup.json';
        link.click();
        URL.revokeObjectURL(link.href);
    });

    panel.querySelector('#adminImport').addEventListener('change', event => {
        const file = event.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.addEventListener('load', () => {
            try {
                const imported = JSON.parse(reader.result);
                if (!imported || typeof imported !== 'object' || Array.isArray(imported)) {
                    throw new Error('Backup must contain a JSON object.');
                }
                const importedTheme = Object.assign({}, defaultTheme, imported.theme || {});
                Object.keys(importedTheme).forEach(name => {
                    if (!/^#[0-9a-f]{6}$/i.test(importedTheme[name])) importedTheme[name] = defaultTheme[name];
                });
                const importedText = Object.assign({}, imported.text || {});
                Object.keys(importedText).forEach(key => {
                    if (typeof importedText[key] !== 'string') delete importedText[key];
                });
                const importedImages = Object.assign({}, imported.images || {});
                Object.keys(importedImages).forEach(key => {
                    const photo = importedImages[key];
                    if (!photo || typeof photo.src !== 'string' || !/^data:image\/(?:webp|png|jpeg|gif);base64,/i.test(photo.src)) {
                        delete importedImages[key];
                        return;
                    }
                    photo.alt = typeof photo.alt === 'string' ? photo.alt : '';
                });
                localStorage.setItem(storageKey, JSON.stringify({
                    theme: importedTheme,
                    text: importedText,
                    images: importedImages,
                    styles: Object.assign({}, imported.styles || {})
                }));
                dirty = false;
                window.location.reload();
            } catch (error) {
                console.error('Unable to import portfolio admin backup.', error);
                status.textContent = `Import failed: ${error.message}`;
            }
        });
        reader.addEventListener('error', () => {
            status.textContent = 'Import failed: the selected file could not be read.';
        });
        reader.readAsText(file);
    });

    panel.querySelector('#adminReset').addEventListener('click', () => {
        if (!window.confirm('Reset saved edits and colors for the entire portfolio in this browser?')) return;
        localStorage.removeItem(storageKey);
        dirty = false;
        window.location.reload();
    });

    window.addEventListener('beforeunload', event => {
        if (!dirty) return;
        event.preventDefault();
        event.returnValue = '';
    });
})();