const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');

const pgPool = new Pool({
    connectionString: 'postgresql://postgres.xbzjncyidoomhpyojnnc:Destrukjhon23.@aws-1-us-west-2.pooler.supabase.com:5432/postgres',
    ssl: { rejectUnauthorized: false }
});

async function setup() {
    try {
        console.log('Leyendo esquema...');
        const schema = fs.readFileSync(path.join(__dirname, 'db_inventory_schema.sql'), 'utf-8');
        
        console.log('Ejecutando esquema en Supabase...');
        await pgPool.query(schema);
        console.log('Esquema del inventario creado exitosamente.');
        
    } catch (error) {
        console.error('Error configurando la base de datos de inventario:', error);
    } finally {
        await pgPool.end();
    }
}

setup();
