"""
Uber Scraper Bridge Server - Python Version

This server acts as a bridge between your applications and the Uber Scraper Chrome Extension.
It exposes both HTTP and WebSocket endpoints for communication.

Usage:
    pip install fastapi uvicorn websockets
    python bridge_server.py

HTTP Endpoints:
    POST /scrape         - Trigger a scrape and get ride data
    POST /set-locations  - Set pickup and dropoff locations
    GET  /last-data      - Get the last scraped data
    GET  /status         - Check connection status
    GET  /rides          - Get rides with optional filters
    GET  /cheapest       - Get cheapest option
    GET  /fastest        - Get fastest option

WebSocket:
    ws://localhost:8765/ws - Real-time communication with the extension
"""

import asyncio
import json
import uuid
from datetime import datetime
from typing import Optional, Dict, Any, List
from contextlib import asynccontextmanager

from fastapi import FastAPI, WebSocket, WebSocketDisconnect, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
import uvicorn

# Configuration
PORT = 8765
HOST = "0.0.0.0"

# Global state
extension_socket: Optional[WebSocket] = None
pending_requests: Dict[str, asyncio.Future] = {}
last_scraped_data: Optional[Dict] = None
request_counter = 0


# Request models
class ScrapeRequest(BaseModel):
    pickup: Optional[str] = None
    dropoff: Optional[str] = None


class SetLocationRequest(BaseModel):
    pickup: Optional[str] = None
    dropoff: Optional[str] = None


class SendRequest(BaseModel):
    action: str
    pickup: Optional[str] = None
    dropoff: Optional[str] = None


# Lifespan context manager
@asynccontextmanager
async def lifespan(app: FastAPI):
    print_banner()
    yield


# Create FastAPI app
app = FastAPI(
    title="Uber Scraper Bridge",
    description="Bridge server for Uber Ride Scraper Chrome Extension",
    version="1.0.0",
    lifespan=lifespan
)

# CORS middleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def print_banner():
    print("")
    print("╔═══════════════════════════════════════════════════════════╗")
    print("║        🚗 UBER SCRAPER BRIDGE SERVER (Python) 🚗         ║")
    print("╠═══════════════════════════════════════════════════════════╣")
    print("║                                                           ║")
    print(f"║  HTTP API:    http://localhost:{PORT}                       ║")
    print(f"║  WebSocket:   ws://localhost:{PORT}/ws                      ║")
    print("║                                                           ║")
    print("╠═══════════════════════════════════════════════════════════╣")
    print("║  API Endpoints:                                           ║")
    print("║    GET  /status       - Check connection status           ║")
    print("║    POST /scrape       - Scrape current Uber page          ║")
    print("║    POST /set-locations - Set pickup/dropoff               ║")
    print("║    GET  /last-data    - Get last scraped data             ║")
    print("║    GET  /rides        - Get rides with filters            ║")
    print("║    GET  /cheapest     - Get cheapest option               ║")
    print("║    GET  /fastest      - Get fastest option                ║")
    print("║    POST /send         - BEMP-compatible endpoint          ║")
    print("║                                                           ║")
    print("╚═══════════════════════════════════════════════════════════╝")
    print("")
    print("Waiting for extension connection...")
    print("")


def generate_request_id() -> str:
    global request_counter
    request_counter += 1
    return f"req_{int(datetime.now().timestamp())}_{request_counter}"


async def send_to_extension(action: str, params: Dict = None, timeout: float = 30.0) -> Dict:
    """Send command to extension and wait for response."""
    global extension_socket, pending_requests, last_scraped_data
    
    if extension_socket is None:
        raise HTTPException(
            status_code=503,
            detail="Extension not connected. Please open the Uber Scraper extension."
        )
    
    request_id = generate_request_id()
    message = {
        "action": action,
        "requestId": request_id,
        **(params or {})
    }
    
    # Create future for response
    future = asyncio.get_event_loop().create_future()
    pending_requests[request_id] = future
    
    try:
        await extension_socket.send_json(message)
        print(f"[Bridge] Sent to extension: {action}")
        
        # Wait for response with timeout
        response = await asyncio.wait_for(future, timeout=timeout)
        
        if response.get("data"):
            last_scraped_data = response["data"]
        
        return response
    except asyncio.TimeoutError:
        raise HTTPException(status_code=504, detail="Request timeout - extension did not respond")
    finally:
        pending_requests.pop(request_id, None)


# WebSocket endpoint
@app.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket):
    global extension_socket
    
    await websocket.accept()
    extension_socket = websocket
    print("[Bridge] Extension connected")
    
    # Send connection confirmation
    await websocket.send_json({"action": "connected", "timestamp": datetime.now().isoformat()})
    
    try:
        while True:
            data = await websocket.receive_json()
            await handle_extension_message(data)
    except WebSocketDisconnect:
        print("[Bridge] Extension disconnected")
        if extension_socket == websocket:
            extension_socket = None


