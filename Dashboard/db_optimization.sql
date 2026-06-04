-- ============================================================
-- SCRIPT DE OPTIMIZACIÓN DE BASE DE DATOS - CERTIFICACIONES
-- ============================================================
-- Cubre: índices, procedimientos almacenados, vistas y trigger
-- Generado para MySQL 8.x / MariaDB 10.4+
-- ============================================================

USE certificaciones;

-- ============================================================
-- 1. ÍNDICES ADICIONALES
-- ============================================================

-- 1.1 Índice en cursos.nombre_curso  → acelera ORDER BY nombre_curso ASC
--     (la consulta /api/cursos hace full scan + filesort actualmente)
CREATE INDEX IF NOT EXISTS idx_cursos_nombre
    ON cursos (nombre_curso);

-- 1.2 Índice en cursos.tipo  → acelera el GROUP BY de gráfico-tipos
CREATE INDEX IF NOT EXISTS idx_cursos_tipo
    ON cursos (tipo);

-- 1.3 Índice en tecnicos.nombre_completo → acelera ORDER BY nombre_completo ASC
CREATE INDEX IF NOT EXISTS idx_tecnicos_nombre
    ON tecnicos (nombre_completo);

-- 1.4 Índice en historial_capacitaciones(fecha_finalizacion, usuario, codigo_curso)
--     → cubre el ORDER BY fecha_finalizacion DESC del historial general
--       y lo hace covering index para los JOINs
CREATE INDEX IF NOT EXISTS idx_hist_fecha_usuario_curso
    ON historial_capacitaciones (fecha_finalizacion DESC, usuario, codigo_curso);

-- 1.5 Índice compuesto (usuario, fecha_finalizacion) en historial
--     → acelera la consulta de PERFIL de técnico (filtra usuario + ordena fecha)
CREATE INDEX IF NOT EXISTS idx_hist_usuario_fecha
    ON historial_capacitaciones (usuario, fecha_finalizacion DESC);

-- 1.6 Índice compuesto (estado, usuario) ya existe → no se duplica
-- 1.7 FK historial → cursos ya existe (fk_historial_curso)
-- 1.8 FK historial → tecnicos ya existe (fk_historial_tecnico)

-- ============================================================
-- 2. VISTAS MATERIALIZADAS (VISTAS NORMALES)
-- ============================================================

-- 2.1 Vista: resumen_tecnicos_completados
--     Utilizada por /api/grafico-tecnicos
--     Evita recalcular COUNT en cada request
DROP VIEW IF EXISTS v_cursos_completados_por_tecnico;
CREATE VIEW v_cursos_completados_por_tecnico AS
    SELECT
        h.usuario,
        COUNT(*) AS cursos_completados,
        ROUND(AVG(h.puntaje), 2) AS promedio_puntaje
    FROM historial_capacitaciones h
    WHERE h.estado = 'COMPLETADO'
    GROUP BY h.usuario;

-- 2.2 Vista: distribución de cursos por tipo
--     Utilizada por /api/grafico-tipos
DROP VIEW IF EXISTS v_cursos_por_tipo;
CREATE VIEW v_cursos_por_tipo AS
    SELECT
        IF(c.tipo IS NULL OR c.tipo = '', 'Sin Tipo', c.tipo) AS tipo,
        COUNT(*) AS total
    FROM historial_capacitaciones h
    INNER JOIN cursos c ON h.codigo_curso = c.codigo_curso
    GROUP BY c.tipo
    ORDER BY total DESC;

-- 2.3 Vista: KPIs globales
--     Utilizada por /api/kpis
DROP VIEW IF EXISTS v_kpis_globales;
CREATE VIEW v_kpis_globales AS
    SELECT
        COUNT(DISTINCT h.usuario)      AS total_tecnicos,
        COUNT(DISTINCT h.codigo_curso) AS total_cursos,
        COUNT(*)                       AS total_capacitaciones,
        ROUND(AVG(h.puntaje), 2)       AS promedio_global
    FROM historial_capacitaciones h;

