DELIMITER ;;
/*!50003 CREATE*/ /*!50017 DEFINER=`root`@`localhost`*/ /*!50003 TRIGGER `after_tecnico_insert` AFTER INSERT ON `tecnicos` FOR EACH ROW BEGIN
                    INSERT IGNORE INTO usuarios (username, password_hash, role, nombre)
                    VALUES (NEW.usuario, SHA2('tecnico123', 256), 'tecnico', NEW.nombre_completo);
                END */;;
DELIMITER ;

DELIMITER ;;
CREATE DEFINER=`root`@`localhost` PROCEDURE `sp_get_historial_reciente`(IN p_limit INT UNSIGNED)
BEGIN
    SET p_limit = IFNULL(p_limit, 100);
    SELECT h.id_capacitacion, h.usuario, c.nombre_curso, c.tipo, h.estado, h.puntaje, h.tiempo_total, h.fecha_finalizacion
    FROM historial_capacitaciones h
    INNER JOIN cursos c ON h.codigo_curso = c.codigo_curso
    ORDER BY h.fecha_finalizacion DESC
    LIMIT p_limit;
END ;;
DELIMITER ;

DELIMITER ;;
CREATE DEFINER=`root`@`localhost` PROCEDURE `sp_get_kpis`()
BEGIN
    SELECT COUNT(DISTINCT h.usuario) AS total_tecnicos, COUNT(DISTINCT h.codigo_curso) AS total_cursos,
           COUNT(*) AS total_capacitaciones, ROUND(AVG(h.puntaje), 2) AS promedio_global
    FROM historial_capacitaciones h;
END ;;
DELIMITER ;

DELIMITER ;;
CREATE DEFINER=`root`@`localhost` PROCEDURE `sp_get_perfil_tecnico`(IN p_usuario VARCHAR(50))
BEGIN
    SELECT t.usuario, t.nombre_completo, t.email, t.especialidad, t.estado, t.foto_url,
        COUNT(h.id_capacitacion) AS total_cursos,
        SUM(h.estado = 'COMPLETADO') AS completados,
        ROUND(AVG(CASE WHEN h.estado = 'COMPLETADO' THEN h.puntaje END), 1) AS promedio,
        (SELECT COUNT(*) FROM cursos) AS total_catalogo,
        ROUND(SUM(h.estado = 'COMPLETADO') * 100.0 / NULLIF((SELECT COUNT(*) FROM cursos), 0), 1) AS avance_pct
    FROM tecnicos t
    LEFT JOIN historial_capacitaciones h ON t.usuario = h.usuario
    WHERE t.usuario = p_usuario
    GROUP BY t.usuario, t.nombre_completo, t.email, t.especialidad, t.estado, t.foto_url;

    SELECT h.id_capacitacion, h.codigo_curso, c.nombre_curso, c.tipo, h.estado, h.puntaje, h.tiempo_total, h.fecha_finalizacion
    FROM historial_capacitaciones h
    INNER JOIN cursos c ON h.codigo_curso = c.codigo_curso
    WHERE h.usuario = p_usuario
    ORDER BY h.fecha_finalizacion DESC;
END ;;
DELIMITER ;

DELIMITER ;;
CREATE DEFINER=`root`@`localhost` PROCEDURE `sp_registrar_capacitacion`(
    IN p_usuario VARCHAR(50), IN p_codigo VARCHAR(50), IN p_estado VARCHAR(30),
    IN p_puntaje NUMERIC, IN p_tiempo TIME, IN p_fecha DATE,
    IN p_nombre_curso VARCHAR(150), IN p_tipo VARCHAR(50), IN p_modelo VARCHAR(150), IN p_creditos VARCHAR(50))
BEGIN
    DECLARE v_curso_existe INT DEFAULT 0;
    DECLARE EXIT HANDLER FOR SQLEXCEPTION
    BEGIN ROLLBACK; SELECT 2 AS result_code, 'Error interno en la transaccion' AS message; END;

    SELECT COUNT(1) INTO v_curso_existe FROM cursos WHERE codigo_curso = p_codigo LIMIT 1;

    IF v_curso_existe = 0 THEN
        IF p_nombre_curso IS NULL OR p_nombre_curso = '' THEN
            SELECT 1 AS result_code, 'El curso no existe. Por favor proporcione los detalles del curso.' AS message;
        ELSE
            START TRANSACTION;
                INSERT IGNORE INTO cursos (codigo_curso, nombre_curso, tipo, modelo_asunto, creditos_ceu)
                VALUES (p_codigo, p_nombre_curso, p_tipo, p_modelo, p_creditos);
                INSERT IGNORE INTO tecnicos (usuario, nombre_completo) VALUES (p_usuario, p_usuario);
                INSERT INTO historial_capacitaciones (usuario, codigo_curso, estado, puntaje, tiempo_total, fecha_finalizacion)
                VALUES (p_usuario, p_codigo, IFNULL(p_estado,'COMPLETADO'), p_puntaje, p_tiempo, p_fecha);
            COMMIT;
            SELECT 0 AS result_code, 'Curso creado y asignado con exito' AS message;
        END IF;
    ELSE
        START TRANSACTION;
            INSERT IGNORE INTO tecnicos (usuario, nombre_completo) VALUES (p_usuario, p_usuario);
            INSERT INTO historial_capacitaciones (usuario, codigo_curso, estado, puntaje, tiempo_total, fecha_finalizacion)
            VALUES (p_usuario, p_codigo, IFNULL(p_estado,'COMPLETADO'), p_puntaje, p_tiempo, p_fecha);
        COMMIT;
        SELECT 0 AS result_code, 'Curso asignado con exito' AS message;
    END IF;
END ;;
DELIMITER ;