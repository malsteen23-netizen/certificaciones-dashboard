const express = require('express');
const cors = require('cors');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');
const xlsx = require('xlsx');

function parseSpanishDate(dateStr) {
    if (!dateStr) return null;
    
    const num = Number(dateStr);
    if (!isNaN(num) && num > 10000 && num < 100000) {
        return new Date(Math.round((num - 25569) * 86400 * 1000));
    }
    
    const str = String(dateStr).trim().toLowerCase();
    const parsed = new Date(str);
    if (!isNaN(parsed.getTime())) return parsed;

    const months = {
        ene: 0, feb: 1, mar: 2, abr: 3, may: 4, jun: 5,
        jul: 6, ago: 7, sep: 8, oct: 9, nov: 10, dic: 11
    };
    
    const parts = str.split(/[-/\s]+/);
    if (parts.length === 3) {
        const day = parseInt(parts[0], 10);
        const monthStr = parts[1].substring(0, 3);
        const year = parseInt(parts[2], 10);
        
        if (months[monthStr] !== undefined && !isNaN(day) && !isNaN(year)) {
            return new Date(year, months[monthStr], day);
        }
    }
    return null;
}

function parseDurationToTime(timeStr) {
    if (!timeStr) return null;
    timeStr = String(timeStr).trim().toLowerCase();
    if (timeStr === '') return null;

    if (/^\d{1,2}:\d{2}(:\d{2})?$/.test(timeStr)) {
        const parts = timeStr.split(':');
        const h = parts[0].padStart(2, '0');
        const m = parts[1].padStart(2, '0');
        const s = (parts[2] || '00').padStart(2, '0');
        return `${h}:${m}:${s}`;
    }

    let hours = 0;
    let minutes = 0;
    let seconds = 0;

    const hourMatch = timeStr.match(/(\d+)\s*h/);
    if (hourMatch) hours = parseInt(hourMatch[1], 10);

    const minMatch = timeStr.match(/(\d+)\s*(m|min|minutos)/);
    if (minMatch) minutes = parseInt(minMatch[1], 10);

    const secMatch = timeStr.match(/(\d+)\s*(s|seg|segundos)/);
    if (secMatch) seconds = parseInt(secMatch[1], 10);

    if (hourMatch || minMatch || secMatch) {
        return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
    }

    const rawNum = Number(timeStr);
    if (!isNaN(rawNum) && rawNum > 0) {
        if (rawNum < 1) {
            const totalSeconds = Math.round(rawNum * 24 * 60 * 60);
            const h = String(Math.floor(totalSeconds / 3600)).padStart(2, '0');
            const m = String(Math.floor((totalSeconds % 3600) / 60)).padStart(2, '0');
            const s = String(totalSeconds % 60).padStart(2, '0');
            return `${h}:${m}:${s}`;
        } else {
            const h = String(Math.floor(rawNum / 60)).padStart(2, '0');
            const m = String(Math.floor(rawNum % 60)).padStart(2, '0');
            return `${h}:${m}:00`;
        }
    }

    return null;
}

function removeAccents(str) {
    if (!str) return '';
    return str.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

function findMatchingTechnician(excelUser, existingTechs) {
    const normalizedExcel = removeAccents(excelUser.trim().toLowerCase());
    if (!normalizedExcel) return null;

    // Rule 1: Exact match (case insensitive)
    for (const tech of existingTechs) {
        const normalizedTechUser = removeAccents(tech.usuario.trim().toLowerCase());
        if (normalizedTechUser === normalizedExcel) {
            return tech.usuario;
        }
    }

    // Rule 2: Suffix match (e.g. "Gvalverde" ends with "valverde", minimum 3 characters)
    if (normalizedExcel.length >= 3) {
        for (const tech of existingTechs) {
            const normalizedTechUser = removeAccents(tech.usuario.trim().toLowerCase());
            if (normalizedTechUser.endsWith(normalizedExcel)) {
                return tech.usuario;
            }
        }
    }

    // Rule 3: Full name contains the excel user as a word (case and accent insensitive)
    for (const tech of existingTechs) {
        if (tech.nombre_completo) {
            const normalizedFullName = removeAccents(tech.nombre_completo.trim().toLowerCase());
            const words = normalizedFullName.split(/\s+/);
            if (words.includes(normalizedExcel)) {
                return tech.usuario;
            }
        }
    }

    return null;
}

const app = express();
console.log('SERVER: express inicializado');
app.use(cors({
    origin: true,
    credentials: true
}));
app.use(express.json());

const upload = multer({ storage: multer.memoryStorage() });
const sessions = new Map();
const SESSION_TTL = 1000 * 60 * 60 * 4; // 4 horas

function hashPassword(password) {
    return crypto.createHash('sha256').update(password).digest('hex');
}

function createSession(user) {
    const token = crypto.randomBytes(32).toString('hex');
    const expires = Date.now() + SESSION_TTL;
    sessions.set(token, { id: user.id, username: user.username, role: user.role, expires });
    return token;
}

function parseCookies(cookieHeader) {
    if (!cookieHeader) return {};
    return cookieHeader.split(';').reduce((cookies, pair) => {
        const [name, ...rest] = pair.trim().split('=');
        cookies[name] = rest.join('=');
        return cookies;
    }, {});
}

function getSession(req) {
    const cookies = parseCookies(req.headers.cookie);
    const token = cookies.auth_token;
    if (!token) return null;
    const session = sessions.get(token);
    if (!session) return null;
    if (session.expires < Date.now()) {
        sessions.delete(token);
        return null;
    }
    session.expires = Date.now() + SESSION_TTL;
    return session;
}

function requireLogin(req, res, next) {
    const session = getSession(req);
    if (!session) {
        return res.status(401).json({ error: 'No autorizado' });
    }
    req.session = session;
    next();
}

function requireRole(allowedRoles) {
    return (req, res, next) => {
        const session = getSession(req);
        if (!session) {
            return res.status(401).json({ error: 'No autorizado' });
        }
        if (!allowedRoles.includes(session.role)) {
            return res.status(403).json({ error: 'Acceso denegado' });
        }
        req.session = session;
        next();
    };
}

// Servir archivos estáticos desde la carpeta 'public' (deshabilitando caché para index.html para evitar código desactualizado)
app.use(express.static(path.join(__dirname, 'public'), {
    setHeaders: (res, filepath) => {
        if (path.basename(filepath) === 'index.html') {
            res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
        }
    }
}));

// Asegurar que exista la carpeta de subidas para fotos de perfil
const fs = require('fs');
const uploadsDir = path.join(__dirname, 'public', 'uploads');
if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
}

// Configuración de la conexión a Supabase (PostgreSQL)
const { Pool } = require('pg');
const format = require('pg-format');

const pgPool = new Pool({
    connectionString: 'postgresql://postgres.xbzjncyidoomhpyojnnc:Destrukjhon23.@aws-1-us-west-2.pooler.supabase.com:5432/postgres',
    ssl: { rejectUnauthorized: false }
});

