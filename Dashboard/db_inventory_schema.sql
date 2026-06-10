-- Schema para el módulo de Inventario de Activos TI
-- Las tablas están aisladas (prefijo inv_) a petición del usuario.

CREATE TABLE IF NOT EXISTS public.inv_users (
  id SERIAL PRIMARY KEY,
  username VARCHAR(64) UNIQUE NOT NULL,
  email VARCHAR(120) UNIQUE,
  password_hash VARCHAR(128) NOT NULL,
  role VARCHAR(20) DEFAULT 'user',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.inv_projects (
  id SERIAL PRIMARY KEY,
  name VARCHAR(150) NOT NULL,
  client_name VARCHAR(150),
  description TEXT,
  start_date DATE,
  end_date DATE,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.inv_assets (
  id SERIAL PRIMARY KEY,
  serial_number VARCHAR(100) UNIQUE NOT NULL,
  asset_tag VARCHAR(50),
  hostname VARCHAR(100),
  area VARCHAR(100),
  ip_address VARCHAR(50),
  brand VARCHAR(80) NOT NULL,
  model VARCHAR(120) NOT NULL,
  asset_type VARCHAR(50) NOT NULL DEFAULT 'laptop',
  processor VARCHAR(120),
  ram_gb INTEGER,
  storage_gb INTEGER,
  storage_type VARCHAR(30),
  operating_system VARCHAR(80),
  purchase_date DATE,
  has_warranty BOOLEAN DEFAULT false NOT NULL,
  warranty_expiry DATE,
  status VARCHAR(50) NOT NULL DEFAULT 'disponible',
  notes TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.inv_assignments (
  id SERIAL PRIMARY KEY,
  asset_id INTEGER NOT NULL REFERENCES public.inv_assets(id) ON DELETE CASCADE,
  project_id INTEGER NOT NULL REFERENCES public.inv_projects(id) ON DELETE CASCADE,
  assigned_user VARCHAR(150) NOT NULL,
  assigned_email VARCHAR(120),
  assigned_department VARCHAR(120),
  rental_start DATE NOT NULL,
  rental_end DATE,
  return_date DATE,
  monthly_rate NUMERIC(12, 2),
  notes TEXT,
  is_active BOOLEAN DEFAULT true NOT NULL,
  created_by INTEGER REFERENCES public.inv_users(id),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.inv_asset_history (
  id SERIAL PRIMARY KEY,
  asset_id INTEGER NOT NULL REFERENCES public.inv_assets(id) ON DELETE CASCADE,
  action VARCHAR(50) NOT NULL,
  description TEXT,
  performed_by INTEGER REFERENCES public.inv_users(id),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
