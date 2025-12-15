/**
 * Uber Scraper Bridge Server
 * 
 * This server acts as a bridge between your applications and the Uber Scraper Chrome Extension.
 * It exposes both HTTP and WebSocket endpoints for communication.
 * 
 * HTTP Endpoints:
 *   POST /scrape - Trigger a scrape and get ride data
 *   POST /set-locations - Set pickup and dropoff locations
 *   GET /last-data - Get the last scraped data
 *   GET /status - Check connection status
 * 
 * WebSocket:
 *   ws://localhost:8765/ws - Real-time communication with the extension
 */

const express = require('express');
const cors = require('cors');
const { WebSocketServer, WebSocket } = require('ws');
const http = require('http');

const PORT = 8765;

// Create Express app
const app = express();
app.use(cors());
app.use(express.json());

// Create HTTP server
const server = http.createServer(app);

// Create WebSocket server
const wss = new WebSocketServer({ server, path: '/ws' });

// Store connected extension
let extensionSocket = null;
let pendingRequests = new Map();
let lastScrapedData = null;
let requestIdCounter = 0;

// Generate unique request ID
function generateRequestId() {
    return `req_${Date.now()}_${++requestIdCounter}`;
}

// WebSocket connection handling
wss.on('connection', (ws, req) => {
    console.log('[Bridge] Extension connected from:', req.socket.remoteAddress);
    extensionSocket = ws;

    ws.on('message', (message) => {
        try {
            const data = JSON.parse(message.toString());
            handleExtensionMessage(data);
        } catch (e) {
            console.error('[Bridge] Failed to parse message:', e);
        }
    });

    ws.on('close', () => {
        console.log('[Bridge] Extension disconnected');
        if (extensionSocket === ws) {
            extensionSocket = null;
        }
    });

    ws.on('error', (error) => {
        console.error('[Bridge] WebSocket error:', error);
    });

    // Send connection confirmation
    ws.send(JSON.stringify({ action: 'connected', timestamp: Date.now() }));
});

// Handle messages from extension
function handleExtensionMessage(data) {
    console.log('[Bridge] Received from extension:', data.action || data.type);

    if (data.action === 'response' && data.requestId) {
        const pending = pendingRequests.get(data.requestId);
        if (pending) {
            if (data.type === 'done' || data.type === 'data') {
                if (data.data) {
                    lastScrapedData = data.data;
                }
                pending.resolve(data);
            } else if (data.type === 'error') {
                pending.reject(new Error(data.error || 'Unknown error'));
            } else if (data.type === 'status') {
                // Intermediate status, keep waiting
                console.log('[Bridge] Status:', data.text);
            }
        }
    }
}

// Send command to extension and wait for response
function sendToExtension(action, params = {}, timeout = 30000) {
    return new Promise((resolve, reject) => {
        if (!extensionSocket || extensionSocket.readyState !== WebSocket.OPEN) {
            reject(new Error('Extension not connected. Please open the Uber Scraper extension.'));
            return;
        }

        const requestId = generateRequestId();
        const message = {
            action,
            requestId,
            ...params
        };

        // Set up timeout
        const timer = setTimeout(() => {
            pendingRequests.delete(requestId);
            reject(new Error('Request timeout - extension did not respond'));
        }, timeout);

        // Store pending request
        pendingRequests.set(requestId, {
            resolve: (data) => {
                clearTimeout(timer);
                pendingRequests.delete(requestId);
                resolve(data);
            },
            reject: (error) => {
                clearTimeout(timer);
                pendingRequests.delete(requestId);
                reject(error);
            }
        });

        // Send message
        extensionSocket.send(JSON.stringify(message));
        console.log('[Bridge] Sent to extension:', action);
    });
}

// ============================================
// HTTP API Endpoints
// ============================================

/**
 * GET /status
 * Check if the extension is connected
 */
app.get('/status', (req, res) => {
    res.json({
        success: true,
        connected: extensionSocket !== null && extensionSocket.readyState === WebSocket.OPEN,
        lastDataTimestamp: lastScrapedData?.timestamp || null
    });
});

/**
 * POST /scrape
 * Trigger a scrape of the current Uber page
 * 
 * Optional body:
 * {
 *   "pickup": "Optional pickup location",
 *   "dropoff": "Optional dropoff location"
 * }
 */
app.post('/scrape', async (req, res) => {
    try {
        const { pickup, dropoff } = req.body || {};

        const response = await sendToExtension('scrapeRides', { pickup, dropoff });

        res.json({
            success: true,
            data: response.data || lastScrapedData
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            error: error.message
        });
    }
});

/**
 * POST /set-locations
 * Set pickup and dropoff locations in the Uber page
 * 
 * Body:
 * {
 *   "pickup": "Pickup location name or address",
 *   "dropoff": "Dropoff location name or address"
 * }
 */
app.post('/set-locations', async (req, res) => {
    try {
        const { pickup, dropoff } = req.body;

        if (!pickup && !dropoff) {
            return res.status(400).json({
                success: false,
                error: 'At least one of pickup or dropoff is required'
            });
        }

        const response = await sendToExtension('setLocation', { pickup, dropoff });

        res.json({
            success: true,
            message: response.text || 'Locations set'
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            error: error.message
        });
    }
});

/**
 * GET /last-data
 * Get the most recently scraped data
 */
app.get('/last-data', (req, res) => {
    if (!lastScrapedData) {
        return res.status(404).json({
            success: false,
            error: 'No data available. Trigger a scrape first.'
        });
    }

    res.json({
        success: true,
        data: lastScrapedData
    });
});