// Proxy para adaptar la sintaxis de mysql2 a pg sin modificar las consultas en el resto del archivo
const db = {
    query: function(sql, params, callback) {
        if (typeof params === 'function') {
            callback = params;
            params = [];
        }

        let pgSql = sql;
        let pgParams = params;

        // 1. Eliminar FORCE INDEX
        pgSql = pgSql.replace(/FORCE INDEX \([a-zA-Z0-9_]+\)/g, '');

        // 2. Manejar INSERT IGNORE
        let isInsertIgnore = false;
        if (pgSql.includes('INSERT IGNORE')) {
            isInsertIgnore = true;
            pgSql = pgSql.replace(/INSERT IGNORE INTO/gi, 'INSERT INTO');
        }

        // 3. Manejar VALUES ? (Bulk inserts)
        if (pgSql.includes('VALUES ?')) {
            pgSql = format(pgSql.replace('VALUES ?', 'VALUES %L'), params[0]);
            pgParams = [];
        } else {
            // Reemplazar ? por $1, $2, etc. (solo si no es VALUES ?)
            let i = 1;
            // No reemplazamos si están dentro de comillas simples, pero para este caso simple funcionará
            pgSql = pgSql.replace(/\?/g, () => `$${i++}`);
        }

        // 4. Agregar ON CONFLICT para INSERT IGNORE (Aproximación por tabla)
        if (isInsertIgnore) {
            if (pgSql.toLowerCase().includes('into tecnicos')) {
                pgSql += ' ON CONFLICT (usuario) DO NOTHING';
            } else if (pgSql.toLowerCase().includes('into cursos')) {
                pgSql += ' ON CONFLICT (codigo_curso) DO NOTHING';
            } else if (pgSql.toLowerCase().includes('into usuarios')) {
                pgSql += ' ON CONFLICT (username) DO NOTHING';
            }
        }

        // 5. Manejar ON DUPLICATE KEY UPDATE (Aproximación para Cursos)
        if (pgSql.includes('ON DUPLICATE KEY UPDATE')) {
            pgSql = pgSql.replace(/ON DUPLICATE KEY UPDATE[\s\S]*/, 
                'ON CONFLICT (codigo_curso) DO UPDATE SET nombre_curso = EXCLUDED.nombre_curso, tipo = EXCLUDED.tipo, modelo_asunto = EXCLUDED.modelo_asunto, creditos_ceu = EXCLUDED.creditos_ceu');
        }

        // 6. Manejar Procedimientos Almacenados (CALL -> SELECT * FROM)
        if (pgSql.startsWith('CALL sp_get_perfil_tecnico')) {
            // Este caso especial devuelve múltiples result sets en MySQL
            const usuario = pgParams[0];
            Promise.all([
                pgPool.query('SELECT * FROM v_perfil_tecnico_stats WHERE usuario = $1', [usuario]),
                pgPool.query(`
                    SELECT h.id_capacitacion, h.usuario, c.nombre_curso, c.tipo, h.estado, h.puntaje, h.tiempo_total, h.fecha_finalizacion
                    FROM historial_capacitaciones h
                    JOIN cursos c ON h.codigo_curso = c.codigo_curso
                    WHERE h.usuario = $1
                    ORDER BY h.fecha_finalizacion DESC
                `, [usuario])
            ]).then(([statsRes, histRes]) => {
                callback(null, [statsRes.rows, histRes.rows]);
            }).catch(err => callback(err));
            return;
        }

        pgSql = pgSql.replace(/CALL sp_get_historial_reciente\((.*?)\)/, 'SELECT * FROM sp_get_historial_reciente($1)');
        pgSql = pgSql.replace(/CALL sp_get_kpis\(\)/, 'SELECT * FROM sp_get_kpis()');
        pgSql = pgSql.replace(/CALL sp_registrar_capacitacion\((.*?)\)/, 'SELECT * FROM sp_registrar_capacitacion($1)');

        // Ejecutar consulta en PostgreSQL
        pgPool.query(pgSql, pgParams, (err, res) => {
            if (err) {
                console.error('PG Proxy Error on query:', pgSql, err.message);
                return callback(err);
            }
            // En SELECT, pg devuelve res.rows. En INSERT/UPDATE, devuelve res.rowCount
            if (res.command === 'SELECT') {
                callback(null, res.rows);
            } else {
                callback(null, { affectedRows: res.rowCount, insertId: 0 });
            }
        });
    }
};

app.post('/api/login', (req, res) => {
    const { username, password } = req.body;
    if (!username || !password) {
        return res.status(400).json({ error: 'Usuario y contraseña son requeridos' });
    }

    const query = 'SELECT id, username, password_hash, role FROM usuarios WHERE LOWER(username) = LOWER(?) LIMIT 1';
    db.query(query, [username], (err, results) => {
        if (err) return res.status(500).json({ error: err.message });
        if (!results.length) return res.status(401).json({ error: 'Credenciales inválidas' });

        const user = results[0];
        if (user.password_hash !== hashPassword(password)) {
            return res.status(401).json({ error: 'Credenciales inválidas' });
        }

        const token = createSession(user);
        res.setHeader('Set-Cookie', `auth_token=${token}; HttpOnly; Path=/; Max-Age=${SESSION_TTL / 1000}`);
        return res.json({ id: user.id, username: user.username, role: user.role });
    });
});

app.use('/api', requireLogin);

app.post('/api/logout', requireLogin, (req, res) => {
    const cookies = parseCookies(req.headers.cookie);
    if (cookies.auth_token) {
        sessions.delete(cookies.auth_token);
    }
    res.setHeader('Set-Cookie', 'auth_token=; HttpOnly; Path=/; Max-Age=0');
    res.json({ message: 'Sesión cerrada' });
});

app.get('/api/me', requireLogin, (req, res) => {
    res.json({ id: req.session.id, username: req.session.username, role: req.session.role });
});

app.post('/api/change-password', requireLogin, (req, res) => {
    const { currentPassword, newPassword } = req.body;
    const username = req.session.username;

    if (!currentPassword || !newPassword) {
        return res.status(400).json({ error: 'La contraseña actual y la nueva contraseña son requeridas.' });
    }

    if (newPassword.length < 6) {
        return res.status(400).json({ error: 'La nueva contraseña debe tener al menos 6 caracteres.' });
    }

    const querySelect = 'SELECT password_hash FROM usuarios WHERE username = ? LIMIT 1';
    db.query(querySelect, [username], (err, results) => {
        if (err) return res.status(500).json({ error: err.message });
        if (!results.length) return res.status(404).json({ error: 'Usuario no encontrado.' });

        const user = results[0];
        if (user.password_hash !== hashPassword(currentPassword)) {
            return res.status(400).json({ error: 'La contraseña actual es incorrecta.' });
        }

        const newHash = hashPassword(newPassword);
        const queryUpdate = 'UPDATE usuarios SET password_hash = ? WHERE username = ?';
        db.query(queryUpdate, [newHash, username], (errUpdate) => {
            if (errUpdate) return res.status(500).json({ error: errUpdate.message });
            res.json({ message: 'Contraseña actualizada con éxito.' });
        });
    });
});


