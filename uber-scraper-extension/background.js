// Bridge WebSocket Connection
let bridgeSocket = null;
let isConnected = false;
let uberTabId = null;
let pendingScrapes = new Map(); // requestId -> { resolve, timeout }

console.log('[Uber Scraper] Background Service Worker Started');

// ============================================
// 1. ROBUST BRIDGE CONNECTION (BEMP Style)
// ============================================

function connectToBridge() {
  if (bridgeSocket && bridgeSocket.readyState === WebSocket.OPEN) return;

  console.log('[Uber Scraper] Connecting to Bridge Server...');

  try {
    bridgeSocket = new WebSocket('ws://localhost:8765/ws');

    bridgeSocket.onopen = () => {
      isConnected = true;
      console.log('[Uber Scraper] Connected to Bridge Server');
      notifyPopup({ type: 'connectionStatus', connected: true });

      // Ping keep-alive
      setInterval(() => {
        if (bridgeSocket.readyState === WebSocket.OPEN) {
          bridgeSocket.send(JSON.stringify({ action: 'ping' }));
        }
      }, 30000);
    };

    bridgeSocket.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        handleBridgeMessage(data);
      } catch (e) {
        console.error('[Uber Scraper] Failed to parse bridge message:', e);
      }
    };

    bridgeSocket.onclose = () => {
      console.log('[Uber Scraper] Disconnected. Retrying in 5s...');
      isConnected = false;
      notifyPopup({ type: 'connectionStatus', connected: false });
      setTimeout(connectToBridge, 5000);
    };

    bridgeSocket.onerror = (error) => {
      console.error('[Uber Scraper] WebSocket Error:', error);
      isConnected = false;
    };
  } catch (e) {
    console.error('[Uber Scraper] Connection failed:', e);
    setTimeout(connectToBridge, 5000);
  }
}

function handleBridgeMessage(data) {
  const { action, requestId } = data;
  console.log('[Uber Scraper] Received Command:', action);

  switch (action) {
    case 'scrapeRides':
    case 'setLocation':
      performScrapeFlow(requestId, data.pickup, data.dropoff);
      break;
    case 'getLastData':
      chrome.storage.local.get(['lastScrapedData'], (result) => {
        sendToBridge({
          action: 'response',
          requestId: requestId,
          type: 'done',
          data: result.lastScrapedData
        });
      });
      break;
  }
}

function sendToBridge(data) {
  if (bridgeSocket && bridgeSocket.readyState === WebSocket.OPEN) {
    bridgeSocket.send(JSON.stringify(data));
  }
}

// ============================================
// 2. SELF-HEALING TAB & SCRIPT INJECTION
// ============================================

async function performScrapeFlow(requestId, pickup, dropoff) {
  sendToBridge({ action: 'response', requestId, type: 'status', text: 'Processing...' });

  try {
    // 1. Find or Create Tab
    const tab = await getOrCreateUberTab();

    // 2. Navigate if locations provided
    if (pickup || dropoff) {
      sendToBridge({ action: 'response', requestId, type: 'status', text: 'Navigating to locations...' });
      const targetUrl = buildUberUrl(pickup, dropoff);
      await chrome.tabs.update(tab.id, { url: targetUrl });

      // Wait for navigation to complete
      await waitForTabLoad(tab.id);
    }

    // 3. Register pending request to wait for results
    registerPendingScrape(requestId);

    // 4. Ensure script is injected and trigger scrape
    sendToBridge({ action: 'response', requestId, type: 'status', text: 'Waiting for ride data...' });

    // Try to communicate, inject if fails (BEMP style)
    await ensureContentScript(tab.id);

  } catch (error) {
    console.error('[Uber Scraper] Flow Error:', error);
    sendToBridge({ action: 'response', requestId, type: 'error', error: error.message });
  }
}

// Ensure content script is ready, inject if missing
async function ensureContentScript(tabId) {
  try {
    // Ping the tab
    await chrome.tabs.sendMessage(tabId, { action: 'ping' });
    console.log('[Uber Scraper] Content script is ready');
  } catch (err) {
    // If failed, inject
    const msg = err.message || '';
    if (msg.includes('Could not establish connection') || msg.includes('Receiving end does not exist')) {
      console.log('[Uber Scraper] Injecting content script...', tabId);

      await chrome.scripting.executeScript({
        target: { tabId: tabId },
        files: ['content.js']
      });

      // Wait a moment for init
      await new Promise(r => setTimeout(r, 1000));
    }
  }
}

async function getOrCreateUberTab() {
  // Check tracked tab
  if (uberTabId) {
    try {
      const tab = await chrome.tabs.get(uberTabId);
      if (tab && (tab.url.includes('uber.com'))) return tab;
    } catch (e) { uberTabId = null; }
  }

  // Find any Uber tab
  const tabs = await chrome.tabs.query({ url: ['https://m.uber.com/*', 'https://www.uber.com/*'] });
  if (tabs.length > 0) {
    uberTabId = tabs[0].id;
    return tabs[0];
  }

  // Create new
  const tab = await chrome.tabs.create({ url: 'https://m.uber.com/go/product-selection', active: false });
  // Wait for it to exist
  await new Promise(r => setTimeout(r, 1000));
  uberTabId = tab.id;
  return tab;
}