async def handle_extension_message(data: Dict):
    """Handle messages from extension."""
    global last_scraped_data
    
    print(f"[Bridge] Received from extension: {data.get('action') or data.get('type')}")
    
    if data.get("action") == "response" and data.get("requestId"):
        request_id = data["requestId"]
        future = pending_requests.get(request_id)
        
        if future and not future.done():
            if data.get("type") in ("done", "data"):
                if data.get("data"):
                    last_scraped_data = data["data"]
                future.set_result(data)
            elif data.get("type") == "error":
                future.set_exception(HTTPException(status_code=500, detail=data.get("error", "Unknown error")))


# HTTP Endpoints
@app.get("/status")
async def get_status():
    """Check if the extension is connected."""
    return {
        "success": True,
        "connected": extension_socket is not None,
        "lastDataTimestamp": last_scraped_data.get("timestamp") if last_scraped_data else None
    }


@app.post("/scrape")
async def scrape_rides(request: ScrapeRequest = None):
    """Trigger a scrape of the current Uber page."""
    params = {}
    if request:
        if request.pickup:
            params["pickup"] = request.pickup
        if request.dropoff:
            params["dropoff"] = request.dropoff
    
    response = await send_to_extension("scrapeRides", params)
    
    return {
        "success": True,
        "data": response.get("data") or last_scraped_data
    }


@app.post("/set-locations")
async def set_locations(request: SetLocationRequest):
    """Set pickup and dropoff locations in the Uber page."""
    if not request.pickup and not request.dropoff:
        raise HTTPException(status_code=400, detail="At least one of pickup or dropoff is required")
    
    params = {}
    if request.pickup:
        params["pickup"] = request.pickup
    if request.dropoff:
        params["dropoff"] = request.dropoff
    
    response = await send_to_extension("setLocation", params)
    
    return {
        "success": True,
        "message": response.get("text", "Locations set")
    }


@app.get("/last-data")
async def get_last_data():
    """Get the most recently scraped data."""
    if not last_scraped_data:
        raise HTTPException(status_code=404, detail="No data available. Trigger a scrape first.")
    
    return {
        "success": True,
        "data": last_scraped_data
    }


@app.get("/rides")
async def get_rides(
    sort: Optional[str] = Query(None, description="Sort by: price or eta"),
    limit: Optional[int] = Query(None, description="Limit number of results"),
    type: Optional[str] = Query(None, description="Filter by vehicle type")
):
    """Get rides with optional filtering."""
    if not last_scraped_data or not last_scraped_data.get("rides"):
        raise HTTPException(status_code=404, detail="No rides available. Trigger a scrape first.")
    
    rides = list(last_scraped_data["rides"])
    
    # Filter by type
    if type:
        type_lower = type.lower()
        rides = [r for r in rides if type_lower in r.get("name", "").lower() or type_lower in r.get("vehicleType", "").lower()]
    
    # Sort
    if sort == "price":
        rides.sort(key=lambda r: r.get("priceNumeric") or float("inf"))
    elif sort == "eta":
        rides.sort(key=lambda r: int(r.get("eta", "999").split()[0]) if r.get("eta") else float("inf"))
    
    # Limit
    if limit:
        rides = rides[:limit]
    
    return {
        "success": True,
        "pickup": last_scraped_data.get("pickup"),
        "dropoff": last_scraped_data.get("dropoff"),
        "timestamp": last_scraped_data.get("timestamp"),
        "total": len(rides),
        "rides": rides
    }


@app.get("/cheapest")
async def get_cheapest():
    """Get the cheapest ride option."""
    if not last_scraped_data or not last_scraped_data.get("cheapestRide"):
        raise HTTPException(status_code=404, detail="No ride data available")
    
    return {
        "success": True,
        "ride": last_scraped_data["cheapestRide"],
        "pickup": last_scraped_data.get("pickup"),
        "dropoff": last_scraped_data.get("dropoff")
    }


@app.get("/fastest")
async def get_fastest():
    """Get the fastest ride option."""
    if not last_scraped_data or not last_scraped_data.get("fastestRide"):
        raise HTTPException(status_code=404, detail="No ride data available")
    
    return {
        "success": True,
        "ride": last_scraped_data["fastestRide"],
        "pickup": last_scraped_data.get("pickup"),
        "dropoff": last_scraped_data.get("dropoff")
    }


@app.post("/send")
async def send_command(request: SendRequest):
    """BEMP-compatible streaming endpoint."""
    async def generate():
        yield json.dumps({"type": "status", "text": "Request queued"}) + "\n"
        
        try:
            response = await send_to_extension(request.action, {
                "pickup": request.pickup,
                "dropoff": request.dropoff
            })
            
            # Send chunks if available
            if response.get("data", {}).get("rides"):
                for i, ride in enumerate(response["data"]["rides"]):
                    yield json.dumps({
                        "type": "chunk",
                        "index": i,
                        "text": f"{ride.get('name')}: {ride.get('price')}"
                    }) + "\n"
            
            yield json.dumps({
                "type": "done",
                "text": "Scrape complete",
                "data": response.get("data")
            }) + "\n"
        except Exception as e:
            yield json.dumps({"type": "error", "text": str(e)}) + "\n"
    
    return StreamingResponse(generate(), media_type="application/x-ndjson")


if __name__ == "__main__":
    uvicorn.run(app, host=HOST, port=PORT)
