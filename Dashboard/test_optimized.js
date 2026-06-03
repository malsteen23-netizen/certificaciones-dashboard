// Test end-to-end de todas las APIs optimizadas
const http = require('http');

async function req(path, method = 'GET', body = null, cookies = '') {
    return new Promise((resolve, reject) => {
        const data = body ? JSON.stringify(body) : null;
        const options = {
            hostname: 'localhost',
            port: 3000,
            path,
            method,
            headers: {
                'Content-Type': 'application/json',
                'Cookie': cookies,
                ...(data ? { 'Content-Length': Buffer.byteLength(data) } : {})
            }
        };
        const req = http.request(options, res => {
            let chunks = '';
            res.on('data', d => chunks += d);
            res.on('end', () => {
                try { resolve({ status: res.statusCode, data: JSON.parse(chunks) }); }
                catch { resolve({ status: res.statusCode, data: chunks }); }
            });
        });
        req.on('error', reject);
        if (data) req.write(data);
        req.end();
    });
}

async function main() {
    console.log('=== TEST INTEGRAL DE APIs OPTIMIZADAS ===\n');

    // 1. Login
    console.log('1. Login como admin...');
    const loginRes = await req('/api/login', 'POST', { username: 'admin', password: 'admin123' });
    if (loginRes.status !== 200) {
        console.log('❌ Login fallido:', loginRes.data);
        return;
    }
    const cookie = loginRes.data ? 'auth_token=dummy' : '';
    // Obtener la cookie real del set-cookie header — necesitamos la cookie desde el response
    // Para este test simple usamos la cookie que nos devuelve el login
    console.log('✅ Login OK, role:', loginRes.data.role);

    // Necesitamos la cookie real
    const cookieHeader = await getCookie();

    // 2. KPIs
    console.log('\n2. GET /api/kpis (desde vista v_kpis_globales)...');
    const kpiRes = await req('/api/kpis', 'GET', null, cookieHeader);
    if (kpiRes.status === 200) {
        console.log('✅ KPIs OK:', JSON.stringify(kpiRes.data));
    } else {
        console.log('❌ KPIs ERROR:', kpiRes.data);
    }

    // 3. Historial
    console.log('\n3. GET /api/historial (FORCE INDEX)...');
    const histRes = await req('/api/historial', 'GET', null, cookieHeader);
    console.log(histRes.status === 200 ? `✅ Historial OK: ${histRes.data.length} filas` : '❌ Error: ' + JSON.stringify(histRes.data));

    // 4. Gráfico técnicos
    console.log('\n4. GET /api/grafico-tecnicos (vista)...');
    const gTecRes = await req('/api/grafico-tecnicos', 'GET', null, cookieHeader);
    console.log(gTecRes.status === 200 ? `✅ Gráfico técnicos OK: ${gTecRes.data.length} registros` : '❌ Error: ' + JSON.stringify(gTecRes.data));

    // 5. Gráfico tipos
    console.log('\n5. GET /api/grafico-tipos (vista)...');
    const gTipRes = await req('/api/grafico-tipos', 'GET', null, cookieHeader);
    console.log(gTipRes.status === 200 ? `✅ Gráfico tipos OK: ${JSON.stringify(gTipRes.data.slice(0, 3))}` : '❌ Error: ' + JSON.stringify(gTipRes.data));

    // 6. Técnicos list
    console.log('\n6. GET /api/tecnicos (FORCE INDEX idx_tecnicos_nombre)...');
    const tecRes = await req('/api/tecnicos', 'GET', null, cookieHeader);
    console.log(tecRes.status === 200 ? `✅ Técnicos OK: ${tecRes.data.length} registros` : '❌ Error: ' + JSON.stringify(tecRes.data));

    // 7. Cursos list
    console.log('\n7. GET /api/cursos (FORCE INDEX idx_cursos_nombre)...');
    const curRes = await req('/api/cursos', 'GET', null, cookieHeader);
    console.log(curRes.status === 200 ? `✅ Cursos OK: ${curRes.data.length} registros` : '❌ Error: ' + JSON.stringify(curRes.data));

    // 8. Perfil técnico (stored procedure)
    console.log('\n8. GET /api/tecnicos/Artica/perfil (stored procedure)...');
    const perfRes = await req('/api/tecnicos/Artica/perfil', 'GET', null, cookieHeader);
    if (perfRes.status === 200) {
        const d = perfRes.data;
        console.log('✅ Perfil OK:', d.info ? d.info.nombre_completo : 'N/A', '| Stats:', JSON.stringify(d.stats));
        console.log('  Historial rows:', d.historial ? d.historial.length : 0);
    } else {
        console.log('❌ Perfil ERROR:', perfRes.data);
    }

    console.log('\n=== ✅ TEST COMPLETADO ===');
}

async function getCookie() {
    return new Promise((resolve, reject) => {
        const body = JSON.stringify({ username: 'admin', password: 'admin123' });
        const options = {
            hostname: 'localhost', port: 3000, path: '/api/login', method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) }
        };
        const req = http.request(options, res => {
            const setCookies = res.headers['set-cookie'] || [];
            const cookie = setCookies.map(c => c.split(';')[0]).join('; ');
            res.on('data', () => {});
            res.on('end', () => resolve(cookie));
        });
        req.on('error', reject);
        req.write(body);
        req.end();
    });
}

main().catch(e => console.error('ERROR FATAL:', e.message));
