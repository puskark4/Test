const express = require('express');
const WebSocket = require('ws');
const http = require('http');
const cors = require('cors');
const path = require('path');

const app = express();
const server = http.createServer(app);

// Enable CORS for all routes
app.use(cors());
app.use(express.static(path.join(__dirname, 'public')));

// Create WebSocket server for signaling
const wss = new WebSocket.Server({ server });

// Store connected peers
const peers = new Map();

// WebSocket connection handling
wss.on('connection', (ws) => {
    console.log('New peer connected');
    
    ws.on('message', (message) => {
        try {
            const data = JSON.parse(message);
            handleSignalingMessage(ws, data);
        } catch (error) {
            console.error('Error parsing message:', error);
        }
    });
    
    ws.on('close', () => {
        console.log('Peer disconnected');
        // Remove peer from map
        for (const [peerId, peerWs] of peers.entries()) {
            if (peerWs === ws) {
                peers.delete(peerId);
                break;
            }
        }
    });
    
    ws.on('error', (error) => {
        console.error('WebSocket error:', error);
    });
});

/**
 * Handle signaling messages between peers
 * @param {WebSocket} ws - WebSocket connection
 * @param {Object} data - Message data
 */
function handleSignalingMessage(ws, data) {
    const { type, peerId, targetPeerId, payload } = data;
    
    switch (type) {
        case 'register':
            // Register peer with unique ID
            peers.set(peerId, ws);
            ws.peerId = peerId;
            console.log(`Peer ${peerId} registered`);
            break;
            
        case 'offer':
        case 'answer':
        case 'ice-candidate':
            // Forward signaling messages to target peer
            const targetPeer = peers.get(targetPeerId);
            if (targetPeer && targetPeer.readyState === WebSocket.OPEN) {
                targetPeer.send(JSON.stringify({
                    type,
                    peerId,
                    payload
                }));
            } else {
                console.log(`Target peer ${targetPeerId} not found or disconnected`);
            }
            break;
            
        case 'peer-list':
            // Send list of available peers
            const peerList = Array.from(peers.keys()).filter(id => id !== ws.peerId);
            ws.send(JSON.stringify({
                type: 'peer-list',
                peers: peerList
            }));
            break;
            
        default:
            console.log('Unknown message type:', type);
    }
}

// Serve the main HTML file
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(`P2P File Sharing Server running on port ${PORT}`);
    console.log(`Open http://localhost:${PORT} in your browser`);
});