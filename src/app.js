const express = require('express');
const fs = require('fs');
const path = require('path');
const cors = require('cors');
const authRoutes = require('./routes/authRoutes');
const userRoutes = require('./routes/userRoutes');
const resourceRoutes = require('./routes/resourceRoutes');
const borrowRoutes = require('./routes/borrowRoutes');

const app = express();

const publicDir = path.join(__dirname, '..', 'public');
const clientDist = path.join(__dirname, '..', 'client', 'dist');
const hasReactBuild = fs.existsSync(path.join(clientDist, 'index.html'));

function serveIndexWithApiBase(req, res) {
  try {
    const htmlPath = path.join(publicDir, 'index.html');
    let html = fs.readFileSync(htmlPath, 'utf8');
    const host = req.get('host') || `127.0.0.1:${process.env.PORT || 3000}`;
    const proto = req.protocol === 'https' ? 'https' : 'http';
    const base = `${proto}://${host}`;
    html = html.replace(
      '<meta name="api-base" content="" />',
      `<meta name="api-base" content="${base}" />`
    );
    res.type('html').send(html);
  } catch (e) {
    console.error('serveIndexWithApiBase', e);
    res.status(500).send('Failed to load index.html');
  }
}

// CORS：與 credentials 並用時不能用 origin: '*'（瀏覽器會拒絕）。開發環境反射請求來源。
app.use(cors({
  origin: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  exposedHeaders: ['X-Library-Text-Preview', 'X-Library-Borrow-Required'],
  credentials: true
}));

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// API before static so PUT/PATCH under /api are never shadowed by the public file server
app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/resources', resourceRoutes);
app.use('/api/borrow', borrowRoutes);

app.get('/health', (req, res) => {
  res.json({ status: 'OK', timestamp: new Date() });
});

/** Original single-page UI (vanilla JS): always available at /classic */
app.get('/classic', serveIndexWithApiBase);
app.get('/classic/index.html', serveIndexWithApiBase);

/**
 * Root: serve React (Vite build) when `client/dist` exists; otherwise legacy index with api-base injection.
 */
if (hasReactBuild) {
  const sendReactIndex = (req, res) => {
    res.sendFile(path.join(clientDist, 'index.html'));
  };
  app.get('/', sendReactIndex);
  app.get('/index.html', sendReactIndex);
  app.use(express.static(clientDist));
} else {
  app.get('/', serveIndexWithApiBase);
  app.get('/index.html', serveIndexWithApiBase);
}

app.use(express.static(publicDir));

// 404 handler
app.use((req, res) => {
  res.status(404).json({ error: 'Route not found' });
});

// Error handler
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({ error: 'Something went wrong!' });
});

module.exports = app;
