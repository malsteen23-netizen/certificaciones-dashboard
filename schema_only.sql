CREATE TABLE `cursos` (
  `codigo_curso` varchar(50) NOT NULL,
  `nombre_curso` varchar(150) NOT NULL,
  `tipo` varchar(50) DEFAULT NULL,
  `modelo_asunto` varchar(150) DEFAULT NULL,
  `creditos_ceu` varchar(50) DEFAULT NULL,
  `marca` varchar(50) DEFAULT 'Lenovo',
  PRIMARY KEY (`codigo_curso`),
  KEY `idx_cursos_nombre` (`nombre_curso`),
  KEY `idx_cursos_tipo` (`tipo`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `historial_capacitaciones` (
  `id_capacitacion` int NOT NULL AUTO_INCREMENT,
  `codigo_curso` varchar(50) NOT NULL,
  `usuario` varchar(50) NOT NULL,
  `estado` varchar(30) DEFAULT NULL,
  `puntaje` decimal(5,2) DEFAULT NULL,
  `tiempo_total` time DEFAULT NULL,
  `fecha_inscrito` date DEFAULT NULL,
  `fecha_finalizacion` date DEFAULT NULL,
  `anio` int DEFAULT NULL,
  `mes` varchar(20) DEFAULT NULL,
  PRIMARY KEY (`id_capacitacion`),
  KEY `fk_historial_curso` (`codigo_curso`),
  KEY `fk_historial_tecnico` (`usuario`),
  KEY `idx_fecha_finalizacion` (`fecha_finalizacion`),
  KEY `idx_estado_usuario` (`estado`,`usuario`),
  KEY `idx_hist_fecha_usuario_curso` (`fecha_finalizacion`,`usuario`,`codigo_curso`),
  KEY `idx_hist_usuario_fecha` (`usuario`,`fecha_finalizacion`),
  UNIQUE KEY `unq_usuario_curso` (`usuario`,`codigo_curso`),
  CONSTRAINT `fk_historial_curso` FOREIGN KEY (`codigo_curso`) REFERENCES `cursos` (`codigo_curso`) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT `fk_historial_tecnico` FOREIGN KEY (`usuario`) REFERENCES `tecnicos` (`usuario`) ON DELETE CASCADE ON UPDATE CASCADE
) ENGINE=InnoDB AUTO_INCREMENT=9366 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `tecnicos` (
  `usuario` varchar(50) NOT NULL,
  `nombre_completo` varchar(100) DEFAULT NULL,
  `email` varchar(100) DEFAULT NULL,
  `especialidad` varchar(100) DEFAULT NULL,
  `estado` varchar(20) DEFAULT 'Activo',
  `foto_url` varchar(255) DEFAULT NULL,
  PRIMARY KEY (`usuario`),
  KEY `idx_tecnicos_nombre` (`nombre_completo`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE `usuarios` (
  `id` int NOT NULL AUTO_INCREMENT,
  `username` varchar(50) NOT NULL,
  `password_hash` char(64) NOT NULL,
  `role` enum('admin','tecnico','auditor') NOT NULL DEFAULT 'tecnico',
  `nombre` varchar(100) DEFAULT NULL,
  `created_at` timestamp NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `username` (`username`)
) ENGINE=InnoDB AUTO_INCREMENT=30 DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;