app.post('/api/import-excel', upload.single('file'), (req, res) => {
    if (!req.file) {
        return res.status(400).json({ error: 'Archivo Excel requerido' });
    }

    // Query existing technicians to map imported usernames to registered ones
    db.query('SELECT usuario, nombre_completo FROM tecnicos', (errTechs, existingTechs) => {
        if (errTechs) return res.status(500).json({ error: errTechs.message });

        try {
            const workbook = xlsx.read(req.file.buffer, { type: 'buffer' });
            const sheet = workbook.Sheets[workbook.SheetNames[0]];
            if (!sheet) {
                return res.status(400).json({ error: 'Hoja de cálculo vacía' });
            }

            const rows = xlsx.utils.sheet_to_json(sheet, { defval: '' });
            const historyRows = [];
            const courseRowsMap = new Map();
            const unknownTechSet = new Set();

            rows.forEach(row => {
                const rawUsuario = String(row.USUARIO || row.Usuario || row.usuario || '').trim();
                const codigo = String(row.CODIGO || row.Codigo || row.codigo || row.codigo_curso || row.Codigo_Curso || '').trim();
                
                if (!rawUsuario || !codigo) return;

                const matchedUser = findMatchingTechnician(rawUsuario, existingTechs);
                const usuario = matchedUser || rawUsuario;

                const nombreRaw = String(row['NOMBRE DEL CURSO'] || row['Nombre del Curso'] || row.nombre_curso || row.Nombre_Curso || row.nombre || row.Curso || '').trim();
                const nombre = nombreRaw || codigo;

                const tipoRaw = String(row.TYPE || row.Type || row.tipo || row.Tipo || '').trim();
                const tipo = tipoRaw || null;

                const modeloRaw = String(row['MODELO/ASUNTO'] || row['Modelo/Asunto'] || row.modelo_asunto || row.Modelo_Asunto || row.modelo || row.Modelo || '').trim();
                const modelo = modeloRaw || null;

                const creditosRaw = String(row['CRÉDITOS (CEU)'] || row['Creditos (CEU)'] || row.creditos_ceu || row.Creditos_CEU || row.creditos || row.Creditos || '').trim();
                const creditos = creditosRaw || null;

                const estadoRaw = String(row.ESTADO || row.Estado || row.estado || '').trim().toUpperCase();
                const estado = estadoRaw || null;

                const puntajeRaw = row.PUNTAJE ?? row.Puntaje ?? row.puntaje;
                let puntaje = (puntajeRaw !== undefined && puntajeRaw !== '') ? Number(puntajeRaw) : null;
                if (puntaje !== null && isNaN(puntaje)) {
                    puntaje = null;
                }

                const tiempoRaw = String(row['TIEMPO TOTAL'] || row['Tiempo Total'] || row.tiempo_total || row.tiempo || '').trim();
                const tiempo_total = parseDurationToTime(tiempoRaw);

                const fechaRaw = row['FINALIZACIÓN'] || row['Finalización'] || row.fecha_finalizacion || row.Fecha_Finalizacion || row.fecha || row.Fecha || '';
                const fechaObj = parseSpanishDate(fechaRaw);
                const fecha_finalizacion = fechaObj && !isNaN(fechaObj.getTime()) ? fechaObj.toISOString().slice(0, 10) : null;

                courseRowsMap.set(codigo, [codigo, nombre, tipo, modelo, creditos]);
                if (!matchedUser) {
                    unknownTechSet.add(usuario);
                }
                historyRows.push([usuario, codigo, estado, puntaje, tiempo_total, fecha_finalizacion]);
            });

            if (!historyRows.length) {
                return res.status(400).json({ error: 'No se encontraron filas válidas en el archivo' });
            }

            const courseRows = Array.from(courseRowsMap.values());
            const techRows = Array.from(unknownTechSet).map(u => [u, u]);

            const insertCourses = 'INSERT IGNORE INTO Cursos (codigo_curso, nombre_curso, tipo, modelo_asunto, creditos_ceu) VALUES ?';
            const insertTechs = 'INSERT IGNORE INTO tecnicos (usuario, nombre_completo) VALUES ?';
            const insertHistory = `
                INSERT INTO Historial_Capacitaciones (usuario, codigo_curso, estado, puntaje, tiempo_total, fecha_finalizacion) 
                VALUES ? 
                ON CONFLICT (usuario, codigo_curso) DO UPDATE SET 
                    estado = EXCLUDED.estado, 
                    puntaje = EXCLUDED.puntaje, 
                    tiempo_total = EXCLUDED.tiempo_total, 
                    fecha_finalizacion = EXCLUDED.fecha_finalizacion
            `;

            function step1_Courses(cb) {
                if (courseRows.length === 0) return cb();
                db.query(insertCourses, [courseRows], cb);
            }

            function step2_Techs(cb) {
                if (techRows.length === 0) return cb();
                db.query(insertTechs, [techRows], cb);
            }

            function step3_History(cb) {
                if (historyRows.length === 0) return cb();

                // Usar un Map para mantener solo la última aparición de cada (usuario, codigo_curso) en el Excel
                const uniqueMap = new Map();
                historyRows.forEach(row => {
                    const key = row[0] + '|' + row[1]; // usuario|codigo_curso
                    uniqueMap.set(key, row);
                });

                const uniqueHistoryRows = Array.from(uniqueMap.values());

                // Guardar la cantidad única para enviarla en la respuesta
                req.uniqueImportedCount = uniqueHistoryRows.length;

                if (uniqueHistoryRows.length === 0) return cb();

                // Insertar en la base de datos confiando en ON CONFLICT DO UPDATE
                db.query(insertHistory, [uniqueHistoryRows], cb);
            }

            step1_Courses((err) => {
                if (err) return res.status(500).json({ error: err.message });

                step2_Techs((err2) => {
                    if (err2) return res.status(500).json({ error: err2.message });

                    step3_History((err3) => {
                        if (err3) return res.status(500).json({ error: err3.message });
                        res.json({ imported: req.uniqueImportedCount || 0, total_procesado: historyRows.length });
                    });
                });
            });
        } catch (error) {
            res.status(500).json({ error: error.message });
        }
    });
});

// API endpoint: Exportar historial a Excel
app.get('/api/export-excel', (req, res) => {
    const query = `
        SELECT 
            h.usuario AS "USUARIO",
            c.codigo_curso AS "CODIGO",
            c.nombre_curso AS "NOMBRE DEL CURSO",
            c.tipo AS "TYPE",
            c.modelo_asunto AS "MODELO/ASUNTO",
            c.creditos_ceu AS "CRÉDITOS (CEU)",
            h.estado AS "ESTADO",
            h.puntaje AS "PUNTAJE",
            h.tiempo_total AS "TIEMPO TOTAL",
            TO_CHAR(h.fecha_finalizacion, 'YYYY-MM-DD') AS "FINALIZACIÓN"
        FROM Historial_Capacitaciones h
        JOIN Cursos c ON h.codigo_curso = c.codigo_curso
        ORDER BY h.fecha_finalizacion DESC
    `;
    db.query(query, (err, results) => {
        if (err) return res.status(500).json({ error: err.message });
        
        try {
            const worksheet = xlsx.utils.json_to_sheet(results);
            const workbook = xlsx.utils.book_new();
            xlsx.utils.book_append_sheet(workbook, worksheet, 'Historial');

            const buffer = xlsx.write(workbook, { type: 'buffer', bookType: 'xlsx' });

            res.setHeader('Content-Disposition', 'attachment; filename="Historial_Capacitaciones.xlsx"');
            res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
            res.send(buffer);
        } catch (error) {
            res.status(500).json({ error: error.message });
        }
    });
});

app.get('/api/admin-data', requireRole(['admin']), (req, res) => {
    res.json({ message: 'Acceso reservado a administradores' });
});

// API endpoint: Obtener todos los técnicos
app.get('/api/tecnicos', (req, res) => {
    const { all } = req.query;
    let query = "SELECT usuario, nombre_completo, email, especialidad, estado, foto_url FROM tecnicos FORCE INDEX (idx_tecnicos_nombre)";
    if (all !== 'true') {
        query += " WHERE estado = 'Activo'";
    }
    query += " ORDER BY nombre_completo ASC";

    db.query(query, (err, results) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(results);
    });
});

