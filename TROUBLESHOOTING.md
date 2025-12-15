# 🔧 Troubleshooting Guide - Uber Scraper Extension

## Common Errors and Solutions

### ❌ Error: "Cannot read properties of undefined (reading 'sendMessage')"

**Location:** `content.js:259`

**Cause:** This error occurs when the Chrome extension context becomes invalidated. This typically happens when:
- The extension is reloaded while the Uber page is still open
- The extension is updated
- The service worker is restarted
- The content script tries to communicate after the extension is disabled

**Solution:**

1. **Reload the Uber Page**
   - Simply refresh the Uber page (F5 or Ctrl+R)
   - This will re-inject the content script with a fresh context

2. **Reload the Extension**
   - Go to `chrome://extensions/`
   - Find "Uber Ride Scraper"
   - Click the reload icon (🔄)
   - Then refresh the Uber page

3. **Clear and Restart**
   ```
   1. Close all Uber tabs
   2. Reload the extension
   3. Open a new Uber tab
   4. Try scraping again
   ```

**Prevention:** The latest version of `content.js` includes automatic error handling to prevent this crash. Make sure you're using the updated version.

---

## Other Common Issues

### 🔴 "Extension not connected" (Red Dot)

**What it means:** The bridge server is not running

**Impact:** 
- ✅ Popup still works fine
- ❌ API endpoints won't work

**Solution:**
```bash
cd uber-scraper-bridge
python bridge_server.py
```

**Note:** You only need the bridge server if you're using the HTTP API. The popup works independently!

---

### 📭 "No rides visible" in Console

**Cause:** The scraper can't find ride elements on the page

**Solutions:**

1. **Check if you're on the right page:**
   - URL should be: `https://m.uber.com/go/product-selection`
   - Or: `https://www.uber.com/` (with ride selection visible)

2. **Ensure locations are set:**
   - Pickup location must be entered
   - Dropoff location must be entered
   - Wait for ride options to load

3. **Check if Uber changed their HTML:**
   - Open Chrome DevTools (F12)
   - Look for elements with `data-testid="product_selector.list_item"`
   - If not found, Uber may have updated their structure

4. **Update selectors:**
   - Inspect the ride elements
   - Update `SELECTORS` in `content.js` if needed

---

### 🚫 "Failed to scrape rides"

**Possible Causes:**

1. **Content script not injected**
   - Check console for "[Uber Scraper] Content script loaded"
   - If missing, reload the page

2. **Wrong URL**
   - Must be on uber.com domain
   - Must be on a page with ride selection

3. **Page not fully loaded**
   - Wait a few seconds after page load
   - Try clicking "Scrape Rides" again

**Debug Steps:**
```javascript
// Open console on Uber page and run:
window.__uberScraper.scrape()

// This will show you what data is being scraped
```

---

### ⏱️ Popup shows old data

**Cause:** Displaying cached data from previous scrape

**Solution:**
- Click "Scrape Rides" button to get fresh data
- The timestamp at the bottom shows when data was last scraped

---

### 🔄 Extension keeps reloading/crashing

**Possible Causes:**

1. **Manifest V3 service worker timeout**
   - This is normal Chrome behavior
   - Service worker goes to sleep after 30 seconds of inactivity
   - It wakes up automatically when needed

2. **Memory issues**
   - Close unnecessary tabs
   - Restart Chrome

3. **Extension conflict**
   - Disable other extensions temporarily
   - Test if the issue persists

---

## Debugging Tips

### 1. Check Content Script Console

1. Go to Uber page
2. Press F12 (DevTools)
3. Look for messages starting with `[Uber Scraper]`
4. Check for errors

### 2. Check Background Service Worker

1. Go to `chrome://extensions/`
2. Find "Uber Ride Scraper"
3. Click "service worker" link
4. Check console for errors

### 3. Check Popup Console

1. Right-click extension icon
2. Select "Inspect popup"
3. Check console for errors

### 4. Manual Scrape Test

Open console on Uber page and run:
```javascript
// Test if content script is loaded
console.log(window.__uberScraper);

// Manually trigger scrape
window.__uberScraper.scrape();

// Test search functionality
window.__uberScraper.search('Times Square', 'Central Park');
```

---

## Verifying Installation

### ✅ Checklist

- [ ] Extension appears in `chrome://extensions/`
- [ ] Extension is enabled (toggle is ON)
- [ ] Extension icon appears in Chrome toolbar
- [ ] Content script loads on Uber pages (check console)
- [ ] Popup opens when clicking extension icon
- [ ] Bridge server running (if using API)

### Test Scraping

1. Go to: https://m.uber.com/go/product-selection
2. Enter pickup: "Times Square, New York"
3. Enter dropoff: "Central Park, New York"
4. Wait for rides to load
5. Click extension icon
6. Click "Scrape Rides"
7. ✅ Should see ride data appear

---

## Known Limitations

### 1. Uber Login Required
Some features require being logged into Uber:
- Viewing actual prices
- Seeing all ride options
- Booking rides

**Solution:** Log into Uber before scraping

### 2. Location Permissions
Uber may request location access:
- This is normal Uber behavior
- Grant permission if needed
- Or manually enter addresses

### 3. Rate Limiting
Don't spam the scraper:
- Wait 2-3 seconds between scrapes
- Uber may temporarily block rapid requests
- Use reasonable scraping intervals

### 4. Dynamic Content
Uber uses React/dynamic rendering:
- Wait for page to fully load
- Prices may take a few seconds to appear
- The scraper waits automatically

---

## Updating Selectors

If Uber changes their website structure, you may need to update selectors in `content.js`:

```javascript
const SELECTORS = {
    rideItem: '[data-testid="product_selector.list_item"]',  // Main ride container
    pickupInput: 'input[placeholder="Pickup location"]',      // Pickup input field
    dropoffInput: 'input[placeholder="Dropoff location"]',    // Dropoff input field
    resultItem: '[data-testid="pudo-result"]',                // Autocomplete results
    priceText: '.css-jeMYle',                                 // Current price
    originalPriceText: '.css-yAaxR',                          // Original price (if discounted)
    capacity: 'span[class*="egaLzu"]',                        // Passenger capacity
    eta: '[data-testid="product_selector.list_item.eta_string"]', // ETA
    vehicleName: 'p[class*="jsRibq"]'                         // Vehicle name
};
```

**How to find new selectors:**
1. Right-click element on Uber page
2. Select "Inspect"
3. Find unique identifier (data-testid, class, etc.)
4. Update selector in `content.js`
5. Reload extension

---

## Getting Help

### Before Asking for Help

1. Check this troubleshooting guide
2. Check browser console for errors
3. Verify you're on the correct Uber URL
4. Try reloading the extension and page
5. Test with a fresh Chrome profile

### Include in Bug Reports

- Chrome version
- Extension version
- Uber page URL
- Console errors (from all 3 consoles)
- Steps to reproduce
- Screenshots if applicable

---

## Performance Tips

### For Best Results

1. **Use mobile Uber site:** `m.uber.com` (faster, simpler HTML)
2. **Wait for full load:** Don't scrape immediately after navigation
3. **One tab at a time:** Don't open multiple Uber tabs
4. **Clear cache:** If seeing stale data, clear browser cache
5. **Stable internet:** Ensure good connection for accurate data

---

## Advanced: Manual Injection

If content script won't load automatically:

1. Go to Uber page
2. Open DevTools (F12)
3. Go to Sources tab
4. Find `content.js` in extension files
5. Copy entire content
6. Paste in Console tab
7. Press Enter

This manually injects the script for testing.

---

**Last Updated:** 2025-12-15

**Version:** 1.0.0
