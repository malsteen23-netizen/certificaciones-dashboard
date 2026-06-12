// inventario.js - Lógica Frontend del Módulo de Inventario de Activos TI

document.addEventListener('DOMContentLoaded', () => {
    // Escuchar clicks en las píldoras de sub-navegación
    const invTabBtns = document.querySelectorAll('.inv-tab-btn');
    invTabBtns.forEach(btn => {
        btn.addEventListener('click', (e) => {
            const targetId = e.currentTarget.getAttribute('data-target');
            if (targetId) switchInventarioSubTab(targetId);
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
    const formInvAct = document.getElementById('formInvActivo');
    if(formInvAct) formInvAct.addEventListener('submit', handleInvActivoSubmit);
    
    const formInvEmp = document.getElementById('formInvEmpresa');
    if(formInvEmp) formInvEmp.addEventListener('submit', handleInvEmpresaSubmit);
    
    const formInvAsg = document.getElementById('formInvAsig');
    if(formInvAsg) formInvAsg.addEventListener('submit', handleInvAsigSubmit);
    
    const formInvUsr = document.getElementById('formInvUsuario');
    if(formInvUsr) formInvUsr.addEventListener('submit', handleInvUsuarioSubmit);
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

let invStatusChart;
let cachedAssets = [];
let cachedAssignments = [];
let cachedProjects = [];

// --- 1. DASHBOARD ---
async function cargarInvDashboard() {
    // Fetch all required data
    const [assetsRes, projectsRes, assignmentsRes] = await Promise.all([
        fetch('/api/inventario/assets'),
        fetch('/api/inventario/projects'),
        fetch('/api/inventario/assignments')
    ]);
    
    cachedAssets = await assetsRes.json();
    cachedProjects = await projectsRes.json();
    cachedAssignments = await assignmentsRes.json();
    
    // Fill stats
    let disponibles = 0, alquilados = 0, mantenimiento = 0, conGarantia = 0;
    const now = new Date();
    
    cachedAssets.forEach(a => {
        const status = (a.status || '').toLowerCase().trim();
        if (status === 'disponible' || status === 'en stock') disponibles++;
        else if (status === 'alquilado' || status === 'asignado') alquilados++;
        else if (status === 'mantenimiento') mantenimiento++;
        
        if (a.has_warranty && a.warranty_expiry && new Date(a.warranty_expiry) > now) {
            conGarantia++;
        }
    });

    document.getElementById('invStatTotal').innerText = cachedAssets.length;
    document.getElementById('invStatDisp').innerText = disponibles;
    document.getElementById('invStatAlq').innerText = alquilados;
    document.getElementById('invStatMant').innerText = mantenimiento;
    document.getElementById('invStatProj').innerText = cachedProjects.length;
    document.getElementById('invStatGar').innerText = conGarantia;

    // Build Chart
    const ctx = document.getElementById("invChartStatus");
    if (invStatusChart) invStatusChart.destroy();
    if (window.Chart) {
        invStatusChart = new Chart(ctx, {
            type: "doughnut",
            data: {
                labels: ["Disponibles", "Alquilados", "Mantenimiento"],
                datasets: [{
                    data: [disponibles, alquilados, mantenimiento],
                    backgroundColor: ["#16a34a", "#2563eb", "#ea580c"],
                    borderWidth: 0
                }],
            },
            options: { 
                plugins: { legend: { position: "bottom" } },
                cutout: '70%',
                responsive: true,
                maintainAspectRatio: false
            },
        });
    }

    // Populate Project Filter
    const selectProject = document.getElementById("filterProjectInv");
    const currentValProject = selectProject.value;
    selectProject.innerHTML = '<option value="">Todas las empresas</option>' + 
        cachedProjects.map(p => `<option value="${p.id}">${p.company_name} - ${p.project_name || ''}</option>`).join('');
    selectProject.value = currentValProject;

    // Load Table
    renderFilteredAssets();
}

function renderFilteredAssets() {
    const projectId = document.getElementById("filterProjectInv").value;
    const serialQuery = document.getElementById("filterSerialInv").value.toLowerCase().trim();

    // Attach active assignment to each asset
    const activeAsgByAsset = {};
    cachedAssignments.forEach(asg => {
        if (asg.status === 'activo') activeAsgByAsset[asg.serial_number] = asg;
    });

    let filtered = cachedAssets.map(a => {
        const asg = activeAsgByAsset[a.serial_number];
        return { ...a, assignment: asg };
    });

    // Apply filters
    if (projectId) {
        filtered = filtered.filter(a => a.assignment && String(a.assignment.project_id) === String(projectId));
    }
    if (serialQuery) {
        filtered = filtered.filter(a => {
            const sn = (a.serial_number || '').toLowerCase();
            const st = (a.status || '').toLowerCase();
            const br = (a.brand || '').toLowerCase();
            const mo = (a.model || '').toLowerCase();
            return sn.includes(serialQuery) || st.includes(serialQuery) || br.includes(serialQuery) || mo.includes(serialQuery) || (serialQuery === 'en stock' && st === 'disponible') || (serialQuery === 'disponible' && st === 'en stock');
        });
    }

    const tbody = document.getElementById("invDashboardTable");
    tbody.innerHTML = filtered.map(a => {
        const asg = a.assignment;
        const statusLower = (a.status || '').toLowerCase().trim();
        const color = (statusLower === 'disponible' || statusLower === 'en stock') ? 'bg-green-100 text-green-700' : ((statusLower === 'alquilado' || statusLower === 'asignado') ? 'bg-blue-100 text-blue-700' : 'bg-orange-100 text-orange-700');
        
        return `
            <tr class="hover:bg-slate-50 transition-colors">
                <td class="p-3 font-medium text-slate-700">${a.serial_number}</td>
                <td class="p-3">${a.brand || ''} ${a.model || ''}</td>
                <td class="p-3">
                    <span class="px-2 py-1 rounded-full text-[10px] font-bold uppercase ${color}">${a.status || 'N/A'}</span>
                </td>
                <td class="p-3">${asg ? asg.project_name : '<span class="text-slate-400">-</span>'}</td>
                <td class="p-3">${asg ? asg.assigned_user : '<span class="text-slate-400">-</span>'}</td>
            </tr>
        `;
    }).join('');

    document.getElementById("invFilteredCount").innerText = filtered.length;
}

// Attach event listeners for dashboard filters
document.addEventListener('DOMContentLoaded', () => {
    const btnApply = document.getElementById('btnInvFilterApply');
    if (btnApply) btnApply.addEventListener('click', renderFilteredAssets);
    
    const inputSerial = document.getElementById('filterSerialInv');
    if (inputSerial) {
        inputSerial.addEventListener('input', renderFilteredAssets);
    }

    const selectProject = document.getElementById('filterProjectInv');
    if (selectProject) {
        selectProject.addEventListener('change', renderFilteredAssets);
    }
});

// --- 2. ACTIVOS ---
let allActivos = [];
let allAsignaciones = [];

async function cargarInvActivos() {
    const [assetsRes, assignmentsRes, projectsRes] = await Promise.all([
        fetch('/api/inventario/assets'),
        fetch('/api/inventario/assignments'),
        fetch('/api/inventario/projects')
    ]);
    
    allActivos = await assetsRes.json();
    allAsignaciones = await assignmentsRes.json();
    const projs = await projectsRes.json();

    // Llenar el select de proyectos
    const selectProj = document.getElementById('invActFilterProject');
    const currentValProj = selectProj.value;
    selectProj.innerHTML = '<option value="">Todas las empresas</option>' + 
        projs.map(p => `<option value="${p.id}">${p.company_name} - ${p.project_name || ''}</option>`).join('');
    selectProj.value = currentValProj;

    renderInvActivosFiltered();
}

function renderInvActivosFiltered() {
    const searchQ = document.getElementById('invActSearch').value.toLowerCase().trim();
    const projectId = document.getElementById('invActFilterProject').value;
    const statusF = document.getElementById('invActFilterStatus').value.toLowerCase();
    const typeF = document.getElementById('invActFilterType').value.toLowerCase();
    
    // Additional filters
    const cpuF = document.getElementById('invActFilterCPU').value.toLowerCase().trim();
    const ramF = document.getElementById('invActFilterRAM').value.toLowerCase();
    const warrantyF = document.getElementById('invActFilterWarranty').value.toLowerCase();

    // Map active assignments
    const activeAsg = {};
    allAsignaciones.forEach(asg => {
        if (asg.status === 'activo') activeAsg[asg.serial_number] = asg;
    });

    let filtered = allActivos.map(a => ({ ...a, assignment: activeAsg[a.serial_number] }));

    // Apply filters
    if (searchQ) {
        filtered = filtered.filter(a => {
            const sn = (a.serial_number || '').toLowerCase();
            const br = (a.brand || '').toLowerCase();
            const mo = (a.model || '').toLowerCase();
            const st = (a.status || '').toLowerCase();
            return sn.includes(searchQ) || br.includes(searchQ) || mo.includes(searchQ) || st.includes(searchQ) || (searchQ === 'en stock' && st === 'disponible') || (searchQ === 'disponible' && st === 'en stock');
        });
    }
    if (projectId) {
        filtered = filtered.filter(a => a.assignment && String(a.assignment.project_id) === String(projectId));
    }
    if (statusF) {
        if (statusF === 'disponible') {
            filtered = filtered.filter(a => {
                const s = (a.status || '').toLowerCase().trim();
                return s === 'disponible' || s === 'en stock';
            });
        } else if (statusF === 'alquilado') {
            filtered = filtered.filter(a => {
                const s = (a.status || '').toLowerCase().trim();
                return s === 'alquilado' || s === 'asignado';
            });
        } else {
            filtered = filtered.filter(a => (a.status || '').toLowerCase().trim() === statusF);
        }
    }
    if (typeF) {
        filtered = filtered.filter(a => {
            const type = (a.asset_type || a.equipment_type || '').toLowerCase();
            return type === typeF;
        });
    }
    // Dummy filters for CPU, RAM, Warranty (if backend adds these fields later, they would match here)
    // For now, if user types CPU, let's pretend it matches if the model includes the CPU name just as an example
    if (cpuF) {
        filtered = filtered.filter(a => a.model && a.model.toLowerCase().includes(cpuF));
    }
    // RAM and Warranty are not in standard schema currently, so if selected we just bypass or filter strictly (which would yield 0 if no data)
    // We will leave them visual but not strictly filtering data that doesn't exist to avoid confusion, or we can filter it if we assume it might exist in the JSON.
    // For now, since schema doesn't have it, we ignore RAM and Warranty filtering so the table doesn't incorrectly empty out.

    // Update Badge Count
    document.getElementById('assetsCountBadge').innerText = filtered.length;

    // Render Table
    const tbody = document.getElementById('invTbodyActivos');
    tbody.innerHTML = filtered.map(a => {
        const asg = a.assignment;
        const statusLower = (a.status || '').toLowerCase().trim();
        const color = (statusLower === 'disponible' || statusLower === 'en stock') ? 'bg-green-100 text-green-700' : ((statusLower === 'alquilado' || statusLower === 'asignado') ? 'bg-blue-100 text-blue-700' : 'bg-slate-100 text-slate-700');
        
        const empresaTxt = asg ? `<div class="font-medium text-slate-800">${asg.project_name}</div><div class="text-xs text-slate-500">${asg.assigned_user || ''}</div>` : '<span class="text-slate-400">-</span>';

        return `
            <tr class="hover:bg-slate-50 transition-colors">
                <td class="p-3 border-b border-slate-100 text-center">
                    <input type="checkbox" class="inv-act-checkbox rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer" value="${a.id}">
                </td>
                <td class="p-3 border-b border-slate-100 font-medium">${a.serial_number}</td>
                <td class="p-3 border-b border-slate-100">${a.asset_type || a.equipment_type || '-'} ${a.brand ? ` / ${a.brand}` : ''}</td>
                <td class="p-3 border-b border-slate-100">${a.model || '-'}</td>
                <td class="p-3 border-b border-slate-100">${empresaTxt}</td>
                <td class="p-3 border-b border-slate-100">
                    <span class="px-2 py-1 rounded-full text-[10px] font-bold uppercase ${color}">
                        ${a.status || 'N/A'}
                    </span>
                </td>
                <td class="p-3 border-b border-slate-100 text-center">
                    <button onclick="editInvActivo(${a.id})" class="text-blue-600 hover:text-blue-800 text-xs font-bold mx-1">Editar</button>
                    <button onclick="deleteInvActivo(${a.id})" class="text-red-600 hover:text-red-800 text-xs font-bold mx-1">Eliminar</button>
                </td>
            </tr>
        `;
    }).join('');
}

document.addEventListener('DOMContentLoaded', () => {
    // Escuchar eventos en los botones Buscar y Limpiar de Activos
    const btnSearch = document.getElementById('btnInvFilterSearch');
    const btnClear = document.getElementById('btnInvFilterClear');

    if (btnSearch) {
        btnSearch.addEventListener('click', renderInvActivosFiltered);
    }
    
    if (btnClear) {
        btnClear.addEventListener('click', () => {
            const fIds = ['invActSearch', 'invActFilterProject', 'invActFilterStatus', 'invActFilterType', 'invActFilterCPU', 'invActFilterRAM', 'invActFilterWarranty'];
            fIds.forEach(id => {
                const el = document.getElementById(id);
                if (el) el.value = '';
            });
            renderInvActivosFiltered();
        });
    }

    // Optional: Real-time filtering on select change or input (can be disabled if user only wants filtering on "Buscar" button)
    const fIds = ['invActSearch', 'invActFilterProject', 'invActFilterStatus', 'invActFilterType', 'invActFilterCPU', 'invActFilterRAM', 'invActFilterWarranty'];
    fIds.forEach(id => {
        const el = document.getElementById(id);
        if (el) {
            el.addEventListener(el.tagName === 'INPUT' ? 'input' : 'change', renderInvActivosFiltered);
        }
    });

    // Select All Checkbox
    const selectAllCheckbox = document.getElementById('invActSelectAll');
    if (selectAllCheckbox) {
        selectAllCheckbox.addEventListener('change', (e) => {
            document.querySelectorAll('.inv-act-checkbox').forEach(cb => {
                cb.checked = e.target.checked;
            });
        });
    }

    function getSelectedActivos() {
        return Array.from(document.querySelectorAll('.inv-act-checkbox:checked')).map(cb => cb.value);
    }

    // Mass Delete
    document.getElementById('btnInvMassDelete').addEventListener('click', async () => {
        const ids = getSelectedActivos();
        if (ids.length === 0) return alert('Selecciona al menos un equipo.');
        if (!confirm(`¿Seguro que deseas eliminar ${ids.length} equipo(s)?`)) return;
        
        try {
            const res = await fetch('/api/inventario/assets/mass-delete', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ ids })
            });
            if (res.ok) {
                cargarInvActivos();
                if (selectAllCheckbox) selectAllCheckbox.checked = false;
                alert('Equipos eliminados correctamente.');
            } else {
                alert('Error al eliminar masivamente');
            }
        } catch (e) { console.error(e); }
    });

    // Mass Move
    document.getElementById('btnInvMassMove').addEventListener('click', () => {
        const ids = getSelectedActivos();
        if (ids.length === 0) return alert('Selecciona al menos un equipo.');
        
        // Populate projects select in modal
        const projSelect = document.getElementById('invMassMoveProject');
        projSelect.innerHTML = '<option value="">(Quitar asignación)</option>' + 
            cachedProjects.map(p => `<option value="${p.id}">${p.company_name} - ${p.project_name || ''}</option>`).join('');
            
        document.getElementById('modalInvMassMove').classList.remove('hidden');
    });

    document.getElementById('modalInvMassMoveClose').addEventListener('click', () => document.getElementById('modalInvMassMove').classList.add('hidden'));
    document.getElementById('modalInvMassMoveCancel').addEventListener('click', () => document.getElementById('modalInvMassMove').classList.add('hidden'));
    document.getElementById('formInvMassMove').addEventListener('submit', async (e) => {
        e.preventDefault();
        const ids = getSelectedActivos();
        const project_id = document.getElementById('invMassMoveProject').value || null;
        const assigned_user = document.getElementById('invMassMoveUser').value;

        try {
            const res = await fetch('/api/inventario/assets/mass-move', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ ids, project_id, assigned_user })
            });
            if (res.ok) {
                document.getElementById('modalInvMassMove').classList.add('hidden');
                cargarInvActivos();
                if (selectAllCheckbox) selectAllCheckbox.checked = false;
                alert('Asignaciones actualizadas correctamente.');
            }
        } catch(err) { console.error(err); }
    });

    // Mass Edit
    document.getElementById('btnInvMassEdit').addEventListener('click', () => {
        const ids = getSelectedActivos();
        if (ids.length === 0) return alert('Selecciona al menos un equipo.');
        document.getElementById('modalInvMassEdit').classList.remove('hidden');
    });

    document.getElementById('modalInvMassEditClose').addEventListener('click', () => document.getElementById('modalInvMassEdit').classList.add('hidden'));
    document.getElementById('modalInvMassEditCancel').addEventListener('click', () => document.getElementById('modalInvMassEdit').classList.add('hidden'));
    document.getElementById('formInvMassEdit').addEventListener('submit', async (e) => {
        e.preventDefault();
        const ids = getSelectedActivos();
        const updates = {};
        
        const status = document.getElementById('invMassEditStatus').value;
        const brand = document.getElementById('invMassEditBrand').value.trim();
        const model = document.getElementById('invMassEditModel').value.trim();
        
        if (status) updates.status = status;
        if (brand) updates.brand = brand;
        if (model) updates.model = model;

        if (Object.keys(updates).length === 0) {
            return alert('No hay cambios para aplicar.');
        }

        try {
            const res = await fetch('/api/inventario/assets/mass-update', {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ ids, updates })
            });
            if (res.ok) {
                document.getElementById('modalInvMassEdit').classList.add('hidden');
                cargarInvActivos();
                if (selectAllCheckbox) selectAllCheckbox.checked = false;
                alert('Equipos actualizados correctamente.');
            }
        } catch(err) { console.error(err); }
    });

    // Mass Comment
    document.getElementById('btnInvMassComment').addEventListener('click', () => {
        const ids = getSelectedActivos();
        if (ids.length === 0) return alert('Selecciona al menos un equipo.');
        document.getElementById('invMassCommentText').value = '';
        document.getElementById('modalInvMassComment').classList.remove('hidden');
    });

    document.getElementById('modalInvMassCommentClose').addEventListener('click', () => document.getElementById('modalInvMassComment').classList.add('hidden'));
    document.getElementById('modalInvMassCommentCancel').addEventListener('click', () => document.getElementById('modalInvMassComment').classList.add('hidden'));
    document.getElementById('formInvMassComment').addEventListener('submit', async (e) => {
        e.preventDefault();
        const ids = getSelectedActivos();
        const comment = document.getElementById('invMassCommentText').value.trim();

        if (!comment) return;

        try {
            const res = await fetch('/api/inventario/assets/mass-comment', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ ids, comment })
            });
            if (res.ok) {
                document.getElementById('modalInvMassComment').classList.add('hidden');
                cargarInvActivos();
                if (selectAllCheckbox) selectAllCheckbox.checked = false;
                alert('Comentarios añadidos correctamente.');
            }
        } catch(err) { console.error(err); }
    });

    // Export Excel
    document.getElementById('btnInvExportExcel').addEventListener('click', () => {
        window.location.href = '/api/inventario/assets/export-excel';
    });

    // Import Excel
    const btnImport = document.getElementById('btnInvImportExcel');
    const fileImport = document.getElementById('fileInvImportExcel');
    btnImport.addEventListener('click', () => fileImport.click());
    
    fileImport.addEventListener('change', async (e) => {
        const file = e.target.files[0];
        if (!file) return;

        const formData = new FormData();
        formData.append('file', file);

        try {
            const res = await fetch('/api/inventario/assets/import-excel', {
                method: 'POST',
                body: formData
            });
            
            const data = await res.json();
            if (res.ok) {
                alert(`Importación completada. Insertados: ${data.inserted}. Omitidos/Existentes: ${data.skipped}.`);
                cargarInvActivos();
            } else {
                alert('Error en importación: ' + (data.error || 'Desconocido'));
            }
        } catch(err) {
            console.error(err);
            alert('Error en conexión');
        } finally {
            fileImport.value = '';
        }
    });

});

