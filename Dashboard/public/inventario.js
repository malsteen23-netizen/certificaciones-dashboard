// inventario.js - Lógica Frontend del Módulo de Inventario de Activos TI

document.addEventListener('DOMContentLoaded', () => {
    // Escuchar clicks en las píldoras de sub-navegación
    const invTabBtns = document.querySelectorAll('.inv-tab-btn');
    invTabBtns.forEach(btn => {
        btn.addEventListener('click', (e) => {
            const targetId = e.target.getAttribute('data-target');
            switchInventarioSubTab(targetId);
        });
    });

    setupInvModals();
});

// Setup Modals Logic
function setupInvModals() {
    const modals = [
        { id: 'modalInvActivo', btnOpen: 'btnInvNuevoActivo', form: 'formInvActivo' },
        { id: 'modalInvEmpresa', btnOpen: 'btnInvNuevaEmpresa', form: 'formInvEmpresa' },
        { id: 'modalInvAsig', btnOpen: 'btnInvNuevaAsig', form: 'formInvAsig' },
        { id: 'modalInvUsuario', btnOpen: 'btnInvNuevoUsuario', form: 'formInvUsuario' }
    ];

    modals.forEach(m => {
        const modalEl = document.getElementById(m.id);
        const btnOpenEl = document.getElementById(m.btnOpen);
        const formEl = document.getElementById(m.form);
        const btnCloseEl = document.getElementById(m.id + 'Close');
        const btnCancelEl = document.getElementById(m.id + 'Cancel');

        if (btnOpenEl) {
            btnOpenEl.addEventListener('click', () => {
                formEl.reset();
                if(document.getElementById('invActId')) document.getElementById('invActId').value = '';
                if(document.getElementById('invEmpId')) document.getElementById('invEmpId').value = '';
                if(document.getElementById('invUserId')) document.getElementById('invUserId').value = '';
                
                // Pre-load data for Selects
                if (m.id === 'modalInvAsig') {
                    populateProjectSelect();
                }

                modalEl.classList.remove('hidden');
            });
        }
        
        const closeMod = () => modalEl.classList.add('hidden');
        if (btnCloseEl) btnCloseEl.addEventListener('click', closeMod);
        if (btnCancelEl) btnCancelEl.addEventListener('click', closeMod);
    });

    // Form Submits
    document.getElementById('formInvActivo').addEventListener('submit', handleInvActivoSubmit);
    document.getElementById('formInvEmpresa').addEventListener('submit', handleInvEmpresaSubmit);
    document.getElementById('formInvAsig').addEventListener('submit', handleInvAsigSubmit);
    document.getElementById('formInvUsuario').addEventListener('submit', handleInvUsuarioSubmit);
}

// Helpers
function closeInvModal(id) {
    document.getElementById(id).classList.add('hidden');
}

// Cambiar entre sub-pestañas internas del módulo de inventario
function switchInventarioSubTab(targetId) {
    const invTabBtns = document.querySelectorAll('.inv-tab-btn');
    const invTabContents = document.querySelectorAll('.inv-tab-content');

    // Reset styles
    invTabBtns.forEach(btn => {
        btn.classList.remove('bg-blue-600', 'text-white', 'shadow-sm');
        btn.classList.add('bg-slate-100', 'text-slate-600', 'hover:bg-slate-200');
    });

    // Ocultar todos los contenidos
    invTabContents.forEach(content => {
        content.classList.add('hidden');
    });

    // Activar el clickeado
    const activeBtn = document.querySelector(`.inv-tab-btn[data-target="${targetId}"]`);
    if (activeBtn) {
        activeBtn.classList.remove('bg-slate-100', 'text-slate-600', 'hover:bg-slate-200');
        activeBtn.classList.add('bg-blue-600', 'text-white', 'shadow-sm');
    }

    // Mostrar el contenido respectivo
    const targetContent = document.getElementById(targetId);
    if (targetContent) {
        targetContent.classList.remove('hidden');
    }

    // Cargar datos según la pestaña activa
    loadInventarioData(targetId);
}