// API endpoint: Subir foto de perfil de técnico
app.post('/api/tecnicos/:usuario/foto', requireRole(['admin', 'tecnico']), upload.single('foto'), (req, res) => {
    const { usuario } = req.params;
    if (!req.file) {
        return res.status(400).json({ error: 'Archivo de imagen requerido' });
    }

    if (!req.file.mimetype.startsWith('image/')) {
        return res.status(400).json({ error: 'El archivo debe ser una imagen' });
    }

    const fileExt = path.extname(req.file.originalname) || '.png';
    const fileName = `${usuario}_${Date.now()}${fileExt}`; // Timestamp para evitar cache del navegador
    const filePath = path.join(uploadsDir, fileName);

    try {
        fs.writeFileSync(filePath, req.file.buffer);
        const fotoUrl = `/uploads/${fileName}`;

        db.query('UPDATE tecnicos SET foto_url = ? WHERE usuario = ?', [fotoUrl, usuario], (err) => {
            if (err) return res.status(500).json({ error: err.message });
            res.json({ message: 'Foto actualizada con éxito', foto_url: fotoUrl });
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// API endpoint: Obtener perfil detallado e historial de un técnico
// Usa el stored procedure sp_get_perfil_tecnico → 1 round-trip, 2 result sets
app.get('/api/tecnicos/:usuario/perfil', (req, res) => {
    const { usuario } = req.params;

    db.query('CALL sp_get_perfil_tecnico(?)', [usuario], (err, results) => {
        if (err) return res.status(500).json({ error: err.message });

        // results[0] = array con 1 fila de stats del técnico
        // results[1] = array con el historial
        const statsRow = results[0] && results[0][0];
        if (!statsRow) return res.status(404).json({ error: 'Técnico no encontrado' });

        const historial = results[1] || [];

        res.json({
            info: {
                usuario:          statsRow.usuario,
                nombre_completo:  statsRow.nombre_completo,
                email:            statsRow.email,
                especialidad:     statsRow.especialidad,
                estado:           statsRow.estado,
                foto_url:         statsRow.foto_url
            },
            stats: {
                total_cursos:   statsRow.total_cursos   || 0,
                completados:    statsRow.completados     || 0,
                promedio:       statsRow.promedio        || 0,
                avance:         statsRow.avance_pct      || 0,
                total_catalogo: statsRow.total_catalogo  || 0
            },
            historial
        });
    });
});

// API endpoint: Crear un técnico (solo Admin)
app.post('/api/tecnicos', requireRole(['admin']), (req, res) => {
    const { usuario, nombre_completo, email, especialidad, estado } = req.body;
    if (!usuario || !nombre_completo) {
        return res.status(400).json({ error: 'Usuario y nombre completo son requeridos' });
    }
    
    const query = 'INSERT INTO tecnicos (usuario, nombre_completo, email, especialidad, estado) VALUES (?, ?, ?, ?, ?)';
    db.query(query, [
        usuario.trim(), 
        nombre_completo.trim(), 
        email ? email.trim() : null, 
        especialidad ? especialidad.trim() : null, 
        estado || 'Activo'
    ], (err) => {
        if (err) {
            if (err.code === 'ER_DUP_ENTRY') {
                return res.status(400).json({ error: 'El usuario ya existe' });
            }
            return res.status(500).json({ error: err.message });
        }
        res.json({ message: 'Técnico agregado con éxito', usuario });
    });
});

// API endpoint: Editar un técnico (solo Admin)
app.put('/api/tecnicos/:usuario', requireRole(['admin']), (req, res) => {
    const { usuario } = req.params;
    const { nombre_completo, email, especialidad, estado } = req.body;
    if (!nombre_completo) {
        return res.status(400).json({ error: 'El nombre completo es requerido' });
    }
    
    const query = 'UPDATE tecnicos SET nombre_completo = ?, email = ?, especialidad = ?, estado = ? WHERE usuario = ?';
    db.query(query, [
        nombre_completo.trim(),
        email ? email.trim() : null,
        especialidad ? especialidad.trim() : null,
        estado || 'Activo',
        usuario
    ], (err) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ message: 'Técnico actualizado con éxito', usuario });
    });
});

// API endpoint: Eliminar un técnico (solo Admin)
app.delete('/api/tecnicos/:usuario', requireRole(['admin']), (req, res) => {
    const { usuario } = req.params;
    db.query('DELETE FROM tecnicos WHERE usuario = ?', [usuario], (err) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ message: 'Técnico eliminado con éxito', usuario });
    });
});



// API endpoint: Obtener todos los cursos
app.get('/api/cursos', (req, res) => {
    const { username, role } = req.session;

    if (role === 'tecnico') {
        const query = `
            SELECT c.codigo_curso, c.nombre_curso, c.tipo, h.estado, h.puntaje, h.tiempo_total, h.fecha_finalizacion 
            FROM cursos c
            INNER JOIN historial_capacitaciones h ON c.codigo_curso = h.codigo_curso
            WHERE h.usuario = ?
            ORDER BY h.fecha_finalizacion DESC
        `;
        db.query(query, [username], (err, results) => {
            if (err) return res.status(500).json({ error: err.message });
            res.json(results);
        });
    } else {
        const query = 'SELECT codigo_curso, nombre_curso, tipo, modelo_asunto, creditos_ceu FROM cursos FORCE INDEX (idx_cursos_nombre) ORDER BY nombre_curso ASC';
        db.query(query, (err, results) => {
            if (err) return res.status(500).json({ error: err.message });
            res.json(results);
        });
    }
});

// API endpoint: Crear un curso manualmente (Admin y Tecnico)
app.post('/api/cursos', requireRole(['admin', 'tecnico']), (req, res) => {
    const { codigo_curso, nombre_curso, tipo, estado, puntaje, tiempo_total, fecha_finalizacion } = req.body;
    const { username, role } = req.session;

    if (!codigo_curso || !nombre_curso) {
        return res.status(400).json({ error: 'Código y nombre de curso son requeridos' });
    }

    const cleanCodigo = codigo_curso.trim();

    // Check if course already exists globally BEFORE adding
    const checkCatalog = 'SELECT codigo_curso FROM Cursos WHERE codigo_curso = ? LIMIT 1';
    db.query(checkCatalog, [cleanCodigo], (errCat, catResults) => {
        if (errCat) return res.status(500).json({ error: errCat.message });
        if (catResults.length > 0) {
            return res.status(400).json({ error: 'El código de curso ya está registrado en el catálogo.' });
        }

        // Si es técnico, primero validar que no esté duplicado en su historial
        if (role === 'tecnico') {
            const queryDuplicate = 'SELECT id_capacitacion FROM Historial_Capacitaciones WHERE usuario = ? AND codigo_curso = ? LIMIT 1';
            db.query(queryDuplicate, [username, cleanCodigo], (errDup, dupResults) => {
                if (errDup) return res.status(500).json({ error: errDup.message });
                if (dupResults.length > 0) {
                    return res.status(400).json({ error: 'Ya has registrado este curso anteriormente.' });
                }
                saveCourseAndHistory();
            });
        } else {
            saveCourseAndHistory();
        }

        function saveCourseAndHistory() {
            const queryCourse = `
                INSERT INTO Cursos (codigo_curso, nombre_curso, tipo, modelo_asunto, creditos_ceu)
                VALUES (?, ?, ?, NULL, 'Aprobado')
            `;
            db.query(queryCourse, [cleanCodigo, nombre_curso.trim(), tipo ? tipo.trim() : null], (errCourse) => {
                if (errCourse) return res.status(500).json({ error: errCourse.message });

                if (role === 'tecnico') {
                    // Asegurar técnico existe
                    db.query('INSERT IGNORE INTO tecnicos (usuario, nombre_completo) VALUES (?, ?)', [username, username], (errTech) => {
                        if (errTech) return res.status(500).json({ error: errTech.message });

                        const queryHistory = `
                            INSERT INTO Historial_Capacitaciones (usuario, codigo_curso, estado, puntaje, tiempo_total, fecha_finalizacion)
                            VALUES (?, ?, ?, ?, ?, ?)
                            ON CONFLICT (usuario, codigo_curso) DO UPDATE SET 
                                estado = EXCLUDED.estado, 
                                puntaje = EXCLUDED.puntaje, 
                                tiempo_total = EXCLUDED.tiempo_total, 
                                fecha_finalizacion = EXCLUDED.fecha_finalizacion
                        `;
                        db.query(queryHistory, [
                            username,
                            cleanCodigo,
                            estado || 'COMPLETADO',
                            puntaje !== undefined && puntaje !== '' ? Number(puntaje) : null,
                            tiempo_total || null,
                            fecha_finalizacion || null
                        ], (errHist) => {
                            if (errHist) return res.status(500).json({ error: errHist.message });
                            res.json({ message: 'Curso creado y registrado en tu historial con éxito', codigo_curso: cleanCodigo });
                        });
                    });
                } else {
                    res.json({ message: 'Curso creado con éxito en el catálogo', codigo_curso: cleanCodigo });
                }
            });
        }
    });
});

// API endpoint: Editar un curso (Admin y Tecnico)
app.put('/api/cursos/:codigo_curso', requireRole(['admin', 'tecnico']), (req, res) => {
    const { codigo_curso } = req.params;
    const { nombre_curso, tipo, estado, puntaje, tiempo_total, fecha_finalizacion } = req.body;
    const { username, role } = req.session;

    if (!nombre_curso) {
        return res.status(400).json({ error: 'El nombre del curso es requerido' });
    }
    
    // Primero actualizar la tabla cursos (nombre_curso y tipo, limpiar modelo y fijar crédito)
    const queryCourse = 'UPDATE cursos SET nombre_curso = ?, tipo = ?, modelo_asunto = NULL, creditos_ceu = \'Aprobado\' WHERE codigo_curso = ?';
    db.query(queryCourse, [
        nombre_curso.trim(),
        tipo ? tipo.trim() : null,
        codigo_curso
    ], (err) => {
        if (err) return res.status(500).json({ error: err.message });
        
        if (role === 'tecnico') {
            // Si es técnico, también actualizar historial_capacitaciones
            const queryHistory = `
                UPDATE Historial_Capacitaciones 
                SET estado = ?, puntaje = ?, tiempo_total = ?, fecha_finalizacion = ? 
                WHERE usuario = ? AND codigo_curso = ?
            `;
            db.query(queryHistory, [
                estado || 'COMPLETADO',
                puntaje !== undefined && puntaje !== '' ? Number(puntaje) : null,
                tiempo_total || null,
                fecha_finalizacion || null,
                username,
                codigo_curso
            ], (errHist) => {
                if (errHist) return res.status(500).json({ error: errHist.message });
                res.json({ message: 'Curso e historial actualizados con éxito', codigo_curso });
            });
        } else {
            res.json({ message: 'Curso de catálogo actualizado con éxito', codigo_curso });
        }
    });
});

