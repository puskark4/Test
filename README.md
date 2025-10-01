# P2P File Sharing Web App

A peer-to-peer file sharing application built with WebRTC DataChannels that supports large file transfers directly between browsers.

## Features

- **Direct P2P Connection**: Files are transferred directly between browsers without uploading to a server
- **Large File Support**: Handles files of any size using 1MB chunking
- **Pause/Resume**: Transfer control with byte offset tracking
- **Modern UI**: Clean, responsive interface with real-time progress tracking
- **WebRTC DataChannels**: Reliable, low-latency data transfer
- **Signaling Server**: Node.js + WebSocket for peer discovery and connection setup

## How It Works

1. **Signaling**: Peers connect to a WebSocket signaling server for discovery and connection setup
2. **WebRTC Setup**: Peers establish a direct connection using WebRTC with STUN servers
3. **Data Channel**: A reliable, ordered data channel is created for file transfer
4. **File Chunking**: Large files are split into 1MB chunks for efficient transfer
5. **Progress Tracking**: Real-time progress updates with transfer speed calculation
6. **Pause/Resume**: Transfer can be paused and resumed at any point

## Installation

1. Install dependencies:
```bash
npm install
```

2. Start the server:
```bash
npm start
```

3. Open your browser and navigate to `http://localhost:3000`

## Usage

1. **Open Multiple Tabs**: Open the application in multiple browser tabs or windows
2. **Connect Peers**: Click "Connect" next to a peer in the connection panel
3. **Select File**: Choose a file to share using the file input
4. **Send File**: Click "Send File" to start the transfer
5. **Monitor Progress**: Watch the progress bar and transfer log
6. **Pause/Resume**: Use the pause and resume buttons as needed

## Technical Details

### File Chunking
- Files are split into 1MB chunks for optimal transfer performance
- Each chunk is sent with metadata including index and size
- Chunks are reassembled in order on the receiving end

### Transfer Control
- Pause functionality stops sending new chunks
- Resume continues from the last sent chunk
- Byte offset tracking ensures no data loss

### WebRTC Configuration
- Uses Google's STUN servers for NAT traversal
- Ordered, reliable data channel for file transfer
- Automatic reconnection handling

### Error Handling
- Connection state monitoring
- Automatic retry mechanisms
- Graceful error recovery

## Browser Compatibility

- Chrome 56+
- Firefox 52+
- Safari 11+
- Edge 79+

## Security Considerations

- Files are transferred directly between peers (not stored on server)
- Signaling server only facilitates connection setup
- No file content passes through the server
- HTTPS recommended for production use

## Development

To run in development mode with auto-restart:
```bash
npm run dev
```

## License

MIT License - feel free to use and modify as needed.