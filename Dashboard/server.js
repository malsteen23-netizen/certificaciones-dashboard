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
const SESSION_SECRET = process.env.SESSION_SECRET || 'fallback-secret-key-1234567890123456';

function encrypt(text) {
    const cipher = crypto.createCipheriv('aes-256-cbc', crypto.scryptSync(SESSION_SECRET, 'salt', 32), Buffer.alloc(16, 0));
    let encrypted = cipher.update(text, 'utf8', 'hex');
    encrypted += cipher.final('hex');
    return encrypted;
}

function decrypt(text) {
    try {
        const decipher = crypto.createDecipheriv('aes-256-cbc', crypto.scryptSync(SESSION_SECRET, 'salt', 32), Buffer.alloc(16, 0));
        let decrypted = decipher.update(text, 'hex', 'utf8');
        decrypted += decipher.final('utf8');
        return decrypted;
    } catch (e) {
        return null;
    }
}

function hashPassword(password) {
    return crypto.createHash('sha256').update(password).digest('hex');
}

function createSession(user) {
    const sessionData = {
        id: user.id,
        username: user.username,
        role: user.role,
        expires: Date.now() + SESSION_TTL
    };
    return encrypt(JSON.stringify(sessionData));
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
    
    const decrypted = decrypt(token);
    if (!decrypted) return null;
    
    try {
        const session = JSON.parse(decrypted);
        if (session.expires < Date.now()) {
            return null;
        }
        return session;
    } catch (e) {
        return null;
    }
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
                'ON CONFLICT (codigo_curso) DO UPDATE SET nombre_curso = EXCLUDED.nombre_curso, tipo = EXCLUDED.tipo, modelo_asunto = EXCLUDED.modelo_asunto, creditos_ceu = EXCLUDED.creditos_ceu, marca = EXCLUDED.marca');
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

    console.log(`[LOGIN] Intento de acceso - Usuario: "${username}"`);
    const query = 'SELECT id, username, password_hash, role FROM usuarios WHERE LOWER(username) = LOWER(?) LIMIT 1';
    db.query(query, [username], (err, results) => {
        if (err) {
            console.error(`[LOGIN] Error de base de datos para usuario "${username}":`, err.message);
            return res.status(500).json({ error: err.message });
        }
        if (!results.length) {
            console.warn(`[LOGIN] Credenciales inválidas - Usuario no encontrado: "${username}"`);
            return res.status(401).json({ error: 'Credenciales inválidas' });
        }

        const user = results[0];
        const inputHash = hashPassword(password);
        if (user.password_hash !== inputHash) {
            console.warn(`[LOGIN] Credenciales inválidas - Contraseña incorrecta para el usuario: "${username}"`);
            return res.status(401).json({ error: 'Credenciales inválidas' });
        }

        console.log(`[LOGIN] Acceso concedido - Usuario: "${username}" (Rol: ${user.role})`);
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

                const marcaRaw = String(row.MARCA || row.Marca || row.marca || '').trim();
                const marca = marcaRaw || 'Lenovo';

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

                courseRowsMap.set(codigo, [codigo, nombre, tipo, modelo, creditos, marca]);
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

            const insertCourses = 'INSERT IGNORE INTO Cursos (codigo_curso, nombre_curso, tipo, modelo_asunto, creditos_ceu, marca) VALUES ?';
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
            c.marca AS "MARCA",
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
        let fotoUrl;
        try {
            // Intenta guardar localmente si el sistema de archivos es de escritura
            fs.writeFileSync(filePath, req.file.buffer);
            fotoUrl = `/uploads/${fileName}`;
        } catch (fsError) {
            // Fallback a Base64 si el filesystem es de solo lectura (ej. Vercel)
            console.warn('Filesystem is read-only. Storing image as Base64 in database.', fsError.message);
            const base64Data = req.file.buffer.toString('base64');
            fotoUrl = `data:${req.file.mimetype};base64,${base64Data}`;
        }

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
            SELECT c.codigo_curso, c.nombre_curso, c.tipo, c.marca, h.estado, h.puntaje, h.tiempo_total, h.fecha_finalizacion 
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
        const query = 'SELECT codigo_curso, nombre_curso, tipo, modelo_asunto, creditos_ceu, marca FROM cursos FORCE INDEX (idx_cursos_nombre) ORDER BY nombre_curso ASC';
        db.query(query, (err, results) => {
            if (err) return res.status(500).json({ error: err.message });
            res.json(results);
        });
    }
});