window.cargarInventario = function() {
    const activeBtn = document.querySelector('.inv-tab-btn.bg-blue-600');
    if (!activeBtn) {
        switchInventarioSubTab('invDashboard');
    } else {
        const targetId = activeBtn.getAttribute('data-target');
        loadInventarioData(targetId);
    }
}

async function loadInventarioData(targetId) {
    try {
        if (targetId === 'invDashboard') await cargarInvDashboard();
        else if (targetId === 'invActivos') await cargarInvActivos();
        else if (targetId === 'invEmpresas') await cargarInvEmpresas();
        else if (targetId === 'invAsignaciones') await cargarInvAsignaciones();
        else if (targetId === 'invUsuarios') await cargarInvUsuarios();
    } catch (err) {
        console.error('Error cargando sub-sección del inventario:', err);
    }
}

// --- 1. DASHBOARD ---
async function cargarInvDashboard() {
    const res = await fetch('/api/inventario/assets');
    const assets = await res.json();
    
    let total = assets.length;
    let disponibles = 0, alquilados = 0, mantenimiento = 0;
    
    assets.forEach(a => {
        const status = (a.status || '').toLowerCase();
        if (status === 'disponible') disponibles++;
        if (status === 'alquilado') alquilados++;
        if (status === 'mantenimiento') mantenimiento++;
    });

    const resProj = await fetch('/api/inventario/projects');
    const projects = await resProj.json();

    document.getElementById('invStatTotal').innerText = total;
    document.getElementById('invStatDisp').innerText = disponibles;
    document.getElementById('invStatAlq').innerText = alquilados;
    document.getElementById('invStatMant').innerText = mantenimiento;
    document.getElementById('invStatProj').innerText = projects.length;
    document.getElementById('invStatGar').innerText = '-';
}

// --- 2. ACTIVOS ---
async function cargarInvActivos() {
    const res = await fetch('/api/inventario/assets');
    const assets = await res.json();
    const tbody = document.getElementById('invTbodyActivos');
    
    tbody.innerHTML = assets.map(a => `
        <tr class="hover:bg-slate-50 transition-colors">
            <td class="p-3 border-b border-slate-100 font-medium">${a.serial_number}</td>
            <td class="p-3 border-b border-slate-100">${a.equipment_type || '-'} ${a.brand ? ` / ${a.brand}` : ''}</td>
            <td class="p-3 border-b border-slate-100">${a.model || '-'}</td>
            <td class="p-3 border-b border-slate-100">
                <span class="px-2 py-1 rounded-full text-[10px] font-bold uppercase ${a.status === 'Disponible' ? 'bg-green-100 text-green-700' : (a.status === 'Alquilado' ? 'bg-blue-100 text-blue-700' : 'bg-slate-100 text-slate-700')}">
                    ${a.status || 'N/A'}
                </span>
            </td>
            <td class="p-3 border-b border-slate-100 text-center">
                <button onclick="editInvActivo(${a.id})" class="text-blue-600 hover:text-blue-800 text-xs font-bold mx-1">Editar</button>
                <button onclick="deleteInvActivo(${a.id})" class="text-red-600 hover:text-red-800 text-xs font-bold mx-1">Eliminar</button>
            </td>
        </tr>
    `).join('');
}

async function handleInvActivoSubmit(e) {
    e.preventDefault();
    const id = document.getElementById('invActId').value;
    const body = {
        serial_number: document.getElementById('invActSerie').value,
        equipment_type: document.getElementById('invActTipo').value,
        brand: document.getElementById('invActMarca').value,
        model: document.getElementById('invActModelo').value,
        status: document.getElementById('invActEstado').value
    };

    const method = id ? 'PUT' : 'POST';
    const url = id ? `/api/inventario/assets/${id}` : '/api/inventario/assets';

    try {
        const res = await fetch(url, {
            method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
        });
        if (res.ok) {
            closeInvModal('modalInvActivo');
            cargarInvActivos();
            alert('Activo guardado correctamente');
        } else alert('Error al guardar activo');
    } catch(e) { console.error(e); }
}

async function deleteInvActivo(id) {
    if(!confirm('¿Seguro que deseas eliminar este activo?')) return;
    const res = await fetch(`/api/inventario/assets/${id}`, { method: 'DELETE' });
    if(res.ok) cargarInvActivos();
}

