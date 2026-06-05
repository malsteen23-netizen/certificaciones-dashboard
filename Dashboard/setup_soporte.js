const { Pool } = require('pg');

const pgPool = new Pool({
    connectionString: 'postgresql://postgres.xbzjncyidoomhpyojnnc:Destrukjhon23.@aws-1-us-west-2.pooler.supabase.com:5432/postgres',
    ssl: { rejectUnauthorized: false }
});

const setupQueries = `
    CREATE TABLE IF NOT EXISTS proyectos_soporte (
        id SERIAL PRIMARY KEY,
        titulo VARCHAR(255) NOT NULL,
        descripcion TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS trabajos_soporte (
        id SERIAL PRIMARY KEY,
        proyecto_id INT NOT NULL REFERENCES proyectos_soporte(id) ON DELETE CASCADE,
        tecnico_usuario VARCHAR(50) NOT NULL,
        equipo_serie VARCHAR(100) NOT NULL,
        tipo_trabajo JSONB NOT NULL,
        ticket_serie VARCHAR(100),
        ticket_fecha DATE,
        fecha_trabajo DATE NOT NULL,
        descripcion TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
`;

async function runSetup() {
    try {
        console.log('Creando tablas...');
        await pgPool.query(setupQueries);
        console.log('Tablas creadas con éxito.');
        process.exit(0);
    } catch (err) {
        console.error('Error creando tablas:', err);
        process.exit(1);
    }
}

runSetup();