// API endpoint: Crear un curso manualmente (Admin y Tecnico)
app.post('/api/cursos', requireRole(['admin', 'tecnico']), (req, res) => {
    const { codigo_curso, nombre_curso, tipo, estado, puntaje, tiempo_total, fecha_finalizacion, marca } = req.body;
    const { username, role } = req.session;

    if (!codigo_curso || !nombre_curso) {
        return res.status(400).json({ error: 'Código y nombre de curso son requeridos' });
    }

    const cleanCodigo = codigo_curso.trim();
    const cleanMarca = (marca && marca.trim()) || 'Lenovo';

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
                INSERT INTO Cursos (codigo_curso, nombre_curso, tipo, modelo_asunto, creditos_ceu, marca)
                VALUES (?, ?, ?, NULL, 'Aprobado', ?)
            `;
            db.query(queryCourse, [cleanCodigo, nombre_curso.trim(), tipo ? tipo.trim() : null, cleanMarca], (errCourse) => {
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
    const { nombre_curso, tipo, estado, puntaje, tiempo_total, fecha_finalizacion, marca } = req.body;
    const { username, role } = req.session;

    if (!nombre_curso) {
        return res.status(400).json({ error: 'El nombre del curso es requerido' });
    }

    const cleanMarca = (marca && marca.trim()) || 'Lenovo';
    
    // Primero actualizar la tabla cursos (nombre_curso, tipo y marca, limpiar modelo y fijar crédito)
    const queryCourse = 'UPDATE cursos SET nombre_curso = ?, tipo = ?, modelo_asunto = NULL, creditos_ceu = \'Aprobado\', marca = ? WHERE codigo_curso = ?';
    db.query(queryCourse, [
        nombre_curso.trim(),
        tipo ? tipo.trim() : null,
        cleanMarca,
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
            const marca = String(row.marca || row.Marca || row.MARCA || '').trim() || 'Lenovo';

            if (!codigo || !nombre) return;

            courseRows.push([codigo, nombre, tipo, modelo, creditos, marca]);
        });

        if (!courseRows.length) {
            return res.status(400).json({ error: 'No se encontraron cursos válidos en el archivo' });
        }

        const query = `
            INSERT INTO Cursos (codigo_curso, nombre_curso, tipo, modelo_asunto, creditos_ceu, marca) 
            VALUES ? 
            ON DUPLICATE KEY UPDATE 
                nombre_curso = VALUES(nombre_curso), 
                tipo = VALUES(tipo), 
                modelo_asunto = VALUES(modelo_asunto), 
                creditos_ceu = VALUES(creditos_ceu),
                marca = VALUES(marca)
        `;

        db.query(query, [courseRows], (err) => {
            if (err) return res.status(500).json({ error: err.message });
            res.json({ imported: courseRows.length });
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});


// API endpoint: Obtener marcas disponibles
app.get('/api/marcas', (req, res) => {
    const query = `
        SELECT DISTINCT COALESCE(NULLIF(TRIM(marca), ''), 'Lenovo') AS marca 
        FROM cursos 
        ORDER BY marca ASC
    `;
    db.query(query, (err, results) => {
        if (err) return res.status(500).json({ error: err.message });
        const marcas = results ? results.map(r => r.marca).filter(Boolean) : [];
        res.json(marcas);
    });
});

// API endpoint: Gráfico circular (Distribución por marca)
app.get('/api/grafico-marcas', (req, res) => {
    const query = `
        SELECT COALESCE(NULLIF(TRIM(c.marca), ''), 'Lenovo') AS marca, COUNT(*) AS count
        FROM historial_capacitaciones h
        JOIN cursos c ON h.codigo_curso = c.codigo_curso
        JOIN tecnicos t ON h.usuario = t.usuario
        WHERE h.estado = 'COMPLETADO' AND t.estado = 'Activo'
        GROUP BY COALESCE(NULLIF(TRIM(c.marca), ''), 'Lenovo')
        ORDER BY count DESC
    `;
    db.query(query, (err, results) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(results);
    });
});

// API endpoint: Obtener métricas generales (usa vista o filtro por marca)
app.get('/api/kpis', (req, res) => {
    const marca = req.query.marca ? req.query.marca.trim() : '';
    if (marca) {
        const query = `
            SELECT 
                count(DISTINCT h.usuario) AS tecnicos_activos,
                count(DISTINCT h.usuario) AS total_tecnicos, 
                count(DISTINCT h.codigo_curso) AS total_cursos, 
                count(*) AS total_capacitaciones, 
                round(avg(h.puntaje), 2) AS promedio_global
            FROM historial_capacitaciones h
            JOIN cursos c ON h.codigo_curso = c.codigo_curso
            JOIN tecnicos t ON h.usuario = t.usuario
            WHERE t.estado = 'Activo' AND COALESCE(NULLIF(TRIM(c.marca), ''), 'Lenovo') = ?
        `;
        db.query(query, [marca], (err, results) => {
            if (err) return res.status(500).json({ error: err.message });
            res.json(results[0] || { tecnicos_activos: 0, total_tecnicos: 0, total_cursos: 0, total_capacitaciones: 0, promedio_global: 0 });
        });
    } else {
        db.query('SELECT * FROM v_kpis_globales', (err, results) => {
            if (err) return res.status(500).json({ error: err.message });
            res.json(results[0]);
        });
    }
});

// API endpoint: Gráfico de barras (Cursos completados por Técnico)
app.get('/api/grafico-tecnicos', (req, res) => {
    const marca = req.query.marca ? req.query.marca.trim() : '';
    if (marca) {
        const query = `
            SELECT h.usuario, COUNT(*) AS cursos_completados 
            FROM historial_capacitaciones h
            JOIN cursos c ON h.codigo_curso = c.codigo_curso
            JOIN tecnicos t ON h.usuario = t.usuario
            WHERE h.estado = 'COMPLETADO' AND t.estado = 'Activo' AND COALESCE(NULLIF(TRIM(c.marca), ''), 'Lenovo') = ?
            GROUP BY h.usuario
            ORDER BY cursos_completados DESC
        `;
        db.query(query, [marca], (err, results) => {
            if (err) return res.status(500).json({ error: err.message });
            res.json(results);
        });
    } else {
        db.query('SELECT usuario, cursos_completados FROM v_cursos_completados_por_tecnico ORDER BY cursos_completados DESC', (err, results) => {
            if (err) return res.status(500).json({ error: err.message });
            res.json(results);
        });
    }
});

// API endpoint: Gráfico circular (Distribución por tipo de curso)
app.get('/api/grafico-tipos', (req, res) => {
    const marca = req.query.marca ? req.query.marca.trim() : '';
    if (marca) {
        const query = `
            SELECT COALESCE(NULLIF(c.tipo, ''), 'Sin Tipo') AS tipo, COUNT(*) AS count
            FROM historial_capacitaciones h
            JOIN cursos c ON h.codigo_curso = c.codigo_curso
            JOIN tecnicos t ON h.usuario = t.usuario
            WHERE h.estado = 'COMPLETADO' AND t.estado = 'Activo' AND COALESCE(NULLIF(TRIM(c.marca), ''), 'Lenovo') = ?
            GROUP BY COALESCE(NULLIF(c.tipo, ''), 'Sin Tipo')
            ORDER BY count DESC
        `;
        db.query(query, [marca], (err, results) => {
            if (err) return res.status(500).json({ error: err.message });
            res.json(results);
        });
    } else {
        db.query('SELECT tipo, total AS count FROM v_cursos_por_tipo', (err, results) => {
            if (err) return res.status(500).json({ error: err.message });
            res.json(results);
        });
    }
});

// API endpoint: Gráfico circular (Distribución de cursos completados por año)
app.get('/api/grafico-anos', (req, res) => {
    const marca = req.query.marca ? req.query.marca.trim() : '';
    let query = `
        SELECT EXTRACT(YEAR FROM h.fecha_finalizacion) AS anio, COUNT(*) AS total 
        FROM historial_capacitaciones h
        JOIN cursos c ON h.codigo_curso = c.codigo_curso
        JOIN tecnicos t ON h.usuario = t.usuario
        WHERE h.estado = 'COMPLETADO' AND h.fecha_finalizacion IS NOT NULL AND t.estado = 'Activo'
    `;
    const params = [];
    if (marca) {
        query += ` AND COALESCE(NULLIF(TRIM(c.marca), ''), 'Lenovo') = ?`;
        params.push(marca);
    }
    query += ` GROUP BY EXTRACT(YEAR FROM h.fecha_finalizacion) ORDER BY anio ASC`;

    db.query(query, params, (err, results) => {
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
        creditos_ceu,
        marca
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
                    db.queryHistory = undefined;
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
                    INSERT INTO Cursos (codigo_curso, nombre_curso, tipo, modelo_asunto, creditos_ceu, marca)
                    VALUES (?, ?, ?, ?, ?, ?)
                `;
                db.query(queryInsertCourse, [
                    cleanCodigo,
                    nombre_curso.trim(),
                    tipo ? tipo.trim() : null,
                    modelo_asunto ? modelo_asunto.trim() : null,
                    creditos_ceu ? creditos_ceu.trim() : null,
                    marca ? marca.trim() : 'Lenovo'
                ], (errInsert) => {
                    if (errInsert) return res.status(500).json({ error: errInsert.message });
                    saveHistory();
                });
            }
        });
    });
});