async function editInvActivo(id) {
    const res = await fetch('/api/inventario/assets');
    const assets = await res.json();
    const a = assets.find(x => x.id == id);
    if(!a) return;
    
    document.getElementById('invActId').value = a.id;
    document.getElementById('invActSerie').value = a.serial_number;
    document.getElementById('invActTipo').value = a.equipment_type || '';
    document.getElementById('invActMarca').value = a.brand || '';
    document.getElementById('invActModelo').value = a.model || '';
    document.getElementById('invActEstado').value = a.status || 'Disponible';
    
    document.getElementById('modalInvActivo').classList.remove('hidden');
}


// --- 3. EMPRESAS (PROYECTOS) ---
async function cargarInvEmpresas() {
    const res = await fetch('/api/inventario/projects');
    const projects = await res.json();
    const tbody = document.getElementById('invTbodyEmpresas');
    
    tbody.innerHTML = projects.map(p => `
        <tr class="hover:bg-slate-50 transition-colors">
            <td class="p-3 border-b border-slate-100 font-medium">${p.company_name}</td>
            <td class="p-3 border-b border-slate-100">${p.project_name || '-'}</td>
            <td class="p-3 border-b border-slate-100">
                <span class="px-2 py-1 rounded-full text-[10px] font-bold uppercase bg-green-100 text-green-700">Activo</span>
            </td>
            <td class="p-3 border-b border-slate-100 text-center">
                <button onclick="editInvEmpresa(${p.id})" class="text-blue-600 hover:text-blue-800 text-xs font-bold mx-1">Editar</button>
                <button onclick="deleteInvEmpresa(${p.id})" class="text-red-600 hover:text-red-800 text-xs font-bold mx-1">Eliminar</button>
            </td>
        </tr>
    `).join('');
}

async function handleInvEmpresaSubmit(e) {
    e.preventDefault();
    const id = document.getElementById('invEmpId').value;
    const body = {
        company_name: document.getElementById('invEmpNombre').value,
        project_name: document.getElementById('invEmpProyecto').value,
        location: document.getElementById('invEmpUbicacion').value
    };

    const method = id ? 'PUT' : 'POST';
    const url = id ? `/api/inventario/projects/${id}` : '/api/inventario/projects';

    try {
        const res = await fetch(url, {
            method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
        });
        if (res.ok) {
            closeInvModal('modalInvEmpresa');
            cargarInvEmpresas();
            alert('Empresa/Proyecto guardado correctamente');
        } else alert('Error al guardar empresa');
    } catch(e) { console.error(e); }
}

async function deleteInvEmpresa(id) {
    if(!confirm('¿Seguro que deseas eliminar esta empresa?')) return;
    const res = await fetch(`/api/inventario/projects/${id}`, { method: 'DELETE' });
    if(res.ok) cargarInvEmpresas();
}

async function editInvEmpresa(id) {
    const res = await fetch('/api/inventario/projects');
    const projs = await res.json();
    const p = projs.find(x => x.id == id);
    if(!p) return;
    
    document.getElementById('invEmpId').value = p.id;
    document.getElementById('invEmpNombre').value = p.company_name;
    document.getElementById('invEmpProyecto').value = p.project_name || '';
    document.getElementById('invEmpUbicacion').value = p.location || '';
    
    document.getElementById('modalInvEmpresa').classList.remove('hidden');
}