// API endpoint: Eliminar un curso (Admin y Tecnico)
app.delete('/api/cursos/:codigo_curso', requireRole(['admin', 'tecnico']), (req, res) => {
    const { codigo_curso } = req.params;
    const { username, role } = req.session;

    if (role === 'tecnico') {
        // El técnico elimina su asignación del historial
        db.query('DELETE FROM Historial_Capacitaciones WHERE usuario = ? AND codigo_curso = ?', [username, codigo_curso], (err) => {
            if (err) return res.status(500).json({ error: err.message });
            res.json({ message: 'Curso eliminado de tu historial con éxito', codigo_curso });
        });
    } else {
        // El admin elimina el curso de forma global
        db.query('DELETE FROM cursos WHERE codigo_curso = ?', [codigo_curso], (err) => {
            if (err) return res.status(500).json({ error: err.message });
            res.json({ message: 'Curso eliminado del catálogo global con éxito', codigo_curso });
        });
    }
});


// API endpoint: Importar cursos desde Excel (Admin y Tecnico)
app.post('/api/import-cursos', upload.single('file'), (req, res) => {
    if (!req.file) {
        return res.status(400).json({ error: 'Archivo Excel requerido' });
    }

    try {
        const workbook = xlsx.read(req.file.buffer, { type: 'buffer' });
        const sheet = workbook.Sheets[workbook.SheetNames[0]];
        if (!sheet) {
            return res.status(400).json({ error: 'Hoja de cálculo vacía' });
        }

        const rows = xlsx.utils.sheet_to_json(sheet, { defval: '' });
        const courseRows = [];

        rows.forEach(row => {
            const codigo = String(row.codigo_curso || row.Codigo_Curso || row.codigo || row.Codigo || '').trim();
            const nombre = String(row.nombre_curso || row.Nombre_Curso || row.nombre || row.Curso || row.Nombre || '').trim();
            const tipo = String(row.tipo || row.Tipo || '').trim();
            const modelo = String(row.modelo_asunto || row.Modelo_Asunto || row.modelo || row.Modelo || '').trim();
            const creditos = String(row.creditos_ceu || row.Creditos_CEU || row.creditos || row.Creditos || '').trim();

            if (!codigo || !nombre) return;

            courseRows.push([codigo, nombre, tipo, modelo, creditos]);
        });

        if (!courseRows.length) {
            return res.status(400).json({ error: 'No se encontraron cursos válidos en el archivo' });
        }

        const query = `
            INSERT INTO Cursos (codigo_curso, nombre_curso, tipo, modelo_asunto, creditos_ceu) 
            VALUES ? 
            ON DUPLICATE KEY UPDATE 
                nombre_curso = VALUES(nombre_curso), 
                tipo = VALUES(tipo), 
                modelo_asunto = VALUES(modelo_asunto), 
                creditos_ceu = VALUES(creditos_ceu)
        `;

        db.query(query, [courseRows], (err) => {
            if (err) return res.status(500).json({ error: err.message });
            res.json({ imported: courseRows.length });
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});


// API endpoint: Obtener métricas generales (usa vista para evitar full-scan repetido)
app.get('/api/kpis', (req, res) => {
    db.query('SELECT * FROM v_kpis_globales', (err, results) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(results[0]);
    });
});

// API endpoint: Gráfico de barras (Cursos completados por Técnico)
// Usa vista v_cursos_completados_por_tecnico con índice idx_estado_usuario
app.get('/api/grafico-tecnicos', (req, res) => {
    db.query('SELECT usuario, cursos_completados FROM v_cursos_completados_por_tecnico ORDER BY cursos_completados DESC', (err, results) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(results);
    });
});

// API endpoint: Gráfico circular (Distribución por tipo de curso)
// Usa vista v_cursos_por_tipo con índice idx_cursos_tipo
app.get('/api/grafico-tipos', (req, res) => {
    db.query('SELECT tipo, total AS count FROM v_cursos_por_tipo', (err, results) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(results);
    });
});

// API endpoint: Gráfico circular (Distribución de cursos completados por año)
app.get('/api/grafico-anos', (req, res) => {
    const query = `
        SELECT EXTRACT(YEAR FROM h.fecha_finalizacion) AS anio, COUNT(*) AS total 
        FROM historial_capacitaciones h
        JOIN tecnicos t ON h.usuario = t.usuario
        WHERE h.estado = 'COMPLETADO' AND h.fecha_finalizacion IS NOT NULL AND t.estado = 'Activo'
        GROUP BY EXTRACT(YEAR FROM h.fecha_finalizacion) 
        ORDER BY anio ASC
    `;
    db.query(query, (err, results) => {
        if (err) {
            console.error('DATABASE ERROR in /api/grafico-anos:', err);
            return res.status(500).json({ error: err.message });
        }
        res.json(results);
    });
});

// API endpoint: Registrar capacitación propia (para Técnico y Admin)
app.post('/api/mis-capacitaciones', requireRole(['tecnico', 'admin']), (req, res) => {
    const usuario = req.session.username;
    const {
        codigo_curso,
        estado,
        puntaje,
        tiempo_total,
        fecha_finalizacion,
        nombre_curso,
        tipo,
        modelo_asunto,
        creditos_ceu
    } = req.body;

    if (!codigo_curso) {
        return res.status(400).json({ error: 'El código del curso es requerido.' });
    }

    const cleanCodigo = codigo_curso.trim();

    // Paso 0: Verificar si el técnico ya registró este curso para evitar duplicados
    const queryDuplicate = 'SELECT id_capacitacion FROM Historial_Capacitaciones WHERE usuario = ? AND codigo_curso = ? LIMIT 1';
    db.query(queryDuplicate, [usuario, cleanCodigo], (errDup, dupResults) => {
        if (errDup) return res.status(500).json({ error: errDup.message });
        if (dupResults.length > 0) {
            return res.status(400).json({ error: 'Ya has registrado este curso anteriormente. No se permiten cursos duplicados.' });
        }

        // Paso 1: Verificar si el curso existe
        db.query('SELECT codigo_curso FROM Cursos WHERE codigo_curso = ? LIMIT 1', [cleanCodigo], (err, courses) => {
            if (err) return res.status(500).json({ error: err.message });

            const saveHistory = () => {
                // Paso 2: Asegurar que el técnico exista en la tabla tecnicos
                db.query('INSERT IGNORE INTO tecnicos (usuario, nombre_completo) VALUES (?, ?)', [usuario, usuario], (errTech) => {
                    if (errTech) return res.status(500).json({ error: errTech.message });

                    // Paso 3: Registrar en Historial_Capacitaciones
                    const queryHistory = `
                        INSERT INTO Historial_Capacitaciones 
                        (usuario, codigo_curso, estado, puntaje, tiempo_total, fecha_finalizacion)
                        VALUES (?, ?, ?, ?, ?, ?)
                        ON CONFLICT (usuario, codigo_curso) DO UPDATE SET 
                            estado = EXCLUDED.estado, 
                            puntaje = EXCLUDED.puntaje, 
                            tiempo_total = EXCLUDED.tiempo_total, 
                            fecha_finalizacion = EXCLUDED.fecha_finalizacion
                    `;
                    db.query(queryHistory, [
                        usuario,
                        cleanCodigo,
                        estado || 'COMPLETADO',
                        puntaje !== undefined && puntaje !== '' ? Number(puntaje) : null,
                        tiempo_total || null,
                        fecha_finalizacion || null
                    ], (errHist) => {
                        if (errHist) return res.status(500).json({ error: errHist.message });
                        res.json({ message: 'Curso asignado con éxito', codigo_curso: cleanCodigo });
                    });
                });
            };

            if (courses.length > 0) {
                saveHistory();
            } else {
                // Si el curso no existe, requerimos los detalles del mismo
                if (!nombre_curso) {
                    return res.status(202).json({ 
                        needDetails: true, 
                        message: 'El curso no existe. Por favor, proporcione los detalles del curso.' 
                    });
                }

                // Crear el curso e insertar historial
                const queryInsertCourse = `
                    INSERT INTO Cursos (codigo_curso, nombre_curso, tipo, modelo_asunto, creditos_ceu)
                    VALUES (?, ?, ?, ?, ?)
                `;
                db.query(queryInsertCourse, [
                    cleanCodigo,
                    nombre_curso.trim(),
                    tipo ? tipo.trim() : null,
                    modelo_asunto ? modelo_asunto.trim() : null,
                    creditos_ceu ? creditos_ceu.trim() : null
                ], (errInsert) => {
                    if (errInsert) return res.status(500).json({ error: errInsert.message });
                    saveHistory();
                });
            }
        });
    });
});

