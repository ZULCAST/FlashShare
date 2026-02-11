const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');
const crypto = require('crypto');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
    maxHttpBufferSize: 1e8 // Allow uploads up to 100MB per chunk if needed (default implies smaller, but let's be safe for large files)
});

// Middleware
app.use(express.static(path.join(__dirname, 'public')));

// In-memory storage
// Format: { [CODE]: { id, buffer, metadata, timer } }
const fileStorage = {};
const STORAGE_LIMIT_MS = 5 * 60 * 1000; // 5 minutes

// Helper to generate 6-char code
function generateCode() {
    return crypto.randomBytes(3).toString('hex').toUpperCase();
}

io.on('connection', (socket) => {
    console.log('User connected:', socket.id);

    // --- UPLOAD FLOW ---
    socket.on('start-upload', (metadata) => {
        const code = generateCode();

        fileStorage[code] = {
            id: socket.id,
            buffer: [], // Array of buffers (chunks)
            totalSize: metadata.size,
            receivedSize: 0,
            metadata: metadata,
            complete: false,
            timer: setTimeout(() => deleteFile(code), STORAGE_LIMIT_MS)
        };

        socket.emit('upload-approved', { code });
    });

    socket.on('upload-chunk', ({ code, chunk }) => {
        const file = fileStorage[code];
        if (!file) return;

        file.buffer.push(chunk);
        file.receivedSize += chunk.byteLength;

        // Progress update to uploader
        socket.emit('upload-progress', {
            percent: Math.round((file.receivedSize / file.totalSize) * 100)
        });

        if (file.receivedSize >= file.totalSize) {
            file.complete = true;
            // Merge chunks into one buffer for easier serving
            // Note: For very large files, Buffer.concat might be heavy on memory.
            // For a demo/prototype, this is acceptable.
            // If larger, stream directly.
            try {
                file.finalBuffer = Buffer.concat(file.buffer);
                file.buffer = null; // Free the array
                socket.emit('upload-complete');
                console.log(`File uploaded: ${code} (${file.totalSize} bytes)`);
            } catch (err) {
                console.error("Buffer concat error:", err);
                socket.emit('error', 'File too large for memory processing.');
                deleteFile(code);
            }
        }
    });

    // --- DOWNLOAD FLOW ---
    socket.on('request-file', (code) => {
        const file = fileStorage[code];

        if (!file) {
            socket.emit('error-file-not-found');
            return;
        }

        if (!file.complete) {
            socket.emit('error', 'File is not fully uploaded yet.');
            return;
        }

        socket.emit('file-metadata', file.metadata);

        // Stream the file back to the downloader in chunks
        const chunkSize = 1024 * 64; // 64KB chunks
        let offset = 0;

        const sendChunk = () => {
            if (offset < file.finalBuffer.length) {
                const end = Math.min(offset + chunkSize, file.finalBuffer.length);
                const chunk = file.finalBuffer.slice(offset, end);

                socket.emit('download-chunk', {
                    chunk,
                    offset,
                    total: file.finalBuffer.length
                });

                offset += chunkSize;

                // Allow event loop to breathe
                setImmediate(sendChunk);
            } else {
                socket.emit('download-complete');
                // Auto-delete after successful download? Or keep for 5 mins?
                // Prompt says: "El archivo se elimina automáticamente cuando termina la descarga o después de 5 minutos."
                deleteFile(code);
            }
        };

        sendChunk();
    });

    socket.on('disconnect', () => {
        console.log('User disconnected:', socket.id);
    });
});

function deleteFile(code) {
    if (fileStorage[code]) {
        clearTimeout(fileStorage[code].timer);
        delete fileStorage[code];
        console.log(`File deleted/cleaned: ${code}`);
    }
}

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(`🚀 Servidor listo en http://localhost:${PORT}`);
});