// API endpoint: Historial reciente (20 últimas filas, ordenado por fecha, opcional filtro por marca)
app.get('/api/historial', (req, res) => {
    const marca = req.query.marca ? req.query.marca.trim() : '';
    let query = `
        SELECT h.id_capacitacion, h.usuario, c.nombre_curso, c.tipo, c.marca, h.estado, h.puntaje, h.tiempo_total, h.fecha_finalizacion
        FROM historial_capacitaciones h
        INNER JOIN cursos c ON h.codigo_curso = c.codigo_curso
    `;
    const params = [];
    if (marca) {
        query += ` WHERE COALESCE(NULLIF(TRIM(c.marca), ''), 'Lenovo') = ?`;
        params.push(marca);
    }
    query += ` ORDER BY h.fecha_finalizacion DESC LIMIT 20`;

    db.query(query, params, (err, results) => {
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

app.delete('/api/trabajos/:id', requireRole(['admin']), (req, res) => {
    const { id } = req.params;
    const query = 'DELETE FROM trabajos_soporte WHERE id = ?';
    db.query(query, [id], (err, result) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ message: 'Trabajo eliminado con éxito' });
    });
});

function parseSoporteExcelDate(val) {
    if (val === null || val === undefined || val === '') return null;
    if (val instanceof Date && !isNaN(val.getTime())) {
        return val.toISOString().slice(0, 10);
    }
    if (typeof val === 'number' && val > 10000 && val < 100000) {
        const d = new Date(Math.round((val - 25569) * 86400 * 1000));
        if (!isNaN(d.getTime())) return d.toISOString().slice(0, 10);
    }
    const str = String(val).trim();
    if (!str) return null;
    if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
        return str.slice(0, 10);
    }
    const dmy = str.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/);
    if (dmy) {
        const day = dmy[1].padStart(2, '0');
        const month = dmy[2].padStart(2, '0');
        let year = dmy[3];
        if (year.length === 2) year = '20' + year;
        return `${year}-${month}-${day}`;
    }
    const fallback = parseSpanishDate(str);
    if (fallback && !isNaN(fallback.getTime())) {
        return fallback.toISOString().slice(0, 10);
    }
    return null;
}