async function handleInvActivoSubmit(e) {
    e.preventDefault();
    const id = document.getElementById('invActId').value;
    const body = {
        serial_number: document.getElementById('invActSerie').value,
        asset_tag: document.getElementById('invActEtiqueta').value,
        hostname: document.getElementById('invActHostname').value,
        area: document.getElementById('invActArea').value,
        ip_address: document.getElementById('invActIP').value,
        asset_type: document.getElementById('invActTipo').value,
        brand: document.getElementById('invActMarca').value,
        model: document.getElementById('invActModelo').value,
        processor: document.getElementById('invActProcesador').value,
        ram_gb: document.getElementById('invActRAM').value || null,
        storage_gb: document.getElementById('invActAlmacenamiento').value || null,
        storage_type: document.getElementById('invActTipoAlmacenamiento').value,
        operating_system: document.getElementById('invActOS').value,
        purchase_date: document.getElementById('invActFechaCompra').value || null,
        has_warranty: document.getElementById('invActTieneGarantia').checked,
        warranty_expiry: document.getElementById('invActVencimientoGarantia').value || null,
        status: document.getElementById('invActEstado').value,
        notes: document.getElementById('invActNotas').value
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
    document.getElementById('invActSerie').value = a.serial_number || '';
    document.getElementById('invActEtiqueta').value = a.asset_tag || '';
    document.getElementById('invActHostname').value = a.hostname || '';
    document.getElementById('invActArea').value = a.area || '';
    document.getElementById('invActIP').value = a.ip_address || '';
    document.getElementById('invActTipo').value = a.asset_type || '';
    document.getElementById('invActMarca').value = a.brand || '';
    document.getElementById('invActModelo').value = a.model || '';
    document.getElementById('invActProcesador').value = a.processor || '';
    document.getElementById('invActRAM').value = a.ram_gb || '';
    document.getElementById('invActAlmacenamiento').value = a.storage_gb || '';
    document.getElementById('invActTipoAlmacenamiento').value = a.storage_type || '';
    document.getElementById('invActOS').value = a.operating_system || '';
    
    // Formatear fechas para los input type="date"
    document.getElementById('invActFechaCompra').value = a.purchase_date ? a.purchase_date.split('T')[0] : '';
    document.getElementById('invActTieneGarantia').checked = !!a.has_warranty;
    document.getElementById('invActVencimientoGarantia').value = a.warranty_expiry ? a.warranty_expiry.split('T')[0] : '';
    
    document.getElementById('invActEstado').value = a.status || 'Disponible';
    document.getElementById('invActNotas').value = a.notes || '';
    
    document.getElementById('modalInvActivo').classList.remove('hidden');
}


// --- 3. EMPRESAS (PROYECTOS) ---
let allEmpresas = [];
let asigEmpresas = [];

async function cargarInvEmpresas() {
    const [projectsRes, assignmentsRes] = await Promise.all([
        fetch('/api/inventario/projects'),
        fetch('/api/inventario/assignments')
    ]);
    allEmpresas = await projectsRes.json();
    asigEmpresas = await assignmentsRes.json();
    
    renderInvEmpresasFiltered();
}

function renderInvEmpresasFiltered() {
    const searchQ = document.getElementById('invEmpSearch').value.toLowerCase().trim();
    
    // Count active assignments per project
    const activeCount = {};
    asigEmpresas.forEach(asg => {
        if (asg.status === 'activo') {
            activeCount[asg.project_id] = (activeCount[asg.project_id] || 0) + 1;
        }
    });

    let filtered = allEmpresas;

    if (searchQ) {
        filtered = filtered.filter(p => 
            (p.company_name && p.company_name.toLowerCase().includes(searchQ)) ||
            (p.project_name && p.project_name.toLowerCase().includes(searchQ))
        );
    }

    const tbody = document.getElementById('invTbodyEmpresas');
    tbody.innerHTML = filtered.map(p => {
        const eqActivos = activeCount[p.id] || 0;
        
        // Handling missing fields gracefully (since they weren't in initial schema)
        const estado = p.status || 'Activo';
        const cStart = p.contract_start ? new Date(p.contract_start).toLocaleDateString() : '-';
        const cEnd = p.contract_end ? new Date(p.contract_end).toLocaleDateString() : '-';

        let colorBadge = 'bg-green-100 text-green-700';
        if (estado.toLowerCase() === 'pausado') colorBadge = 'bg-orange-100 text-orange-700';
        if (estado.toLowerCase() === 'cerrado') colorBadge = 'bg-slate-100 text-slate-700';

        return `
            <tr class="hover:bg-slate-50 transition-colors">
                <td class="p-3 border-b border-slate-100 font-medium">${p.company_name}</td>
                <td class="p-3 border-b border-slate-100">${p.project_name || '-'}</td>
                <td class="p-3 border-b border-slate-100">${p.location || '-'}</td>
                <td class="p-3 border-b border-slate-100">
                    <span class="px-2 py-1 rounded-full text-[10px] font-bold uppercase ${colorBadge}">${estado}</span>
                </td>
                <td class="p-3 border-b border-slate-100"><span class="text-slate-500 text-xs">${cStart} a ${cEnd}</span></td>
                <td class="p-3 border-b border-slate-100">
                    <span class="bg-blue-100 text-blue-700 font-bold px-2 py-1 rounded-md text-xs">${eqActivos}</span>
                </td>
                <td class="p-3 border-b border-slate-100 text-center">
                    <button onclick="editInvEmpresa(${p.id})" class="text-blue-600 hover:text-blue-800 text-xs font-bold mx-1">Editar</button>
                    <button onclick="deleteInvEmpresa(${p.id})" class="text-red-600 hover:text-red-800 text-xs font-bold mx-1">Eliminar</button>
                </td>
            </tr>
        `;
    }).join('');
}

document.addEventListener('DOMContentLoaded', () => {
    const inputSearchEmp = document.getElementById('invEmpSearch');
    if (inputSearchEmp) {
        inputSearchEmp.addEventListener('input', renderInvEmpresasFiltered);
    }
});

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
let allAsignacionesTab = [];
let allEmpresasAsigTab = [];

async function cargarInvAsignaciones() {
    const [assignmentsRes, projectsRes] = await Promise.all([
        fetch('/api/inventario/assignments'),
        fetch('/api/inventario/projects')
    ]);
    
    allAsignacionesTab = await assignmentsRes.json();
    allEmpresasAsigTab = await projectsRes.json();

    const selectFilter = document.getElementById('invAsigFilterProject');
    const currentValFilter = selectFilter.value;
    selectFilter.innerHTML = '<option value="">Todas las empresas</option>' + 
        allEmpresasAsigTab.map(p => `<option value="${p.id}">${p.company_name} - ${p.project_name || ''}</option>`).join('');
    selectFilter.value = currentValFilter;

    renderInvAsignacionesFiltered();
}

function renderInvAsignacionesFiltered() {
    const projectId = document.getElementById('invAsigFilterProject').value;
    
    let filtered = allAsignacionesTab;
    if (projectId) {
        filtered = filtered.filter(a => String(a.project_id) === String(projectId));
    }

    const tbody = document.getElementById('invTbodyAsig');
    tbody.innerHTML = filtered.map(a => {
        const estadoColor = a.status === 'activo' ? 'bg-indigo-100 text-indigo-700' : 'bg-slate-100 text-slate-600';
        const btnAccion = a.status === 'activo' ? `<button onclick="returnInvAsig(${a.id})" class="text-blue-600 hover:text-blue-800 text-xs font-bold mx-1">Devolver</button>` : `<span class="text-xs text-slate-400">Devuelto</span>`;
        
        return `
            <tr class="hover:bg-slate-50 transition-colors">
                <td class="p-3 border-b border-slate-100">${a.brand || ''} ${a.model || ''}</td>
                <td class="p-3 border-b border-slate-100 font-medium"><code>${a.serial_number}</code></td>
                <td class="p-3 border-b border-slate-100">${a.project_name || '-'}</td>
                <td class="p-3 border-b border-slate-100">${a.assigned_user || '-'}</td>
                <td class="p-3 border-b border-slate-100 text-slate-500">${new Date(a.assigned_date).toLocaleDateString()}</td>
                <td class="p-3 border-b border-slate-100 text-slate-500">${a.return_date ? new Date(a.return_date).toLocaleDateString() : '-'}</td>
                <td class="p-3 border-b border-slate-100">
                    <span class="px-2 py-1 rounded-full text-[10px] font-bold uppercase ${estadoColor}">${a.status || 'Activo'}</span>
                </td>
                <td class="p-3 border-b border-slate-100 text-center">${btnAccion}</td>
            </tr>
        `;
    }).join('');
}

document.addEventListener('DOMContentLoaded', () => {
    const filterAsig = document.getElementById('invAsigFilterProject');
    if (filterAsig) filterAsig.addEventListener('change', renderInvAsignacionesFiltered);
});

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
let allUsuariosTab = [];

async function cargarInvUsuarios() {
    const res = await fetch('/api/inventario/users');
    allUsuariosTab = await res.json();
    renderInvUsuariosFiltered();
}

function renderInvUsuariosFiltered() {
    const searchQ = document.getElementById('invUserSearch').value.toLowerCase().trim();
    
    let filtered = allUsuariosTab;
    if (searchQ) {
        filtered = filtered.filter(u => 
            (u.username && u.username.toLowerCase().includes(searchQ)) ||
            (u.full_name && u.full_name.toLowerCase().includes(searchQ)) ||
            (u.email && u.email.toLowerCase().includes(searchQ))
        );
    }

    const tbody = document.getElementById('invTbodyUsuarios');
    tbody.innerHTML = filtered.map(u => {
        const isActivo = u.is_active !== false && u.is_active !== 0; // default to true if undefined
        const statusBadge = isActivo 
            ? '<span class="px-2 py-1 rounded-full text-[10px] font-bold uppercase bg-green-100 text-green-700">Sí</span>'
            : '<span class="px-2 py-1 rounded-full text-[10px] font-bold uppercase bg-red-100 text-red-700">No</span>';

        return `
            <tr class="hover:bg-slate-50 transition-colors">
                <td class="p-3 border-b border-slate-100 font-medium">${u.username}</td>
                <td class="p-3 border-b border-slate-100">${u.full_name || '-'}</td>
                <td class="p-3 border-b border-slate-100">${u.email || '-'}</td>
                <td class="p-3 border-b border-slate-100">
                    <span class="px-2 py-1 rounded-full text-[10px] font-bold uppercase bg-slate-100 text-slate-700">${u.role || 'Usuario'}</span>
                </td>
                <td class="p-3 border-b border-slate-100">${statusBadge}</td>
                <td class="p-3 border-b border-slate-100 text-center">
                    <button onclick="deleteInvUsuario(${u.id})" class="text-red-600 hover:text-red-800 text-xs font-bold mx-1">Eliminar</button>
                </td>
            </tr>
        `;
    }).join('');
}

document.addEventListener('DOMContentLoaded', () => {
    const filterUser = document.getElementById('invUserSearch');
    if (filterUser) filterUser.addEventListener('input', renderInvUsuariosFiltered);
});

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
