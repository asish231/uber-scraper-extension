// Uber Ride Scraper - Content Script
// Automatically interacts with the Uber UI to input locations and scrape ride data.

(function () {
    'use strict';

    console.log('[Uber Scraper] Content script loaded on:', window.location.href);

    // Constants
    const SELECTORS = {
        rideItem: '[data-testid="product_selector.list_item"]',
        pickupInput: 'input[placeholder="Pickup location"]',
        dropoffInput: 'input[placeholder="Dropoff location"]',
        resultItem: '[data-testid="pudo-result"]',
        priceText: '.css-jeMYle',
        originalPriceText: '.css-yAaxR',
        capacity: 'span[class*="egaLzu"]',
        eta: '[data-testid="product_selector.list_item.eta_string"]',
        vehicleName: 'p[class*="jsRibq"]'
    };

    // State
    let isSearching = false;

    // ==========================================
    // CORE SCRAPING
    // ==========================================

    function scrapeRideOptions() {
        const rideItems = document.querySelectorAll(SELECTORS.rideItem);

        // If no rides, we might need to search
        if (rideItems.length === 0) {
            console.log('[Uber Scraper] No rides visible.');
            return null;
        }

        const rides = [];
        const pickup = getInputValue(SELECTORS.pickupInput);
        const dropoff = getInputValue(SELECTORS.dropoffInput);

        rideItems.forEach((item, index) => {
            try {
                const productId = item.getAttribute('data-itemid') || `ride-${index}`;
                const isSelected = item.getAttribute('aria-selected') === 'true';

                // Image & Type
                const img = item.querySelector('img');
                const imageUrl = img ? img.src : '';
                const vehicleType = img ? img.alt : '';

                // Name
                let name = vehicleType;
                const nameEl = item.querySelector(SELECTORS.vehicleName);
                if (nameEl) {
                    // Clone and remove children to get text only
                    const clone = nameEl.cloneNode(true);
                    Array.from(clone.children).forEach(c => c.remove());
                    name = clone.textContent.trim() || vehicleType;
                }

                // Capacity
                const capEl = item.querySelector(SELECTORS.capacity);
                const capacity = capEl ? (parseInt(capEl.textContent) || 0) : 0;

                // Prices
                let price = '';
                let originalPrice = '';

                // Precise price extraction based on HTML structure
                const allPs = item.querySelectorAll('p');
                allPs.forEach(p => {
                    const txt = p.textContent.trim();
                    if (!txt.match(/^[₹$€£]/)) return;

                    if (p.className.includes('jeMYle')) price = txt;      // Current
                    else if (p.className.includes('yAaxR')) originalPrice = txt; // Original
                    else if (!price) price = txt; // Fallback
                });

                // ETA
                const etaEl = item.querySelector(SELECTORS.eta);
                let eta = '';
                if (etaEl) eta = etaEl.textContent.split('•')[0].trim();

                // Numeric conversion
                const priceNum = parsePrice(price);

                rides.push({
                    productId, name, vehicleType, imageUrl, capacity,
                    price, originalPrice, priceNumeric: priceNum,
                    eta, isSelected,
                    scrapedAt: new Date().toISOString()
                });

            } catch (e) {
                console.error('[Uber Scraper] Item parse error:', e);
            }
        });

        const result = {
            success: true,
            timestamp: new Date().toISOString(),
            pickup, dropoff,
            totalRides: rides.length,
            rides,
            cheapestRide: rides.filter(r => r.priceNumeric).sort((a, b) => a.priceNumeric - b.priceNumeric)[0] || null,
            fastestRide: rides.filter(r => r.eta).sort((a, b) => parseInt(a.eta) - parseInt(b.eta))[0] || null
        };

        return result;
    }

    // ==========================================
    // DOM INTERACTION (SEARCH)
    // ==========================================

    async function performSearch(pickupText, dropoffText) {
        if (isSearching) return;
        isSearching = true;
        console.log(`[Uber Scraper] Starting DOM search: ${pickupText} -> ${dropoffText}`);

        try {
            // 1. Set Pickup
            if (pickupText) {
                await fillInput(SELECTORS.pickupInput, pickupText);
                await waitAndClickFirstResult();
            }

            // 2. Set Dropoff
            if (dropoffText) {
                await fillInput(SELECTORS.dropoffInput, dropoffText);
                await waitAndClickFirstResult();
            }

            // 3. Wait for rides to load
            await waitForRides();

            return scrapeRideOptions();

        } catch (e) {
            console.error('[Uber Scraper] Search failed:', e);
            return null;
        } finally {
            isSearching = false;
        }
    }

    async function fillInput(selector, text) {
        const input = document.querySelector(selector);
        if (!input) throw new Error(`Input not found: ${selector}`);

        // Clear and focus
        input.value = '';
        input.focus();
        input.click();

        // Simulate typing
        input.value = text;
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));

        // Wait for typing debounce
        await delay(1000);
    }

    async function waitAndClickFirstResult() {
        console.log('[Uber Scraper] Waiting for autocomplete results...');

        // Poll for results
        for (let i = 0; i < 20; i++) {
            const results = document.querySelectorAll(SELECTORS.resultItem);
            if (results.length > 0) {
                console.log(`[Uber Scraper] Found ${results.length} results. Clicking first.`);
                results[0].click();
                await delay(1500); // Wait for selection to apply
                return;
            }
            await delay(500);
        }
        console.warn('[Uber Scraper] No results found to click.');
    }

    function waitForRides() {
        return new Promise((resolve) => {
            let attempts = 0;
            const interval = setInterval(() => {
                const rides = document.querySelectorAll(SELECTORS.rideItem);
                // Wait until we have rides AND prices are visible
                const hasPrices = Array.from(rides).some(r => r.textContent.includes('₹') || r.textContent.includes('$'));

                if (rides.length > 0 && hasPrices) {
                    clearInterval(interval);
                    resolve();
                } else if (attempts++ > 30) { // 15 seconds max
                    clearInterval(interval);
                    resolve(); // Return whatever we have
                }
            }, 500);
        });
    }

    // ==========================================
    // UTILS
    // ==========================================

    function getInputValue(selector) {
        const el = document.querySelector(selector);
        return el ? el.value : '';
    }

    function parsePrice(str) {
        if (!str) return null;
        const match = str.replace(/[^\d.]/g, '');
        return match ? parseFloat(match) : null;
    }

    function delay(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
    }

    // Check if chrome runtime is available (prevents errors when extension is reloaded)
    function isChromeRuntimeAvailable() {
        try {
            return !!(chrome && chrome.runtime && chrome.runtime.id);
        } catch (e) {
            return false;
        }
    }

    // Safe message sender
    function sendMessageToBackground(message) {
        if (!isChromeRuntimeAvailable()) {
            console.warn('[Uber Scraper] Chrome runtime not available. Extension may have been reloaded.');
            return Promise.resolve();
        }

        try {
            return chrome.runtime.sendMessage(message);
        } catch (e) {
            console.error('[Uber Scraper] Failed to send message:', e);
            return Promise.resolve();
        }
    }

    // ==========================================
    // COMMUNICATION
    // ==========================================

    let lastScrapedData = null;
    let debounceTimer = null;
    let observer = null;

    // Debounced scrape function to prevent excessive messages
    function debouncedScrapeAndSend() {
        if (debounceTimer) {
            clearTimeout(debounceTimer);
        }

        debounceTimer = setTimeout(() => {
            const data = scrapeRideOptions();

            // Only send if we have data and it's different from last time
            if (data && data.totalRides > 0) {
                const dataStr = JSON.stringify(data.rides);
                const lastStr = lastScrapedData ? JSON.stringify(lastScrapedData.rides) : '';

                if (dataStr !== lastStr) {
                    lastScrapedData = data;
                    sendMessageToBackground({ action: 'scrapedData', data: data }).catch(() => {
                        // If sending fails, stop observing to prevent spam
                        if (observer) {
                            console.warn('[Uber Scraper] Stopping observer due to send failure');
                            observer.disconnect();
                            observer = null;
                        }
                    });
                }
            }
        }, 1000); // Wait 1 second after last mutation
    }

    // Only set up listeners if chrome runtime is available
    if (isChromeRuntimeAvailable()) {
        chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
            console.log('[Uber Scraper] Msg:', msg.action);

            if (msg.action === 'ping') {
                sendResponse({ status: 'alive' });
                return;
            }

            if (msg.action === 'scrape') {
                // Async handling
                (async () => {
                    // If we have locations but no rides, try searching first
                    const currentData = scrapeRideOptions();

                    if (!currentData && (msg.pickup || msg.dropoff)) {
                        const searchResult = await performSearch(msg.pickup, msg.dropoff);
                        await sendMessageToBackground({ action: 'scrapedData', data: searchResult });
                        return;
                    }

                    // Otherwise return what we see
                    await sendMessageToBackground({ action: 'scrapedData', data: currentData });
                })();

                sendResponse({ received: true }); // Ack immediately
                return true; // Keep channel open
            }
        });

        // Auto-observe logic for ride loading with debouncing
        observer = new MutationObserver(() => {
            // Use debounced function to prevent excessive calls
            debouncedScrapeAndSend();
        });

        observer.observe(document.body, {
            childList: true,
            subtree: true,
            attributes: false, // Don't watch attribute changes
            characterData: false // Don't watch text changes
        });

        console.log('[Uber Scraper] Observer started with debouncing');
    } else {
        console.error('[Uber Scraper] Chrome runtime not available. Please reload the extension.');
    }

    // Cleanup on page unload
    window.addEventListener('beforeunload', () => {
        if (observer) {
            observer.disconnect();
        }
        if (debounceTimer) {
            clearTimeout(debounceTimer);
        }
    });

    // Expose globally
    window.__uberScraper = {
        scrape: scrapeRideOptions,
        search: performSearch,
        stopObserver: () => {
            if (observer) {
                observer.disconnect();
                console.log('[Uber Scraper] Observer stopped manually');
            }
        },
        startObserver: () => {
            if (!observer && isChromeRuntimeAvailable()) {
                observer = new MutationObserver(() => debouncedScrapeAndSend());
                observer.observe(document.body, { childList: true, subtree: true });
                console.log('[Uber Scraper] Observer restarted');
            }
        }
    };

})();
