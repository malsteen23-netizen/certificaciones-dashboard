-- Tabla de usuarios y roles para el login
CREATE TABLE usuarios (
  id INT AUTO_INCREMENT PRIMARY KEY,
  username VARCHAR(50) NOT NULL UNIQUE,
  password_hash CHAR(64) NOT NULL,
  role ENUM('admin', 'tecnico', 'auditor') NOT NULL DEFAULT 'tecnico',
  nombre VARCHAR(100) DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Usuarios de ejemplo:
INSERT INTO usuarios (username, password_hash, role, nombre) VALUES
('admin', SHA2('admin123', 256), 'admin', 'Administrador'),
('tecnico', SHA2('tecnico123', 256), 'tecnico', 'Técnico Ejemplo'),
('auditor', SHA2('auditor123', 256), 'auditor', 'Auditor Ejemplo');