// API endpoint: Historial reciente (20 últimas filas, ordenado por fecha)
// FORCE INDEX fuerza el índice cubriente idx_hist_fecha_usuario_curso
app.get('/api/historial', (req, res) => {
    const query = `
        SELECT h.id_capacitacion, h.usuario, c.nombre_curso, c.tipo, h.estado, h.puntaje, h.tiempo_total, h.fecha_finalizacion
        FROM historial_capacitaciones h FORCE INDEX (idx_hist_fecha_usuario_curso)
        INNER JOIN cursos c ON h.codigo_curso = c.codigo_curso
        ORDER BY h.fecha_finalizacion DESC
        LIMIT 20
    `;
    db.query(query, (err, results) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(results);
    });
});

// --- SOPORTE TÉCNICO ---

app.get('/api/proyectos', requireLogin, (req, res) => {
    db.query('SELECT * FROM proyectos_soporte ORDER BY created_at DESC', (err, results) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(results);
    });
});

app.post('/api/proyectos', requireRole(['admin']), (req, res) => {
    const { titulo, descripcion } = req.body;
    if (!titulo) return res.status(400).json({ error: 'El título es requerido' });

    const tituloTrimmed = titulo.trim();

    db.query('SELECT id FROM proyectos_soporte WHERE LOWER(titulo) = LOWER(?)', [tituloTrimmed], (err, results) => {
        if (err) return res.status(500).json({ error: err.message });
        if (results.length > 0) {
            return res.status(400).json({ error: 'Ya existe un proyecto con ese nombre' });
        }

        db.query('INSERT INTO proyectos_soporte (titulo, descripcion) VALUES (?, ?)', [tituloTrimmed, descripcion], (err) => {
            if (err) return res.status(500).json({ error: err.message });
            res.json({ message: 'Proyecto creado con éxito' });
        });
    });
});

app.put('/api/proyectos/:id', requireRole(['admin']), (req, res) => {
    const { id } = req.params;
    const { titulo, descripcion } = req.body;
    if (!titulo) return res.status(400).json({ error: 'El título es requerido' });

    const tituloTrimmed = titulo.trim();

    db.query('SELECT id FROM proyectos_soporte WHERE LOWER(titulo) = LOWER(?) AND id != ?', [tituloTrimmed, id], (err, results) => {
        if (err) return res.status(500).json({ error: err.message });
        if (results.length > 0) {
            return res.status(400).json({ error: 'Ya existe otro proyecto con ese nombre' });
        }

        db.query('UPDATE proyectos_soporte SET titulo = ?, descripcion = ? WHERE id = ?', [tituloTrimmed, descripcion, id], (err) => {
            if (err) return res.status(500).json({ error: err.message });
            res.json({ message: 'Proyecto actualizado con éxito' });
        });
    });
});

app.delete('/api/proyectos/:id', requireRole(['admin']), (req, res) => {
    const { id } = req.params;
    
    // Primero, validar que no tenga trabajos vinculados, o si los tiene, decidir si se eliminan en cascada.
    // Asumiremos que el frontend pedirá confirmación y si se borra, se borra en cascada (o la BD lo hace si tiene ON DELETE CASCADE).
    // Si no tiene ON DELETE CASCADE, debemos borrar los trabajos primero.
    db.query('DELETE FROM trabajos_soporte WHERE proyecto_id = ?', [id], (err) => {
        if (err) return res.status(500).json({ error: err.message });
        
        db.query('DELETE FROM proyectos_soporte WHERE id = ?', [id], (err2) => {
            if (err2) return res.status(500).json({ error: err2.message });
            res.json({ message: 'Proyecto eliminado con éxito' });
        });
    });
});

app.get('/api/trabajos', requireLogin, (req, res) => {
    const { proyecto_id } = req.query;
    let query = 'SELECT * FROM trabajos_soporte';
    const params = [];
    
    if (proyecto_id) {
        query += ' WHERE proyecto_id = ?';
        params.push(proyecto_id);
    }
    query += ' ORDER BY fecha_trabajo DESC, created_at DESC';

    db.query(query, params, (err, results) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(results);
    });
});

app.post('/api/trabajos', requireRole(['admin']), async (req, res) => {
    const { proyecto_id, equipo_serie, tecnico_usuario, tipo_trabajo, ticket_serie, ticket_fecha, fecha_trabajo, descripcion, estado } = req.body;
    const final_tecnico = tecnico_usuario || req.session.username;

    if (!proyecto_id || !equipo_serie || !tipo_trabajo || !fecha_trabajo || !final_tecnico) {
        return res.status(400).json({ error: 'Faltan campos obligatorios' });
    }

    const equipos = equipo_serie.split(',').map(e => e.trim()).filter(e => e);
    if (equipos.length === 0) {
        return res.status(400).json({ error: 'Debe especificar al menos un equipo' });
    }

    const query = `
        INSERT INTO trabajos_soporte 
        (proyecto_id, tecnico_usuario, equipo_serie, tipo_trabajo, ticket_serie, ticket_fecha, fecha_trabajo, descripcion, estado)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;

    try {
        for (const eq of equipos) {
            await new Promise((resolve, reject) => {
                db.query(query, [
                    proyecto_id,
                    final_tecnico,
                    eq,
                    JSON.stringify(tipo_trabajo),
                    ticket_serie || null,
                    ticket_fecha || null,
                    fecha_trabajo,
                    descripcion || null,
                    estado || 'Asignado'
                ], (err) => {
                    if (err) return reject(err);
                    resolve();
                });
            });
        }
        res.json({ message: 'Trabajo(s) registrado(s) con éxito' });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.put('/api/trabajos/:id', requireRole(['admin']), (req, res) => {
    const { id } = req.params;
    const { equipo_serie, tecnico_usuario, tipo_trabajo, ticket_serie, ticket_fecha, fecha_trabajo, descripcion, estado } = req.body;

    if (!equipo_serie || !tipo_trabajo || !fecha_trabajo || !tecnico_usuario) {
        return res.status(400).json({ error: 'Faltan campos obligatorios' });
    }

    const query = `
        UPDATE trabajos_soporte 
        SET equipo_serie = ?, tecnico_usuario = ?, tipo_trabajo = ?, ticket_serie = ?, ticket_fecha = ?, fecha_trabajo = ?, descripcion = ?, estado = ?
        WHERE id = ?
    `;

    db.query(query, [
        equipo_serie,
        tecnico_usuario,
        JSON.stringify(tipo_trabajo),
        ticket_serie || null,
        ticket_fecha || null,
        fecha_trabajo,
        descripcion || null,
        estado || 'Asignado',
        id
    ], (err) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ message: 'Trabajo actualizado con éxito' });
    });
});

// ============================================================================
// API: Módulo de Activos Informáticos
// ============================================================================

// API endpoint: Obtener todos los activos
app.get('/api/activos', requireRole(['admin', 'auditor']), (req, res) => {
    const query = 'SELECT * FROM activos_informaticos ORDER BY id DESC';
    db.query(query, (err, results) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(results);
    });
});

// API endpoint: Crear un activo
app.post('/api/activos', requireRole(['admin']), (req, res) => {
    const { serie, marca_modelo, procesador, memoria, almacenamiento, sistema_operativo, hostname, area, ip, estado, usuario, comentarios } = req.body;
    if (!serie) {
        return res.status(400).json({ error: 'La serie es requerida' });
    }
    const query = `
        INSERT INTO activos_informaticos 
        (serie, marca_modelo, procesador, memoria, almacenamiento, sistema_operativo, hostname, area, ip, estado, usuario, comentarios) 
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;
    db.query(query, [
        serie.trim(), marca_modelo || null, procesador || null, memoria || null, almacenamiento || null, sistema_operativo || null, hostname || null, area || null, ip || null, estado || 'Disponible', usuario || null, comentarios || null
    ], (err) => {
        if (err) {
            if (err.code === 'ER_DUP_ENTRY' || (err.message && err.message.includes('unique constraint'))) {
                return res.status(400).json({ error: 'La serie ya está registrada' });
            }
            return res.status(500).json({ error: err.message });
        }
        res.json({ message: 'Activo creado con éxito', serie });
    });
});

