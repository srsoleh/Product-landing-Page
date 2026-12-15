// Udhaar Khata — Landing Page Motion, Scroll Dock, Walking Mascot & Email CTA
// Kept separate from js/app.js so ledger logic and visual animations stay easy to read.

export function initLandingMotion() {
  initScrollSectionDock();
  initScrollWalkingMascot();
  initEmailCtaForm();
  initMotionExperience();
}

function initScrollSectionDock() {
  const pill = document.getElementById('section-dock-pill');
  const menu = document.getElementById('section-dock-menu');
  const numEl = document.getElementById('dock-num');
  const labelEl = document.getElementById('dock-label');
  if (!pill || !numEl || !labelEl) return;

  const sections = [
    { id: 'top', num: '00', label: 'Overview' },
    { id: 'problem-solution', num: '01', label: 'The Problem' },
    { id: 'demo', num: '02', label: 'Live Ledger' },
    { id: 'architecture', num: '03', label: 'How It Works' },
    { id: 'schema', num: '04', label: 'SQL Schema' },
    { id: 'testimonials', num: '05', label: 'Testimonials' },
    { id: 'pricing', num: '06', label: 'Pricing' },
    { id: 'faq', num: '07', label: 'FAQ' },
  ];

  let currentId = 'top';
  let ticking = false;

  const setActive = (sec) => {
    currentId = sec.id;
    numEl.textContent = sec.num;
    labelEl.textContent = sec.label;
    menu?.querySelectorAll('.dock-menu-item').forEach((link) => {
      link.classList.toggle('active', link.dataset.sectionLink === sec.id);
    });
  };

  const updateFromScroll = () => {
    const marker = window.scrollY + window.innerHeight * 0.42;
    let active = sections[0];
    for (const sec of sections) {
      const target = document.getElementById(sec.id);
      if (target && marker >= target.getBoundingClientRect().top + window.scrollY) {
        active = sec;
      }
    }
    if (active.id !== currentId) setActive(active);
  };

  window.addEventListener(
    'scroll',
    () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        updateFromScroll();
        ticking = false;
      });
    },
    { passive: true }
  );

  if (menu) {
    pill.addEventListener('click', (e) => {
      e.stopPropagation();
      const willOpen = menu.hidden;
      menu.hidden = !willOpen;
      pill.setAttribute('aria-expanded', String(willOpen));
    });
    menu.addEventListener('click', (e) => {
      if (!e.target.closest('a[data-section-link]')) return;
      menu.hidden = true;
      pill.setAttribute('aria-expanded', 'false');
    });
    document.addEventListener('click', (e) => {
      if (!menu.hidden && !e.target.closest('#section-dock')) {
        menu.hidden = true;
        pill.setAttribute('aria-expanded', 'false');
      }
    });
  }

  setActive(sections[0]);
  updateFromScroll();
}

function initScrollWalkingMascot() {
  const mascot = document.getElementById('corner-mascot');
  if (!mascot || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;

  let currentX = 0;
  let targetX = 0;
  let lastScrollY = window.scrollY;
  let stopTimer = null;
  let rafId = null;

  const getTargetX = () => {
    const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    const progress = Math.min(1, Math.max(0, window.scrollY / maxScroll));
    const maxTravel = Math.max(0, window.innerWidth - (window.innerWidth <= 640 ? 150 : 260));
    return progress * maxTravel;
  };

  const animatePosition = () => {
    const diff = targetX - currentX;
    if (Math.abs(diff) > 0.4) {
      currentX += diff * 0.14;
      mascot.style.transform = `translate3d(${currentX.toFixed(1)}px, 0, 0)`;
      rafId = requestAnimationFrame(animatePosition);
    } else {
      currentX = targetX;
      mascot.style.transform = `translate3d(${currentX.toFixed(1)}px, 0, 0)`;
      rafId = null;
    }
  };

  window.addEventListener(
    'scroll',
    () => {
      const delta = window.scrollY - lastScrollY;
      targetX = getTargetX();
      if (delta > 6) mascot.classList.remove('facing-left');
      else if (delta < -6) mascot.classList.add('facing-left');

      mascot.classList.add('is-walking');
      clearTimeout(stopTimer);
      stopTimer = setTimeout(() => mascot.classList.remove('is-walking'), 320);

      if (!rafId) rafId = requestAnimationFrame(animatePosition);
      lastScrollY = window.scrollY;
    },
    { passive: true }
  );

  window.addEventListener(
    'resize',
    () => {
      targetX = getTargetX();
      if (!rafId) rafId = requestAnimationFrame(animatePosition);
    },
    { passive: true }
  );

  currentX = targetX = getTargetX();
  mascot.style.transform = `translate3d(${currentX.toFixed(1)}px, 0, 0)`;
}

function initEmailCtaForm() {
  const form = document.getElementById('email-cta-form');
  const input = document.getElementById('cta-email-input');
  const feedback = document.getElementById('cta-feedback');
  if (!form || !input || !feedback) return;

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const email = input.value.trim();
    const isValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
    feedback.hidden = false;
    feedback.classList.toggle('is-error', !isValid);
    if (!isValid) {
      feedback.textContent = 'Please enter a valid email address.';
      input.focus();
      return;
    }
    try {
      const saved = JSON.parse(localStorage.getItem('udhaar_khata_waitlist') || '[]');
      if (!saved.includes(email)) {
        saved.push(email);
        localStorage.setItem('udhaar_khata_waitlist', JSON.stringify(saved));
      }
    } catch {
      // Ignore storage errors
    }
    feedback.textContent = `Saved locally! We'll share the Udhaar Khata setup guide with ${email}.`;
    input.value = '';
  });
}

