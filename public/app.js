/**
 * P2P File Sharing Application
 * Uses WebRTC DataChannels for peer-to-peer file transfer
 */

class P2PFileSharing {
    constructor() {
        // Configuration
        this.CHUNK_SIZE = 1024 * 1024; // 1MB chunks
        this.MAX_RETRIES = 3;
        this.RETRY_DELAY = 1000; // 1 second
        
        // WebRTC and signaling
        this.signalingSocket = null;
        this.peerConnection = null;
        this.dataChannel = null;
        this.peerId = this.generatePeerId();
        this.targetPeerId = null;
        
        // File transfer state
        this.selectedFile = null;
        this.fileChunks = [];
        this.currentChunkIndex = 0;
        this.transferState = {
            isPaused: false,
            isTransferring: false,
            bytesTransferred: 0,
            totalBytes: 0,
            startTime: null
        };
        
        // UI elements
        this.elements = {
            connectionStatus: document.getElementById('connectionStatus'),
            connectionText: document.getElementById('connectionText'),
            peerList: document.getElementById('peerList'),
            fileInput: document.getElementById('fileInput'),
            fileInfo: document.getElementById('fileInfo'),
            fileName: document.getElementById('fileName'),
            fileSize: document.getElementById('fileSize'),
            sendBtn: document.getElementById('sendBtn'),
            pauseBtn: document.getElementById('pauseBtn'),
            resumeBtn: document.getElementById('resumeBtn'),
            progressFill: document.getElementById('progressFill'),
            progressText: document.getElementById('progressText'),
            transferLog: document.getElementById('transferLog')
        };
        
        this.initializeEventListeners();
        this.connectToSignalingServer();
    }
    
    /**
     * Generate a unique peer ID
     */
    generatePeerId() {
        return 'peer_' + Math.random().toString(36).substr(2, 9);
    }
    
    /**
     * Initialize event listeners for UI elements
     */
    initializeEventListeners() {
        // File input change
        this.elements.fileInput.addEventListener('change', (e) => {
            this.handleFileSelection(e.target.files);
        });
        
        // Transfer control buttons
        this.elements.sendBtn.addEventListener('click', () => {
            this.startFileTransfer();
        });
        
        this.elements.pauseBtn.addEventListener('click', () => {
            this.pauseTransfer();
        });
        
        this.elements.resumeBtn.addEventListener('click', () => {
            this.resumeTransfer();
        });
    }
    
    /**
     * Connect to the signaling server
     */
    connectToSignalingServer() {
        const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const wsUrl = `${protocol}//${window.location.host}`;
        
        this.signalingSocket = new WebSocket(wsUrl);
        
        this.signalingSocket.onopen = () => {
            this.log('Connected to signaling server', 'success');
            this.updateConnectionStatus(true);
            
            // Register with signaling server
            this.sendSignalingMessage({
                type: 'register',
                peerId: this.peerId
            });
            
            // Request peer list
            this.sendSignalingMessage({
                type: 'peer-list'
            });
        };
        
        this.signalingSocket.onmessage = (event) => {
            this.handleSignalingMessage(JSON.parse(event.data));
        };
        
        this.signalingSocket.onclose = () => {
            this.log('Disconnected from signaling server', 'error');
            this.updateConnectionStatus(false);
            
            // Attempt to reconnect after 3 seconds
            setTimeout(() => {
                this.connectToSignalingServer();
            }, 3000);
        };
        
        this.signalingSocket.onerror = (error) => {
            this.log('Signaling server error: ' + error, 'error');
        };
    }
    
    /**
     * Send message to signaling server
     */
    sendSignalingMessage(message) {
        if (this.signalingSocket && this.signalingSocket.readyState === WebSocket.OPEN) {
            this.signalingSocket.send(JSON.stringify(message));
        }
    }
    
