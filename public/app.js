const socket = io();

// DOM Elements
const screenStart = document.getElementById('screen-start');
const screenUpload = document.getElementById('screen-upload');
const screenSuccess = document.getElementById('screen-success');
const screenDownloadProgress = document.getElementById('screen-download-progress');
const screenDownloadSuccess = document.getElementById('screen-download-success');
const toastEl = document.getElementById('toast');

const tabSend = document.getElementById('tab-send');
const tabReceive = document.getElementById('tab-receive');

const fileInput = document.getElementById('file-input');
const uploadBar = document.getElementById('upload-bar');
const uploadPercent = document.getElementById('upload-percent');
const generatedCodeEl = document.getElementById('generated-code');
const codeInput = document.getElementById('code-input');
const downloadBar = document.getElementById('download-bar');
const downloadPercent = document.getElementById('download-percent');

let currentFile = null;
let receivedChunks = [];

// --- TABS LOGIC ---
function showTab(tabName) {
    if (tabName === 'send') {
        tabSend.classList.remove('hidden');
        tabReceive.classList.add('hidden');
        document.querySelectorAll('.nav-tab')[0].classList.add('active');
        document.querySelectorAll('.nav-tab')[1].classList.remove('active');
    } else {
        tabSend.classList.add('hidden');
        tabReceive.classList.remove('hidden');
        document.querySelectorAll('.nav-tab')[0].classList.remove('active');
        document.querySelectorAll('.nav-tab')[1].classList.add('active');
    }
}

// --- NAVIGATION ---
function showScreen(screen) {
    document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
    screen.classList.add('active');
}

function goHome() {
    resetUpload();
    resetDownload();
    showScreen(screenStart);
    showTab('send'); // Default to send
}

function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.remove('hidden');
    setTimeout(() => toastEl.classList.add('hidden'), 3000);
}

// --- UPLOAD LOGIC ---
fileInput.addEventListener('change', (e) => {
    if (e.target.files.length) handleFileSelection(e.target.files[0]);
});

function handleFileSelection(file) {
    currentFile = file;
    showScreen(screenUpload);

    // Simulate connection delay for effect
    setTimeout(() => {
        socket.emit('start-upload', { name: file.name, size: file.size, type: file.type });
    }, 500);
}

socket.on('upload-approved', ({ code }) => {
    const chunkSize = 1024 * 64; // 64KB
    let offset = 0;
    const reader = new FileReader();

    reader.onload = (e) => {
        socket.emit('upload-chunk', { code, chunk: e.target.result });
        offset += chunkSize;
        if (offset < currentFile.size) {
            readNextChunk();
        }
    };

    const readNextChunk = () => {
        const slice = currentFile.slice(offset, offset + chunkSize);
        reader.readAsArrayBuffer(slice);
    };

    readNextChunk(); // Start loop
    generatedCodeEl.textContent = code;
});

socket.on('upload-progress', ({ percent }) => {
    uploadBar.style.width = percent + '%';
    uploadPercent.textContent = percent + '%';
});

socket.on('upload-complete', () => {
    showToast('Archivo subido correctamente');
    showScreen(screenSuccess);
});

function copyCode() {
    navigator.clipboard.writeText(generatedCodeEl.textContent);
    showToast('Enlace copiado al portapapeles');
}

function resetUpload() {
    currentFile = null;
    fileInput.value = '';
    uploadBar.style.width = '0%';
    uploadPercent.textContent = '0%';
}

// --- DOWNLOAD LOGIC ---
function startDownload() {
    const code = codeInput.value.trim().toUpperCase();
    if (code.length !== 6) return showToast('Código inválido (debe ser de 6 caracteres)');

    receivedChunks = [];
    showScreen(screenDownloadProgress);
    socket.emit('request-file', code);
}

socket.on('file-metadata', (metadata) => {
    currentFile = metadata;
    downloadBar.style.width = '0%';
    downloadPercent.textContent = '0%';
});

socket.on('download-chunk', ({ chunk, offset, total }) => {
    receivedChunks.push(chunk);
    const currentSize = receivedChunks.reduce((acc, c) => acc + c.byteLength, 0);
    const p = Math.round((currentSize / total) * 100);

    downloadBar.style.width = p + '%';
    downloadPercent.textContent = p + '%';
});

socket.on('download-complete', () => {
    const blob = new Blob(receivedChunks, { type: currentFile.type });
    const url = URL.createObjectURL(blob);

    const a = document.createElement('a');
    a.href = url;
    a.download = currentFile.name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    showScreen(screenDownloadSuccess);
});

socket.on('error', (msg) => {
    showToast(msg);
    goHome();
});
socket.on('error-file-not-found', () => {
    showToast('Archivo no encontrado o expirado.');
    goHome();
});

function resetDownload() {
    codeInput.value = '';
    receivedChunks = [];
    downloadBar.style.width = '0%';
    downloadPercent.textContent = '0%';
}

// --- MENU LOGIC ---
function toggleMenu() {
    const menu = document.getElementById('main-menu');
    menu.classList.toggle('hidden');
}

// Close menu when clicking outside
document.addEventListener('click', (e) => {
    const menu = document.getElementById('main-menu');
    const icon = document.querySelector('.card-header svg[onclick="toggleMenu()"]');

    // If menu is open and click is NOT on menu AND NOT on icon
    if (!menu.classList.contains('hidden') && !menu.contains(e.target) && e.target !== icon && !icon.contains(e.target)) {
        menu.classList.add('hidden');
    }
});

// Mobile optimizations
document.addEventListener('DOMContentLoaded', () => {
    // Prevent zoom on input focus for iOS
    const inputs = document.querySelectorAll('input[type="text"]');
    inputs.forEach(input => {
        input.addEventListener('focus', () => {
            if (window.innerWidth < 768) {
                document.querySelector('meta[name="viewport"]').setAttribute('content', 
                    'width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no');
            }
        });
        
        input.addEventListener('blur', () => {
            if (window.innerWidth < 768) {
                document.querySelector('meta[name="viewport"]').setAttribute('content', 
                    'width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no');
            }
        });
    });

    // Touch feedback for buttons
    const buttons = document.querySelectorAll('.btn-tn, .nav-tab, .circle-upload');
    buttons.forEach(button => {
        button.addEventListener('touchstart', () => {
            button.style.transform = 'scale(0.98)';
        });
        
        button.addEventListener('touchend', () => {
            setTimeout(() => {
                button.style.transform = '';
            }, 100);
        });
    });
});