-- 2.4 Vista: historial reciente con datos de curso (últimas 100 filas)
--     Utilizada por /api/historial
DROP VIEW IF EXISTS v_historial_reciente;
CREATE VIEW v_historial_reciente AS
    SELECT
        h.id_capacitacion,
        h.usuario,
        c.nombre_curso,
        c.tipo,
        h.estado,
        h.puntaje,
        h.tiempo_total,
        h.fecha_finalizacion
    FROM historial_capacitaciones h
    INNER JOIN cursos c ON h.codigo_curso = c.codigo_curso
    ORDER BY h.fecha_finalizacion DESC
    LIMIT 100;

-- 2.5 Vista: perfil completo de técnico (join info + stats por usuario)
--     Permite que el stored procedure la use
DROP VIEW IF EXISTS v_perfil_tecnico_stats;
CREATE VIEW v_perfil_tecnico_stats AS
    SELECT
        t.usuario,
        t.nombre_completo,
        t.email,
        t.especialidad,
        t.estado,
        t.foto_url,
        COUNT(h.id_capacitacion)                                         AS total_cursos,
        SUM(h.estado = 'COMPLETADO')                                     AS completados,
        ROUND(AVG(CASE WHEN h.estado = 'COMPLETADO' THEN h.puntaje END), 1) AS promedio,
        (SELECT COUNT(*) FROM cursos)                                    AS total_catalogo,
        ROUND(
            SUM(h.estado = 'COMPLETADO') * 100.0 / NULLIF((SELECT COUNT(*) FROM cursos), 0),
            1
        )                                                                AS avance_pct
    FROM tecnicos t
    LEFT JOIN historial_capacitaciones h ON t.usuario = h.usuario
    GROUP BY
        t.usuario, t.nombre_completo, t.email,
        t.especialidad, t.estado, t.foto_url;

-- ============================================================
-- 3. PROCEDIMIENTOS ALMACENADOS
-- ============================================================

-- 3.1 sp_get_perfil_tecnico(p_usuario)
--     Reemplaza las 3 queries encadenadas del endpoint /api/tecnicos/:usuario/perfil
--     Devuelve 2 result sets: [stats_row] y [historial_rows]
DROP PROCEDURE IF EXISTS sp_get_perfil_tecnico;
DELIMITER //
CREATE PROCEDURE sp_get_perfil_tecnico(IN p_usuario VARCHAR(50))
BEGIN
    -- Result set 1: datos del técnico + stats calculados en una sola pasada
    SELECT
        t.usuario,
        t.nombre_completo,
        t.email,
        t.especialidad,
        t.estado,
        t.foto_url,
        COUNT(h.id_capacitacion)                                                  AS total_cursos,
        SUM(h.estado = 'COMPLETADO')                                              AS completados,
        ROUND(AVG(CASE WHEN h.estado = 'COMPLETADO' THEN h.puntaje END), 1)       AS promedio,
        (SELECT COUNT(*) FROM cursos)                                             AS total_catalogo,
        ROUND(
            SUM(h.estado = 'COMPLETADO') * 100.0 / NULLIF((SELECT COUNT(*) FROM cursos), 0),
            1
        )                                                                         AS avance_pct
    FROM tecnicos t
    LEFT JOIN historial_capacitaciones h ON t.usuario = h.usuario
    WHERE t.usuario = p_usuario
    GROUP BY t.usuario, t.nombre_completo, t.email, t.especialidad, t.estado, t.foto_url;

    -- Result set 2: historial del técnico ordenado por fecha
    SELECT
        h.id_capacitacion,
        h.codigo_curso,
        c.nombre_curso,
        c.tipo,
        h.estado,
        h.puntaje,
        h.tiempo_total,
        h.fecha_finalizacion
    FROM historial_capacitaciones h
    INNER JOIN cursos c ON h.codigo_curso = c.codigo_curso
    WHERE h.usuario = p_usuario
    ORDER BY h.fecha_finalizacion DESC;
END //
DELIMITER ;