// API endpoint: Editar un activo
app.put('/api/activos/:id', requireRole(['admin']), (req, res) => {
    const { id } = req.params;
    const { serie, marca_modelo, procesador, memoria, almacenamiento, sistema_operativo, hostname, area, ip, estado, usuario, comentarios } = req.body;
    if (!serie) {
        return res.status(400).json({ error: 'La serie es requerida' });
    }
    const query = `
        UPDATE activos_informaticos SET 
        serie = ?, marca_modelo = ?, procesador = ?, memoria = ?, almacenamiento = ?, sistema_operativo = ?, hostname = ?, area = ?, ip = ?, estado = ?, usuario = ?, comentarios = ?
        WHERE id = ?
    `;
    db.query(query, [
        serie.trim(), marca_modelo || null, procesador || null, memoria || null, almacenamiento || null, sistema_operativo || null, hostname || null, area || null, ip || null, estado || 'Disponible', usuario || null, comentarios || null, id
    ], (err) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ message: 'Activo actualizado con éxito', id });
    });
});

// API endpoint: Eliminar un activo
app.delete('/api/activos/:id', requireRole(['admin']), (req, res) => {
    const { id } = req.params;
    db.query('DELETE FROM activos_informaticos WHERE id = ?', [id], (err) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ message: 'Activo eliminado con éxito', id });
    });
});

// --- NUEVOS ENDPOINTS INVENTARIO ---

app.get('/api/inventario/assets', (req, res) => {
    db.query('SELECT * FROM inv_assets ORDER BY id DESC', (err, results) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(results);
    });
});

