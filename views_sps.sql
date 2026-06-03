CREATE ALGORITHM=UNDEFINED */
/*!50013 DEFINER=`root`@`localhost` SQL SECURITY DEFINER */
/*!50001 VIEW `v_cursos_completados_por_tecnico` AS select `h`.`usuario` AS `usuario`,count(0) AS `cursos_completados`,round(avg(`h`.`puntaje`),2) AS `promedio_puntaje` from `historial_capacitaciones` `h` where (`h`.`estado` = 'COMPLETADO') group by `h`.`usuario` */;

CREATE ALGORITHM=UNDEFINED */
/*!50013 DEFINER=`root`@`localhost` SQL SECURITY DEFINER */
/*!50001 VIEW `v_cursos_por_tipo` AS select if(((`c`.`tipo` is null) or (`c`.`tipo` = '')),'Sin Tipo',`c`.`tipo`) AS `tipo`,count(0) AS `total` from (`historial_capacitaciones` `h` join `cursos` `c` on((`h`.`codigo_curso` = `c`.`codigo_curso`))) group by `c`.`tipo` order by `total` desc */;

CREATE ALGORITHM=UNDEFINED */
/*!50013 DEFINER=`root`@`localhost` SQL SECURITY DEFINER */
/*!50001 VIEW `v_historial_reciente` AS select `h`.`id_capacitacion` AS `id_capacitacion`,`h`.`usuario` AS `usuario`,`c`.`nombre_curso` AS `nombre_curso`,`c`.`tipo` AS `tipo`,`h`.`estado` AS `estado`,`h`.`puntaje` AS `puntaje`,`h`.`tiempo_total` AS `tiempo_total`,`h`.`fecha_finalizacion` AS `fecha_finalizacion` from (`historial_capacitaciones` `h` join `cursos` `c` on((`h`.`codigo_curso` = `c`.`codigo_curso`))) order by `h`.`fecha_finalizacion` desc limit 100 */;

CREATE ALGORITHM=UNDEFINED */
/*!50013 DEFINER=`root`@`localhost` SQL SECURITY DEFINER */
/*!50001 VIEW `v_kpis_globales` AS select count(distinct `h`.`usuario`) AS `total_tecnicos`,count(distinct `h`.`codigo_curso`) AS `total_cursos`,count(0) AS `total_capacitaciones`,round(avg(`h`.`puntaje`),2) AS `promedio_global` from `historial_capacitaciones` `h` */;

CREATE ALGORITHM=UNDEFINED */
/*!50013 DEFINER=`root`@`localhost` SQL SECURITY DEFINER */
/*!50001 VIEW `v_perfil_tecnico_stats` AS select `t`.`usuario` AS `usuario`,`t`.`nombre_completo` AS `nombre_completo`,`t`.`email` AS `email`,`t`.`especialidad` AS `especialidad`,`t`.`estado` AS `estado`,`t`.`foto_url` AS `foto_url`,count(`h`.`id_capacitacion`) AS `total_cursos`,sum((`h`.`estado` = 'COMPLETADO')) AS `completados`,round(avg((case when (`h`.`estado` = 'COMPLETADO') then `h`.`puntaje` end)),1) AS `promedio`,(select count(0) from `cursos`) AS `total_catalogo`,round(((sum((`h`.`estado` = 'COMPLETADO')) * 100.0) / nullif((select count(0) from `cursos`),0)),1) AS `avance_pct` from (`tecnicos` `t` left join `historial_capacitaciones` `h` on((`t`.`usuario` = `h`.`usuario`))) group by `t`.`usuario`,`t`.`nombre_completo`,`t`.`email`,`t`.`especialidad`,`t`.`estado`,`t`.`foto_url` */;

CREATE DEFINER=`root`@`localhost` PROCEDURE `sp_get_historial_reciente`(IN p_limit INT UNSIGNED)
BEGIN
    SET p_limit = IFNULL(p_limit, 100);
    SELECT h.id_capacitacion, h.usuario, c.nombre_curso, c.tipo, h.estado, h.puntaje, h.tiempo_total, h.fecha_finalizacion
    FROM historial_capacitaciones h
    INNER JOIN cursos c ON h.codigo_curso = c.codigo_curso
    ORDER BY h.fecha_finalizacion DESC
    LIMIT p_limit;
END

CREATE DEFINER=`root`@`localhost` PROCEDURE `sp_get_kpis`()
BEGIN
    SELECT COUNT(DISTINCT h.usuario) AS total_tecnicos, COUNT(DISTINCT h.codigo_curso) AS total_cursos,
           COUNT(*) AS total_capacitaciones, ROUND(AVG(h.puntaje), 2) AS promedio_global
    FROM historial_capacitaciones h;
END

CREATE DEFINER=`root`@`localhost` PROCEDURE `sp_get_perfil_tecnico`(IN p_usuario VARCHAR(50))
BEGIN
    SELECT t.usuario, t.nombre_completo, t.email, t.especialidad, t.estado, t.foto_url,
        COUNT(h.id_capacitacion) AS total_cursos,
        SUM(h.estado = 'COMPLETADO') AS completados,
        ROUND(AVG(CASE WHEN h.estado = 'COMPLETADO' THEN h.puntaje END

CREATE DEFINER=`root`@`localhost` PROCEDURE `sp_registrar_capacitacion`(
    IN p_usuario VARCHAR(50), IN p_codigo VARCHAR(50), IN p_estado VARCHAR(30),
    IN p_puntaje INT, IN p_tiempo TIME, IN p_fecha DATE,
    IN p_nombre_curso VARCHAR(150), IN p_tipo VARCHAR(50), IN p_modelo VARCHAR(150), IN p_creditos VARCHAR(50))
BEGIN
    DECLARE v_curso_existe INT DEFAULT 0;
    DECLARE EXIT HANDLER FOR SQLEXCEPTION
    BEGIN ROLLBACK; SELECT 2 AS result_code, 'Error interno en la transaccion' AS message; END