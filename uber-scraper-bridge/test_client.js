/**
 * Uber Scraper API Test Client
 * 
 * This script demonstrates how to use the Uber Scraper Bridge API.
 * Run: node test_client.js
 */

const BASE_URL = 'http://localhost:8765';

// Helper function to make API calls
async function callAPI(method, endpoint, body = null) {
    const options = {
        method,
        headers: { 'Content-Type': 'application/json' }
    };

    if (body) {
        options.body = JSON.stringify(body);
    }

    try {
        const response = await fetch(`${BASE_URL}${endpoint}`, options);
        const data = await response.json();
        return data;
    } catch (error) {
        return { success: false, error: error.message };
    }
}

// Check connection status
async function checkStatus() {
    console.log('\n📡 Checking connection status...');
    const result = await callAPI('GET', '/status');
    console.log('Status:', result);
    return result;
}

// Scrape rides
async function scrapeRides() {
    console.log('\n🔍 Scraping Uber rides...');
    const result = await callAPI('POST', '/scrape');

    if (result.success && result.data) {
        console.log(`\n✅ Found ${result.data.totalRides} rides!`);
        console.log(`📍 From: ${result.data.pickup}`);
        console.log(`📍 To: ${result.data.dropoff}`);
        console.log('\n--- Ride Options ---');

        result.data.rides.forEach((ride, i) => {
            console.log(`${i + 1}. ${ride.name}`);
            console.log(`   💰 Price: ${ride.price}${ride.originalPrice ? ` (was ${ride.originalPrice})` : ''}`);
            console.log(`   ⏱️ ETA: ${ride.eta}`);
            console.log(`   👥 Capacity: ${ride.capacity}`);
            console.log('');
        });

        if (result.data.cheapestRide) {
            console.log(`💚 CHEAPEST: ${result.data.cheapestRide.name} at ${result.data.cheapestRide.price}`);
        }
        if (result.data.fastestRide) {
            console.log(`🚀 FASTEST: ${result.data.fastestRide.name} - ${result.data.fastestRide.eta}`);
        }
    } else {
        console.log('❌ Error:', result.error);
    }

    return result;
}

// Get cheapest ride
async function getCheapest() {
    console.log('\n💰 Getting cheapest ride...');
    const result = await callAPI('GET', '/cheapest');
    console.log('Cheapest:', result);
    return result;
}

// Get fastest ride
async function getFastest() {
    console.log('\n🚀 Getting fastest ride...');
    const result = await callAPI('GET', '/fastest');
    console.log('Fastest:', result);
    return result;
}

// Get filtered rides
async function getFilteredRides(sort = 'price', limit = 3) {
    console.log(`\n📊 Getting top ${limit} rides sorted by ${sort}...`);
    const result = await callAPI('GET', `/rides?sort=${sort}&limit=${limit}`);
    console.log('Rides:', result);
    return result;
}

// Set locations
async function setLocations(pickup, dropoff) {
    console.log(`\n📍 Setting locations...`);
    console.log(`   Pickup: ${pickup}`);
    console.log(`   Dropoff: ${dropoff}`);
    const result = await callAPI('POST', '/set-locations', { pickup, dropoff });
    console.log('Result:', result);
    return result;
}

// BEMP-compatible streaming request
async function streamRequest(action, params = {}) {
    console.log(`\n🌊 Streaming ${action}...`);

    try {
        const response = await fetch(`${BASE_URL}/send`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action, ...params })
        });

        const reader = response.body.getReader();
        const decoder = new TextDecoder();

        while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            const lines = decoder.decode(value).split('\n').filter(l => l.trim());
            for (const line of lines) {
                try {
                    const data = JSON.parse(line);
                    console.log(`[${data.type}]`, data.text || '');
                } catch (e) {
                    console.log(line);
                }
            }
        }
    } catch (error) {
        console.log('Error:', error.message);
    }
}

// Main function - run demos
async function main() {
    console.log('═══════════════════════════════════════════');
    console.log('   🚗 UBER SCRAPER API TEST CLIENT 🚗');
    console.log('═══════════════════════════════════════════');

    // Check if server is running
    const status = await checkStatus();

    if (!status.success) {
        console.log('\n❌ Bridge server is not running!');
        console.log('   Start it with: cd uber-scraper-bridge && npm start');
        return;
    }

    if (!status.connected) {
        console.log('\n⚠️ Extension is not connected!');
        console.log('   1. Load the extension in Chrome (chrome://extensions)');
        console.log('   2. Open an Uber page (m.uber.com)');
        console.log('   3. The extension will auto-connect');
        return;
    }

    console.log('\n✅ Server and extension connected!');

    // Run scrape
    await scrapeRides();
}

// Run if called directly
main().catch(console.error);

// Export functions for use as module
module.exports = {
    checkStatus,
    scrapeRides,
    getCheapest,
    getFastest,
    getFilteredRides,
    setLocations,
    streamRequest
};