    /**
     * Handle incoming signaling messages
     */
    handleSignalingMessage(data) {
        const { type, peerId, payload } = data;
        
        switch (type) {
            case 'peer-list':
                this.updatePeerList(payload.peers);
                break;
                
            case 'offer':
                this.handleOffer(peerId, payload);
                break;
                
            case 'answer':
                this.handleAnswer(payload);
                break;
                
            case 'ice-candidate':
                this.handleIceCandidate(payload);
                break;
                
            default:
                this.log('Unknown signaling message type: ' + type, 'warning');
        }
    }
    
    /**
     * Update the peer list display
     */
    updatePeerList(peers) {
        const peerListElement = this.elements.peerList;
        
        if (peers.length === 0) {
            peerListElement.innerHTML = `
                <p style="color: #6c757d; text-align: center; padding: 20px;">
                    No peers available. Open this page in another browser tab to see peers.
                </p>
            `;
            return;
        }
        
        peerListElement.innerHTML = peers.map(peerId => `
            <div class="peer-item">
                <span>${peerId}</span>
                <button class="connect-btn" onclick="p2pApp.connectToPeer('${peerId}')">
                    Connect
                </button>
            </div>
        `).join('');
    }
    
    /**
     * Connect to a specific peer
     */
    async connectToPeer(peerId) {
        this.targetPeerId = peerId;
        this.log(`Connecting to peer: ${peerId}`, 'info');
        
        try {
            // Create peer connection
            this.peerConnection = new RTCPeerConnection({
                iceServers: [
                    { urls: 'stun:stun.l.google.com:19302' },
                    { urls: 'stun:stun1.l.google.com:19302' }
                ]
            });
            
            // Set up data channel
            this.dataChannel = this.peerConnection.createDataChannel('fileTransfer', {
                ordered: true
            });
            
            this.setupDataChannelHandlers();
            this.setupPeerConnectionHandlers();
            
            // Create and send offer
            const offer = await this.peerConnection.createOffer();
            await this.peerConnection.setLocalDescription(offer);
            
            this.sendSignalingMessage({
                type: 'offer',
                targetPeerId: peerId,
                payload: offer
            });
            
        } catch (error) {
            this.log('Error connecting to peer: ' + error.message, 'error');
        }
    }
    
    /**
     * Set up data channel event handlers
     */
    setupDataChannelHandlers() {
        this.dataChannel.onopen = () => {
            this.log('Data channel opened', 'success');
            this.updateConnectionStatus(true, 'Connected to peer');
        };
        
        this.dataChannel.onclose = () => {
            this.log('Data channel closed', 'warning');
            this.updateConnectionStatus(false);
        };
        
        this.dataChannel.onerror = (error) => {
            this.log('Data channel error: ' + error, 'error');
        };
        
        this.dataChannel.onmessage = (event) => {
            this.handleDataChannelMessage(event.data);
        };
    }
    
    /**
     * Set up peer connection event handlers
     */
    setupPeerConnectionHandlers() {
        this.peerConnection.onicecandidate = (event) => {
            if (event.candidate) {
                this.sendSignalingMessage({
                    type: 'ice-candidate',
                    targetPeerId: this.targetPeerId,
                    payload: event.candidate
                });
            }
        };
        
        this.peerConnection.onconnectionstatechange = () => {
            const state = this.peerConnection.connectionState;
            this.log(`Connection state: ${state}`, 'info');
            
            if (state === 'connected') {
                this.updateConnectionStatus(true, 'Connected to peer');
            } else if (state === 'disconnected' || state === 'failed') {
                this.updateConnectionStatus(false);
            }
        };
        
        this.peerConnection.ondatachannel = (event) => {
            this.dataChannel = event.channel;
            this.setupDataChannelHandlers();
        };
    }
    
    /**
     * Handle incoming offer
     */
    async handleOffer(peerId, offer) {
        this.targetPeerId = peerId;
        this.log(`Received offer from: ${peerId}`, 'info');
        
        try {
            this.peerConnection = new RTCPeerConnection({
                iceServers: [
                    { urls: 'stun:stun.l.google.com:19302' },
                    { urls: 'stun:stun1.l.google.com:19302' }
                ]
            });
            
            this.setupPeerConnectionHandlers();
            
            await this.peerConnection.setRemoteDescription(offer);
            const answer = await this.peerConnection.createAnswer();
            await this.peerConnection.setLocalDescription(answer);
            
            this.sendSignalingMessage({
                type: 'answer',
                targetPeerId: peerId,
                payload: answer
            });
            
        } catch (error) {
            this.log('Error handling offer: ' + error.message, 'error');
        }
    }
    
