CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Tablas
CREATE TABLE public.tecnicos (
  usuario VARCHAR(50) NOT NULL PRIMARY KEY,
  nombre_completo VARCHAR(100),
  email VARCHAR(100),
  especialidad VARCHAR(100),
  estado VARCHAR(20) DEFAULT 'Activo',
  foto_url TEXT
);
CREATE INDEX idx_tecnicos_nombre ON public.tecnicos(nombre_completo);

CREATE TABLE public.cursos (
  codigo_curso VARCHAR(50) NOT NULL PRIMARY KEY,
  nombre_curso VARCHAR(150) NOT NULL,
  tipo VARCHAR(50),
  modelo_asunto VARCHAR(150),
  creditos_ceu VARCHAR(50),
  marca VARCHAR(50) DEFAULT 'Lenovo'
);
CREATE INDEX idx_cursos_nombre ON public.cursos(nombre_curso);
CREATE INDEX idx_cursos_tipo ON public.cursos(tipo);

CREATE TABLE public.historial_capacitaciones (
  id_capacitacion SERIAL PRIMARY KEY,
  codigo_curso VARCHAR(50) NOT NULL,
  usuario VARCHAR(50) NOT NULL,
  estado VARCHAR(30),
  puntaje NUMERIC(5,2),
  tiempo_total TIME,
  fecha_inscrito DATE,
  fecha_finalizacion DATE,
  anio INTEGER,
  mes VARCHAR(20),
  CONSTRAINT fk_historial_curso FOREIGN KEY (codigo_curso) REFERENCES public.cursos (codigo_curso) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_historial_tecnico FOREIGN KEY (usuario) REFERENCES public.tecnicos (usuario) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT unq_usuario_curso UNIQUE (usuario, codigo_curso)
);
CREATE INDEX idx_fecha_finalizacion ON public.historial_capacitaciones(fecha_finalizacion);
CREATE INDEX idx_estado_usuario ON public.historial_capacitaciones(estado, usuario);
CREATE INDEX idx_hist_fecha_usuario_curso ON public.historial_capacitaciones(fecha_finalizacion, usuario, codigo_curso);
CREATE INDEX idx_hist_usuario_fecha ON public.historial_capacitaciones(usuario, fecha_finalizacion);

CREATE TABLE public.usuarios (
  id SERIAL PRIMARY KEY,
  username VARCHAR(50) NOT NULL UNIQUE,
  password_hash CHAR(64) NOT NULL,
  role VARCHAR(20) NOT NULL DEFAULT 'tecnico' CHECK (role IN ('admin', 'tecnico', 'auditor')),
  nombre VARCHAR(100),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 2. Trigger
CREATE OR REPLACE FUNCTION trg_after_tecnico_insert()
RETURNS TRIGGER AS $$
BEGIN
    INSERT INTO usuarios (username, password_hash, role, nombre)
    VALUES (NEW.usuario, encode(digest('tecnico123', 'sha256'), 'hex'), 'tecnico', NEW.nombre_completo)
    ON CONFLICT (username) DO NOTHING;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER after_tecnico_insert
AFTER INSERT ON tecnicos
FOR EACH ROW EXECUTE FUNCTION trg_after_tecnico_insert();

-- 3. Vistas
CREATE OR REPLACE VIEW public.v_cursos_completados_por_tecnico AS
SELECT h.usuario, count(*) AS cursos_completados, round(avg(h.puntaje), 2) AS promedio_puntaje
FROM historial_capacitaciones h
WHERE h.estado = 'COMPLETADO'
GROUP BY h.usuario;

CREATE OR REPLACE VIEW public.v_cursos_por_tipo AS
SELECT COALESCE(NULLIF(c.tipo, ''), 'Sin Tipo') AS tipo, count(*) AS total
FROM historial_capacitaciones h
JOIN cursos c ON h.codigo_curso = c.codigo_curso
GROUP BY COALESCE(NULLIF(c.tipo, ''), 'Sin Tipo')
ORDER BY total DESC;

CREATE OR REPLACE VIEW public.v_historial_reciente AS
SELECT h.id_capacitacion, h.usuario, c.nombre_curso, c.tipo, h.estado, h.puntaje, h.tiempo_total, h.fecha_finalizacion
FROM historial_capacitaciones h
JOIN cursos c ON h.codigo_curso = c.codigo_curso
ORDER BY h.fecha_finalizacion DESC
LIMIT 100;

CREATE OR REPLACE VIEW public.v_kpis_globales AS
SELECT count(DISTINCT h.usuario) AS total_tecnicos, count(DISTINCT h.codigo_curso) AS total_cursos, count(*) AS total_capacitaciones, round(avg(h.puntaje), 2) AS promedio_global
FROM historial_capacitaciones h;

CREATE OR REPLACE VIEW public.v_perfil_tecnico_stats AS
SELECT t.usuario, t.nombre_completo, t.email, t.especialidad, t.estado, t.foto_url,
    count(h.id_capacitacion) AS total_cursos,
    sum(CASE WHEN h.estado = 'COMPLETADO' THEN 1 ELSE 0 END) AS completados,
    round(avg(CASE WHEN h.estado = 'COMPLETADO' THEN h.puntaje END), 1) AS promedio,
    (SELECT count(*) FROM cursos) AS total_catalogo,
    round((sum(CASE WHEN h.estado = 'COMPLETADO' THEN 1 ELSE 0 END) * 100.0) / NULLIF((SELECT count(*) FROM cursos), 0), 1) AS avance_pct
FROM tecnicos t
LEFT JOIN historial_capacitaciones h ON t.usuario = h.usuario
GROUP BY t.usuario, t.nombre_completo, t.email, t.especialidad, t.estado, t.foto_url;

-- 4. Funciones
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

CREATE OR REPLACE FUNCTION sp_get_kpis()
RETURNS TABLE (
    total_tecnicos BIGINT, total_cursos BIGINT, total_capacitaciones BIGINT, promedio_global NUMERIC
) AS $$
BEGIN
    RETURN QUERY
    SELECT COUNT(DISTINCT h.usuario)::BIGINT, COUNT(DISTINCT h.codigo_curso)::BIGINT,
           COUNT(*)::BIGINT, ROUND(AVG(h.puntaje), 2)
    FROM historial_capacitaciones h;
END;
$$ LANGUAGE plpgsql;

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