function waitForTabLoad(tabId) {
  return new Promise((resolve) => {
    const listener = (tid, changeInfo) => {
      if (tid === tabId && changeInfo.status === 'complete') {
        chrome.tabs.onUpdated.removeListener(listener);
        resolve();
      }
    };
    chrome.tabs.onUpdated.addListener(listener);
    // Timeout fallback
    setTimeout(() => {
      chrome.tabs.onUpdated.removeListener(listener);
      resolve();
    }, 15000);
  });
}

function registerPendingScrape(requestId) {
  // Clear old
  if (pendingScrapes.has(requestId)) {
    clearTimeout(pendingScrapes.get(requestId).timer);
  }

  const timer = setTimeout(() => {
    if (pendingScrapes.has(requestId)) {
      sendToBridge({
        action: 'response',
        requestId,
        type: 'error',
        error: 'Timeout: Price data took too long to load.'
      });
      pendingScrapes.delete(requestId);
    }
  }, 45000); // 45s timeout

  pendingScrapes.set(requestId, { timer });
}

function buildUberUrl(pickup, dropoff) {
  if (!pickup && !dropoff) return 'https://m.uber.com/go/product-selection';

  const params = new URLSearchParams();
  if (pickup) params.set('pickup', JSON.stringify({ addressLine1: pickup, source: 'SEARCH' }));
  if (dropoff) params.set('drop[0]', JSON.stringify({ addressLine1: dropoff, source: 'SEARCH' }));

  return `https://m.uber.com/go/product-selection?${params.toString()}`;
}

function notifyPopup(data) {
  chrome.runtime.sendMessage(data).catch(() => { });
}

// ============================================
// 3. EVENT LISTENERS
// ============================================

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === 'scrapedData') {
    const data = message.data;

    // Save
    chrome.storage.local.set({ lastScrapedData: data, lastScrapeTime: Date.now() });

    // Notify Bridge (Pending Requests)
    if (pendingScrapes.size > 0) {
      // Only fulfill if we have actual rides
      if (data.totalRides > 0 && data.rides.some(r => r.price)) {
        for (const [rid, pending] of pendingScrapes.entries()) {
          clearTimeout(pending.timer);
          sendToBridge({ action: 'response', requestId: rid, type: 'done', data });
          pendingScrapes.delete(rid);
        }
      }
    } else if (isConnected) {
      // Stream updates
      sendToBridge({ action: 'autoScrapedData', data });
    }

    notifyPopup({ type: 'scrapedData', data });
    sendResponse({ received: true });

  } else if (message.action === 'scrapeNow') {
    // Handle popup-initiated scraping
    (async () => {
      try {
        const tab = await getOrCreateUberTab();
        await ensureContentScript(tab.id);

        // Send scrape command to content script
        chrome.tabs.sendMessage(tab.id, { action: 'scrape' }, (response) => {
          if (chrome.runtime.lastError) {
            sendResponse({ success: false, error: chrome.runtime.lastError.message });
          } else {
            // The actual data will come via 'scrapedData' message
            sendResponse({ success: true, message: 'Scraping initiated' });
          }
        });
      } catch (error) {
        sendResponse({ success: false, error: error.message });
      }
    })();
    return true; // Keep channel open for async response

  } else if (message.action === 'searchAndScrape') {
    // V2: Handle search and scrape with user input
    (async () => {
      try {
        const { pickup, dropoff } = message;

        if (!pickup && !dropoff) {
          sendResponse({ success: false, error: 'At least one location is required' });
          return;
        }

        // Get or create Uber tab
        const tab = await getOrCreateUberTab();
        await ensureContentScript(tab.id);

        // Send search command to content script with locations
        chrome.tabs.sendMessage(tab.id, {
          action: 'scrape',
          pickup: pickup,
          dropoff: dropoff
        }, (response) => {
          if (chrome.runtime.lastError) {
            sendResponse({ success: false, error: chrome.runtime.lastError.message });
          } else {
            // The actual data will come via 'scrapedData' message
            sendResponse({ success: true, message: 'Search initiated' });
          }
        });
      } catch (error) {
        sendResponse({ success: false, error: error.message });
      }
    })();
    return true; // Keep channel open for async response

  } else if (message.action === 'getConnectionStatus') {
    sendResponse({ connected: isConnected });
  } else if (message.action === 'getLastData') {
    chrome.storage.local.get(['lastScrapedData', 'lastScrapeTime'], res => sendResponse(res));
  }

  return true; // Keep channel open
});

// Start
connectToBridge();