    /**
     * Handle incoming answer
     */
    async handleAnswer(answer) {
        try {
            await this.peerConnection.setRemoteDescription(answer);
        } catch (error) {
            this.log('Error handling answer: ' + error.message, 'error');
        }
    }
    
    /**
     * Handle incoming ICE candidate
     */
    async handleIceCandidate(candidate) {
        try {
            await this.peerConnection.addIceCandidate(candidate);
        } catch (error) {
            this.log('Error handling ICE candidate: ' + error.message, 'error');
        }
    }
    
    /**
     * Handle file selection
     */
    handleFileSelection(files) {
        if (files.length === 0) return;
        
        // For simplicity, handle only the first file
        this.selectedFile = files[0];
        this.prepareFileForTransfer();
        this.updateFileInfo();
    }
    
    /**
     * Prepare file for transfer by chunking
     */
    prepareFileForTransfer() {
        if (!this.selectedFile) return;
        
        this.fileChunks = [];
        const fileSize = this.selectedFile.size;
        const numChunks = Math.ceil(fileSize / this.CHUNK_SIZE);
        
        for (let i = 0; i < numChunks; i++) {
            const start = i * this.CHUNK_SIZE;
            const end = Math.min(start + this.CHUNK_SIZE, fileSize);
            
            this.fileChunks.push({
                index: i,
                start,
                end,
                size: end - start,
                sent: false,
                received: false
            });
        }
        
        this.log(`File prepared: ${numChunks} chunks of ${this.CHUNK_SIZE} bytes each`, 'info');
    }
    
    /**
     * Update file information display
     */
    updateFileInfo() {
        if (!this.selectedFile) {
            this.elements.fileInfo.style.display = 'none';
            return;
        }
        
        this.elements.fileInfo.style.display = 'block';
        this.elements.fileName.textContent = this.selectedFile.name;
        this.elements.fileSize.textContent = this.formatFileSize(this.selectedFile.size);
        this.elements.sendBtn.disabled = !this.isConnected();
    }
    
    /**
     * Start file transfer
     */
    async startFileTransfer() {
        if (!this.selectedFile || !this.isConnected()) {
            this.log('Cannot start transfer: no file selected or not connected', 'error');
            return;
        }
        
        this.transferState = {
            isPaused: false,
            isTransferring: true,
            bytesTransferred: 0,
            totalBytes: this.selectedFile.size,
            startTime: Date.now()
        };
        
        this.currentChunkIndex = 0;
        this.updateTransferControls();
        this.log('Starting file transfer...', 'info');
        
        // Send file metadata first
        const metadata = {
            type: 'file-metadata',
            fileName: this.selectedFile.name,
            fileSize: this.selectedFile.size,
            totalChunks: this.fileChunks.length,
            chunkSize: this.CHUNK_SIZE
        };
        
        this.sendDataChannelMessage(metadata);
        
        // Start sending chunks
        await this.sendNextChunk();
    }
    
    /**
     * Send the next chunk of the file
     */
    async sendNextChunk() {
        if (this.transferState.isPaused || !this.transferState.isTransferring) {
            return;
        }
        
        // Find next unsent chunk
        const nextChunk = this.fileChunks.find(chunk => !chunk.sent);
        if (!nextChunk) {
            this.completeTransfer();
            return;
        }
        
        try {
            const chunkData = await this.readFileChunk(nextChunk.start, nextChunk.end);
            
            const message = {
                type: 'file-chunk',
                chunkIndex: nextChunk.index,
                data: chunkData,
                isLast: nextChunk.index === this.fileChunks.length - 1
            };
            
            this.sendDataChannelMessage(message);
            nextChunk.sent = true;
            this.currentChunkIndex = nextChunk.index;
            
            // Update progress
            this.transferState.bytesTransferred += nextChunk.size;
            this.updateProgress();
            
            this.log(`Sent chunk ${nextChunk.index + 1}/${this.fileChunks.length}`, 'info');
            
            // Send next chunk after a small delay to prevent overwhelming
            setTimeout(() => {
                this.sendNextChunk();
            }, 10);
            
        } catch (error) {
            this.log('Error sending chunk: ' + error.message, 'error');
            this.pauseTransfer();
        }
    }
    