/**
 * POST /send
 * Generic endpoint for sending custom commands (BEMP-compatible)
 * 
 * Body:
 * {
 *   "action": "scrapeRides" | "setLocation" | "getLastData",
 *   "pickup": "optional",
 *   "dropoff": "optional"
 * }
 */
app.post('/send', async (req, res) => {
    try {
        const { action, ...params } = req.body;

        if (!action) {
            return res.status(400).json({
                success: false,
                error: 'Action is required'
            });
        }

        // Set response headers for NDJSON streaming (BEMP-compatible)
        res.setHeader('Content-Type', 'application/x-ndjson');
        res.setHeader('Transfer-Encoding', 'chunked');

        // Send status
        res.write(JSON.stringify({ type: 'status', text: 'Request queued' }) + '\n');

        try {
            const response = await sendToExtension(action, params);

            // Send chunks if available
            if (response.data?.rides) {
                response.data.rides.forEach((ride, i) => {
                    res.write(JSON.stringify({ type: 'chunk', index: i, text: `${ride.name}: ${ride.price}` }) + '\n');
                });
            }

            // Send done
            res.write(JSON.stringify({ type: 'done', text: 'Scrape complete', data: response.data }) + '\n');
            res.end();
        } catch (error) {
            res.write(JSON.stringify({ type: 'error', text: error.message }) + '\n');
            res.end();
        }
    } catch (error) {
        res.status(500).json({
            success: false,
            error: error.message
        });
    }
});

/**
 * GET /rides
 * Get rides with optional filtering
 * 
 * Query params:
 *   ?sort=price|eta  - Sort by price or ETA
 *   ?limit=N         - Limit number of results
 *   ?type=car|bike|auto - Filter by vehicle type
 */
app.get('/rides', (req, res) => {
    if (!lastScrapedData || !lastScrapedData.rides) {
        return res.status(404).json({
            success: false,
            error: 'No rides available. Trigger a scrape first.'
        });
    }

    let rides = [...lastScrapedData.rides];
    const { sort, limit, type } = req.query;

    // Filter by type
    if (type) {
        const typeFilter = type.toLowerCase();
        rides = rides.filter(r =>
            r.name.toLowerCase().includes(typeFilter) ||
            r.vehicleType.toLowerCase().includes(typeFilter)
        );
    }

    // Sort
    if (sort === 'price') {
        rides.sort((a, b) => (a.priceNumeric || Infinity) - (b.priceNumeric || Infinity));
    } else if (sort === 'eta') {
        rides.sort((a, b) => {
            const aEta = parseInt(a.eta) || Infinity;
            const bEta = parseInt(b.eta) || Infinity;
            return aEta - bEta;
        });
    }

    // Limit
    if (limit) {
        rides = rides.slice(0, parseInt(limit));
    }

    res.json({
        success: true,
        pickup: lastScrapedData.pickup,
        dropoff: lastScrapedData.dropoff,
        timestamp: lastScrapedData.timestamp,
        total: rides.length,
        rides
    });
});

/**
 * GET /cheapest
 * Get the cheapest ride option
 */
app.get('/cheapest', (req, res) => {
    if (!lastScrapedData?.cheapestRide) {
        return res.status(404).json({
            success: false,
            error: 'No ride data available'
        });
    }

    res.json({
        success: true,
        ride: lastScrapedData.cheapestRide,
        pickup: lastScrapedData.pickup,
        dropoff: lastScrapedData.dropoff
    });
});

/**
 * GET /fastest
 * Get the fastest ride option
 */
app.get('/fastest', (req, res) => {
    if (!lastScrapedData?.fastestRide) {
        return res.status(404).json({
            success: false,
            error: 'No ride data available'
        });
    }

    res.json({
        success: true,
        ride: lastScrapedData.fastestRide,
        pickup: lastScrapedData.pickup,
        dropoff: lastScrapedData.dropoff
    });
});

// ============================================
// Server startup
// ============================================

server.listen(PORT, () => {
    console.log('');
    console.log('╔═══════════════════════════════════════════════════════════╗');
    console.log('║          🚗 UBER SCRAPER BRIDGE SERVER 🚗                 ║');
    console.log('╠═══════════════════════════════════════════════════════════╣');
    console.log('║                                                           ║');
    console.log(`║  HTTP API:    http://localhost:${PORT}                       ║`);
    console.log(`║  WebSocket:   ws://localhost:${PORT}/ws                      ║`);
    console.log('║                                                           ║');
    console.log('╠═══════════════════════════════════════════════════════════╣');
    console.log('║  API Endpoints:                                           ║');
    console.log('║    GET  /status       - Check connection status           ║');
    console.log('║    POST /scrape       - Scrape current Uber page          ║');
    console.log('║    POST /set-locations - Set pickup/dropoff               ║');
    console.log('║    GET  /last-data    - Get last scraped data             ║');
    console.log('║    GET  /rides        - Get rides with filters            ║');
    console.log('║    GET  /cheapest     - Get cheapest option               ║');
    console.log('║    GET  /fastest      - Get fastest option                ║');
    console.log('║    POST /send         - BEMP-compatible endpoint          ║');
    console.log('║                                                           ║');
    console.log('╚═══════════════════════════════════════════════════════════╝');
    console.log('');
    console.log('Waiting for extension connection...');
    console.log('');
});