app.post('/api/trabajos/import', requireRole(['admin']), upload.single('file'), async (req, res) => {
    if (!req.file) {
        return res.status(400).json({ error: 'Archivo Excel requerido.' });
    }

    try {
        const workbook = xlsx.read(req.file.buffer, { type: 'buffer' });
        const sheet = workbook.Sheets[workbook.SheetNames[0]];
        if (!sheet) {
            return res.status(400).json({ error: 'La hoja de cálculo está vacía.' });
        }

        const rows = xlsx.utils.sheet_to_json(sheet, { defval: '' });
        if (!rows || rows.length === 0) {
            return res.status(400).json({ error: 'El archivo Excel no contiene filas de datos.' });
        }

        const normalizeKey = (k) => String(k || '')
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, ' ')
            .trim();

        const getField = (normRow, aliases) => {
            for (const alias of aliases) {
                const v = normRow[alias];
                if (v !== undefined && v !== null && String(v).trim() !== '') {
                    return v;
                }
            }
            return '';
        };

        // Cargar proyectos y técnicos existentes para mapear nombres
        const projRes = await pgPool.query('SELECT id, titulo FROM proyectos_soporte');
        const proyectosByName = new Map();
        const proyectosById = new Map();
        projRes.rows.forEach(p => {
            proyectosByName.set(String(p.titulo).trim().toLowerCase(), p.id);
            proyectosById.set(String(p.id), p.id);
        });

        const techRes = await pgPool.query('SELECT usuario FROM tecnicos');
        const tecnicosMap = new Map();
        techRes.rows.forEach(t => {
            if (t.usuario) {
                const canonicalUsuario = String(t.usuario).trim();
                if (canonicalUsuario) {
                    tecnicosMap.set(canonicalUsuario.toLowerCase(), canonicalUsuario);
                }
            }
        });

        const defaultProyectoId = req.body && req.body.proyecto_id ? String(req.body.proyecto_id).trim() : '';
        const estadoCanonico = {
            'asignado': 'Asignado',
            'en proceso': 'En proceso',
            'en revision': 'En revisión',
            'diagnostico': 'Diagnóstico',
            'finalizado': 'Finalizado'
        };

        // Fase 1: Parsear y validar que todos los técnicos existan (solo por usuario, sin distinguir mayúsculas/minúsculas)
        const parsedRows = [];
        const invalidTechErrors = [];

        for (let i = 0; i < rows.length; i++) {
            const rowNum = i + 2;
            const rawRow = rows[i];
            const normRow = {};
            for (const [k, v] of Object.entries(rawRow)) {
                normRow[normalizeKey(k)] = v;
            }

            const rawSerie = String(getField(normRow, [
                'equipo serie', 'equipo', 'serie', 'series', 'serial', 'serial number', 'numero de serie', 'nro serie'
            ])).trim();

            const rawProyecto = String(getField(normRow, [
                'proyecto', 'proyecto id', 'nombre proyecto', 'project'
            ])).trim();

            const rawTecnico = String(getField(normRow, [
                'tecnico', 'tecnico usuario', 'usuario tecnico', 'usuario', 'nombre tecnico', 'nombre del tecnico', 'tecnico asignado', 'tecnico responsable', 'responsable', 'especialista'
            ])).trim();

            const rawFecha = getField(normRow, [
                'fecha', 'fecha trabajo', 'fecha de trabajo', 'date'
            ]);

            const rawTipos = getField(normRow, [
                'trabajos realizados', 'trabajo realizado', 'tipo trabajo', 'tipo de trabajo', 'tipos', 'actividad'
            ]);

            const rawTicket = String(getField(normRow, [
                'ticket', 'ticket serie', 'ticket vinculado', 'nro ticket', 'numero ticket', 'incidente', 'caso'
            ])).trim();

            const rawTicketFecha = getField(normRow, [
                'fecha ticket', 'fecha de ticket', 'ticket fecha'
            ]);

            const rawDescripcion = String(getField(normRow, [
                'descripcion', 'detalle', 'observacion', 'observaciones', 'notas', 'comentario', 'comentarios'
            ])).trim();

            const rawEstado = String(getField(normRow, [
                'estado', 'status'
            ])).trim();

            // Saltar filas totalmente vacías
            if (!rawSerie && !rawProyecto && !rawTecnico && !rawTicket && !rawDescripcion) {
                continue;
            }

            if (!rawTecnico) {
                invalidTechErrors.push(`Fila ${rowNum}: falta indicar el usuario del técnico.`);
                continue;
            }

            const matchedTecnico = tecnicosMap.get(rawTecnico.toLowerCase());
            if (!matchedTecnico) {
                invalidTechErrors.push(`Fila ${rowNum}: técnico "${rawTecnico}" no coincide con ningún usuario registrado.`);
                continue;
            }

            parsedRows.push({
                rowNum,
                rawSerie,
                rawProyecto,
                tecnicoFinal: matchedTecnico,
                rawFecha,
                rawTipos,
                rawTicket,
                rawTicketFecha,
                rawDescripcion,
                rawEstado
            });
        }

        if (invalidTechErrors.length > 0) {
            return res.status(400).json({
                error: `Importación cancelada: se encontraron ${invalidTechErrors.length} fila(s) con técnico no válido. No se guardó ningún registro.`,
                invalidTechnicians: invalidTechErrors
            });
        }

        if (parsedRows.length === 0) {
            return res.status(400).json({ error: 'El archivo Excel no contiene filas de datos.' });
        }

        // Fase 2: Insertar proyectos nuevos y trabajos validados
        let importedCount = 0;
        let projectsCreated = 0;
        const errors = [];
        const todayStr = new Date().toISOString().slice(0, 10);

        for (const item of parsedRows) {
            const {
                rowNum,
                rawSerie,
                rawProyecto,
                tecnicoFinal,
                rawFecha,
                rawTipos,
                rawTicket,
                rawTicketFecha,
                rawDescripcion,
                rawEstado
            } = item;

            if (!rawSerie) {
                errors.push(`Fila ${rowNum}: falta el campo Equipo (Serie).`);
                continue;
            }

            // Resolver proyecto_id
            let proyectoId = null;
            if (rawProyecto) {
                const projKey = rawProyecto.toLowerCase();
                if (proyectosByName.has(projKey)) {
                    proyectoId = proyectosByName.get(projKey);
                } else if (proyectosById.has(rawProyecto)) {
                    proyectoId = proyectosById.get(rawProyecto);
                } else {
                    const insertProj = await pgPool.query(
                        'INSERT INTO proyectos_soporte (titulo, descripcion) VALUES ($1, $2) RETURNING id',
                        [rawProyecto, 'Creado automáticamente desde importación Excel']
                    );
                    proyectoId = insertProj.rows[0].id;
                    proyectosByName.set(projKey, proyectoId);
                    proyectosById.set(String(proyectoId), proyectoId);
                    projectsCreated++;
                }
            } else if (defaultProyectoId && proyectosById.has(defaultProyectoId)) {
                proyectoId = proyectosById.get(defaultProyectoId);
            }

            if (!proyectoId) {
                errors.push(`Fila ${rowNum} (${rawSerie}): falta indicar el Proyecto (o selecciona un proyecto antes de importar).`);
                continue;
            }

            // Resolver fechas
            const fechaTrabajo = parseSoporteExcelDate(rawFecha) || todayStr;
            const ticketFecha = parseSoporteExcelDate(rawTicketFecha) || null;

            // Resolver tipos de trabajo (array JSON)
            let tipoTrabajoArr = [];
            if (Array.isArray(rawTipos)) {
                tipoTrabajoArr = rawTipos.map(x => String(x).trim()).filter(Boolean);
            } else if (rawTipos && String(rawTipos).trim()) {
                const strTipos = String(rawTipos).trim();
                if (strTipos.startsWith('[')) {
                    try {
                        const parsed = JSON.parse(strTipos);
                        if (Array.isArray(parsed)) {
                            tipoTrabajoArr = parsed.map(x => String(x).trim()).filter(Boolean);
                        }
                    } catch (e) {}
                }
                if (tipoTrabajoArr.length === 0) {
                    tipoTrabajoArr = strTipos.split(/[,;|]+/).map(x => x.trim()).filter(Boolean);
                }
            }
            if (tipoTrabajoArr.length === 0) {
                tipoTrabajoArr = ['Revisión'];
            }

            // Resolver estado
            let estadoFinal = 'Asignado';
            if (rawEstado) {
                const estNorm = normalizeKey(rawEstado);
                estadoFinal = estadoCanonico[estNorm] || rawEstado;
            }

            const equipos = rawSerie.split(',').map(e => e.trim()).filter(Boolean);
            for (const eq of equipos) {
                try {
                    await pgPool.query(
                        `INSERT INTO trabajos_soporte
                         (proyecto_id, tecnico_usuario, equipo_serie, tipo_trabajo, ticket_serie, ticket_fecha, fecha_trabajo, descripcion, estado)
                         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
                        [
                            proyectoId,
                            tecnicoFinal,
                            eq,
                            JSON.stringify(tipoTrabajoArr),
                            rawTicket && rawTicket !== '-' ? rawTicket : null,
                            ticketFecha,
                            fechaTrabajo,
                            rawDescripcion && rawDescripcion !== '-' ? rawDescripcion : null,
                            estadoFinal
                        ]
                    );
                    importedCount++;
                } catch (rowErr) {
                    errors.push(`Fila ${rowNum} (${eq}): ${rowErr.message}`);
                }
            }
        }

        const extraProj = projectsCreated > 0 ? ` (${projectsCreated} proyecto(s) nuevo(s) creado(s))` : '';
        res.json({
            imported: importedCount,
            projectsCreated,
            errors,
            message: `${importedCount} caso(s) importado(s) correctamente${extraProj}.`
        });
    } catch (err) {
        console.error('Error importando trabajos soporte:', err);
        res.status(500).json({ error: err.message || 'Error procesando el archivo Excel.' });
    }
});

// ============================================================================
// API: Módulo de Activos Informáticos
// ============================================================================

// API endpoint: Obtener todos los activos
app.get('/api/activos', requireRole(['admin', 'tecnico']), (req, res) => {
    const query = 'SELECT * FROM activos_informaticos ORDER BY id DESC';
    db.query(query, (err, results) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(results);
    });
});

// API endpoint: Crear un activo
app.post('/api/activos', requireRole(['admin', 'tecnico']), (req, res) => {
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
app.put('/api/activos/:id', requireRole(['admin', 'tecnico']), (req, res) => {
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



// ============================================================================
// API: Módulo de Inventario de Activos TI (PostgreSQL inv_assets)
// ============================================================================

// API endpoint: Obtener estadísticas para Dashboard
app.get('/api/inventory/stats', (req, res) => {
    Promise.all([
        pgPool.query('SELECT COUNT(*) FROM inv_assets'),
        pgPool.query('SELECT status, COUNT(*) FROM inv_assets GROUP BY status'),
        pgPool.query('SELECT COUNT(*) FROM inv_assets WHERE has_warranty = true AND warranty_expiry >= CURRENT_DATE')
    ]).then(([totalRes, statusRes, warRes]) => {
        const total = parseInt(totalRes.rows[0].count, 10);
        const warranty = parseInt(warRes.rows[0].count, 10);

        let disponible = 0;
        let alquilado = 0;
        let mantenimiento = 0;
        let baja = 0;

        statusRes.rows.forEach(r => {
            const st = String(r.status).toLowerCase();
            if (st === 'disponible') disponible = parseInt(r.count, 10);
            else if (st === 'alquilado' || st === 'asignado') alquilado = parseInt(r.count, 10);
            else if (st === 'mantenimiento') mantenimiento = parseInt(r.count, 10);
            else if (st === 'baja' || st === 'de baja') baja = parseInt(r.count, 10);
        });

        res.json({
            total,
            disponible,
            alquilado,
            mantenimiento,
            baja,
            warranty
        });
    }).catch(err => {
        res.status(500).json({ error: err.message });
    });
});

// API endpoints para el Módulo de Asignaciones
app.get('/api/inventory/assignments', (req, res) => {
    const sql = `
        SELECT a.id, a.asset_id, a.project_id, a.assigned_user, a.assigned_email, a.assigned_department,
               a.rental_start, a.rental_end, a.return_date, a.monthly_rate, a.notes, a.is_active,
               ast.serial_number, ast.brand, ast.model,
               p.name AS project_name
        FROM inv_assignments a
        JOIN inv_assets ast ON a.asset_id = ast.id
        LEFT JOIN inv_projects p ON a.project_id = p.id
        ORDER BY a.created_at DESC
    `;
    pgPool.query(sql, (err, result) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(result.rows);
    });
});

app.get('/api/inventory/projects', (req, res) => {
    pgPool.query("SELECT id, name FROM inv_projects WHERE LOWER(status) = 'activo' ORDER BY name ASC", (err, result) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(result.rows);
    });
});

app.get('/api/inventory/assets/available', (req, res) => {
    const { current_asset_id } = req.query;
    let sql = `SELECT id, serial_number, brand, model FROM inv_assets WHERE LOWER(status) = 'disponible'`;
    let params = [];
    if (current_asset_id) {
        sql += ` OR id = $1`;
        params.push(parseInt(current_asset_id, 10));
    }
    sql += ` ORDER BY serial_number ASC`;
    pgPool.query(sql, params, (err, result) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(result.rows);
    });
});

app.post('/api/inventory/assignments', requireRole(['admin']), (req, res) => {
    const {
        asset_id,
        project_id,
        assigned_user,
        assigned_email,
        assigned_department,
        rental_start,
        rental_end,
        monthly_rate,
        notes
    } = req.body;

    if (!asset_id || !assigned_user || !rental_start) {
        return res.status(400).json({ error: 'Campos requeridos faltantes.' });
    }

    const sql = `
        INSERT INTO inv_assignments (
            asset_id, project_id, assigned_user, assigned_email, assigned_department,
            rental_start, rental_end, monthly_rate, notes, is_active
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, true)
        RETURNING id
    `;
    const params = [
        asset_id, project_id || null, assigned_user, assigned_email || null, assigned_department || null,
        rental_start, rental_end || null, monthly_rate ? parseFloat(monthly_rate) : null, notes || null
    ];

    pgPool.query(sql, params, (err, result) => {
        if (err) return res.status(500).json({ error: err.message });
        
        pgPool.query(`UPDATE inv_assets SET status = 'alquilado' WHERE id = $1`, [asset_id], (err2) => {
            if (err2) console.error('Error al actualizar estado del activo:', err2.message);
            res.json({ message: 'Asignación creada con éxito', id: result.rows[0].id });
        });
    });
});

app.put('/api/inventory/assignments/:id', requireRole(['admin']), (req, res) => {
    const { id } = req.params;
    const {
        asset_id,
        project_id,
        assigned_user,
        assigned_email,
        assigned_department,
        rental_start,
        rental_end,
        return_date,
        monthly_rate,
        notes,
        is_active
    } = req.body;

    pgPool.query('SELECT asset_id, is_active FROM inv_assignments WHERE id = $1', [id], (errOrig, resOrig) => {
        if (errOrig) return res.status(500).json({ error: errOrig.message });
        if (resOrig.rows.length === 0) return res.status(404).json({ error: 'Asignación no encontrada' });
        
        const oldAssetId = resOrig.rows[0].asset_id;
        const currentActive = is_active === true || is_active === 'true';

        const sql = `
            UPDATE inv_assignments 
            SET asset_id = $1, project_id = $2, assigned_user = $3, assigned_email = $4, 
                assigned_department = $5, rental_start = $6, rental_end = $7, return_date = $8, 
                monthly_rate = $9, notes = $10, is_active = $11, updated_at = NOW()
            WHERE id = $12
        `;
        const params = [
            asset_id, project_id || null, assigned_user, assigned_email || null, assigned_department || null,
            rental_start, rental_end || null, return_date || null, monthly_rate ? parseFloat(monthly_rate) : null,
            notes || null, currentActive, id
        ];

        pgPool.query(sql, params, (err) => {
            if (err) return res.status(500).json({ error: err.message });

            if (oldAssetId !== parseInt(asset_id, 10)) {
                pgPool.query(`UPDATE inv_assets SET status = 'disponible' WHERE id = $1`, [oldAssetId]);
                pgPool.query(`UPDATE inv_assets SET status = $1 WHERE id = $2`, [currentActive && !return_date ? 'alquilado' : 'disponible', asset_id]);
            } else {
                if (!currentActive || return_date) {
                    pgPool.query(`UPDATE inv_assets SET status = 'disponible' WHERE id = $1`, [asset_id]);
                } else {
                    pgPool.query(`UPDATE inv_assets SET status = 'alquilado' WHERE id = $1`, [asset_id]);
                }
            }

            res.json({ message: 'Asignación actualizada con éxito', id });
        });
    });
});

app.delete('/api/inventory/assignments/:id', requireRole(['admin']), (req, res) => {
    const { id } = req.params;
    pgPool.query('SELECT asset_id FROM inv_assignments WHERE id = $1', [id], (errSel, resSel) => {
        if (errSel) return res.status(500).json({ error: errSel.message });
        if (resSel.rows.length === 0) return res.status(404).json({ error: 'Asignación no encontrada' });
        
        const assetId = resSel.rows[0].asset_id;

        pgPool.query('DELETE FROM inv_assignments WHERE id = $1', [id], (err) => {
            if (err) return res.status(500).json({ error: err.message });
            
            pgPool.query(`UPDATE inv_assets SET status = 'disponible' WHERE id = $1`, [assetId], (err2) => {
                res.json({ message: 'Asignación eliminada con éxito y equipo liberado', id });
            });
        });
    });
});

// API endpoint: Obtener datos de gráfico de estados
app.get('/api/inventory/chart-status', (req, res) => {
    pgPool.query('SELECT status, COUNT(*) as count FROM inv_assets GROUP BY status', (err, results) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(results.rows);
    });
});

// API endpoint: Obtener todos los almacenes únicos
app.get('/api/inventory/almacenes', (req, res) => {
    pgPool.query('SELECT DISTINCT almacen FROM inv_assets WHERE almacen IS NOT NULL ORDER BY almacen ASC', (err, results) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(results.rows.map(r => r.almacen));
    });
});

// API endpoint: Obtener activos filtrados
app.get('/api/inventory/assets', (req, res) => {
    const { search, almacen, status, asset_type, cpu, ram, warranty } = req.query;
    let sql = `
        SELECT * FROM inv_assets 
        WHERE 1=1
    `;
    const params = [];
    let paramIndex = 1;

    if (search) {
        sql += ` AND (
            serial_number ILIKE $${paramIndex} OR 
            asset_tag ILIKE $${paramIndex} OR 
            hostname ILIKE $${paramIndex} OR 
            brand ILIKE $${paramIndex} OR 
            model ILIKE $${paramIndex} OR 
            notes ILIKE $${paramIndex}
        )`;
        params.push(`%${search}%`);
        paramIndex++;
    }

    if (almacen) {
        sql += ` AND almacen = $${paramIndex}`;
        params.push(almacen);
        paramIndex++;
    }

    if (status) {
        sql += ` AND LOWER(status) = LOWER($${paramIndex})`;
        params.push(status);
        paramIndex++;
    }

    if (asset_type) {
        sql += ` AND asset_type = $${paramIndex}`;
        params.push(asset_type);
        paramIndex++;
    }

    if (cpu) {
        sql += ` AND processor ILIKE $${paramIndex}`;
        params.push(`%${cpu}%`);
        paramIndex++;
    }

    if (ram) {
        sql += ` AND ram_gb = $${paramIndex}`;
        params.push(parseInt(ram, 10));
        paramIndex++;
    }

    if (warranty) {
        const today = new Date().toISOString().split('T')[0];
        if (warranty === 'vigente') {
            sql += ` AND has_warranty = true AND warranty_expiry >= $${paramIndex}`;
        } else if (warranty === 'vencida') {
            sql += ` AND (has_warranty = false OR warranty_expiry < $${paramIndex})`;
        }
        params.push(today);
        paramIndex++;
    }

    sql += ' ORDER BY id DESC';

    pgPool.query(sql, params, (err, results) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(results.rows);
    });
});

// API endpoint: Crear activo individual
app.post('/api/inventory/assets', requireRole(['admin']), (req, res) => {
    const {
        serial_number, asset_tag, hostname, area, ip_address, brand, model, asset_type,
        processor, ram_gb, storage_gb, storage_type, operating_system, purchase_date,
        has_warranty, warranty_expiry, status, almacen, notes
    } = req.body;

    if (!serial_number || !brand || !model) {
        return res.status(400).json({ error: 'La serie, marca y modelo son requeridos.' });
    }

    const sql = `
        INSERT INTO inv_assets (
            serial_number, asset_tag, hostname, area, ip_address, brand, model, asset_type,
            processor, ram_gb, storage_gb, storage_type, operating_system, purchase_date,
            has_warranty, warranty_expiry, status, almacen, notes
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19)
        RETURNING id
    `;
    const params = [
        serial_number.trim(), asset_tag || null, hostname || null, area || null, ip_address || null, brand.trim(), model.trim(), asset_type || 'laptop',
        processor || null, ram_gb ? parseInt(ram_gb, 10) : null, storage_gb ? parseInt(storage_gb, 10) : null, storage_type || null, operating_system || null, purchase_date || null,
        has_warranty === true, warranty_expiry || null, status || 'Disponible', almacen || 'Almacén Central', notes || null
    ];

    pgPool.query(sql, params, (err, results) => {
        if (err) {
            if (err.message && err.message.includes('unique constraint')) {
                return res.status(400).json({ error: 'La serie ya está registrada.' });
            }
            return res.status(500).json({ error: err.message });
        }
        res.json({ message: 'Equipo creado con éxito', id: results.rows[0].id });
    });
});

// API endpoint: Editar activo individual
app.put('/api/inventory/assets/:id', requireRole(['admin']), (req, res) => {
    const { id } = req.params;
    const {
        serial_number, asset_tag, hostname, area, ip_address, brand, model, asset_type,
        processor, ram_gb, storage_gb, storage_type, operating_system, purchase_date,
        has_warranty, warranty_expiry, status, almacen, notes
    } = req.body;

    if (!serial_number || !brand || !model) {
        return res.status(400).json({ error: 'La serie, marca y modelo son requeridos.' });
    }

    const sql = `
        UPDATE inv_assets SET
            serial_number = $1, asset_tag = $2, hostname = $3, area = $4, ip_address = $5, brand = $6, model = $7, asset_type = $8,
            processor = $9, ram_gb = $10, storage_gb = $11, storage_type = $12, operating_system = $13, purchase_date = $14,
            has_warranty = $15, warranty_expiry = $16, status = $17, almacen = $18, notes = $19, updated_at = NOW()
        WHERE id = $20
    `;
    const params = [
        serial_number.trim(), asset_tag || null, hostname || null, area || null, ip_address || null, brand.trim(), model.trim(), asset_type || 'laptop',
        processor || null, ram_gb ? parseInt(ram_gb, 10) : null, storage_gb ? parseInt(storage_gb, 10) : null, storage_type || null, operating_system || null, purchase_date || null,
        has_warranty === true, warranty_expiry || null, status || 'Disponible', almacen || 'Almacén Central', notes || null, id
    ];

    pgPool.query(sql, params, (err, results) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ message: 'Equipo actualizado con éxito', id });
    });
});

// API endpoint: Eliminar activo individual
app.delete('/api/inventory/assets/:id', requireRole(['admin']), (req, res) => {
    const { id } = req.params;
    pgPool.query('DELETE FROM inv_assets WHERE id = $1', [id], (err) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ message: 'Equipo eliminado con éxito', id });
    });
});

// API endpoint: Editar masivo
app.post('/api/inventory/assets/bulk-edit', requireRole(['admin']), (req, res) => {
    const { 
        series, 
        status, 
        brand, 
        model,
        asset_tag,
        hostname,
        area,
        ip_address,
        asset_type,
        processor,
        ram_gb,
        storage_gb,
        storage_type,
        operating_system,
        purchase_date,
        has_warranty,
        warranty_expiry,
        almacen,
        notes
    } = req.body;

    if (!series || !Array.isArray(series) || series.length === 0) {
        return res.status(400).json({ error: 'Lista de series requerida.' });
    }

    const cleanSeries = series.map(s => String(s).trim().toLowerCase()).filter(s => s !== '');
    if (cleanSeries.length === 0) {
        return res.status(400).json({ error: 'La lista de series no contiene valores válidos.' });
    }

    let setClauses = [];
    let params = [];
    let paramIndex = 1;

    function addField(columnName, value, type) {
        if (value !== undefined && value !== null && value !== '') {
            setClauses.push(`${columnName} = $${paramIndex}`);
            let parsedValue = value;
            if (type === 'int') {
                parsedValue = parseInt(value, 10);
                if (isNaN(parsedValue)) parsedValue = null;
            } else if (type === 'bool') {
                parsedValue = value === 'true' || value === true;
            } else if (type === 'string' && typeof value === 'string') {
                parsedValue = value.trim();
            }
            params.push(parsedValue);
            paramIndex++;
        }
    }

    addField('status', status, 'string');
    addField('brand', brand, 'string');
    addField('model', model, 'string');
    addField('asset_tag', asset_tag, 'string');
    addField('hostname', hostname, 'string');
    addField('area', area, 'string');
    addField('ip_address', ip_address, 'string');
    addField('asset_type', asset_type, 'string');
    addField('processor', processor, 'string');
    addField('ram_gb', ram_gb, 'int');
    addField('storage_gb', storage_gb, 'int');
    addField('storage_type', storage_type, 'string');
    addField('operating_system', operating_system, 'string');
    addField('purchase_date', purchase_date, 'string');
    addField('has_warranty', has_warranty, 'bool');
    addField('warranty_expiry', warranty_expiry, 'string');
    addField('almacen', almacen, 'string');
    addField('notes', notes, 'string');

    if (setClauses.length === 0) {
        return res.status(400).json({ error: 'No se enviaron campos para actualizar.' });
    }

    setClauses.push(`updated_at = NOW()`);

    const seriesPlaceholders = cleanSeries.map((_, i) => `$${paramIndex + i}`).join(', ');
    params.push(...cleanSeries);

    const sql = `
        UPDATE inv_assets 
        SET ${setClauses.join(', ')} 
        WHERE LOWER(TRIM(serial_number)) IN (${seriesPlaceholders})
    `;

    pgPool.query(sql, params, (err, result) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ message: `${result.rowCount} equipos actualizados masivamente.` });
    });
});

// API endpoint: Mover masivo (cambio de almacén)
app.post('/api/inventory/assets/bulk-move', requireRole(['admin']), (req, res) => {
    const { series, almacen } = req.body;
    if (!series || !Array.isArray(series) || series.length === 0 || !almacen) {
        return res.status(400).json({ error: 'Lista de series y almacén son requeridos.' });
    }

    const cleanSeries = series.map(s => String(s).trim().toLowerCase()).filter(s => s !== '');
    if (cleanSeries.length === 0) {
        return res.status(400).json({ error: 'La lista de series no contiene valores válidos.' });
    }

    const seriesPlaceholders = cleanSeries.map((_, i) => `$${i + 2}`).join(', ');
    const params = [almacen, ...cleanSeries];

    const sql = `
        UPDATE inv_assets 
        SET almacen = $1, updated_at = NOW()
        WHERE LOWER(TRIM(serial_number)) IN (${seriesPlaceholders})
    `;

    pgPool.query(sql, params, (err, result) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ message: `${result.rowCount} equipos trasladados al almacén: ${almacen}.` });
    });
});

// API endpoint: Eliminar masivo por series
app.post('/api/inventory/assets/bulk-delete-by-series', requireRole(['admin']), (req, res) => {
    const { series } = req.body;
    if (!series || !Array.isArray(series) || series.length === 0) {
        return res.status(400).json({ error: 'Lista de series requerida.' });
    }

    const cleanSeries = series.map(s => String(s).trim().toLowerCase()).filter(s => s !== '');
    if (cleanSeries.length === 0) {
        return res.status(400).json({ error: 'La lista de series no contiene valores válidos.' });
    }

    const placeholders = cleanSeries.map((_, i) => `$${i + 1}`).join(', ');
    const sql = `DELETE FROM inv_assets WHERE LOWER(TRIM(serial_number)) IN (${placeholders})`;

    pgPool.query(sql, cleanSeries, (err, result) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ message: `${result.rowCount} equipos eliminados exitosamente.` });
    });
});

// API endpoint: Eliminar masivo
app.post('/api/inventory/assets/bulk-delete', requireRole(['admin']), (req, res) => {
    const { ids } = req.body;
    if (!ids || !Array.isArray(ids) || ids.length === 0) {
        return res.status(400).json({ error: 'IDs de activos requeridos.' });
    }

    const idsPlaceholder = ids.map((_, i) => `$${i + 1}`).join(', ');
    pgPool.query(`DELETE FROM inv_assets WHERE id IN (${idsPlaceholder})`, ids, (err, result) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json({ message: `${result.rowCount} equipos eliminados.` });
    });
});

// API endpoint: Importar desde Excel
app.post('/api/inventory/assets/import', upload.single('file'), (req, res) => {
    if (!req.file) {
        return res.status(400).json({ error: 'Archivo Excel requerido.' });
    }

    try {
        const workbook = xlsx.read(req.file.buffer, { type: 'buffer' });
        const sheet = workbook.Sheets[workbook.SheetNames[0]];
        if (!sheet) {
            return res.status(400).json({ error: 'La hoja de cálculo está vacía.' });
        }

        const rows = xlsx.utils.sheet_to_json(sheet, { defval: '' });
        let importedCount = 0;
        let errors = [];

        const runUpsert = async () => {
            for (let i = 0; i < rows.length; i++) {
                const row = rows[i];
                const rawSerie = String(row.SERIE || row.Serie || row.serie || row['SERIAL NUMBER'] || row['Serial Number'] || '').trim();
                if (!rawSerie) continue;

                const brand = String(row.MARCA || row.Marca || row.marca || row.BRAND || row.Brand || 'S/M').trim();
                const model = String(row.MODELO || row.Modelo || row.modelo || row.MODEL || row.Model || 'S/M').trim();
                const asset_type = String(row.TIPO || row.Tipo || row.tipo || row['TIPO DE EQUIPO'] || row['Tipo de Equipo'] || 'laptop').trim();
                const status = String(row.ESTADO || row.Estado || row.estado || 'Disponible').trim();
                const almacen = String(row.ALMACEN || row.Almacen || row.almacen || row['ALMACÉN'] || row['Almacén'] || 'Almacén Central').trim();
                const hostname = String(row.HOSTNAME || row.Hostname || row.hostname || '').trim() || null;
                const area = String(row.AREA || row.Area || row.area || '').trim() || null;
                const ip_address = String(row.IP || row.Ip || row.ip || row['IP ADDRESS'] || row['IP Address'] || '').trim() || null;
                const processor = String(row.PROCESADOR || row.Procesador || row.procesador || row.PROCESSOR || row.Processor || '').trim() || null;
                const ram_gb = row.RAM || row.Ram || row.ram || row['RAM (GB)'] || row['Ram (GB)'] ? parseInt(row.RAM || row.Ram || row.ram || row['RAM (GB)'] || row['Ram (GB)'], 10) : null;
                const storage_gb = row.ALMACENAMIENTO || row.Almacenamiento || row.almacenamiento || row['ALMACENAMIENTO (GB)'] || row['Almacenamiento (GB)'] ? parseInt(row.ALMACENAMIENTO || row.Almacenamiento || row.almacenamiento || row['ALMACENAMIENTO (GB)'] || row['Almacenamiento (GB)'], 10) : null;
                const storage_type = String(row['TIPO ALMACENAMIENTO'] || row['Tipo Almacenamiento'] || row.storage_type || '').trim() || null;
                const operating_system = String(row.SO || row.So || row['SISTEMA OPERATIVO'] || row['Sistema Operativo'] || '').trim() || null;
                const purchase_date = row['FECHA COMPRA'] || row['Fecha Compra'] || row.purchase_date || null;
                const warranty_expiry = row['VENCIMIENTO GARANTIA'] || row['Vencimiento Garantía'] || row.warranty_expiry || null;
                const has_warranty = String(row.GARANTIA || row.Garantía || row.garantia || '').trim().toLowerCase() === 'si' || !!warranty_expiry;

                try {
                    await pgPool.query(`
                        INSERT INTO inv_assets (
                            serial_number, asset_tag, hostname, area, ip_address, brand, model, asset_type,
                            processor, ram_gb, storage_gb, storage_type, operating_system, purchase_date,
                            has_warranty, warranty_expiry, status, almacen, updated_at
                        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, NOW())
                        ON CONFLICT (serial_number) DO UPDATE SET
                            brand = EXCLUDED.brand,
                            model = EXCLUDED.model,
                            asset_type = EXCLUDED.asset_type,
                            status = EXCLUDED.status,
                            almacen = EXCLUDED.almacen,
                            hostname = COALESCE(EXCLUDED.hostname, inv_assets.hostname),
                            area = COALESCE(EXCLUDED.area, inv_assets.area),
                            ip_address = COALESCE(EXCLUDED.ip_address, inv_assets.ip_address),
                            processor = COALESCE(EXCLUDED.processor, inv_assets.processor),
                            ram_gb = COALESCE(EXCLUDED.ram_gb, inv_assets.ram_gb),
                            storage_gb = COALESCE(EXCLUDED.storage_gb, inv_assets.storage_gb),
                            storage_type = COALESCE(EXCLUDED.storage_type, inv_assets.storage_type),
                            operating_system = COALESCE(EXCLUDED.operating_system, inv_assets.operating_system),
                            purchase_date = COALESCE(EXCLUDED.purchase_date, inv_assets.purchase_date),
                            has_warranty = EXCLUDED.has_warranty,
                            warranty_expiry = COALESCE(EXCLUDED.warranty_expiry, inv_assets.warranty_expiry),
                            updated_at = NOW()
                    `, [
                        rawSerie, row.ETIQUETA || row.Etiqueta || row.asset_tag || null, hostname, area, ip_address, brand, model, asset_type,
                        processor, ram_gb, storage_gb, storage_type, operating_system, purchase_date,
                        has_warranty, warranty_expiry, status, almacen
                    ]);
                    importedCount++;
                } catch (e) {
                    errors.push(`Fila ${i + 2} (${rawSerie}): ${e.message}`);
                }
            }
        };

        runUpsert().then(() => {
            res.json({
                message: `${importedCount} equipos importados/actualizados correctamente.`,
                errors
            });
        }).catch(err => {
            res.status(500).json({ error: err.message });
        });

    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// API endpoint: Exportar a Excel
app.get('/api/inventory/assets/export', (req, res) => {
    const { search, almacen, status, asset_type, cpu, ram, warranty } = req.query;
    let sql = `
        SELECT serial_number AS "Serie",
               asset_tag AS "Etiqueta",
               brand AS "Marca",
               model AS "Modelo",
               asset_type AS "Tipo",
               hostname AS "Hostname",
               area AS "Área",
               ip_address AS "IP",
               processor AS "Procesador",
               ram_gb AS "RAM (GB)",
               storage_gb AS "Almacenamiento (GB)",
               storage_type AS "Tipo Almacenamiento",
               operating_system AS "SO",
               status AS "Estado",
               almacen AS "Almacén",
               purchase_date AS "Fecha Compra",
               CASE WHEN has_warranty THEN 'SI' ELSE 'NO' END AS "Garantía",
               warranty_expiry AS "Vencimiento Garantía",
               notes AS "Notas"
        FROM inv_assets
        WHERE 1=1
    `;
    const params = [];
    let paramIndex = 1;

    if (search) {
        sql += ` AND (
            serial_number ILIKE $${paramIndex} OR 
            asset_tag ILIKE $${paramIndex} OR 
            hostname ILIKE $${paramIndex} OR 
            brand ILIKE $${paramIndex} OR 
            model ILIKE $${paramIndex} OR 
            notes ILIKE $${paramIndex}
        )`;
        params.push(`%${search}%`);
        paramIndex++;
    }
    if (almacen) {
        sql += ` AND almacen = $${paramIndex}`;
        params.push(almacen);
        paramIndex++;
    }
    if (status) {
        sql += ` AND status = $${paramIndex}`;
        params.push(status);
        paramIndex++;
    }
    if (asset_type) {
        sql += ` AND asset_type = $${paramIndex}`;
        params.push(asset_type);
        paramIndex++;
    }
    if (cpu) {
        sql += ` AND processor ILIKE $${paramIndex}`;
        params.push(`%${cpu}%`);
        paramIndex++;
    }
    if (ram) {
        sql += ` AND ram_gb = $${paramIndex}`;
        params.push(parseInt(ram, 10));
        paramIndex++;
    }
    if (warranty) {
        const today = new Date().toISOString().split('T')[0];
        if (warranty === 'vigente') {
            sql += ` AND has_warranty = true AND warranty_expiry >= $${paramIndex}`;
        } else if (warranty === 'vencida') {
            sql += ` AND (has_warranty = false OR warranty_expiry < $${paramIndex})`;
        }
        params.push(today);
        paramIndex++;
    }

    sql += ' ORDER BY id DESC';

    pgPool.query(sql, params, (err, results) => {
        if (err) return res.status(500).json({ error: err.message });
        
        try {
            const worksheet = xlsx.utils.json_to_sheet(results.rows);
            const workbook = xlsx.utils.book_new();
            xlsx.utils.book_append_sheet(workbook, worksheet, 'Inventario');
            
            const buffer = xlsx.write(workbook, { type: 'buffer', bookType: 'xlsx' });
            res.setHeader('Content-Disposition', 'attachment; filename="Inventario_Activos.xlsx"');
            res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
            res.send(buffer);
        } catch (excelErr) {
            res.status(500).json({ error: excelErr.message });
        }
    });
});


// Iniciar servidor o exportar para Vercel
const PORT = process.env.PORT || 3000;
if (process.env.NODE_ENV !== 'production' && !process.env.VERCEL) {
    console.log('SERVER: llamando a app.listen');
    app.listen(PORT, () => {
        console.log(`Servidor corriendo en http://localhost:${PORT}`);
    });
}

module.exports = app;