    /**
     * Read a chunk of the file
     */
    readFileChunk(start, end) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            const blob = this.selectedFile.slice(start, end);
            
            reader.onload = () => {
                resolve(reader.result);
            };
            
            reader.onerror = () => {
                reject(new Error('Failed to read file chunk'));
            };
            
            reader.readAsArrayBuffer(blob);
        });
    }
    
    /**
     * Pause the transfer
     */
    pauseTransfer() {
        this.transferState.isPaused = true;
        this.transferState.isTransferring = false;
        this.updateTransferControls();
        this.log('Transfer paused', 'warning');
    }
    
    /**
     * Resume the transfer
     */
    resumeTransfer() {
        if (!this.transferState.isPaused) return;
        
        this.transferState.isPaused = false;
        this.transferState.isTransferring = true;
        this.updateTransferControls();
        this.log('Transfer resumed', 'info');
        
        // Continue from where we left off
        this.sendNextChunk();
    }
    
    /**
     * Complete the transfer
     */
    completeTransfer() {
        this.transferState.isTransferring = false;
        this.transferState.isPaused = false;
        this.updateTransferControls();
        
        const duration = (Date.now() - this.transferState.startTime) / 1000;
        const speed = this.transferState.totalBytes / duration;
        
        this.log(`Transfer completed in ${duration.toFixed(2)}s (${this.formatFileSize(speed)}/s)`, 'success');
        this.updateProgress();
    }
    
    /**
     * Handle incoming data channel messages
     */
    handleDataChannelMessage(data) {
        try {
            const message = JSON.parse(data);
            
            switch (message.type) {
                case 'file-metadata':
                    this.handleFileMetadata(message);
                    break;
                    
                case 'file-chunk':
                    this.handleFileChunk(message);
                    break;
                    
                case 'transfer-pause':
                    this.handleTransferPause();
                    break;
                    
                case 'transfer-resume':
                    this.handleTransferResume();
                    break;
                    
                default:
                    this.log('Unknown message type: ' + message.type, 'warning');
            }
        } catch (error) {
            this.log('Error parsing message: ' + error.message, 'error');
        }
    }
    
    /**
     * Handle incoming file metadata
     */
    handleFileMetadata(metadata) {
        this.log(`Receiving file: ${metadata.fileName} (${this.formatFileSize(metadata.fileSize)})`, 'info');
        
        // Initialize receiving state
        this.receivingFile = {
            name: metadata.fileName,
            size: metadata.fileSize,
            totalChunks: metadata.totalChunks,
            receivedChunks: new Array(metadata.totalChunks).fill(null),
            receivedBytes: 0
        };
        
        this.updateProgress();
    }
    
    /**
     * Handle incoming file chunk
     */
    handleFileChunk(chunkMessage) {
        if (!this.receivingFile) return;
        
        const { chunkIndex, data, isLast } = chunkMessage;
        
        // Store the chunk
        this.receivingFile.receivedChunks[chunkIndex] = data;
        this.receivingFile.receivedBytes += data.byteLength;
        
        this.log(`Received chunk ${chunkIndex + 1}/${this.receivingFile.totalChunks}`, 'info');
        
        // Check if all chunks received
        const allReceived = this.receivingFile.receivedChunks.every(chunk => chunk !== null);
        if (allReceived) {
            this.assembleReceivedFile();
        }
        
        this.updateProgress();
    }
    
    /**
     * Assemble the received file and trigger download
     */
    assembleReceivedFile() {
        if (!this.receivingFile) return;
        
        try {
            // Create blob from chunks
            const blob = new Blob(this.receivingFile.receivedChunks);
            
            // Create download link
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = this.receivingFile.name;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
            
            this.log(`File received and downloaded: ${this.receivingFile.name}`, 'success');
            
            // Reset receiving state
            this.receivingFile = null;
            
        } catch (error) {
            this.log('Error assembling file: ' + error.message, 'error');
        }
    }
    
    /**
     * Send message through data channel
     */
    sendDataChannelMessage(message) {
        if (this.dataChannel && this.dataChannel.readyState === 'open') {
            this.dataChannel.send(JSON.stringify(message));
        } else {
            this.log('Data channel not open', 'error');
        }
    }
    
    /**
     * Update connection status display
     */
    updateConnectionStatus(connected, text = null) {
        const statusElement = this.elements.connectionStatus;
        const textElement = this.elements.connectionText;
        
        if (connected) {
            statusElement.classList.add('connected');
            textElement.textContent = text || 'Connected';
        } else {
            statusElement.classList.remove('connected');
            textElement.textContent = 'Disconnected';
        }
    }
    
    /**
     * Update transfer control buttons
     */
    updateTransferControls() {
        const { isTransferring, isPaused } = this.transferState;
        
        this.elements.sendBtn.disabled = !this.isConnected() || isTransferring || !this.selectedFile;
        this.elements.pauseBtn.disabled = !isTransferring || isPaused;
        this.elements.resumeBtn.disabled = !isPaused;
    }
    
    /**
     * Update progress display
     */
    updateProgress() {
        let progress = 0;
        let text = 'Ready to transfer';
        
        if (this.transferState.isTransferring || this.transferState.isPaused) {
            // Sending progress
            progress = (this.transferState.bytesTransferred / this.transferState.totalBytes) * 100;
            const speed = this.calculateTransferSpeed();
            text = `${this.formatFileSize(this.transferState.bytesTransferred)} / ${this.formatFileSize(this.transferState.totalBytes)} (${speed})`;
            
            if (this.transferState.isPaused) {
                text += ' - PAUSED';
            }
        } else if (this.receivingFile) {
            // Receiving progress
            progress = (this.receivingFile.receivedBytes / this.receivingFile.size) * 100;
            text = `Receiving: ${this.formatFileSize(this.receivingFile.receivedBytes)} / ${this.formatFileSize(this.receivingFile.size)}`;
        }
        
        this.elements.progressFill.style.width = `${progress}%`;
        this.elements.progressText.textContent = text;
    }
    
    /**
     * Calculate transfer speed
     */
    calculateTransferSpeed() {
        if (!this.transferState.startTime) return '0 B/s';
        
        const duration = (Date.now() - this.transferState.startTime) / 1000;
        const speed = this.transferState.bytesTransferred / duration;
        return this.formatFileSize(speed) + '/s';
    }
    
    /**
     * Format file size for display
     */
    formatFileSize(bytes) {
        if (bytes === 0) return '0 B';
        
        const k = 1024;
        const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
        const i = Math.floor(Math.log(bytes) / Math.log(k));
        
        return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
    }
    
    /**
     * Check if connected to a peer
     */
    isConnected() {
        return this.dataChannel && this.dataChannel.readyState === 'open';
    }
    
    /**
     * Log message to the transfer log
     */
    log(message, type = 'info') {
        const timestamp = new Date().toLocaleTimeString();
        const logEntry = document.createElement('div');
        logEntry.className = `log-entry log-${type}`;
        logEntry.textContent = `[${timestamp}] ${message}`;
        
        this.elements.transferLog.appendChild(logEntry);
        this.elements.transferLog.scrollTop = this.elements.transferLog.scrollHeight;
        
        console.log(`[P2P] ${message}`);
    }
}

// Initialize the application when the page loads
let p2pApp;
document.addEventListener('DOMContentLoaded', () => {
    p2pApp = new P2PFileSharing();
});