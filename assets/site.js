window.addEventListener('storage', event => {
    if (event.key === 'portfolio:published' && window.top === window) window.location.reload();
});

(() => {
    const scene = document.createElement('div');
    scene.className = 'site-background';
    scene.setAttribute('aria-hidden', 'true');

    const canvas = document.createElement('canvas');
    const binaryLayer = document.createElement('div');
    binaryLayer.className = 'binary-layer';
    scene.append(canvas, binaryLayer);
    document.body.prepend(scene);

    const root = document.documentElement;
    const ctx = canvas.getContext('2d');
    let w = 0;
    let h = 0;
    let dpr = 1;
    let particles = [];
    const lightning = [];
    let animationFrameId = null;
    const mouse = { x: 0, y: 0, active: false };

    function resize() {
        dpr = Math.min(2, window.devicePixelRatio || 1);
        w = window.innerWidth;
        h = window.innerHeight;
        canvas.width = Math.floor(w * dpr);
        canvas.height = Math.floor(h * dpr);
        canvas.style.width = `${w}px`;
        canvas.style.height = `${h}px`;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

        particles = Array.from({
            length: Math.min(90, Math.max(24, Math.round((w * h) / 26000)))
        }, () => ({
            x: Math.random() * w,
            y: Math.random() * h,
            vx: (Math.random() - 0.5) * 0.35,
            vy: (Math.random() - 0.5) * 0.35,
            r: Math.random() * 1.8 + 0.6
        }));
    }

    function makeBinary() {
        binaryLayer.replaceChildren();
        const count = Math.min(12, Math.max(6, Math.floor(w / 140)));

        for (let i = 0; i < count; i++) {
            const element = document.createElement('div');
            element.className = 'binary';
            element.textContent = Array.from({
                length: 20
            }, () => (Math.random() > 0.5 ? '1' : '0')).join(' ');
            const duration = 10 + Math.random() * 14;
            element.style.left = `${Math.random() * 100}%`;
            element.style.fontSize = `${11 + Math.random() * 8}px`;
            element.style.animationDuration = `${duration}s`;
            element.style.animationDelay = `${-Math.random() * duration}s`;
            binaryLayer.appendChild(element);
        }
    }

    function drawLightning() {
        if (Math.random() < 0.02) {
            lightning.push({
                x1: Math.random() * w,
                y1: Math.random() * h * 0.7,
                x2: Math.random() * w,
                y2: Math.random() * h * 0.8,
                life: 1,
                width: 1.2 + Math.random() * 1.8
            });
        }

        lightning.forEach((line, index) => {
            ctx.save();
            ctx.globalCompositeOperation = 'lighter';
            ctx.strokeStyle = `rgba(59, 130, 246, ${line.life})`;
            ctx.shadowColor = 'rgba(59, 130, 246, 0.9)';
            ctx.shadowBlur = 18;
            ctx.lineWidth = line.width;
            ctx.beginPath();

            const midX = (line.x1 + line.x2) / 2 + (Math.random() - 0.5) * 35;
            const midY = (line.y1 + line.y2) / 2 + (Math.random() - 0.5) * 35;
            ctx.moveTo(line.x1, line.y1);
            ctx.lineTo(midX, midY);
            ctx.lineTo(line.x2, line.y2);
            ctx.stroke();
            ctx.restore();

            line.life -= 0.06;
            if (line.life <= 0) lightning.splice(index, 1);
        });
    }

    function animate() {
        if (document.hidden) {
            animationFrameId = null;
            return;
        }

        ctx.clearRect(0, 0, w, h);
        const gradient = ctx.createRadialGradient(w * 0.5, h * 0.45, 40, w * 0.5, h * 0.45, Math.max(w, h) * 0.7);
        gradient.addColorStop(0, 'rgba(59, 130, 246, 0.08)');
        gradient.addColorStop(0.5, 'rgba(11, 94, 215, 0.03)');
        gradient.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, w, h);

        ctx.save();
        ctx.globalCompositeOperation = 'lighter';

        for (let i = 0; i < particles.length; i++) {
            const particle = particles[i];
            particle.x += particle.vx;
            particle.y += particle.vy;

            if (particle.x < -20) particle.x = w + 20;
            if (particle.x > w + 20) particle.x = -20;
            if (particle.y < -20) particle.y = h + 20;
            if (particle.y > h + 20) particle.y = -20;

            ctx.beginPath();
            ctx.fillStyle = 'rgba(96, 165, 250, 0.9)';
            ctx.shadowColor = 'rgba(59, 130, 246, 0.8)';
            ctx.shadowBlur = 10;
            ctx.arc(particle.x, particle.y, particle.r, 0, Math.PI * 2);
            ctx.fill();

            for (let j = i + 1; j < particles.length; j++) {
                const other = particles[j];
                const dx = particle.x - other.x;
                const dy = particle.y - other.y;
                const distance = Math.hypot(dx, dy);
                const maxDistance = 140;

                if (distance < maxDistance) {
                    const alpha = (1 - distance / maxDistance) * 0.22;
                    ctx.beginPath();
                    ctx.strokeStyle = `rgba(59, 130, 246, ${alpha})`;
                    ctx.lineWidth = 1;
                    ctx.moveTo(particle.x, particle.y);
                    ctx.lineTo(other.x, other.y);
                    ctx.stroke();
                }
            }

            if (mouse.active) {
                const dx = particle.x - mouse.x;
                const dy = particle.y - mouse.y;
                const distance = Math.hypot(dx, dy);
                if (distance < 180) {
                    ctx.beginPath();
                    ctx.strokeStyle = `rgba(214, 40, 57, ${(1 - distance / 180) * 0.35})`;
                    ctx.lineWidth = 1;
                    ctx.moveTo(particle.x, particle.y);
                    ctx.lineTo(mouse.x, mouse.y);
                    ctx.stroke();
                }
            }
        }

        ctx.restore();
        drawLightning();
        animationFrameId = requestAnimationFrame(animate);
    }

    window.addEventListener('pointermove', event => {
        mouse.x = event.clientX;
        mouse.y = event.clientY;
        mouse.active = true;
        root.style.setProperty('--mouse-x', `${event.clientX}px`);
        root.style.setProperty('--mouse-y', `${event.clientY}px`);
    });

    window.addEventListener('pointerleave', () => {
        mouse.active = false;
    });

    let resizeTimer;
    window.addEventListener('resize', () => {
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(() => {
            resize();
            makeBinary();
        }, 120);
    });

    document.addEventListener('visibilitychange', () => {
        if (!document.hidden && animationFrameId === null) animate();
    });

    resize();
    makeBinary();
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) animate();
})();