function initMotionExperience() {
  const prefersReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  // 1. Pre-Loader Curtain Lift
  const preloader = document.getElementById('preloader');
  if (preloader) {
    if (prefersReduced) preloader.classList.add('is-done');
    else setTimeout(() => preloader.classList.add('is-done'), 680);
  }

  // 2. Top Scroll Progress Hairline
  const progressBar = document.getElementById('scroll-progress');
  if (progressBar) {
    let ticking = false;
    const updateProgress = () => {
      const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      progressBar.style.transform = `scaleX(${Math.min(1, Math.max(0, window.scrollY / maxScroll)).toFixed(4)})`;
    };
    window.addEventListener(
      'scroll',
      () => {
        if (ticking) return;
        ticking = true;
        requestAnimationFrame(() => {
          updateProgress();
          ticking = false;
        });
      },
      { passive: true }
    );
    updateProgress();
  }

  if (prefersReduced) return;

  // 3. Staggered Scrollytelling Reveals
  const revealTargets = Array.from(
    document.querySelectorAll(
      '.section-header, .metric-card, .compare-card, .demo-shell, .arch-card, .sync-step, .schema-explorer, .testimonial-card, .pricing-card, .faq-list .risk-item, .cta-banner'
    )
  );
  revealTargets.forEach((node) => {
    node.classList.add('reveal-item');
    const idx = node.parentElement ? Array.from(node.parentElement.children).indexOf(node) : 0;
    if (idx > 0 && idx <= 5) node.style.setProperty('--reveal-delay', `${idx * 75}ms`);
  });

  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12, rootMargin: '0px 0px -40px 0px' }
    );
    revealTargets.forEach((node) => observer.observe(node));
  } else {
    revealTargets.forEach((node) => node.classList.add('is-visible'));
  }

  // 4. Multi-Layer 3D Fintech Stage Tilt
  const heroVisual = document.querySelector('.hero-visual');
  const finxStage = document.getElementById('finx-3d-stage');
  if (heroVisual && finxStage) {
    heroVisual.addEventListener('pointermove', (e) => {
      const rect = heroVisual.getBoundingClientRect();
      const nx = (e.clientX - rect.left) / rect.width - 0.5;
      const ny = (e.clientY - rect.top) / rect.height - 0.5;
      finxStage.style.transform = `rotateX(${(-ny * 14).toFixed(2)}deg) rotateY(${(nx * 18).toFixed(2)}deg)`;
    });
    heroVisual.addEventListener('pointerleave', () => {
      finxStage.style.transform = 'rotateX(0deg) rotateY(0deg)';
    });
  }

  // 5. Magnetic Hero/CTA Buttons + Cursor Spotlight on Cards
  document.querySelectorAll('.hero-ctas .btn, .cta-submit').forEach((btn) => {
    btn.addEventListener('pointermove', (e) => {
      const r = btn.getBoundingClientRect();
      btn.style.transform = `translate3d(${(((e.clientX - r.left) / r.width - 0.5) * 8).toFixed(1)}px, ${(((e.clientY - r.top) / r.height - 0.5) * 6).toFixed(1)}px, 0)`;
    });
    btn.addEventListener('pointerleave', () => {
      btn.style.transform = '';
    });
  });

  document
    .querySelectorAll('.metric-card, .compare-card, .arch-card, .sync-step, .testimonial-card, .pricing-card, .hub-node')
    .forEach((card) => {
      card.classList.add('spotlight-card');
      card.addEventListener('pointermove', (e) => {
        const r = card.getBoundingClientRect();
        card.style.setProperty('--mx', `${(e.clientX - r.left).toFixed(1)}px`);
        card.style.setProperty('--my', `${(e.clientY - r.top).toFixed(1)}px`);
      });
    });
}
