/**
 * Package Recommender — FindBabyNames.online
 * Premium onboarding wizard for Shopify Sense Theme (OS 2.0)
 */
(() => {
  'use strict';

  const DEBUG = false;

/* -------------------------------------------------------------------------- */
/* State                                                                      */
/* -------------------------------------------------------------------------- */

const wizardState = {
  gender: null,
  birthStatus: null,
  packagePreference: null,
  astrology: null,
  recommendedPackage: null,
  currentStep: 1,
};

const TOTAL_STEPS = 4;

const STEP_KEYS = ['gender', 'birthStatus', 'packagePreference', 'astrology'];

const LOADING_MESSAGES = [
  'Finding your perfect package...',
  'Checking preferences...',
  'Matching traditions...',
  'Preparing recommendation...',
];

const LOADING_DURATION_MS = 1800;

const PACKAGE_MAP = {
  'browse-names': 'essential',
  'personalized-recommendation': 'premium',
  'complete-naming-guidance': 'signature',
};

/** Human-readable and slug aliases for question 3 answers. */
const PREFERENCE_ALIASES = {
  'browse names': 'browse-names',
  'browse-names': 'browse-names',
  'personalized recommendation': 'personalized-recommendation',
  'personalized-recommendation': 'personalized-recommendation',
  'complete naming guidance': 'complete-naming-guidance',
  'complete-naming-guidance': 'complete-naming-guidance',
};

/* -------------------------------------------------------------------------- */
/* Utilities                                                                  */
/* -------------------------------------------------------------------------- */

/**
 * Log state updates when debug mode is enabled.
 * @param {string} label
 * @param {unknown} [payload]
 */
function debugLog(label, payload) {
  if (!DEBUG) return;
  if (payload !== undefined) {
    console.log(`[PackageRecommender] ${label}`, payload);
  } else {
    console.log(`[PackageRecommender] ${label}`, { ...wizardState });
  }
}

/**
 * Whether the user prefers reduced motion.
 * @returns {boolean}
 */
function prefersReducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Run callback after a delay, skipping delay when reduced motion is preferred.
 * @param {() => void} callback
 * @param {number} delayMs
 */
function animateAfter(callback, delayMs) {
  if (prefersReducedMotion()) {
    callback();
    return;
  }
  window.setTimeout(callback, delayMs);
}

/**
 * Debounce a function for rapid-fire protection (e.g. double clicks).
 * @param {(...args: unknown[]) => void} fn
 * @param {number} waitMs
 * @returns {(...args: unknown[]) => void}
 */
function debounce(fn, waitMs) {
  let timer = null;
  return (...args) => {
    if (timer) return;
    fn(...args);
    timer = window.setTimeout(() => {
      timer = null;
    }, waitMs);
  };
}

/**
 * Query a single element within the wizard root, with caching.
 * @param {Map<string, Element>} cache
 * @param {Element} root
 * @param {string} selector
 * @returns {Element|null}
 */
function queryCached(cache, root, selector) {
  if (!cache.has(selector)) {
    cache.set(selector, root.querySelector(selector));
  }
  return cache.get(selector) || null;
}

/**
 * Invalidate cached elements (call after major DOM visibility changes).
 * @param {Map<string, Element>} cache
 */
function invalidateCache(cache) {
  cache.clear();
}

/* -------------------------------------------------------------------------- */
/* Recommendation                                                             */
/* -------------------------------------------------------------------------- */

/**
 * Determine the recommended package from wizard answers.
 * Centralized logic — do not hardcode recommendations elsewhere.
 * @returns {'essential'|'premium'|'signature'}
 */
/**
 * Normalize package preference values from data attributes or labels.
 * @param {string|null} value
 * @returns {string|null}
 */
function normalizePreference(value) {
  if (!value) return null;
  const key = value.trim().toLowerCase();
  return PREFERENCE_ALIASES[key] || key.replace(/\s+/g, '-');
}

/**
 * Determine the recommended package from wizard answers.
 * Centralized logic — do not hardcode recommendations elsewhere.
 * @returns {'essential'|'premium'|'signature'}
 */
function recommendPackage() {
  const preference = normalizePreference(wizardState.packagePreference);

  if (!preference) {
    debugLog('recommendPackage: missing preference, defaulting to essential');
    return 'essential';
  }

  const recommended = PACKAGE_MAP[preference] || 'essential';

  debugLog('recommendPackage', { preference, recommended, astrology: wizardState.astrology });
  return recommended;
}

/* -------------------------------------------------------------------------- */
/* PackageRecommender                                                         */
/* -------------------------------------------------------------------------- */

class PackageRecommender {
  /**
   * @param {HTMLElement} root
   */
  constructor(root) {
    this.root = root;
    this.cache = new Map();
    this.isTransitioning = false;
    this.isLoading = false;
    this.loadingTimer = null;
    this.loadingMessageIndex = 0;
    this.loadingMessageTimer = null;

    this.handleClick = this.handleClick.bind(this);
    this.handleKeydown = this.handleKeydown.bind(this);
    this.handleContinue = debounce(this.handleContinue.bind(this), 400);
  }

  /* ---- Initialization ---------------------------------------------------- */

  /**
   * Bootstrap the wizard: bind listeners, render initial state.
   */
  init() {
    if (this.root.dataset.initialized === 'true') return;
    this.root.dataset.initialized = 'true';

    this.root.addEventListener('click', this.handleClick, { passive: true });
    this.root.addEventListener('keydown', this.handleKeydown);

    this.updateProgress();
    this.showStep(1, { instant: true });

    debugLog('init');
  }

  /* ---- Navigation -------------------------------------------------------- */

  /**
   * Advance to the next step or trigger loading after the final question.
   */
  goNext() {
    if (this.isTransitioning || this.isLoading) return;

    const key = STEP_KEYS[wizardState.currentStep - 1];
    if (!wizardState[key]) {
      debugLog('goNext: blocked — no answer for current step');
      return;
    }

    if (wizardState.currentStep >= TOTAL_STEPS) {
      this.showLoading();
      return;
    }

    const nextStep = wizardState.currentStep + 1;
    this.transitionToStep(nextStep);
  }

  /**
   * Return to the previous question.
   */
  goBack() {
    if (this.isTransitioning || this.isLoading) return;
    if (wizardState.currentStep <= 1) return;

    const prevStep = wizardState.currentStep - 1;
    this.transitionToStep(prevStep);
  }

  /**
   * Animate transition between steps.
   * @param {number} step
   */
  transitionToStep(step) {
    const currentPanel = this.getStepPanel(wizardState.currentStep);
    const nextPanel = this.getStepPanel(step);

    if (!nextPanel) {
      console.error('[PackageRecommender] Step panel not found:', step);
      return;
    }

    this.isTransitioning = true;

    const finish = () => {
      wizardState.currentStep = step;
      this.updateProgress();
      this.showStep(step);
      this.isTransitioning = false;
      debugLog('transitionToStep complete');
    };

    if (!currentPanel || prefersReducedMotion()) {
      finish();
      return;
    }

    currentPanel.classList.add('pr-wizard__step--exit');
    currentPanel.classList.remove('pr-wizard__step--active');

    animateAfter(() => {
      currentPanel.classList.remove('pr-wizard__step--exit');
      currentPanel.setAttribute('hidden', '');
      finish();
    }, 280);
  }

  /**
   * Display a specific step panel.
   * @param {number} step
   * @param {{ instant?: boolean }} [options]
   */
  showStep(step, options = {}) {
    const panels = this.root.querySelectorAll('[data-wizard-step]');

    panels.forEach((panel) => {
      const panelStep = Number(panel.dataset.wizardStep);
      const isTarget = panelStep === step;

      panel.classList.toggle('pr-wizard__step--active', isTarget);

      if (isTarget) {
        panel.removeAttribute('hidden');
        if (!options.instant && !prefersReducedMotion()) {
          panel.classList.add('pr-wizard__step--enter');
          requestAnimationFrame(() => {
            requestAnimationFrame(() => {
              panel.classList.remove('pr-wizard__step--enter');
            });
          });
        }
        this.focusFirstOption(panel);
      } else {
        panel.setAttribute('hidden', '');
        panel.classList.remove('pr-wizard__step--enter', 'pr-wizard__step--exit');
      }
    });

    this.toggleSection('questionnaire', step <= TOTAL_STEPS && !this.isLoading);
    this.updatePrevButton();
    debugLog('showStep', { step });
  }

  /* ---- Answers ----------------------------------------------------------- */

  /**
   * Persist an answer and auto-advance.
   * @param {number} step
   * @param {string} value
   * @param {HTMLElement} optionEl
   */
  saveAnswer(step, value, optionEl) {
    if (this.isTransitioning || this.isLoading) return;

    const key = STEP_KEYS[step - 1];
    if (!key) return;

    if (wizardState[key] === value) {
      this.goNext();
      return;
    }

    wizardState[key] = value;
    debugLog('saveAnswer', { step, key, value });

    const panel = this.getStepPanel(step);
    if (panel) {
      panel.querySelectorAll('[data-option]').forEach((opt) => {
        opt.classList.remove('pr-wizard__option--selected');
        opt.setAttribute('aria-pressed', 'false');
      });
    }

    optionEl.classList.add('pr-wizard__option--selected');
    optionEl.setAttribute('aria-pressed', 'true');

    animateAfter(() => this.goNext(), prefersReducedMotion() ? 0 : 320);
  }

  /* ---- Progress ---------------------------------------------------------- */

  /**
   * Update progress bar width and step label.
   */
  updateProgress() {
    const progressBar = queryCached(this.cache, this.root, '[data-progress-bar]');
    const progressLabel = queryCached(this.cache, this.root, '[data-progress-step]');
    const progressWrap = queryCached(this.cache, this.root, '[data-progress]');

    const step = wizardState.currentStep;
    const percent = Math.round((step / TOTAL_STEPS) * 100);

    if (progressWrap) {
      progressWrap.classList.remove(
        'pr-wizard__progress--step-1',
        'pr-wizard__progress--step-2',
        'pr-wizard__progress--step-3',
        'pr-wizard__progress--step-4',
        'pr-wizard__progress--complete'
      );
      progressWrap.classList.add(`pr-wizard__progress--step-${step}`);
    }

    if (progressBar) {
      progressBar.classList.remove(
        'pr-wizard__progress-bar--25',
        'pr-wizard__progress-bar--50',
        'pr-wizard__progress-bar--75',
        'pr-wizard__progress-bar--100'
      );

      const widthClass = `pr-wizard__progress-bar--${percent}`;
      progressBar.classList.add(widthClass);
      progressBar.setAttribute('aria-valuenow', String(percent));
    }

    if (progressLabel) {
      progressLabel.textContent = `Step ${step} of ${TOTAL_STEPS}`;
    }

    debugLog('updateProgress', { step, percent });
  }

  /* ---- Loading ----------------------------------------------------------- */

  /**
   * Hide questionnaire, show animated loading screen, then reveal recommendation.
   */
  showLoading() {
    if (this.isLoading) return;
    this.isLoading = true;

    wizardState.recommendedPackage = recommendPackage();
    debugLog('showLoading', { recommended: wizardState.recommendedPackage });

    this.toggleSection('questionnaire', false);
    this.toggleSection('loading', true);
    this.toggleSection('recommendation', false);

    const loadingEl = queryCached(this.cache, this.root, '[data-loading-screen]');
    if (loadingEl) {
      loadingEl.classList.add('pr-wizard__loading--active');
    }

    this.cycleLoadingMessages();

    this.loadingTimer = window.setTimeout(() => {
      this.clearLoadingTimers();
      this.isLoading = false;
      this.renderRecommendation();
    }, prefersReducedMotion() ? 0 : LOADING_DURATION_MS);
  }

  /**
   * Cycle through loading status messages.
   */
  cycleLoadingMessages() {
    const messageEl = queryCached(this.cache, this.root, '[data-loading-message]');
    if (!messageEl) return;

    const showMessage = (index) => {
      messageEl.classList.remove('pr-wizard__loading-text--visible');
      messageEl.textContent = LOADING_MESSAGES[index];

      if (!prefersReducedMotion()) {
        requestAnimationFrame(() => {
          messageEl.classList.add('pr-wizard__loading-text--visible');
        });
      } else {
        messageEl.classList.add('pr-wizard__loading-text--visible');
      }
    };

    this.loadingMessageIndex = 0;
    showMessage(0);

    if (prefersReducedMotion()) return;

    const interval = LOADING_DURATION_MS / LOADING_MESSAGES.length;
    let i = 1;

    this.loadingMessageTimer = window.setInterval(() => {
      if (i >= LOADING_MESSAGES.length) {
        this.clearLoadingMessageTimer();
        return;
      }
      showMessage(i);
      i += 1;
    }, interval);
  }

  clearLoadingMessageTimer() {
    if (this.loadingMessageTimer) {
      window.clearInterval(this.loadingMessageTimer);
      this.loadingMessageTimer = null;
    }
  }

  clearLoadingTimers() {
    if (this.loadingTimer) {
      window.clearTimeout(this.loadingTimer);
      this.loadingTimer = null;
    }
    this.clearLoadingMessageTimer();
  }

  /* ---- Recommendation ---------------------------------------------------- */

  /**
   * Display the recommended package card.
   */
  renderRecommendation() {
    const pkg = wizardState.recommendedPackage || recommendPackage();
    wizardState.recommendedPackage = pkg;

    const loadingEl = queryCached(this.cache, this.root, '[data-loading-screen]');
    if (loadingEl) {
      loadingEl.classList.remove('pr-wizard__loading--active');
    }

    this.toggleSection('loading', false);
    this.toggleSection('recommendation', true);

    invalidateCache(this.cache);

    const cards = this.root.querySelectorAll('[data-package]');
    cards.forEach((card) => {
      const isMatch = card.dataset.package === pkg;
      card.classList.toggle('pr-wizard__card--recommended', isMatch);
      card.classList.toggle('pr-wizard__card--hidden', !isMatch);
      card.toggleAttribute('hidden', !isMatch);
    });

    const continueBtn = queryCached(this.cache, this.root, '[data-continue-btn]');
    if (continueBtn) {
      continueBtn.removeAttribute('disabled');
      continueBtn.classList.remove('pr-wizard__continue--disabled');
    }

    debugLog('renderRecommendation', { pkg });
  }

  /* ---- Shopify Integration ----------------------------------------------- */

  /**
   * Select the matching Shopify variant and trigger theme price update.
   * @param {'essential'|'premium'|'signature'} packageName
   */
  selectShopifyVariant(packageName) {
    const productSection =
      document.querySelector('product-info') ||
      document.querySelector('[data-section-type="product"]') ||
      document.querySelector('.product') ||
      document;

    const variantSelect =
      productSection.querySelector('select[name="id"]') ||
      productSection.querySelector('variant-selects select') ||
      productSection.querySelector('[data-variant-select]');

    const variantRadios = productSection.querySelectorAll(
      'input[type="radio"][name="id"], variant-radios input[type="radio"]'
    );

    if (variantSelect) {
      const matched = this.matchVariantOption(variantSelect, packageName);
      if (matched) {
        variantSelect.value = matched.value;
        variantSelect.dispatchEvent(new Event('change', { bubbles: true }));
        debugLog('selectShopifyVariant: select updated', { value: matched.value });
        return true;
      }
    }

    if (variantRadios.length) {
      const matchedRadio = this.matchVariantRadio(variantRadios, packageName);
      if (matchedRadio) {
        matchedRadio.checked = true;
        matchedRadio.dispatchEvent(new Event('change', { bubbles: true }));
        debugLog('selectShopifyVariant: radio updated', { value: matchedRadio.value });
        return true;
      }
    }

    console.error(
      '[PackageRecommender] Could not find matching Shopify variant for:',
      packageName
    );
    return false;
  }

  /**
   * Find a <option> matching the package name.
   * @param {HTMLSelectElement} select
   * @param {string} packageName
   * @returns {HTMLOptionElement|null}
   */
  matchVariantOption(select, packageName) {
    const normalized = packageName.toLowerCase();
    const options = Array.from(select.options);

    return (
      options.find((opt) => opt.dataset.package === normalized) ||
      options.find((opt) => opt.textContent.toLowerCase().includes(normalized)) ||
      options.find((opt) => opt.value.toLowerCase().includes(normalized)) ||
      null
    );
  }

  /**
   * Find a radio input matching the package name.
   * @param {NodeListOf<HTMLInputElement>} radios
   * @param {string} packageName
   * @returns {HTMLInputElement|null}
   */
  matchVariantRadio(radios, packageName) {
    const normalized = packageName.toLowerCase();

    return (
      Array.from(radios).find((radio) => {
        const label =
          radio.closest('label')?.textContent ||
          document.querySelector(`label[for="${radio.id}"]`)?.textContent ||
          '';
        return (
          radio.dataset.package === normalized ||
          label.toLowerCase().includes(normalized) ||
          radio.value.toLowerCase().includes(normalized)
        );
      }) || null
    );
  }

  /**
   * Smoothly scroll to the Add to Cart area.
   */
  scrollToCheckout() {
    const target =
      document.querySelector('[data-add-to-cart]') ||
      document.querySelector('.product-form__submit') ||
      document.querySelector('button[name="add"]') ||
      document.querySelector('.product-form') ||
      document.querySelector('product-form');

    if (!target) {
      console.error('[PackageRecommender] Add to Cart element not found');
      return;
    }

    target.scrollIntoView({
      behavior: prefersReducedMotion() ? 'auto' : 'smooth',
      block: 'center',
    });

    debugLog('scrollToCheckout');
  }

  /* ---- Event Handlers ---------------------------------------------------- */

  /**
   * Delegated click handler.
   * @param {MouseEvent} event
   */
  handleClick(event) {
    const target = /** @type {HTMLElement} */ (event.target);
    const option = target.closest('[data-option]');
    const prevBtn = target.closest('[data-prev-btn]');
    const continueBtn = target.closest('[data-continue-btn]');

    if (option) {
      event.preventDefault();
      const step = Number(option.closest('[data-wizard-step]')?.dataset.wizardStep);
      const value = option.dataset.value || option.dataset.option;
      if (step && value) {
        this.saveAnswer(step, value, option);
      }
      return;
    }

    if (prevBtn) {
      event.preventDefault();
      this.goBack();
      return;
    }

    if (continueBtn) {
      event.preventDefault();
      this.handleContinue();
    }
  }

  /**
   * Handle Continue on recommendation card.
   */
  handleContinue() {
    const pkg = wizardState.recommendedPackage;
    if (!pkg) {
      debugLog('handleContinue: blocked — no recommendation');
      return;
    }

    const selected = this.selectShopifyVariant(pkg);
    if (selected) {
      animateAfter(() => this.scrollToCheckout(), prefersReducedMotion() ? 0 : 150);
    } else {
      this.scrollToCheckout();
    }
  }

  /**
   * Keyboard navigation for options.
   * @param {KeyboardEvent} event
   */
  handleKeydown(event) {
    const option = /** @type {HTMLElement} */ (event.target).closest('[data-option]');
    if (!option) return;

    const panel = option.closest('[data-wizard-step]');
    if (!panel) return;

    const options = Array.from(panel.querySelectorAll('[data-option]'));
    const currentIndex = options.indexOf(option);

    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      const step = Number(panel.dataset.wizardStep);
      const value = option.dataset.value || option.dataset.option;
      if (step && value) {
        this.saveAnswer(step, value, option);
      }
      return;
    }

    if (event.key === 'ArrowDown' || event.key === 'ArrowRight') {
      event.preventDefault();
      const next = options[currentIndex + 1] || options[0];
      next.focus();
      return;
    }

    if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') {
      event.preventDefault();
      const prev = options[currentIndex - 1] || options[options.length - 1];
      prev.focus();
    }
  }

  /* ---- Helpers ----------------------------------------------------------- */

  /**
   * @param {number} step
   * @returns {HTMLElement|null}
   */
  getStepPanel(step) {
    return this.root.querySelector(`[data-wizard-step="${step}"]`);
  }

  /**
   * Show or hide major wizard sections.
   * @param {'questionnaire'|'loading'|'recommendation'} section
   * @param {boolean} visible
   */
  toggleSection(section, visible) {
    const map = {
      questionnaire: '[data-wizard-questionnaire]',
      loading: '[data-loading-screen]',
      recommendation: '[data-recommendation]',
    };

    const el = queryCached(this.cache, this.root, map[section]);
    if (!el) return;

    el.classList.toggle('pr-wizard__section--visible', visible);
    el.classList.toggle('pr-wizard__section--hidden', !visible);

    if (visible) {
      el.removeAttribute('hidden');
    } else {
      el.setAttribute('hidden', '');
    }
  }

  /**
   * Toggle previous button visibility.
   */
  updatePrevButton() {
    const prevBtn = queryCached(this.cache, this.root, '[data-prev-btn]');
    if (!prevBtn) return;

    const show = wizardState.currentStep > 1;
    prevBtn.classList.toggle('pr-wizard__prev--visible', show);
    prevBtn.classList.toggle('pr-wizard__prev--hidden', !show);
    prevBtn.toggleAttribute('hidden', !show);
  }

  /**
   * Focus the first option in a step for keyboard users.
   * @param {Element} panel
   */
  focusFirstOption(panel) {
    const first = panel.querySelector('[data-option]');
    if (first && document.activeElement !== first) {
      first.focus();
    }
  }
}

/* -------------------------------------------------------------------------- */
/* Bootstrap                                                                  */
/* -------------------------------------------------------------------------- */

/**
 * Initialize all package recommender instances on the page.
 */
function init() {
  const roots = document.querySelectorAll('[data-package-recommender]');

  if (!roots.length) {
    debugLog('init: no wizard roots found');
    return;
  }

  roots.forEach((root) => {
    new PackageRecommender(/** @type {HTMLElement} */ (root)).init();
  });
}

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