-- 3.2 sp_registrar_capacitacion(p_usuario, p_codigo, p_estado, p_puntaje, p_tiempo, p_fecha,
--                                p_nombre_curso, p_tipo, p_modelo, p_creditos)
--     Encapsula la lógica de /api/mis-capacitaciones en un stored procedure
--     con transacción segura y sin bucles ni N queries independientes
DROP PROCEDURE IF EXISTS sp_registrar_capacitacion;
DELIMITER //
CREATE PROCEDURE sp_registrar_capacitacion(
    IN p_usuario        VARCHAR(50),
    IN p_codigo         VARCHAR(50),
    IN p_estado         VARCHAR(30),
    IN p_puntaje        NUMERIC,
    IN p_tiempo         TIME,
    IN p_fecha          DATE,
    IN p_nombre_curso   VARCHAR(150),
    IN p_tipo           VARCHAR(50),
    IN p_modelo         VARCHAR(150),
    IN p_creditos       VARCHAR(50)
)
BEGIN
    DECLARE v_curso_existe  INT DEFAULT 0;
    DECLARE v_result_code   INT DEFAULT 0;
    -- 0 = OK, 1 = necesita detalles del curso, 2 = error

    DECLARE EXIT HANDLER FOR SQLEXCEPTION
    BEGIN
        ROLLBACK;
        SELECT 2 AS result_code, 'Error interno en transacción' AS message;
    END;

    -- Verificar existencia del curso (usa PK, costo O(log n))
    SELECT COUNT(1) INTO v_curso_existe
    FROM cursos
    WHERE codigo_curso = p_codigo
    LIMIT 1;

    IF v_curso_existe = 0 THEN
        -- El curso no existe
        IF p_nombre_curso IS NULL OR p_nombre_curso = '' THEN
            -- Pedir detalles al cliente
            SELECT 1 AS result_code, 'El curso no existe. Por favor, proporcione los detalles del curso.' AS message;
        ELSE
            -- Crear el curso e insertar historial en una transacción
            START TRANSACTION;
                INSERT IGNORE INTO cursos (codigo_curso, nombre_curso, tipo, modelo_asunto, creditos_ceu)
                VALUES (p_codigo, p_nombre_curso, p_tipo, p_modelo, p_creditos);

                INSERT IGNORE INTO tecnicos (usuario, nombre_completo)
                VALUES (p_usuario, p_usuario);

                INSERT INTO historial_capacitaciones (usuario, codigo_curso, estado, puntaje, tiempo_total, fecha_finalizacion)
                VALUES (p_usuario, p_codigo, IFNULL(p_estado, 'COMPLETADO'), p_puntaje, p_tiempo, p_fecha);
            COMMIT;
            SELECT 0 AS result_code, 'Curso creado y asignado con éxito' AS message;
        END IF;
    ELSE
        -- El curso existe, solo registrar historial
        START TRANSACTION;
            INSERT IGNORE INTO tecnicos (usuario, nombre_completo)
            VALUES (p_usuario, p_usuario);

            INSERT INTO historial_capacitaciones (usuario, codigo_curso, estado, puntaje, tiempo_total, fecha_finalizacion)
            VALUES (p_usuario, p_codigo, IFNULL(p_estado, 'COMPLETADO'), p_puntaje, p_tiempo, p_fecha);
        COMMIT;
        SELECT 0 AS result_code, 'Curso asignado con éxito' AS message;
    END IF;
END //
DELIMITER ;

-- 3.3 sp_get_kpis()
--     Una sola pasada sobre historial_capacitaciones para todos los KPIs
DROP PROCEDURE IF EXISTS sp_get_kpis;
DELIMITER //
CREATE PROCEDURE sp_get_kpis()
BEGIN
    SELECT
        COUNT(DISTINCT h.usuario)      AS total_tecnicos,
        COUNT(DISTINCT h.codigo_curso) AS total_cursos,
        COUNT(*)                       AS total_capacitaciones,
        ROUND(AVG(h.puntaje), 2)       AS promedio_global
    FROM historial_capacitaciones h;
