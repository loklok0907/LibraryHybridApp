const pool = require('./src/config/database');
const bcrypt = require('bcryptjs');

async function testLogin() {
  try {
    const email = 'admin@library.com';
    const password = '123456';

    const result = await pool.query('SELECT * FROM users WHERE LOWER(email) = LOWER($1)', [email]);
    const user = result.rows[0];

    if (!user) {
      console.log('❌ User not found');
      return;
    }

    console.log('✅ User found:', user.user_id, user.username, user.email);
    console.log('📝 Stored hash:', user.password_hash);

    const isValid = await bcrypt.compare(password, user.password_hash);
    console.log('🔐 Password valid:', isValid);

    if (isValid) {
      console.log('✅ Login would succeed!');
    } else {
      console.log('❌ Login would fail - wrong password');
    }
  } catch (error) {
    console.error('Error:', error.message);
  }
  process.exit();
}

testLogin();
