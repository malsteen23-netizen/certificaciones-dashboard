const { Pool } = require('pg');
const pool = new Pool({
    connectionString: 'postgresql://postgres.xbzjncyidoomhpyojnnc:Destrukjhon23.@aws-1-us-west-2.pooler.supabase.com:5432/postgres',
    ssl: { rejectUnauthorized: false }
});

async function run() {
    try {
        const users = await pool.query("SELECT username FROM usuarios");
        console.log("Current users:", users.rows.map(r => r.username));
        
        const res = await pool.query("UPDATE usuarios SET role = 'admin' WHERE LOWER(username) = 'kroman'");
        console.log(`Update successful. Rows affected: ${res.rowCount}`);
    } catch (e) {
        console.error(e);
    } finally {
        pool.end();
    }
}
run();
