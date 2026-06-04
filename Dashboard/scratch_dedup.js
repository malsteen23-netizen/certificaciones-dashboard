const { Pool } = require('pg');
const pgPool = new Pool({
    connectionString: 'postgresql://postgres.xbzjncyidoomhpyojnnc:Destrukjhon23.@aws-1-us-west-2.pooler.supabase.com:5432/postgres',
    ssl: { rejectUnauthorized: false }
});

async function run() {
    try {
        console.log('Deleting duplicates...');
        await pgPool.query(`
            DELETE FROM historial_capacitaciones
            WHERE id_capacitacion IN (
                SELECT id_capacitacion
                FROM (
                    SELECT id_capacitacion,
                           ROW_NUMBER() OVER(PARTITION BY usuario, codigo_curso ORDER BY fecha_finalizacion DESC NULLS LAST, id_capacitacion DESC) as row_num
                    FROM historial_capacitaciones
                ) t
                WHERE t.row_num > 1
            );
        `);
        console.log('Duplicates deleted.');

        console.log('Adding UNIQUE constraint...');
        await pgPool.query('ALTER TABLE historial_capacitaciones ADD CONSTRAINT unq_usuario_curso UNIQUE (usuario, codigo_curso);');
        console.log('Constraint added.');

        console.log('Updating sp_registrar_capacitacion function...');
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
                    VALUES (p_usuario, p_codigo, COALESCE(p_estado, 'COMPLETADO'), p_puntaje, p_tiempo, p_fecha)
                    ON CONFLICT (usuario, codigo_curso) DO UPDATE SET 
                        estado = EXCLUDED.estado, 
                        puntaje = EXCLUDED.puntaje, 
                        tiempo_total = EXCLUDED.tiempo_total, 
                        fecha_finalizacion = EXCLUDED.fecha_finalizacion;
                    
                    result_code := 0;
                    message := 'Curso creado y asignado con exito';
                    RETURN;
                END IF;
            ELSE
                INSERT INTO tecnicos (usuario, nombre_completo) VALUES (p_usuario, p_usuario)
                ON CONFLICT DO NOTHING;
                
                INSERT INTO historial_capacitaciones (usuario, codigo_curso, estado, puntaje, tiempo_total, fecha_finalizacion)
                VALUES (p_usuario, p_codigo, COALESCE(p_estado, 'COMPLETADO'), p_puntaje, p_tiempo, p_fecha)
                ON CONFLICT (usuario, codigo_curso) DO UPDATE SET 
                    estado = EXCLUDED.estado, 
                    puntaje = EXCLUDED.puntaje, 
                    tiempo_total = EXCLUDED.tiempo_total, 
                    fecha_finalizacion = EXCLUDED.fecha_finalizacion;
                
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
        console.log('Function updated.');

    } catch (e) {
        console.error('Error:', e);
    } finally {
        pgPool.end();
    }
}
run();
