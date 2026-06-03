const mysql = require('mysql2/promise');
const { Pool } = require('pg');

async function migrate() {
    const supabaseUrl = 'postgresql://postgres.xbzjncyidoomhpyojnnc:Destrukjhon23.@aws-1-us-west-2.pooler.supabase.com:5432/postgres';
    
    console.log('Connecting to Supabase...');
    const pgPool = new Pool({
        connectionString: supabaseUrl,
        ssl: { rejectUnauthorized: false }
    });

    console.log('Connecting to local MySQL...');
    const mysqlPool = await mysql.createPool({
        host: 'localhost',
        port: 3306,
        user: 'root',
        password: '591318',
        database: 'certificaciones'
    });

    try {
        // 1. Usuarios
        console.log('Migrating usuarios...');
        const [usuarios] = await mysqlPool.query('SELECT * FROM usuarios');
        for (const u of usuarios) {
            await pgPool.query(
                `INSERT INTO usuarios (username, password_hash, role, nombre, created_at) 
                 VALUES ($1, $2, $3, $4, $5)
                 ON CONFLICT (username) DO UPDATE SET password_hash = EXCLUDED.password_hash, role = EXCLUDED.role, nombre = EXCLUDED.nombre`,
                [u.username, u.password_hash, u.role, u.nombre, u.created_at]
            );
        }
        console.log(`Migrated ${usuarios.length} usuarios.`);

        // 2. Tecnicos
        console.log('Migrating tecnicos...');
        const [tecnicos] = await mysqlPool.query('SELECT * FROM tecnicos');
        for (const t of tecnicos) {
            await pgPool.query(
                `INSERT INTO tecnicos (usuario, nombre_completo, email, especialidad, estado, foto_url) 
                 VALUES ($1, $2, $3, $4, $5, $6)
                 ON CONFLICT (usuario) DO NOTHING`,
                [t.usuario, t.nombre_completo, t.email, t.especialidad, t.estado, t.foto_url]
            );
        }
        console.log(`Migrated ${tecnicos.length} tecnicos.`);

        // 3. Cursos
        console.log('Migrating cursos...');
        const [cursos] = await mysqlPool.query('SELECT * FROM cursos');
        for (const c of cursos) {
            await pgPool.query(
                `INSERT INTO cursos (codigo_curso, nombre_curso, tipo, modelo_asunto, creditos_ceu) 
                 VALUES ($1, $2, $3, $4, $5)
                 ON CONFLICT (codigo_curso) DO NOTHING`,
                [c.codigo_curso, c.nombre_curso, c.tipo, c.modelo_asunto, c.creditos_ceu]
            );
        }
        console.log(`Migrated ${cursos.length} cursos.`);

        // 4. Historial Capacitaciones
        console.log('Migrating historial_capacitaciones...');
        const [historial] = await mysqlPool.query('SELECT * FROM historial_capacitaciones');
        
        for (const h of historial) {
            // Need to fix potential missing foreign keys (orphan records in MySQL not caught if constraint was disabled)
            try {
                await pgPool.query(
                    `INSERT INTO historial_capacitaciones (codigo_curso, usuario, estado, puntaje, tiempo_total, fecha_inscrito, fecha_finalizacion, anio, mes) 
                     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
                    [h.codigo_curso, h.usuario, h.estado, h.puntaje, h.tiempo_total, h.fecha_inscrito, h.fecha_finalizacion, h.anio, h.mes]
                );
            } catch (err) {
                console.error(`Skipped historial record for user ${h.usuario} course ${h.codigo_curso} due to error: ${err.message}`);
            }
        }
        console.log(`Migrated ${historial.length} historial records (some may have been skipped if orphans).`);

        console.log('Migration completed successfully!');
    } catch (err) {
        console.error('Migration failed:', err);
    } finally {
        await pgPool.end();
        await mysqlPool.end();
    }
}

migrate();