const portfolioRoot = new URL('../', document.currentScript.src);
const header = document.querySelector('.site-header');
if (header) {
    const aboutHref = window.location.pathname.endsWith('/aboutme.html')
        ? `${portfolioRoot.href}aboutme.html#about`
        : `${portfolioRoot.href}index.html#about`;
    header.innerHTML = `
        <div class="nav-wrap">
            <a class="brand" href="${portfolioRoot.href}index.html">KOMAL ADHIKARI</a>
            <nav class="nav-links" aria-label="Primary navigation">
                <a href="${portfolioRoot.href}index.html">Home</a>
                <a href="${aboutHref}">About</a>
                <a href="${portfolioRoot.href}experience/index.html">Experience</a>
                <a href="${portfolioRoot.href}projects/index.html">Projects &amp; Initiatives</a>
                <a href="${portfolioRoot.href}contact/index.html">Contact</a>
                <div class="more-menu">
                    <button class="more-toggle" type="button" aria-expanded="false" aria-label="Open More menu">⋯</button>
                    <div class="more-panel">
                        <a href="${portfolioRoot.href}research/index.html">Research</a>
                        <a href="${portfolioRoot.href}certifications/index.html">Certifications</a>
                        <a href="${portfolioRoot.href}gallery/index.html">Gallery</a>
                        <a href="${portfolioRoot.href}blog/index.html">Blog</a>
                        <a href="${portfolioRoot.href}resume/index.html">Resume</a>
                    </div>
                </div>
            </nav>
            <button class="menu-toggle" type="button" aria-expanded="false" aria-label="Toggle navigation">☰</button>
        </div>`;
}

const siteNavigation = document.querySelector('.nav-links');
const updateActiveNavigation = () => {
    if (!siteNavigation) return;
    const path = window.location.pathname.replace(/\/+$/, '') || '/';
    siteNavigation.querySelectorAll('a').forEach(link => {
        const url = new URL(link.href, window.location.href);
        const linkPath = url.pathname.replace(/\/+$/, '') || '/';
        const active = url.origin === window.location.origin &&
            (path === linkPath || (linkPath !== '/' && path.startsWith(linkPath)));
        if (active) link.classList.add('active');
        if (active && link.closest('.more-panel')) {
            link.closest('.more-menu')?.querySelector('.more-toggle')?.classList.add('active');
        }
    });
};

