// Uber Ride Scraper - Popup Script
document.addEventListener('DOMContentLoaded', () => {
    // DOM Elements
    const connectionStatus = document.getElementById('connectionStatus');
    const statsRow = document.getElementById('statsRow');
    const cheapestRide = document.getElementById('cheapestRide');
    const cheapestPrice = document.getElementById('cheapestPrice');
    const fastestRide = document.getElementById('fastestRide');
    const fastestEta = document.getElementById('fastestEta');
    const locationInfo = document.getElementById('locationInfo');
    const pickupLocation = document.getElementById('pickupLocation');
    const dropoffLocation = document.getElementById('dropoffLocation');
    const scrapeBtn = document.getElementById('scrapeBtn');
    const openUberBtn = document.getElementById('openUberBtn');
    const ridesSection = document.getElementById('ridesSection');
    const ridesList = document.getElementById('ridesList');
    const rideCount = document.getElementById('rideCount');
    const emptyState = document.getElementById('emptyState');
    const loadingState = document.getElementById('loadingState');
    const exportSection = document.getElementById('exportSection');
    const exportJsonBtn = document.getElementById('exportJsonBtn');
    const exportCsvBtn = document.getElementById('exportCsvBtn');
    const lastScrapeTime = document.getElementById('lastScrapeTime');

    let currentData = null;

    // Check connection status
    function checkConnection() {
        chrome.runtime.sendMessage({ action: 'getConnectionStatus' }, (response) => {
            if (chrome.runtime.lastError) {
                updateConnectionUI(false);
                return;
            }
            updateConnectionUI(response?.connected || false);
        });
    }

    function updateConnectionUI(connected) {
        const dot = connectionStatus.querySelector('.status-dot');
        const text = connectionStatus.querySelector('.status-text');

        if (connected) {
            dot.classList.remove('disconnected');
            dot.classList.add('connected');
            text.textContent = 'Connected';
        } else {
            dot.classList.remove('connected');
            dot.classList.add('disconnected');
            text.textContent = 'Disconnected';
        }
    }

    // Load last scraped data
    function loadLastData() {
        chrome.runtime.sendMessage({ action: 'getLastData' }, (response) => {
            if (chrome.runtime.lastError) return;

            if (response?.lastScrapedData) {
                renderData(response.lastScrapedData);
                if (response.lastScrapeTime) {
                    updateLastScrapeTime(response.lastScrapeTime);
                }
            }
        });
    }

    // Scrape rides
    async function scrapeRides() {
        showLoading(true);

        try {
            chrome.runtime.sendMessage({ action: 'scrapeNow' }, (response) => {
                showLoading(false);

                if (chrome.runtime.lastError) {
                    showToast('Error: ' + chrome.runtime.lastError.message, 'error');
                    return;
                }

                if (response?.success && response.data) {
                    renderData(response.data);
                    showToast(`Scraped ${response.data.totalRides} rides!`, 'success');
                    updateLastScrapeTime(Date.now());
                } else {
                    showToast(response?.error || 'Failed to scrape rides', 'error');
                }
            });
        } catch (error) {
            showLoading(false);
            showToast('Error: ' + error.message, 'error');
        }
    }

    // V2: Search and Scrape with user input
    async function searchAndScrape() {
        const pickupInput = document.getElementById('pickupInput');
        const dropoffInput = document.getElementById('dropoffInput');

        const pickup = pickupInput.value.trim();
        const dropoff = dropoffInput.value.trim();

        // Validation
        if (!pickup && !dropoff) {
            showToast('Please enter at least one location', 'error');
            pickupInput.focus();
            return;
        }

        showLoading(true);
        showToast('Searching on Uber...', 'success');

        try {
            // Send search request to background script
            chrome.runtime.sendMessage({
                action: 'searchAndScrape',
                pickup: pickup,
                dropoff: dropoff
            }, (response) => {
                showLoading(false);

                if (chrome.runtime.lastError) {
                    showToast('Error: ' + chrome.runtime.lastError.message, 'error');
                    return;
                }

                if (response?.success) {
                    // Data will come via scrapedData message
                    showToast('Searching... Please wait for results', 'success');
                } else {
                    showToast(response?.error || 'Failed to search', 'error');
                }
            });
        } catch (error) {
            showLoading(false);
            showToast('Error: ' + error.message, 'error');
        }
    }

    // Render scraped data
    function renderData(data) {
        if (!data || !data.rides || data.rides.length === 0) {
            showEmptyState(true);
            return;
        }

        currentData = data;
        showEmptyState(false);

        // Update locations
        if (data.pickup || data.dropoff) {
            locationInfo.style.display = 'block';
            pickupLocation.textContent = data.pickup || 'Unknown';
            dropoffLocation.textContent = data.dropoff || 'Unknown';
        }

        // Update stats
        statsRow.style.display = 'grid';

        if (data.cheapestRide) {
            cheapestRide.textContent = data.cheapestRide.name;
            cheapestPrice.textContent = data.cheapestRide.price;
        }

        if (data.fastestRide) {
            fastestRide.textContent = data.fastestRide.name;
            fastestEta.textContent = data.fastestRide.eta;
        }

        // Render rides list
        ridesSection.style.display = 'block';
        rideCount.textContent = data.totalRides;
        ridesList.innerHTML = '';

        const cheapestId = data.cheapestRide?.productId;
        const fastestId = data.fastestRide?.productId;

        data.rides.forEach(ride => {
            const isCheapest = ride.productId === cheapestId;
            const isFastest = ride.productId === fastestId;

            const rideEl = document.createElement('div');
            rideEl.className = `ride-item ${ride.isSelected ? 'selected' : ''} ${isCheapest ? 'cheapest-tag' : ''} ${isFastest && !isCheapest ? 'fastest-tag' : ''}`;

            let tags = '';
            if (isCheapest) tags += '<span class="tag cheapest">Cheapest</span>';
            if (isFastest && !isCheapest) tags += '<span class="tag fastest">Fastest</span>';
            if (ride.hasDiscount) tags += '<span class="tag discount">Discount</span>';

            rideEl.innerHTML = `
        <img class="ride-image" src="${ride.imageUrl}" alt="${ride.name}" onerror="this.src='data:image/svg+xml,<svg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 24 24%22><rect fill=%22%231a1a25%22 width=%2224%22 height=%2224%22/></svg>'">
        <div class="ride-info">
          <div class="ride-name">
            ${ride.name}
            ${tags}
          </div>
          <div class="ride-meta">👤 ${ride.capacity} · ${ride.description || 'Standard ride'}</div>
        </div>
        <div class="ride-price">
          <div class="current">${ride.price}</div>
          ${ride.originalPrice ? `<div class="original">${ride.originalPrice}</div>` : ''}
          <div class="eta">${ride.eta}</div>
        </div>
      `;

            ridesList.appendChild(rideEl);
        });

        // Show export section
        exportSection.style.display = 'flex';
    }

    // Show/hide states
    function showLoading(show) {
        loadingState.style.display = show ? 'block' : 'none';
        emptyState.style.display = 'none';
        if (show) {
            ridesSection.style.display = 'none';
            statsRow.style.display = 'none';
        }
    }

    function showEmptyState(show) {
        emptyState.style.display = show ? 'block' : 'none';
        if (show) {
            ridesSection.style.display = 'none';
            statsRow.style.display = 'none';
            exportSection.style.display = 'none';
        }
    }

    // Update last scrape time
    function updateLastScrapeTime(timestamp) {
        const date = new Date(timestamp);
        const now = new Date();
        const diff = Math.floor((now - date) / 1000);

        if (diff < 60) {
            lastScrapeTime.textContent = 'Just now';
        } else if (diff < 3600) {
            lastScrapeTime.textContent = `${Math.floor(diff / 60)}m ago`;
        } else {
            lastScrapeTime.textContent = date.toLocaleTimeString();
        }
    }

    // Toast notification
    function showToast(message, type = 'success') {
        const existing = document.querySelector('.toast');
        if (existing) existing.remove();

        const toast = document.createElement('div');
        toast.className = `toast ${type}`;
        toast.textContent = message;
        document.body.appendChild(toast);

        setTimeout(() => toast.remove(), 3000);
    }

    // Export functions
    function exportJSON() {
        if (!currentData) return;

        const json = JSON.stringify(currentData, null, 2);
        navigator.clipboard.writeText(json).then(() => {
            showToast('JSON copied to clipboard!', 'success');
        }).catch(() => {
            showToast('Failed to copy', 'error');
        });
    }

    function exportCSV() {
        if (!currentData || !currentData.rides) return;

        const headers = ['Name', 'Vehicle Type', 'Capacity', 'Price', 'Original Price', 'ETA', 'Arrival Time', 'Description'];
        const rows = currentData.rides.map(r => [
            r.name,
            r.vehicleType,
            r.capacity,
            r.price,
            r.originalPrice || '',
            r.eta,
            r.arrivalTime,
            r.description
        ]);

        const csv = [headers, ...rows]
            .map(row => row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(','))
            .join('\n');

        navigator.clipboard.writeText(csv).then(() => {
            showToast('CSV copied to clipboard!', 'success');
        }).catch(() => {
            showToast('Failed to copy', 'error');
        });
    }

    // Open Uber
    function openUber() {
        chrome.tabs.create({ url: 'https://m.uber.com/go/product-selection' });
    }

    // Event listeners
    const searchBtn = document.getElementById('searchBtn');
    const pickupInput = document.getElementById('pickupInput');
    const dropoffInput = document.getElementById('dropoffInput');

    searchBtn.addEventListener('click', searchAndScrape);
    openUberBtn.addEventListener('click', openUber);
    exportJsonBtn.addEventListener('click', exportJSON);
    exportCsvBtn.addEventListener('click', exportCSV);

    // Enter key support for inputs
    pickupInput.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') {
            dropoffInput.focus();
        }
    });

    dropoffInput.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') {
            searchAndScrape();
        }
    });

    // Listen for messages from background
    chrome.runtime.onMessage.addListener((message) => {
        if (message.type === 'connectionStatus') {
            updateConnectionUI(message.connected);
        } else if (message.type === 'scrapedData') {
            renderData(message.data);
            updateLastScrapeTime(Date.now());
        }
    });

    // Initialize
    checkConnection();
    loadLastData();

    // Periodic connection check
    setInterval(checkConnection, 5000);
});