// --- 4. ASIGNACIONES ---
async function cargarInvAsignaciones() {
    const res = await fetch('/api/inventario/assignments');
    const assignments = await res.json();
    const tbody = document.getElementById('invTbodyAsig');
    
    tbody.innerHTML = assignments.map(a => `
        <tr class="hover:bg-slate-50 transition-colors">
            <td class="p-3 border-b border-slate-100 text-slate-500">${new Date(a.assigned_date).toLocaleDateString()}</td>
            <td class="p-3 border-b border-slate-100 font-medium">${a.serial_number}</td>
            <td class="p-3 border-b border-slate-100">${a.assigned_user || '-'}</td>
            <td class="p-3 border-b border-slate-100">${a.project_name || '-'}</td>
            <td class="p-3 border-b border-slate-100">
                <span class="px-2 py-1 rounded-full text-[10px] font-bold uppercase ${a.status === 'activo' ? 'bg-indigo-100 text-indigo-700' : 'bg-slate-100 text-slate-600'}">
                    ${a.status || 'Activo'}
                </span>
            </td>
            <td class="p-3 border-b border-slate-100 text-center">
                ${a.status === 'activo' ? `<button onclick="returnInvAsig(${a.id})" class="text-blue-600 hover:text-blue-800 text-xs font-bold mx-1">Devolver</button>` : `<span class="text-xs text-slate-400">Devuelto</span>`}
            </td>
        </tr>
    `).join('');
}

async function populateProjectSelect() {
    const res = await fetch('/api/inventario/projects');
    const projs = await res.json();
    const select = document.getElementById('invAsigProyecto');
    select.innerHTML = '<option value="">Seleccione Proyecto...</option>' + projs.map(p => `<option value="${p.id}">${p.company_name} - ${p.project_name || ''}</option>`).join('');
}

async function handleInvAsigSubmit(e) {
    e.preventDefault();
    const body = {
        serial_number: document.getElementById('invAsigSerie').value,
        project_id: document.getElementById('invAsigProyecto').value,
        assigned_user: document.getElementById('invAsigUsuario').value
    };
    
    const fecha = document.getElementById('invAsigFecha').value;
    if (fecha) body.assigned_date = fecha;

    try {
        const res = await fetch('/api/inventario/assignments', {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
        });
        if (res.ok) {
            closeInvModal('modalInvAsig');
            cargarInvAsignaciones();
            alert('Equipo asignado correctamente');
        } else {
            const data = await res.json();
            alert('Error al asignar equipo: ' + (data.error || ''));
        }
    } catch(e) { console.error(e); }
}

async function returnInvAsig(id) {
    if(!confirm('¿Confirmar devolución del equipo?')) return;
    const body = { status: 'devuelto', return_date: new Date().toISOString() };
    const res = await fetch(`/api/inventario/assignments/${id}`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
    });
    if(res.ok) cargarInvAsignaciones();
    else alert('Error al devolver equipo');
}

// --- 5. USUARIOS ---
async function cargarInvUsuarios() {
    const res = await fetch('/api/inventario/users');
    const users = await res.json();
    const tbody = document.getElementById('invTbodyUsuarios');
    
    tbody.innerHTML = users.map(u => `
        <tr class="hover:bg-slate-50 transition-colors">
            <td class="p-3 border-b border-slate-100 font-medium">${u.username}</td>
            <td class="p-3 border-b border-slate-100">${u.full_name || '-'}</td>
            <td class="p-3 border-b border-slate-100">
                <span class="px-2 py-1 rounded-full text-[10px] font-bold uppercase bg-slate-100 text-slate-700">${u.role || 'Usuario'}</span>
            </td>
            <td class="p-3 border-b border-slate-100 text-center">
                <button onclick="deleteInvUsuario(${u.id})" class="text-red-600 hover:text-red-800 text-xs font-bold mx-1">Eliminar</button>
            </td>
        </tr>
    `).join('');
}

async function handleInvUsuarioSubmit(e) {
    e.preventDefault();
    const body = {
        username: document.getElementById('invUserUsername').value,
        full_name: document.getElementById('invUserNombre').value,
        password_hash: document.getElementById('invUserPass').value || '123456', // dummy handling since real auth varies
        role: document.getElementById('invUserRole').value,
    };

    try {
        const res = await fetch('/api/inventario/users', {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
        });
        if (res.ok) {
            closeInvModal('modalInvUsuario');
            cargarInvUsuarios();
            alert('Usuario creado correctamente');
        } else alert('Error al guardar usuario');
    } catch(e) { console.error(e); }
}

async function deleteInvUsuario(id) {
    if(!confirm('¿Seguro que deseas eliminar este usuario?')) return;
    const res = await fetch(`/api/inventario/users/${id}`, { method: 'DELETE' });
    if(res.ok) cargarInvUsuarios();
}