const renderHeaderButtons = buttons => {
    if (!siteNavigation) return;
    const moreMenu = siteNavigation.querySelector('.more-menu');
    const morePanel = moreMenu && moreMenu.querySelector('.more-panel');
    siteNavigation.querySelectorAll(':scope > a').forEach(link => link.remove());
    if (morePanel) morePanel.replaceChildren();

    buttons.forEach(button => {
        const link = document.createElement('a');
        link.textContent = button.label;
        link.href = /^(https?:|mailto:|tel:)/i.test(button.href)
            ? button.href
            : new URL(button.href.replace(/^\/+/, ''), portfolioRoot).href;
        if (button.placement === 'more' && morePanel) morePanel.appendChild(link);
        else if (moreMenu) siteNavigation.insertBefore(link, moreMenu);
        else siteNavigation.appendChild(link);
    });
    if (moreMenu) {
        const hasMoreButtons = buttons.some(button => button.placement === 'more');
        moreMenu.hidden = !hasMoreButtons;
        moreMenu.style.display = hasMoreButtons ? '' : 'none';
        moreMenu.classList.remove('open');
        moreMenu.querySelector('.more-toggle')?.setAttribute('aria-expanded', 'false');
        moreMenu.querySelector('.more-toggle')?.classList.remove('active');
    }
    updateActiveNavigation();
};

updateActiveNavigation();

document.querySelectorAll('.menu-toggle').forEach(toggle => {
    toggle.addEventListener('click', () => {
        const nav = toggle.closest('.nav-wrap, .top-nav')?.querySelector('.nav-links');
        if (!nav) return;
        const open = nav.classList.toggle('open');
        toggle.setAttribute('aria-expanded', String(open));
    });
});

document.querySelectorAll('.more-toggle').forEach(toggle => {
    toggle.addEventListener('click', event => {
        event.stopPropagation();
        const menu = toggle.closest('.more-menu');
        const open = menu.classList.toggle('open');
        toggle.setAttribute('aria-expanded', String(open));
    });
});

document.addEventListener('click', event => {
    document.querySelectorAll('.more-menu.open').forEach(menu => {
        if (!menu.contains(event.target)) {
            menu.classList.remove('open');
            menu.querySelector('.more-toggle')?.setAttribute('aria-expanded', 'false');
        }
    });
});

document.querySelectorAll('.nav-links').forEach(nav => {
    nav.addEventListener('click', event => {
        if (!event.target.closest('a')) return;
        nav.classList.remove('open');
        document.querySelectorAll('.more-menu.open').forEach(menu => menu.classList.remove('open'));
    });
});

if (siteNavigation) {
    fetch('/api/header-buttons/public')
        .then(response => {
            if (!response.ok) throw new Error(`Header buttons returned HTTP ${response.status}.`);
            return response.json();
        })
        .then(buttons => {
            if (!Array.isArray(buttons) || buttons.some(button =>
                !button || typeof button.label !== 'string' || typeof button.href !== 'string' ||
                !['main', 'more'].includes(button.placement))) {
                throw new Error('The saved header buttons have an invalid format.');
            }
            renderHeaderButtons(buttons);
        })
        .catch(error => console.warn('Using the default navigation because saved header buttons could not be loaded.', error));
}

const galleryItems = document.querySelectorAll('.gallery-item');
if (galleryItems.length) {
    const lightbox = document.createElement('div');
    lightbox.className = 'lightbox';
    lightbox.innerHTML = '<button class="lightbox-close" type="button" aria-label="Close preview">×</button><div class="lightbox-panel"></div>';
    document.body.appendChild(lightbox);

    const closeLightbox = () => lightbox.classList.remove('open');
    galleryItems.forEach(item => {
        item.addEventListener('click', () => {
            lightbox.querySelector('.lightbox-panel').textContent = item.dataset.caption || item.textContent.trim();
            lightbox.classList.add('open');
        });
    });
    lightbox.querySelector('.lightbox-close').addEventListener('click', closeLightbox);
    lightbox.addEventListener('click', event => {
        if (event.target === lightbox) closeLightbox();
    });
    document.addEventListener('keydown', event => {
        if (event.key === 'Escape') closeLightbox();
    });
}

