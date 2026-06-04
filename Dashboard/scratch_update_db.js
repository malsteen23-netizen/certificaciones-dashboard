const { Pool } = require('pg');
const pgPool = new Pool({
    connectionString: 'postgresql://postgres.xbzjncyidoomhpyojnnc:Destrukjhon23.@aws-1-us-west-2.pooler.supabase.com:5432/postgres',
    ssl: { rejectUnauthorized: false }
});

async function updateDb() {
    try {
        console.log('Updating functions...');
        await pgPool.query('DROP FUNCTION IF EXISTS sp_get_historial_reciente(integer);');
        await pgPool.query('DROP FUNCTION IF EXISTS sp_registrar_capacitacion(varchar, varchar, varchar, integer, time without time zone, date, varchar, varchar, varchar, varchar);');
        // Let's drop both integer and numeric versions just in case
        await pgPool.query('DROP FUNCTION IF EXISTS sp_registrar_capacitacion(varchar, varchar, varchar, numeric, time without time zone, date, varchar, varchar, varchar, varchar);');
        
        await pgPool.query(`
        CREATE OR REPLACE FUNCTION sp_get_historial_reciente(p_limit INT DEFAULT 100)
        RETURNS TABLE (
            id_capacitacion INT, usuario VARCHAR, nombre_curso VARCHAR, tipo VARCHAR, estado VARCHAR, puntaje NUMERIC(5,2), tiempo_total TIME, fecha_finalizacion DATE
        ) AS $$
        BEGIN
            RETURN QUERY
            SELECT h.id_capacitacion, h.usuario, c.nombre_curso, c.tipo, h.estado, h.puntaje, h.tiempo_total, h.fecha_finalizacion
            FROM historial_capacitaciones h
            INNER JOIN cursos c ON h.codigo_curso = c.codigo_curso
            ORDER BY h.fecha_finalizacion DESC
            LIMIT p_limit;
        END;
        $$ LANGUAGE plpgsql;
        `);

        await pgPool.query(`
        CREATE OR REPLACE FUNCTION sp_registrar_capacitacion(
            p_usuario VARCHAR, p_codigo VARCHAR, p_estado VARCHAR,
            p_puntaje NUMERIC, p_tiempo TIME, p_fecha DATE,
            p_nombre_curso VARCHAR, p_tipo VARCHAR, p_modelo VARCHAR, p_creditos VARCHAR,
            OUT result_code INT, OUT message VARCHAR
        ) AS $$
        DECLARE
            v_curso_existe BOOLEAN;
        BEGIN
            SELECT EXISTS(SELECT 1 FROM cursos WHERE codigo_curso = p_codigo) INTO v_curso_existe;

            IF NOT v_curso_existe THEN
                IF p_nombre_curso IS NULL OR p_nombre_curso = '' THEN
                    result_code := 1;
                    message := 'El curso no existe. Por favor proporcione los detalles del curso.';
                    RETURN;
                ELSE
                    INSERT INTO cursos (codigo_curso, nombre_curso, tipo, modelo_asunto, creditos_ceu)
                    VALUES (p_codigo, p_nombre_curso, p_tipo, p_modelo, p_creditos)
                    ON CONFLICT DO NOTHING;
                    
                    INSERT INTO tecnicos (usuario, nombre_completo) VALUES (p_usuario, p_usuario)
                    ON CONFLICT DO NOTHING;
                    
                    INSERT INTO historial_capacitaciones (usuario, codigo_curso, estado, puntaje, tiempo_total, fecha_finalizacion)
                    VALUES (p_usuario, p_codigo, COALESCE(p_estado, 'COMPLETADO'), p_puntaje, p_tiempo, p_fecha);
                    
                    result_code := 0;
                    message := 'Curso creado y asignado con exito';
                    RETURN;
                END IF;
            ELSE
                INSERT INTO tecnicos (usuario, nombre_completo) VALUES (p_usuario, p_usuario)
                ON CONFLICT DO NOTHING;
                
                INSERT INTO historial_capacitaciones (usuario, codigo_curso, estado, puntaje, tiempo_total, fecha_finalizacion)
                VALUES (p_usuario, p_codigo, COALESCE(p_estado, 'COMPLETADO'), p_puntaje, p_tiempo, p_fecha);
                
                result_code := 0;
                message := 'Curso asignado con exito';
                RETURN;
            END IF;
        EXCEPTION WHEN OTHERS THEN
            result_code := 2;
            message := 'Error interno en la transaccion: ' || SQLERRM;
            RETURN;
        END;
        $$ LANGUAGE plpgsql;
        `);
        console.log('Update complete.');
    } catch (err) {
        console.error('Error:', err);
    } finally {
        pgPool.end();
    }
}
updateDb();
