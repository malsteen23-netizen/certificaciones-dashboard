const { Pool } = require('pg');

const pgPool = new Pool({
    connectionString: 'postgresql://postgres.xbzjncyidoomhpyojnnc:Destrukjhon23.@aws-1-us-west-2.pooler.supabase.com:5432/postgres',
    ssl: { rejectUnauthorized: false }
});

const createTableQuery = `
CREATE TABLE IF NOT EXISTS activos_informaticos (
    id SERIAL PRIMARY KEY,
    serie VARCHAR(100) UNIQUE NOT NULL,
    marca_modelo VARCHAR(150),
    procesador VARCHAR(100),
    memoria VARCHAR(50),
    almacenamiento VARCHAR(100),
    sistema_operativo VARCHAR(100),
    hostname VARCHAR(100),
    area VARCHAR(100),
    ip VARCHAR(50),
    estado VARCHAR(50), 
    usuario VARCHAR(100),
    comentarios TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
`;

async function migrate() {
    try {
        console.log("Creando tabla activos_informaticos...");
        await pgPool.query(createTableQuery);
        console.log("Tabla creada exitosamente.");
    } catch (err) {
        console.error("Error al crear la tabla:", err);
    } finally {
        await pgPool.end();
    }
}

migrate();
