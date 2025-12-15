# 🚀 Quick Start Guide - Uber Scraper Extension

## What This Extension Does

This Chrome extension **scrapes real-time ride data** from Uber's website and displays it in a beautiful popup. 

**Key Points:**
- ✅ Only shows **REAL** data scraped from Uber
- ✅ Works **tab-independently** (doesn't matter which tab is active)
- ✅ NO mock, fallback, or fake data
- ✅ If you see empty state = no data has been scraped yet

---

## 📦 Installation (2 minutes)

### Step 1: Load the Extension

1. Open Chrome
2. Go to `chrome://extensions/`
3. Toggle **Developer mode** ON (top-right corner)
4. Click **Load unpacked**
5. Select the `uber-scraper-extension` folder
6. ✅ Extension installed!

### Step 2: Start Bridge Server (Optional - for API access)

```bash
cd uber-scraper-bridge
python bridge_server.py
```

> **Note:** The bridge server is only needed if you want to access the scraper via HTTP API. The extension popup works without it!

---

## 🎯 How to Use

### Method 1: Using the Popup (Easiest)

1. **Open Uber**
   - Go to https://m.uber.com/go/product-selection
   - OR click "Open Uber" button in the extension popup

2. **Set Your Trip**
   - Enter pickup location
   - Enter dropoff location
   - Wait for ride options to appear

3. **Scrape Data**
   - Click the extension icon (top-right of Chrome)
   - Click **"Scrape Rides"** button
   - See real-time data appear!

### Method 2: Using the API (with Bridge Server)

```bash
# Scrape with locations
curl -X POST http://localhost:8765/scrape \
  -H "Content-Type: application/json" \
  -d '{
    "pickup": "Times Square, New York",
    "dropoff": "Central Park, New York"
  }'

# Get last scraped data
curl http://localhost:8765/last-data

# Get cheapest ride
curl http://localhost:8765/cheapest

# Get fastest ride
curl http://localhost:8765/fastest
```

---

## 📊 What Data Gets Scraped?

For each ride option, the extension captures:

- **Ride Name** (e.g., "UberX", "Uber Comfort")
- **Price** (current and original if discounted)
- **ETA** (estimated arrival time)
- **Capacity** (number of passengers)
- **Vehicle Image**
- **Special Tags** (Cheapest, Fastest, Discount)

### Example Output:

```json
{
  "success": true,
  "timestamp": "2025-12-15T20:35:12.000Z",
  "pickup": "Times Square",
  "dropoff": "Central Park",
  "totalRides": 5,
  "rides": [
    {
      "name": "UberX",
      "price": "₹250",
      "eta": "3 min",
      "capacity": 4
    }
  ],
  "cheapestRide": { /* cheapest option */ },
  "fastestRide": { /* fastest option */ }
}
```

---

## ❓ FAQ

### Q: Why is the popup showing "Navigate to Uber and click Scrape Rides"?

**A:** This means no data has been scraped yet. The extension does NOT show fake data. You need to:
1. Go to Uber's website
2. Set pickup/dropoff locations
3. Click "Scrape Rides"

### Q: Can I use this without opening Uber manually?

**A:** Yes! The extension can:
- Automatically open an Uber tab in the background
- Navigate to locations you specify
- Scrape the data
- All while you work in other tabs!

Just use the API or click "Scrape Rides" in the popup.

### Q: Does this work on any Uber page?

**A:** It works best on:
- `https://m.uber.com/go/product-selection`
- `https://www.uber.com/` (ride selection pages)

### Q: What if Uber changes their website?

**A:** The extension uses CSS selectors to find ride data. If Uber updates their HTML structure, the selectors in `content.js` may need updating.

### Q: Is the Bridge Server required?

**A:** No! The extension popup works independently. The bridge server is only needed if you want to:
- Access scraper via HTTP API
- Integrate with other applications
- Automate scraping from external scripts

---

## 🎨 Features

### Popup Interface

- **Connection Status**: Shows if bridge server is connected
- **Quick Stats**: Cheapest and fastest rides at a glance
- **Location Display**: Shows current pickup/dropoff
- **Ride List**: All available rides with prices and ETAs
- **Export Options**: Copy data as JSON or CSV
- **Last Scraped Time**: Shows when data was last updated

### Tab Independence

The extension is **tab-independent**, meaning:
- You can scrape Uber data while working in other tabs
- Extension finds/creates Uber tab automatically
- No need to keep Uber tab active or visible
- Data appears in popup regardless of active tab

### Real-Time Updates

The content script uses a `MutationObserver` to detect when:
- New ride options appear
- Prices change
- ETAs update

This data is automatically sent to the popup!

---

## 🔧 Troubleshooting

### Issue: "Extension not connected"
- **Solution**: This just means the bridge server isn't running. The popup still works!

### Issue: "No rides visible"
- **Solution**: 
  - Make sure you're on an Uber page
  - Ensure locations are set
  - Wait for page to fully load
  - Try clicking "Scrape Rides" again

### Issue: "Failed to scrape rides"
- **Solution**:
  - Check Chrome console for errors
  - Verify you're on a valid Uber URL
  - Reload the Uber page
  - Reinstall the extension

### Issue: Data looks old
- **Solution**: Click "Scrape Rides" to get fresh data

---

## 🎯 Use Cases

1. **Price Comparison**: Quickly see cheapest option
2. **Time Optimization**: Find fastest ride
3. **Data Export**: Export ride data for analysis
4. **Automation**: Use API to scrape data programmatically
5. **Monitoring**: Track price changes over time

---

## 🚨 Important Reminders

1. **No Mock Data**: This extension ONLY shows real scraped data
2. **Uber's Terms**: Use responsibly and respect Uber's ToS
3. **Rate Limiting**: Don't spam the scraper
4. **Login Required**: Some Uber features require login
5. **Location Access**: Uber may ask for location permissions

---

## 📞 Support

If you encounter issues:

1. Check the console: `Right-click extension icon → Inspect popup`
2. Check Uber tab console: `F12` on Uber page
3. Verify selectors in `content.js` match Uber's current HTML
4. Check that content script is injected

---

**Happy Scraping! 🚗💨**
