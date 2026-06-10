const { Pool } = require('pg');

const pool = new Pool({
    connectionString: 'postgresql://postgres.xbzjncyidoomhpyojnnc:Destrukjhon23.@aws-1-us-west-2.pooler.supabase.com:5432/postgres',
    ssl: { rejectUnauthorized: false }
});

async function alterTable() {
    try {
        console.log('Adding estado column to trabajos_soporte...');
        await pool.query("ALTER TABLE trabajos_soporte ADD COLUMN IF NOT EXISTS estado VARCHAR(50) DEFAULT 'Asignado';");
        console.log('Column added successfully.');
    } catch (err) {
        console.error('Error adding column:', err);
    } finally {
        pool.end();
    }
}

alterTable();