app.post('/api/inventario/assets', requireRole(['admin']), (req, res) => {
    const { serial_number, asset_tag, hostname, area, ip_address, brand, model, asset_type, processor, ram_gb, storage_gb, storage_type, operating_system, purchase_date, has_warranty, warranty_expiry, status, notes } = req.body;
    const query = `
        INSERT INTO inv_assets (serial_number, asset_tag, hostname, area, ip_address, brand, model, asset_type, processor, ram_gb, storage_gb, storage_type, operating_system, purchase_date, has_warranty, warranty_expiry, status, notes)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;
    db.query(query, [serial_number, asset_tag, hostname, area, ip_address, brand, model, asset_type, processor, ram_gb, storage_gb, storage_type, operating_system, purchase_date || null, has_warranty || false, warranty_expiry || null, status || 'disponible', notes], (err, results) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ message: 'Activo creado con éxito' });
    });
});

app.get('/api/inventario/assignments', (req, res) => {
    const query = `
        SELECT a.id, a.asset_id, a.project_id, a.assigned_user, a.assigned_email, a.assigned_department, a.rental_start, a.rental_end, a.return_date, a.monthly_rate, a.notes, a.is_active, a.created_by, a.created_at, a.updated_at,
               CASE WHEN a.is_active THEN 'activo' ELSE 'inactivo' END AS status,
               ast.serial_number, ast.brand, ast.model, p.name as project_name 
        FROM inv_assignments a
        LEFT JOIN inv_assets ast ON a.asset_id = ast.id
        LEFT JOIN inv_projects p ON a.project_id = p.id
        ORDER BY a.id DESC
    `;
    db.query(query, (err, results) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(results);
    });
});

app.get('/api/inventario/projects', (req, res) => {
    db.query('SELECT id, name AS project_name, client_name AS company_name, location, status FROM inv_projects ORDER BY name ASC', (err, results) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(results);
    });
});

app.get('/api/inventario/history', (req, res) => {
    const query = `
        SELECT h.*, a.serial_number 
        FROM inv_asset_history h
        LEFT JOIN inv_assets a ON h.asset_id = a.id
        ORDER BY h.created_at DESC
    `;
    db.query(query, (err, results) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(results);
    });
});

// --- INVENTARIO ADICIONAL ENDPOINTS ---

app.put('/api/inventario/assets/:id', (req, res) => {
    const { serial_number, equipment_type, brand, model, status } = req.body;
    db.query('UPDATE inv_assets SET serial_number=?, asset_type=?, brand=?, model=?, status=? WHERE id=?', 
        [serial_number, equipment_type, brand, model, status, req.params.id], 
        (err) => {
            if (err) return res.status(500).json({ error: err.message });
            res.json({ message: 'Actualizado' });
        });
});

app.delete('/api/inventario/assets/:id', (req, res) => {
    db.query('DELETE FROM inv_assets WHERE id=?', [req.params.id], (err) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ message: 'Eliminado' });
    });
});

// --- Acciones Masivas y Excel (Inventario) ---

app.post('/api/inventario/assets/mass-delete', (req, res) => {
    const { ids } = req.body;
    if (!ids || !ids.length) return res.status(400).json({ error: 'No IDs provided' });
    
    const placeholders = ids.map(() => '?').join(',');
    db.query(`DELETE FROM inv_assets WHERE id IN (${placeholders})`, ids, (err) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ message: 'Activos eliminados' });
    });
});

app.put('/api/inventario/assets/mass-update', (req, res) => {
    const { ids, updates } = req.body;
    if (!ids || !ids.length || !updates || Object.keys(updates).length === 0) {
        return res.status(400).json({ error: 'Invalid data' });
    }
    
    const fields = [];
    const values = [];
    for (const [key, val] of Object.entries(updates)) {
        fields.push(`${key}=?`);
        values.push(val);
    }
    
    const placeholders = ids.map(() => '?').join(',');
    const query = `UPDATE inv_assets SET ${fields.join(', ')} WHERE id IN (${placeholders})`;
    
    db.query(query, [...values, ...ids], (err) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ message: 'Activos actualizados' });
    });
});

app.post('/api/inventario/assets/mass-comment', (req, res) => {
    const { ids, comment } = req.body;
    if (!ids || !ids.length || !comment) return res.status(400).json({ error: 'Invalid data' });
    
    const placeholders = ids.map(() => '?').join(',');
    const query = `UPDATE inv_assets SET notes = CASE WHEN notes IS NULL OR notes = '' THEN ? ELSE CONCAT(notes, '\n', ?) END WHERE id IN (${placeholders})`;
    
    db.query(query, [comment, comment, ...ids], (err) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ message: 'Comentarios añadidos' });
    });
});

app.post('/api/inventario/assets/mass-move', (req, res) => {
    const { ids, project_id, assigned_user } = req.body;
    if (!ids || !ids.length) return res.status(400).json({ error: 'No IDs provided' });

    const newStatus = project_id ? 'alquilado' : 'disponible';
    const placeholders = ids.map(() => '?').join(',');
    
    db.query(`UPDATE inv_assets SET status = ? WHERE id IN (${placeholders})`, [newStatus, ...ids], (err) => {
        if (err) return res.status(500).json({ error: err.message });

        db.query(`UPDATE inv_assignments SET is_active = false, return_date = CURRENT_TIMESTAMP WHERE asset_id IN (${placeholders}) AND is_active = true`, ids, (err2) => {
            if (err2) return res.status(500).json({ error: err2.message });

            if (project_id) {
                const values = ids.map(id => [id, project_id, assigned_user || null, true]);
                db.query(`INSERT INTO inv_assignments (asset_id, project_id, assigned_user, is_active) VALUES ?`, [values], (err3) => {
                    if (err3) return res.status(500).json({ error: err3.message });
                    res.json({ message: 'Asignaciones actualizadas' });
                });
            } else {
                res.json({ message: 'Asignaciones removidas' });
            }
        });
    });
});

app.get('/api/inventario/assets/export-excel', (req, res) => {
    const query = `
        SELECT a.*, p.client_name as company_name, p.name as project_name, asg.assigned_user 
        FROM inv_assets a 
        LEFT JOIN inv_assignments asg ON a.id = asg.asset_id AND asg.is_active = true
        LEFT JOIN inv_projects p ON asg.project_id = p.id
    `;
    db.query(query, (err, results) => {
        if (err) return res.status(500).json({ error: err.message });
        
        const worksheet = xlsx.utils.json_to_sheet(results.map(r => ({
            'ID': r.id,
            'Serie': r.serial_number,
            'Etiqueta': r.asset_tag,
            'Hostname': r.hostname,
            'Área': r.area,
            'IP': r.ip_address,
            'Marca': r.brand,
            'Modelo': r.model,
            'Tipo': r.asset_type,
            'Procesador': r.processor,
            'RAM': r.ram_gb,
            'Almacenamiento (GB)': r.storage_gb,
            'Tipo Almacenamiento': r.storage_type,
            'Sistema Operativo': r.operating_system,
            'Fecha Compra': r.purchase_date,
            'Garantía': r.has_warranty ? 'Sí' : 'No',
            'Vencimiento Garantía': r.warranty_expiry,
            'Estado': r.status,
            'Empresa': r.company_name,
            'Proyecto Actual': r.project_name,
            'Usuario Asignado': r.assigned_user,
            'Notas': r.notes
        })));
        
        const workbook = xlsx.utils.book_new();
        xlsx.utils.book_append_sheet(workbook, worksheet, "Activos");
        
        const buf = xlsx.write(workbook, { type: 'buffer', bookType: 'xlsx' });
        res.setHeader('Content-Disposition', 'attachment; filename="Inventario_Activos.xlsx"');
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.send(buf);
    });
});

app.post('/api/inventario/assets/import-excel', upload.single('file'), (req, res) => {
    if (!req.file) return res.status(400).json({ error: 'Archivo Excel requerido' });
    
    try {
        const workbook = xlsx.read(req.file.buffer, { type: 'buffer' });
        const sheetName = workbook.SheetNames[0];
        const rows = xlsx.utils.sheet_to_json(workbook.Sheets[sheetName]);
        
        if (!rows || rows.length === 0) return res.status(400).json({ error: 'El archivo está vacío' });
        
        let inserted = 0;
        let skipped = 0;
        let pending = rows.length;
        
        rows.forEach(row => {
            const serie = row['Serie'] || row['serial_number'];
            if (!serie) {
                skipped++;
                pending--;
                if (pending === 0) return res.json({ inserted, skipped });
                return;
            }
            
            const asset_tag = row['Etiqueta'] || row['asset_tag'] || null;
            const hostname = row['Hostname'] || row['hostname'] || null;
            const area = row['Área'] || row['area'] || null;
            const ip_address = row['IP'] || row['ip_address'] || null;
            const brand = row['Marca'] || row['brand'] || null;
            const model = row['Modelo'] || row['model'] || null;
            const asset_type = row['Tipo'] || row['asset_type'] || null;
            const processor = row['Procesador'] || row['processor'] || null;
            const ram_gb = row['RAM'] || row['ram_gb'] || null;
            const storage_gb = row['Almacenamiento (GB)'] || row['storage_gb'] || null;
            const storage_type = row['Tipo Almacenamiento'] || row['storage_type'] || null;
            const os = row['Sistema Operativo'] || row['operating_system'] || null;
            const status = row['Estado'] || row['status'] || 'disponible';
            const notes = row['Notas'] || row['notes'] || null;
            
            const query = `
                INSERT INTO inv_assets 
                (serial_number, asset_tag, hostname, area, ip_address, brand, model, asset_type, processor, ram_gb, storage_gb, storage_type, operating_system, status, notes)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            `;
            
            db.query(query, [serie, asset_tag, hostname, area, ip_address, brand, model, asset_type, processor, ram_gb, storage_gb, storage_type, os, status, notes], (err) => {
                if (err) {
                    skipped++;
                } else {
                    inserted++;
                }
                
                pending--;
                if (pending === 0) {
                    res.json({ inserted, skipped });
                }
            });
        });
        
    } catch (e) {
        console.error('Error procesando Excel de inventario:', e);
        res.status(500).json({ error: 'Error interno al procesar el archivo' });
    }
});

app.post('/api/inventario/projects', (req, res) => {
    const { company_name, project_name, location } = req.body;
    db.query('INSERT INTO inv_projects (name, client_name, location, status) VALUES (?, ?, ?, ?)', 
        [project_name || company_name, company_name, location, 'activo'], 
        (err) => {
            if (err) return res.status(500).json({ error: err.message });
            res.json({ message: 'Creado' });
        });
});

app.put('/api/inventario/projects/:id', (req, res) => {
    const { company_name, project_name, location } = req.body;
    db.query('UPDATE inv_projects SET name=?, client_name=?, location=? WHERE id=?', 
        [project_name || company_name, company_name, location, req.params.id], 
        (err) => {
            if (err) return res.status(500).json({ error: err.message });
            res.json({ message: 'Actualizado' });
        });
});

app.delete('/api/inventario/projects/:id', (req, res) => {
    db.query('DELETE FROM inv_projects WHERE id=?', [req.params.id], (err) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ message: 'Eliminado' });
    });
});

app.post('/api/inventario/assignments', (req, res) => {
    const { serial_number, project_id, assigned_user, assigned_date } = req.body;
    // We need asset_id from serial_number
    db.query('SELECT id FROM inv_assets WHERE serial_number=?', [serial_number], (err, assets) => {
        if (err || assets.length === 0) return res.status(404).json({ error: 'Activo no encontrado' });
        const asset_id = assets[0].id;
        db.query('INSERT INTO inv_assignments (asset_id, project_id, assigned_user, is_active, rental_start) VALUES (?, ?, ?, ?, ?)',
            [asset_id, project_id, assigned_user, true, assigned_date || new Date()],
            (err) => {
                if (err) return res.status(500).json({ error: err.message });
                db.query('UPDATE inv_assets SET status=? WHERE id=?', ['alquilado', asset_id], () => {
                    res.json({ message: 'Asignado' });
                });
            });
    });
});

app.put('/api/inventario/assignments/:id', (req, res) => {
    const { status, return_date } = req.body;
    db.query('UPDATE inv_assignments SET is_active=?, return_date=? WHERE id=?', 
        [status === 'activo', return_date, req.params.id], 
        (err) => {
            if (err) return res.status(500).json({ error: err.message });
            res.json({ message: 'Actualizado' });
        });
});

app.get('/api/inventario/users', (req, res) => {
    db.query('SELECT id, username, email, full_name, role, is_active FROM inv_users ORDER BY username', (err, results) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(results);
    });
});

app.post('/api/inventario/users', (req, res) => {
    const { username, full_name, password_hash, role } = req.body;
    db.query('INSERT INTO inv_users (username, full_name, password_hash, role) VALUES (?, ?, ?, ?)', 
        [username, full_name, password_hash, role], 
        (err) => {
            if (err) return res.status(500).json({ error: err.message });
            res.json({ message: 'Creado' });
        });
});

app.delete('/api/inventario/users/:id', (req, res) => {
    db.query('DELETE FROM inv_users WHERE id=?', [req.params.id], (err) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ message: 'Eliminado' });
    });
});

// -----------------------------------

// Iniciar servidor o exportar para Vercel
const PORT = process.env.PORT || 3000;
if (process.env.NODE_ENV !== 'production' && !process.env.VERCEL) {
    console.log('SERVER: llamando a app.listen');
    app.listen(PORT, () => {
        console.log(`Servidor corriendo en http://localhost:${PORT}`);
    });
}

module.exports = app;