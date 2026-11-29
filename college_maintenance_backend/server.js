const express = require('express');
const cors = require('cors');
const path = require('path');
const config = require('./config/constants');
const { testConnection } = require('./config/db');

// Route modules
const authRoutes = require('./routes/authRoutes');
const systemRoutes = require('./routes/systemRoutes');
const qrRoutes = require('./routes/qrRoutes');
const agentRoutes = require('./routes/agentRoutes');
const maintenanceRoutes = require('./routes/maintenanceRoutes');
const checklistRoutes = require('./routes/checklistRoutes');

const app = express();

// Global Middleware
app.use(cors({ origin: '*', methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'] }));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Subdirectory prefixes supported for flexible reverse-proxy deployments
const SUBDIR_PREFIXES = [
  '',
  '/service-engineer',
  '/service_engineer',
  '/service_engineer/college_maintenance_backend',
  '/service-engineer/college_maintenance_backend'
];

SUBDIR_PREFIXES.forEach(prefix => {
  // Static Assets
  app.use(prefix + '/assets', express.static(path.join(__dirname, 'assets')));
  app.use(prefix + '/js', express.static(path.join(__dirname, 'public', 'js')));
  app.use(prefix, express.static(path.join(__dirname, 'public')));

  // API Routes
  app.use(prefix + '/api/auth', authRoutes);
  app.use(prefix + '/api/systems', systemRoutes);
  app.use(prefix + '/api/qr', qrRoutes);
  app.use(prefix + '/api/agents', agentRoutes);
  app.use(prefix + '/api/maintenance', maintenanceRoutes);
  app.use(prefix + '/api/checklist', checklistRoutes);

  // Health check endpoint
  app.get(prefix + '/api/health', (req, res) => {
    res.json({
      status: 'online',
      app: config.APP_NAME,
      version: config.APP_VERSION,
      prefix: prefix || '/',
      timestamp: new Date().toISOString(),
    });
  });

  // Admin Dashboard routes
  app.get([prefix + '/', prefix + '/admin', prefix + '/admin/login'], (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'login.html'));
  });
  app.get(prefix + '/admin/dashboard', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'dashboard.html'));
  });
  app.get(prefix + '/admin/systems', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'systems.html'));
  });
  app.get(prefix + '/admin/agents', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'agents.html'));
  });
  app.get(prefix + '/admin/reports', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'reports.html'));
  });
  app.get(prefix + '/admin/checklists', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'checklists.html'));
  });
  app.get(prefix + '/admin/qr-print', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'qr_print.html'));
  });
});

// Error handling middleware
app.use((err, req, res, next) => {
  console.error('[Global Error Handler]', err);
  res.status(500).json({ success: false, error: 'Internal Server Error' });
});

// Start Server
const PORT = config.PORT;
app.listen(PORT, async () => {
  console.log(`=======================================================`);
  console.log(`🚀 ${config.APP_NAME} Server (Node.js/Express)`);
  console.log(`📡 Listening on http://localhost:${PORT}`);
  console.log(`🌐 Admin Dashboard: http://localhost:${PORT}/admin`);
  console.log(`=======================================================`);
  
  // Test MySQL connection
  await testConnection();
});
