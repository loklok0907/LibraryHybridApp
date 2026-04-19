const pool = require('./src/config/database');

async function testConnection() {
  try {
    const result = await pool.query('SELECT NOW() as current_time, current_database() as db_name');
    console.log('✅ Database connected successfully!');
    console.log('📅 Current time:', result.rows[0].current_time);
    console.log('🗄️  Database name:', result.rows[0].db_name);
    
    // 检查表是否存在
    const tables = await pool.query(`
      SELECT table_name 
      FROM information_schema.tables 
      WHERE table_schema = 'public' 
      AND table_type = 'BASE TABLE'
    `);
    
    console.log('📋 Tables in database:', tables.rows.map(t => t.table_name).join(', '));
    
    process.exit(0);
  } catch (error) {
    console.error('❌ Database connection failed!');
    console.error('Error message:', error.message);
    process.exit(1);
  }
}

testConnection();
