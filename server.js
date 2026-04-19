require('dotenv').config();
const app = require('./src/app');
const os = require('os');
const pool = require('./src/config/database');

const PORT = process.env.PORT || 3000;

// Get local IP addresses
function getLocalIPs() {
  const interfaces = os.networkInterfaces();
  const ips = [];
  
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name]) {
      // Skip internal IP and non-IPv4
      if (iface.family === 'IPv4' && !iface.internal) {
        ips.push(iface.address);
      }
    }
  }
  return ips;
}

app.listen(PORT, '0.0.0.0', () => {
  console.log('🚀 Library Management System Backend Started');
  console.log(`📍 Local access: http://localhost:${PORT}`);
  
  const ips = getLocalIPs();
  ips.forEach(ip => {
    console.log(`📱 Mobile access: http://${ip}:${PORT}`);
  });

  pool
    .query('SELECT COUNT(*)::int AS c FROM resources')
    .then(({ rows }) => {
      const c = rows[0]?.c ?? 0;
      if (c === 0) {
        console.warn('\n⚠️  Database has no books (resources table is empty). The catalog will show 0 items.');
        console.warn('   Fix: run  npm run seed   (or load library_data.sql with psql). See README.\n');
      }
    })
    .catch((err) => {
      console.warn('Could not verify catalog data:', err.message || err);
    });
});