END //
DELIMITER ;

-- 3.4 sp_get_historial_reciente(p_limit)
--     Historial paginado con índice cubriente
DROP PROCEDURE IF EXISTS sp_get_historial_reciente;
DELIMITER //
CREATE PROCEDURE sp_get_historial_reciente(IN p_limit INT UNSIGNED)
BEGIN
    SET p_limit = IFNULL(p_limit, 100);
    SELECT
        h.id_capacitacion,
        h.usuario,
        c.nombre_curso,
        c.tipo,
        h.estado,
        h.puntaje,
        h.tiempo_total,
        h.fecha_finalizacion
    FROM historial_capacitaciones h
    INNER JOIN cursos c ON h.codigo_curso = c.codigo_curso
    ORDER BY h.fecha_finalizacion DESC
    LIMIT p_limit;
END //
DELIMITER ;

-- 3.5 sp_import_excel(p_usuario, p_codigo, p_nombre, p_tipo, p_modelo, p_creditos,
--                     p_estado, p_puntaje, p_tiempo, p_fecha)
--     Equivalente de la lógica de import-excel pero row by row dentro de la DB.
--     Nota: el bulk insert por VALUES ? del código Node.js ya es eficiente;
--     este SP es útil si se llama desde un script SQL directamente.
DROP PROCEDURE IF EXISTS sp_import_fila;
DELIMITER //
CREATE PROCEDURE sp_import_fila(
    IN p_usuario    VARCHAR(50),
    IN p_codigo     VARCHAR(50),
    IN p_nombre     VARCHAR(150),
    IN p_tipo       VARCHAR(50),
    IN p_modelo     VARCHAR(150),
    IN p_creditos   VARCHAR(50),
    IN p_estado     VARCHAR(30),
    IN p_puntaje    NUMERIC,
    IN p_tiempo     TIME,
    IN p_fecha      DATE
)
BEGIN
    DECLARE EXIT HANDLER FOR SQLEXCEPTION
    BEGIN
        ROLLBACK;
        RESIGNAL;
    END;

    START TRANSACTION;
        INSERT IGNORE INTO cursos (codigo_curso, nombre_curso, tipo, modelo_asunto, creditos_ceu)
        VALUES (p_codigo, p_nombre, p_tipo, p_modelo, p_creditos);

        INSERT IGNORE INTO tecnicos (usuario, nombre_completo)
        VALUES (p_usuario, p_usuario);

        INSERT INTO historial_capacitaciones (usuario, codigo_curso, estado, puntaje, tiempo_total, fecha_finalizacion)
        VALUES (p_usuario, p_codigo, p_estado, p_puntaje, p_tiempo, p_fecha);
    COMMIT;
END //
DELIMITER ;

-- ============================================================
-- 4. TRIGGER  (ya existe after_tecnico_insert, no se modifica)
-- ============================================================

-- Verificación del trigger existente:
-- SHOW TRIGGERS LIKE 'tecnicos';
-- Si se necesita recrearlo por algún motivo:
-- DROP TRIGGER IF EXISTS after_tecnico_insert;

-- ============================================================
-- 5. ANÁLISIS / ESTADÍSTICAS (ejecutar tras bulk inserts)
-- ============================================================

ANALYZE TABLE cursos;
ANALYZE TABLE historial_capacitaciones;
ANALYZE TABLE tecnicos;
ANALYZE TABLE usuarios;

-- ============================================================
-- 6. CONFIGURACIÓN DE SESIÓN RECOMENDADA (opcional, en my.ini)
-- ============================================================
-- [mysqld]
-- innodb_buffer_pool_size = 256M    # mínimo recomendado para este dataset
-- tmp_table_size = 64M              # evitar tmp tables en disco para GROUP BY
-- max_heap_table_size = 64M
-- sort_buffer_size = 4M             # acelera filesort residual
-- join_buffer_size = 4M             # acelera joins sin índice

-- ============================================================
-- FIN DEL SCRIPT
-- ============================================================
