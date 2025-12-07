// Sistema de Inventario Portable con IndexedDB y Archivo JSON
let jsonFileHandle = null; // Handle para el archivo JSON
let editingId = null;
const JSON_FILE_NAME = 'inventario.json'; // Nombre del archivo JSON
let imagesDirectoryHandle = null; // Handle para el directorio de imágenes
const IMAGES_DIR_NAME = 'equipment_images'; // Nombre del directorio de imágenes
let allEquipos = []; // Almacenar todos los equipos para búsqueda y dashboard
let chartCondition = null;
let chartBrands = null;
let currentPage = 'dashboard'; // Página actual
let db = null; // Referencia a IndexedDB
const DB_NAME = 'inventarioDB';
const DB_VERSION = 1;
const STORE_NAME = 'equipos';
const VERSION_STORE_NAME = 'versiones';

// Generar ID único más elaborado (timestamp + random)
function generarIdUnico() {
    const timestamp = Date.now();
    const random = Math.random().toString(36).substring(2, 15);
    const random2 = Math.random().toString(36).substring(2, 15);
    return `${timestamp}-${random}-${random2}`;
}

// Inicializar IndexedDB
async function initIndexedDB() {
    return new Promise((resolve, reject) => {
        const request = indexedDB.open(DB_NAME, DB_VERSION);
        
        request.onerror = () => {
            console.error('Error abriendo IndexedDB:', request.error);
            reject(request.error);
        };
        
        request.onsuccess = () => {
            db = request.result;
            console.log('IndexedDB inicializado correctamente');
            resolve(db);
        };
        
        request.onupgradeneeded = (event) => {
            const db = event.target.result;
            
            // Crear store para equipos
            if (!db.objectStoreNames.contains(STORE_NAME)) {
                const equiposStore = db.createObjectStore(STORE_NAME, { keyPath: 'id', unique: true });
                equiposStore.createIndex('fechaCreacion', 'fechaCreacion', { unique: false });
                equiposStore.createIndex('marca', 'marca', { unique: false });
            }
            
            // Crear store para versiones
            if (!db.objectStoreNames.contains(VERSION_STORE_NAME)) {
                const versionesStore = db.createObjectStore(VERSION_STORE_NAME, { keyPath: 'id', autoIncrement: true });
                versionesStore.createIndex('fecha', 'fecha', { unique: false });
            }
        };
    });
}

// Cargar todos los equipos desde IndexedDB
async function cargarDesdeIndexedDB() {
    if (!db) {
        await initIndexedDB();
    }
    
    return new Promise((resolve, reject) => {
        const transaction = db.transaction([STORE_NAME], 'readonly');
        const store = transaction.objectStore(STORE_NAME);
        const request = store.getAll();
        
        request.onsuccess = () => {
            const equipos = request.result || [];
            console.log(`Cargados ${equipos.length} equipos desde IndexedDB`);
            resolve(equipos);
        };
        
        request.onerror = () => {
            console.error('Error cargando desde IndexedDB:', request.error);
            reject(request.error);
        };
    });
}

// Guardar equipo en IndexedDB
async function guardarEnIndexedDB(equipo) {
    if (!db) {
        await initIndexedDB();
    }
    
    return new Promise((resolve, reject) => {
        const transaction = db.transaction([STORE_NAME], 'readwrite');
        const store = transaction.objectStore(STORE_NAME);
        const request = store.put(equipo);
        
        request.onsuccess = () => {
            console.log('Equipo guardado en IndexedDB:', equipo.id);
            resolve();
        };
        
        request.onerror = () => {
            console.error('Error guardando en IndexedDB:', request.error);
            reject(request.error);
        };
    });
}

// Eliminar equipo de IndexedDB
async function eliminarDeIndexedDB(id) {
    if (!db) {
        await initIndexedDB();
    }
    
    return new Promise((resolve, reject) => {
        const transaction = db.transaction([STORE_NAME], 'readwrite');
        const store = transaction.objectStore(STORE_NAME);
        const request = store.delete(id);
        
        request.onsuccess = () => {
            console.log('Equipo eliminado de IndexedDB:', id);
            resolve();
        };
        
        request.onerror = () => {
            console.error('Error eliminando de IndexedDB:', request.error);
            reject(request.error);
        };
    });
}

// Verificar si un equipo existe en IndexedDB por ID
async function existeEnIndexedDB(id) {
    if (!db) {
        await initIndexedDB();
    }
    
    return new Promise((resolve, reject) => {
        const transaction = db.transaction([STORE_NAME], 'readonly');
        const store = transaction.objectStore(STORE_NAME);
        const request = store.get(id);
        
        request.onsuccess = () => {
            resolve(request.result !== undefined);
        };
        
        request.onerror = () => {
            reject(request.error);
        };
    });
}

// Sincronizar equipos del JSON con IndexedDB (evitar duplicados)
async function sincronizarJSONConIndexedDB(equiposJSON) {
    if (!equiposJSON || equiposJSON.length === 0) {
        return;
    }
    
    let agregados = 0;
    let actualizados = 0;
    let duplicados = 0;
    
    for (const equipo of equiposJSON) {
        try {
            // Verificar si el equipo ya existe en IndexedDB
            const existe = await existeEnIndexedDB(equipo.id);
            
            if (!existe) {
                // Si no existe, agregarlo
                await guardarEnIndexedDB(equipo);
                agregados++;
            } else {
                // Si existe, verificar si necesita actualizarse (comparar fechas)
                const equipoExistente = await new Promise((resolve, reject) => {
                    const transaction = db.transaction([STORE_NAME], 'readonly');
                    const store = transaction.objectStore(STORE_NAME);
                    const request = store.get(equipo.id);
                    
                    request.onsuccess = () => resolve(request.result);
                    request.onerror = () => reject(request.error);
                });
                
                if (equipoExistente) {
                    const fechaJSON = new Date(equipo.fechaActualizacion || equipo.fechaCreacion);
                    const fechaIndexedDB = new Date(equipoExistente.fechaActualizacion || equipoExistente.fechaCreacion);
                    
                    // Si el JSON es más reciente, actualizar
                    if (fechaJSON > fechaIndexedDB) {
                        await guardarEnIndexedDB(equipo);
                        actualizados++;
                    } else {
                        duplicados++;
                    }
                }
            }
        } catch (error) {
            console.error(`Error sincronizando equipo ${equipo.id}:`, error);
        }
    }
    
    console.log(`Sincronización completada: ${agregados} agregados, ${actualizados} actualizados, ${duplicados} duplicados`);
    return { agregados, actualizados, duplicados };
}

// Guardar versión en IndexedDB para sincronización con GitHub
async function guardarVersion(equipos) {
    if (!db) {
        await initIndexedDB();
    }
    
    const version = {
        fecha: new Date().toISOString(),
        equipos: equipos,
        totalEquipos: equipos.length,
        version: `v${Date.now()}`
    };
    
    return new Promise((resolve, reject) => {
        const transaction = db.transaction([VERSION_STORE_NAME], 'readwrite');
        const store = transaction.objectStore(VERSION_STORE_NAME);
        const request = store.add(version);
        
        request.onsuccess = () => {
            console.log('Versión guardada:', version.version);
            resolve(version);
        };
        
        request.onerror = () => {
            console.error('Error guardando versión:', request.error);
            reject(request.error);
        };
    });
}

// Actualizar estado de carga
function actualizarEstadoCarga(mensaje, progreso = null, detalles = null) {
    const statusText = document.getElementById('loadingStatus')?.querySelector('.status-text');
    const progressFill = document.getElementById('progressFill');
    const loadingDetails = document.getElementById('loadingDetails');
    
    if (statusText) {
        statusText.textContent = mensaje;
    }
    
    if (progressFill && progreso !== null) {
        progressFill.style.width = `${progreso}%`;
    }
    
    if (loadingDetails && detalles) {
        loadingDetails.innerHTML = '';
        detalles.forEach(detalle => {
            const item = document.createElement('div');
            item.className = `detail-item ${detalle.tipo || ''}`;
            item.textContent = detalle.texto;
            loadingDetails.appendChild(item);
        });
    }
}

// Ocultar pantalla de carga
function ocultarPantallaCarga() {
    const loadingScreen = document.getElementById('loadingScreen');
    const mainContainer = document.getElementById('mainContainer');
    
    if (loadingScreen) {
        loadingScreen.classList.add('hidden');
        setTimeout(() => {
            loadingScreen.style.display = 'none';
        }, 500);
    }
    
    if (mainContainer) {
        mainContainer.style.display = 'block';
    }
}

// Inicializar sistema completo (IndexedDB + JSON)
async function initJSONDB() {
    try {
        actualizarEstadoCarga('Initializing IndexedDB...', 10, [
            { texto: 'Connecting to browser database', tipo: '' }
        ]);
        
        // Inicializar IndexedDB
        await initIndexedDB();
        
        actualizarEstadoCarga('Loading data from IndexedDB...', 30, [
            { texto: 'IndexedDB initialized successfully', tipo: 'success' },
            { texto: 'Loading locally stored equipment', tipo: '' }
        ]);
        
        // Cargar equipos desde IndexedDB primero
        allEquipos = await cargarDesdeIndexedDB();
        
        const detalles = [
            { texto: `IndexedDB: ${allEquipos.length} equipment found`, tipo: 'success' }
        ];
        
        // Si hay archivo JSON, cargarlo y sincronizar
        if (jsonFileHandle) {
            actualizarEstadoCarga('Verifying JSON file...', 50, [
                ...detalles,
                { texto: 'JSON file detected, verifying data...', tipo: '' }
            ]);
            
            try {
                const file = await jsonFileHandle.getFile();
                const text = await file.text();
                
                if (text.trim() !== '') {
                    const data = JSON.parse(text);
                    const equiposJSON = data.equipos || [];
                    
                    detalles.push({ 
                        texto: `JSON: ${equiposJSON.length} equipment found`, 
                        tipo: 'success' 
                    });
                    
                    actualizarEstadoCarga('Synchronizing data (JSON ↔ IndexedDB)...', 70, detalles);
                    
                    // Sincronizar JSON con IndexedDB
                    if (equiposJSON.length > 0) {
                        const resultado = await sincronizarJSONConIndexedDB(equiposJSON);
                        
                        detalles.push({ 
                            texto: `Synchronization: ${resultado.agregados} added, ${resultado.actualizados} updated, ${resultado.duplicados} duplicates skipped`, 
                            tipo: resultado.agregados > 0 || resultado.actualizados > 0 ? 'success' : '' 
                        });
                        
                        // Recargar desde IndexedDB después de la sincronización
                        allEquipos = await cargarDesdeIndexedDB();
                    }
                }
            } catch (error) {
                console.error('Error cargando archivo JSON:', error);
                detalles.push({ 
                    texto: `Error loading JSON: ${error.message}`, 
                    tipo: 'error' 
                });
            }
        } else {
            detalles.push({ 
                texto: 'No JSON file connected', 
                tipo: 'warning' 
            });
            
            // Mostrar aviso si no hay archivo JSON
            actualizarEstadoCarga('Checking backup...', 60, detalles);
            
            // Si no hay equipos en IndexedDB, intentar cargar desde localStorage como fallback
            if (allEquipos.length === 0) {
                const savedData = localStorage.getItem('inventario_backup');
                if (savedData) {
                    try {
                        const parsed = JSON.parse(savedData);
                        const equiposBackup = parsed.equipos || [];
                        if (equiposBackup.length > 0) {
                            detalles.push({ 
                                texto: `Backup found: ${equiposBackup.length} equipment in localStorage`, 
                                tipo: 'warning' 
                            });
                            
                            actualizarEstadoCarga('Migrating data from backup...', 80, detalles);
                            
                            // Migrar desde localStorage a IndexedDB
                            for (const equipo of equiposBackup) {
                                // Asegurar que tenga ID único
                                if (!equipo.id || typeof equipo.id !== 'string') {
                                    equipo.id = generarIdUnico();
                                }
                                await guardarEnIndexedDB(equipo);
                            }
                            allEquipos = await cargarDesdeIndexedDB();
                            
                            detalles.push({ 
                                texto: 'Data migrated successfully to IndexedDB', 
                                tipo: 'success' 
                            });
                            
                            console.log('Datos migrados desde localStorage a IndexedDB');
                        }
                    } catch (e) {
                        console.error('Error parsing localStorage data:', e);
                        detalles.push({ 
                            texto: 'Error processing backup', 
                            tipo: 'error' 
                        });
                    }
                }
            }
        }
        
        actualizarEstadoCarga('Finalizing initialization...', 90, [
            ...detalles,
            { texto: `Total: ${allEquipos.length} equipment ready`, tipo: 'success' }
        ]);
        
        console.log(`Sistema inicializado: ${allEquipos.length} equipos cargados`);
        
        // Cargar inventario
        await cargarInventario();
        
        // Completar carga
        actualizarEstadoCarga('System ready!', 100, [
            ...detalles,
            { texto: 'Initialization completed successfully', tipo: 'success' }
        ]);
        
        // Esperar un momento antes de ocultar
        await new Promise(resolve => setTimeout(resolve, 800));
        
        // Ocultar pantalla de carga
        ocultarPantallaCarga();
        
        // Mostrar aviso si no hay archivo JSON conectado
        if (!jsonFileHandle && allEquipos.length > 0) {
            setTimeout(() => {
                Swal.fire({
                    icon: 'info',
                    title: 'JSON File Not Connected',
                    html: `
                        <p>No JSON file was detected.</p>
                        <p><strong>Recommendation:</strong> Connect a JSON file to maintain a backup of your data.</p>
                        <p>You can do this by clicking the <strong>"📁 Select JSON File"</strong> button at the top.</p>
                    `,
                    confirmButtonColor: '#2563eb',
                    confirmButtonText: 'Got it'
                });
            }, 1000);
        }
        
    } catch (error) {
        console.error('Error al inicializar sistema:', error);
        
        actualizarEstadoCarga('Initialization error', 100, [
            { texto: `Error: ${error.message}`, tipo: 'error' }
        ]);
        
        allEquipos = [];
        await cargarInventario();
        
        // Esperar antes de ocultar para que el usuario vea el error
        await new Promise(resolve => setTimeout(resolve, 2000));
        
        ocultarPantallaCarga();
        
        Swal.fire({
            icon: 'error',
            title: 'Initialization Error',
            text: error.message,
            confirmButtonColor: '#2563eb'
        });
    }
}

// Cargar datos desde el archivo JSON (para sincronización)
async function cargarDesdeArchivo() {
    if (!jsonFileHandle) {
        return [];
    }
    
    try {
        const file = await jsonFileHandle.getFile();
        const text = await file.text();
        
        if (text.trim() === '') {
            return [];
        } else {
            const data = JSON.parse(text);
            const equipos = data.equipos || [];
            
            // Asegurar que todos los equipos tengan IDs únicos
            for (const equipo of equipos) {
                if (!equipo.id || typeof equipo.id !== 'string') {
                    equipo.id = generarIdUnico();
                }
            }
            
            console.log(`Datos cargados desde archivo JSON: ${equipos.length} equipos`);
            return equipos;
        }
    } catch (error) {
        console.error('Error cargando archivo JSON:', error);
        throw error;
    }
}

// Guardar datos al archivo JSON (respaldo)
async function guardarAArchivo() {
    // Recargar equipos desde IndexedDB antes de guardar
    allEquipos = await cargarDesdeIndexedDB();
    
    // Si no hay archivo seleccionado, intentar crear uno automáticamente
    if (!jsonFileHandle) {
        // Verificar si File System Access API está disponible
        if ('showSaveFilePicker' in window) {
            try {
                // Crear archivo automáticamente
                jsonFileHandle = await window.showSaveFilePicker({
                    types: [{
                        description: 'JSON Files',
                        accept: { 'application/json': ['.json'] }
                    }],
                    suggestedName: JSON_FILE_NAME
                });
                actualizarEstadoArchivo();
                console.log('Archivo JSON creado automáticamente');
            } catch (error) {
                if (error.name === 'AbortError') {
                    // Usuario canceló, usar localStorage como fallback
                    console.log('Usuario canceló la creación del archivo, usando localStorage');
                } else {
                    console.error('Error creando archivo automáticamente:', error);
                }
                // Continuar con localStorage como fallback
            }
        }
        
        // Si aún no hay archivo (usuario canceló o API no disponible), usar localStorage
        if (!jsonFileHandle) {
            const backup = {
                equipos: allEquipos,
                fechaBackup: new Date().toISOString(),
                version: `v${Date.now()}`
            };
            localStorage.setItem('inventario_backup', JSON.stringify(backup));
            console.log('Datos guardados en localStorage (fallback)');
            return;
        }
    }
    
    try {
        // Crear versión para sincronización con GitHub
        const version = await guardarVersion(allEquipos);
        
        const data = {
            equipos: allEquipos,
            fechaActualizacion: new Date().toISOString(),
            version: version.version
        };
        
        const jsonString = JSON.stringify(data, null, 2);
        const writable = await jsonFileHandle.createWritable();
        await writable.write(jsonString);
        await writable.close();
        
        console.log('Datos guardados en archivo JSON (respaldo)');
        
        // También guardar backup en localStorage
        localStorage.setItem('inventario_backup', JSON.stringify(data));
    } catch (error) {
        console.error('Error guardando archivo JSON:', error);
        // Intentar guardar en localStorage como fallback
        try {
            const backup = {
                equipos: allEquipos,
                fechaBackup: new Date().toISOString(),
                version: `v${Date.now()}`
            };
            localStorage.setItem('inventario_backup', JSON.stringify(backup));
            console.log('Datos guardados en localStorage (fallback)');
        } catch (e) {
            console.error('Error guardando en localStorage:', e);
            throw error;
        }
    }
}

// Seleccionar o crear archivo JSON
async function seleccionarArchivoJSON() {
    try {
        if (!('showSaveFilePicker' in window) && !('showOpenFilePicker' in window)) {
            // Fallback: usar localStorage
            Swal.fire({
                icon: 'info',
                title: 'File System Access API Not Available',
                text: 'Your browser does not support file system access. Data will be stored in browser localStorage.',
                confirmButtonColor: '#2563eb'
            });
            await initJSONDB();
            return;
        }
        
        let fileHandle;
        
        try {
            // Intentar abrir archivo existente
            [fileHandle] = await window.showOpenFilePicker({
                types: [{
                    description: 'JSON Files',
                    accept: { 'application/json': ['.json'] }
                }],
                suggestedName: JSON_FILE_NAME
            });
        } catch (error) {
            if (error.name === 'AbortError') {
                return;
            }
            // Si no existe, crear uno nuevo
            fileHandle = await window.showSaveFilePicker({
                types: [{
                    description: 'JSON Files',
                    accept: { 'application/json': ['.json'] }
                }],
                suggestedName: JSON_FILE_NAME
            });
        }
        
        jsonFileHandle = fileHandle;
        
        // Mostrar diálogo de sincronización
        const { value: aceptar } = await Swal.fire({
            icon: 'info',
            title: 'Synchronizing Data',
            html: `
                <p>The system will verify and synchronize data between:</p>
                <ul style="text-align: left; margin: 15px 0;">
                    <li>📄 Selected JSON file</li>
                    <li>💾 Browser IndexedDB</li>
                </ul>
                <p><strong>Duplicates will be avoided</strong> by comparing unique IDs of each equipment.</p>
            `,
            showCancelButton: true,
            confirmButtonText: 'Continue with synchronization',
            cancelButtonText: 'Cancel',
            confirmButtonColor: '#2563eb'
        });
        
        if (!aceptar) {
            return;
        }
        
        // Mostrar progreso de sincronización
        Swal.fire({
            title: 'Synchronizing...',
            html: 'Verifying data between JSON and IndexedDB',
            allowOutsideClick: false,
            didOpen: () => {
                Swal.showLoading();
            }
        });
        
        // Cargar equipos del JSON y sincronizar con IndexedDB
        const equiposJSON = await cargarDesdeArchivo();
        let resultado = { agregados: 0, actualizados: 0, duplicados: 0 };
        
        if (equiposJSON.length > 0) {
            resultado = await sincronizarJSONConIndexedDB(equiposJSON);
            // Recargar desde IndexedDB
            allEquipos = await cargarDesdeIndexedDB();
            await cargarInventario();
        }
        
        actualizarEstadoArchivo();
        
        // Mostrar resultado de sincronización
        Swal.fire({
            icon: 'success',
            title: 'Synchronization Completed',
            html: `
                <p><strong>JSON file connected successfully</strong></p>
                <div style="text-align: left; margin: 15px 0;">
                    <p>📄 Equipment in JSON: <strong>${equiposJSON.length}</strong></p>
                    <p>💾 Equipment in IndexedDB: <strong>${allEquipos.length}</strong></p>
                    <hr style="margin: 10px 0;">
                    <p>✅ Added: <strong>${resultado.agregados}</strong></p>
                    <p>🔄 Updated: <strong>${resultado.actualizados}</strong></p>
                    <p>⏭️ Duplicates skipped: <strong>${resultado.duplicados}</strong></p>
                </div>
            `,
            confirmButtonColor: '#2563eb',
            confirmButtonText: 'Perfect'
        });
        
        mostrarMensaje('JSON file selected and synchronized successfully', 'success');
    } catch (error) {
        if (error.name !== 'AbortError') {
            console.error('Error selecting JSON file:', error);
            Swal.fire({
                icon: 'error',
                title: 'Error Selecting File',
                text: error.message,
                confirmButtonColor: '#2563eb'
            });
        }
    }
}

// Actualizar estado del archivo en la UI
function actualizarEstadoArchivo() {
    const statusElement = document.getElementById('jsonFileStatus');
    const btnElement = document.getElementById('btnSeleccionarArchivo');
    
    if (!statusElement) return;
    
    if (jsonFileHandle) {
        statusElement.style.color = 'var(--color-success)';
        statusElement.textContent = `Connected: ${jsonFileHandle.name || JSON_FILE_NAME}`;
        if (btnElement) {
            btnElement.title = 'Change JSON File';
        }
    } else {
        statusElement.style.color = 'var(--color-text-light)';
        statusElement.textContent = 'Not Connected (using localStorage)';
        if (btnElement) {
            btnElement.title = 'Select JSON File';
        }
    }
}

// Obtener o crear directorio de imágenes
async function obtenerDirectorioImagenes(solicitarSiNoExiste = false) {
    // Si ya tenemos el handle en memoria, usarlo
    if (imagesDirectoryHandle) {
        return imagesDirectoryHandle;
    }

    // Si no se debe solicitar y no hay handle, retornar null
    if (!solicitarSiNoExiste) {
        return null;
    }

    // Verificar si File System Access API está disponible
    if (!('showDirectoryPicker' in window)) {
        console.warn('File System Access API not available in this browser');
        return null;
    }

    try {
        // Pedir al usuario que seleccione un directorio (solo cuando se solicite explícitamente)
        const handle = await window.showDirectoryPicker({
            mode: 'readwrite',
            startIn: 'documents'
        });

        // Intentar obtener o crear el subdirectorio 'equipment_images'
        let imagesDir;
        try {
            imagesDir = await handle.getDirectoryHandle(IMAGES_DIR_NAME, { create: true });
            // Guardar el handle en memoria para reutilizarlo
            imagesDirectoryHandle = imagesDir;
            return imagesDir;
        } catch (error) {
            console.error('Error creating images directory:', error);
            return null;
        }
    } catch (error) {
        if (error.name !== 'AbortError') {
            console.error('Error selecting directory:', error);
        }
        return null;
    }
}

// Guardar imagen en el directorio
async function guardarImagenEnDirectorio(file, equipoId) {
    // No solicitar directorio automáticamente - solo usar si ya está seleccionado
    const imagesDir = await obtenerDirectorioImagenes(false);
    
    if (!imagesDir) {
        // Si no hay directorio seleccionado, retornar null
        // La imagen se guardará como base64 en la base de datos
        return null;
    }

    try {
        // Generar nombre de archivo único
        const extension = file.name.split('.').pop() || 'jpg';
        const fileName = `equipment_${equipoId}_${Date.now()}.${extension}`;
        
        // Crear archivo en el directorio
        const fileHandle = await imagesDir.getFileHandle(fileName, { create: true });
        const writable = await fileHandle.createWritable();
        await writable.write(file);
        await writable.close();

        // Retornar la ruta relativa
        return `${IMAGES_DIR_NAME}/${fileName}`;
    } catch (error) {
        console.error('Error saving image to directory:', error);
        return null;
    }
}

// Convertir imagen a base64 (para compatibilidad y PDF)
function convertirImagenABase64(file) {
    return new Promise((resolve, reject) => {
        if (!file) {
            resolve(null);
            return;
        }

        // Limit image size (5MB)
        if (file.size > 5 * 1024 * 1024) {
            reject(new Error('Image is too large. Maximum 5MB'));
            return;
        }

        const reader = new FileReader();
        reader.onload = (e) => resolve(e.target.result);
        reader.onerror = (e) => reject(e);
        reader.readAsDataURL(file);
    });
}

// Cargar imagen desde el directorio (si está guardada como ruta)
async function cargarImagenDesdeDirectorio(ruta) {
    if (!ruta || !ruta.startsWith(IMAGES_DIR_NAME + '/')) {
        return null;
    }

    const imagesDir = await obtenerDirectorioImagenes();
    if (!imagesDir) {
        return null;
    }

    try {
        const fileName = ruta.replace(IMAGES_DIR_NAME + '/', '');
        const fileHandle = await imagesDir.getFileHandle(fileName);
        const file = await fileHandle.getFile();
        return await convertirImagenABase64(file);
    } catch (error) {
        console.error('Error loading image from directory:', error);
        return null;
    }
}

// Abrir modal
function abrirModal() {
    const modal = document.getElementById('modalFormulario');
    const overlay = document.getElementById('modalOverlay');
    if (modal && overlay) {
        modal.classList.add('show');
        overlay.classList.add('show');
        document.body.style.overflow = 'hidden'; // Prevenir scroll del body
    }
}

// Cerrar modal
function cerrarModal() {
    const modal = document.getElementById('modalFormulario');
    const overlay = document.getElementById('modalOverlay');
    if (modal && overlay) {
        modal.classList.remove('show');
        overlay.classList.remove('show');
        document.body.style.overflow = ''; // Restaurar scroll del body
        limpiarFormulario();
    }
}

// Navegación entre páginas
async function navegarA(page) {
    // Ocultar todas las páginas
    document.querySelectorAll('.page').forEach(p => {
        p.classList.remove('active');
    });
    
    // Mostrar la página seleccionada
    const targetPage = document.getElementById(`page-${page}`);
    if (targetPage) {
        targetPage.classList.add('active');
        currentPage = page;
    }
    
    // Actualizar links de navegación
    document.querySelectorAll('.nav-link').forEach(link => {
        link.classList.remove('active');
        if (link.dataset.page === page) {
            link.classList.add('active');
        }
    });
    
    // Si navegamos al inventario, asegurarnos de que esté cargado
    if (page === 'inventory') {
        await cargarInventario();
    }
}

// Guardar equipo
async function guardarEquipo(continuar = false) {
    try {
        const marca = document.getElementById('marca').value.trim();
        const modelo = document.getElementById('modelo').value.trim();
        const tipo = document.getElementById('tipo').value.trim();
        const condicion = document.getElementById('condicion').value;
        const fotoInput = document.getElementById('foto');
        const fuenteEnergiaInput = document.querySelector('input[name="fuenteEnergia"]:checked');
        const fuenteEnergia = fuenteEnergiaInput ? fuenteEnergiaInput.value : null;
        
        // Validation
        if (!marca || !modelo || !tipo) {
            Swal.fire({
                icon: 'warning',
                title: 'Required Fields',
                text: 'Please complete all required fields (Brand, Model, Type)',
                confirmButtonColor: '#2563eb'
            });
            return;
        }

        let fotoBase64 = null;
        let fotoRuta = null;
        let tieneNuevaImagen = false;
        
        if (fotoInput.files.length > 0) {
            try {
                const file = fotoInput.files[0];
                // Convertir a base64 para mostrar en la tabla y PDF
                fotoBase64 = await convertirImagenABase64(file);
                tieneNuevaImagen = true;
            } catch (error) {
                Swal.fire({
                    icon: 'error',
                    title: 'Image Processing Error',
                    text: error.message,
                    confirmButtonColor: '#2563eb'
                });
                return;
            }
        }

        // Si estamos editando y no hay nueva imagen, obtener la imagen existente
        if (editingId && !tieneNuevaImagen) {
            // Asegurar que tenemos los datos más recientes
            if (db) {
                allEquipos = await cargarDesdeIndexedDB();
            }
            const equipoExistente = allEquipos.find(e => String(e.id) === String(editingId));
            if (equipoExistente) {
                fotoBase64 = equipoExistente.foto || null;
                fotoRuta = equipoExistente.fotoRuta || null;
            }
        }

        if (editingId) {
            // Asegurar que tenemos los datos más recientes
            if (db) {
                allEquipos = await cargarDesdeIndexedDB();
            }
            // Update existing equipment
            const equipoExistente = allEquipos.find(e => String(e.id) === String(editingId));
            if (!equipoExistente) {
                throw new Error('Equipment not found');
            }
            
            const equipo = {
                id: editingId,
                marca: marca,
                modelo: modelo,
                tipo: tipo,
                condicion: condicion,
                fuenteEnergia: fuenteEnergia || null,
                foto: fotoBase64,
                fotoRuta: fotoRuta || null,
                fechaCreacion: equipoExistente.fechaCreacion || new Date().toISOString(),
                fechaActualizacion: new Date().toISOString()
            };
            
            // Si hay una nueva imagen, intentar guardarla en el directorio
            if (fotoInput.files.length > 0 && fotoBase64) {
                try {
                    const file = fotoInput.files[0];
                    fotoRuta = await guardarImagenEnDirectorio(file, editingId);
                    if (fotoRuta) {
                        equipo.fotoRuta = fotoRuta;
                    }
                } catch (error) {
                    console.error('Error saving image to directory:', error);
                }
            }
            
            // Guardar en IndexedDB
            await guardarEnIndexedDB(equipo);
            
            // Actualizar array local
            const index = allEquipos.findIndex(e => String(e.id) === String(editingId));
            if (index !== -1) {
                allEquipos[index] = equipo;
            } else {
                allEquipos.push(equipo);
            }
            
            // Guardar respaldo en JSON
            await guardarAArchivo();
            
            await cargarInventario();
            mostrarMensaje('Equipment updated successfully', 'success');
            if (!continuar) {
                cerrarModal();
            } else {
                limpiarFormulario();
            }
        } else {
            // Insert new equipment con ID único
            const newId = generarIdUnico();
            const equipo = {
                id: newId,
                marca: marca,
                modelo: modelo,
                tipo: tipo,
                condicion: condicion,
                fuenteEnergia: fuenteEnergia || null,
                foto: fotoBase64,
                fotoRuta: null,
                fechaCreacion: new Date().toISOString(),
                fechaActualizacion: new Date().toISOString()
            };
            
            // Intentar guardar la imagen en el directorio
            if (fotoInput.files.length > 0 && fotoBase64) {
                try {
                    const file = fotoInput.files[0];
                    fotoRuta = await guardarImagenEnDirectorio(file, newId);
                    if (fotoRuta) {
                        equipo.fotoRuta = fotoRuta;
                    }
                } catch (error) {
                    console.error('Error saving image to directory:', error);
                }
            }
            
            // Guardar en IndexedDB
            await guardarEnIndexedDB(equipo);
            
            // Actualizar array local
            allEquipos.push(equipo);
            
            // Guardar respaldo en JSON
            await guardarAArchivo();
            
            await cargarInventario();
            mostrarMensaje('Equipment saved successfully', 'success');
            if (!continuar) {
                cerrarModal();
            } else {
                limpiarFormulario();
            }
        }
    } catch (error) {
        console.error('Error saving equipment:', error);
        Swal.fire({
            icon: 'error',
            title: 'Error Saving Equipment',
            text: error.message,
            confirmButtonColor: '#2563eb'
        });
    }
}

// Cargar inventario
async function cargarInventario() {
    try {
        // Recargar desde IndexedDB para asegurar datos actualizados
        if (db) {
            allEquipos = await cargarDesdeIndexedDB();
        }
        
        const tbody = document.querySelector('#tabla tbody');
        if (tbody) {
            tbody.innerHTML = '';
        }

        // Sort by fechaCreacion descending (most recent first)
        const equipos = [...allEquipos].sort((a, b) => {
            const fechaA = new Date(a.fechaCreacion || 0);
            const fechaB = new Date(b.fechaCreacion || 0);
            return fechaB - fechaA;
        });
        
        // Update counter
        const contador = document.getElementById('contador');
        if (contador) {
            const total = equipos.length;
            contador.textContent = `(${total} ${total === 1 ? 'item' : 'items'})`;
        }
        
        // Actualizar dashboard
        actualizarDashboard(equipos);
        
            // Aplicar búsqueda si hay texto
        const busqueda = document.getElementById('buscador')?.value || '';
        const equiposFiltrados = busqueda ? filtrarEquipos(equipos, busqueda) : equipos;
        
        if (tbody) {
            if (equiposFiltrados.length === 0) {
                tbody.innerHTML = '<tr><td colspan="7" style="text-align: center; padding: 20px;">No equipment found</td></tr>';
                return;
            }

            equiposFiltrados.forEach((equipo) => {
                const row = document.createElement('tr');
                const fotoHTML = equipo.foto 
                    ? `<img src="${equipo.foto}" alt="Equipment photo" class="foto-equipo" onclick="mostrarFotoAmpliada('${escapeHtml(equipo.foto)}')">`
                    : '<span class="sin-foto">No photo</span>';

                // Icono de fuente de energía
                const fuenteEnergiaIcon = obtenerIconoFuenteEnergia(equipo.fuenteEnergia);
                const fuenteEnergiaHTML = equipo.fuenteEnergia 
                    ? `<span class="power-source-badge" title="${escapeHtml(equipo.fuenteEnergia)}">${fuenteEnergiaIcon}</span>`
                    : '<span class="sin-foto">-</span>';

                // Escapar el ID para uso seguro en HTML/JavaScript
                const equipoIdEscapado = escapeHtml(equipo.id);
                
                row.innerHTML = `
                    <td>${escapeHtml(equipo.marca)}</td>
                    <td>${escapeHtml(equipo.modelo)}</td>
                    <td>${escapeHtml(equipo.tipo)}</td>
                    <td>${fuenteEnergiaHTML}</td>
                    <td><span class="badge badge-${equipo.condicion.toLowerCase().replace(/\s+/g, '-')}">${escapeHtml(equipo.condicion)}</span></td>
                    <td>${fotoHTML}</td>
                    <td class="acciones">
                        <button class="btn-editar" onclick="editarEquipo('${equipoIdEscapado}')" title="Edit">✏️</button>
                        <button class="btn-eliminar" onclick="eliminarEquipo('${equipoIdEscapado}')" title="Delete">🗑️</button>
                    </td>
                `;
                tbody.appendChild(row);
            });
        }
    } catch (error) {
        console.error('Error loading inventory:', error);
        const tbody = document.querySelector('#tabla tbody');
        if (tbody) {
            tbody.innerHTML = '<tr><td colspan="7" style="text-align: center; padding: 20px; color: var(--color-danger);">Error loading inventory</td></tr>';
        }
    }
}

// Filtrar equipos por búsqueda
function filtrarEquipos(equipos, busqueda) {
    const termino = busqueda.toLowerCase().trim();
    if (!termino) return equipos;
    
    return equipos.filter(equipo => {
        return (
            (equipo.marca && equipo.marca.toLowerCase().includes(termino)) ||
            (equipo.modelo && equipo.modelo.toLowerCase().includes(termino)) ||
            (equipo.tipo && equipo.tipo.toLowerCase().includes(termino))
        );
    });
}

// Limpiar búsqueda
async function limpiarBusqueda() {
    const buscador = document.getElementById('buscador');
    const btnLimpiar = document.getElementById('btnLimpiarBusqueda');
    if (buscador) {
        buscador.value = '';
        if (btnLimpiar) btnLimpiar.style.display = 'none';
        await cargarInventario();
    }
}

// Actualizar dashboard
function actualizarDashboard(equipos) {
    if (!equipos || equipos.length === 0) {
        equipos = [];
    }

    // Calcular estadísticas
    const stats = {
        total: equipos.length,
        new: equipos.filter(e => e.condicion === 'New').length,
        good: equipos.filter(e => e.condicion === 'Good').length,
        fair: equipos.filter(e => e.condicion === 'Fair').length,
        poor: equipos.filter(e => e.condicion === 'Poor').length,
        notWorking: equipos.filter(e => e.condicion === 'Not Working').length
    };

    // Actualizar tarjetas de estadísticas
    document.getElementById('statTotal').textContent = stats.total;
    document.getElementById('statNew').textContent = stats.new;
    document.getElementById('statGood').textContent = stats.good;
    document.getElementById('statFair').textContent = stats.fair;
    document.getElementById('statPoor').textContent = stats.poor;
    document.getElementById('statNotWorking').textContent = stats.notWorking;

    // Actualizar gráfico de condiciones
    actualizarGraficoCondiciones(stats);

    // Calcular estadísticas de marcas
    const marcasStats = {};
    equipos.forEach(equipo => {
        const marca = equipo.marca || 'Unknown';
        marcasStats[marca] = (marcasStats[marca] || 0) + 1;
    });

    // Ordenar marcas por cantidad y tomar las top 10
    const topMarcas = Object.entries(marcasStats)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10);

    // Actualizar gráfico de marcas
    actualizarGraficoMarcas(topMarcas);

    // Actualizar equipos recientes
    actualizarEquiposRecientes(equipos.slice(0, 6));
}

// Actualizar gráfico de condiciones
function actualizarGraficoCondiciones(stats) {
    const ctx = document.getElementById('chartCondition');
    if (!ctx || typeof Chart === 'undefined') return;

    // Destruir gráfico anterior si existe
    if (chartCondition) {
        chartCondition.destroy();
    }

    chartCondition = new Chart(ctx, {
        type: 'doughnut',
        data: {
            labels: ['New', 'Good', 'Fair', 'Poor', 'Not Working'],
            datasets: [{
                data: [stats.new, stats.good, stats.fair, stats.poor, stats.notWorking],
                backgroundColor: [
                    '#3b82f6', // New - Blue
                    '#10b981', // Good - Green
                    '#f59e0b', // Fair - Yellow
                    '#ef4444', // Poor - Red
                    '#6b7280'  // Not Working - Gray
                ],
                borderWidth: 2,
                borderColor: '#ffffff'
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: true,
            plugins: {
                legend: {
                    position: 'bottom'
                }
            }
        }
    });
}

// Actualizar gráfico de marcas
function actualizarGraficoMarcas(topMarcas) {
    const ctx = document.getElementById('chartBrands');
    if (!ctx || typeof Chart === 'undefined') return;

    // Destruir gráfico anterior si existe
    if (chartBrands) {
        chartBrands.destroy();
    }

    if (topMarcas.length === 0) {
        const canvas = ctx.getContext('2d');
        if (canvas) {
            canvas.clearRect(0, 0, ctx.width, ctx.height);
        }
        return;
    }

    const labels = topMarcas.map(m => m[0]);
    const data = topMarcas.map(m => m[1]);

    chartBrands = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: labels,
            datasets: [{
                label: 'Equipment Count',
                data: data,
                backgroundColor: '#2563eb',
                borderColor: '#1d4ed8',
                borderWidth: 1
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: true,
            plugins: {
                legend: {
                    display: false
                }
            },
            scales: {
                y: {
                    beginAtZero: true,
                    ticks: {
                        stepSize: 1
                    }
                }
            }
        }
    });
}

// Actualizar equipos recientes
function actualizarEquiposRecientes(equipos) {
    const container = document.getElementById('recentEquipment');
    if (!container) return;

    if (equipos.length === 0) {
        container.innerHTML = '<div style="text-align: center; padding: 20px; color: var(--color-text-light);">No recent equipment</div>';
        return;
    }

    container.innerHTML = '';
    equipos.forEach(equipo => {
        const card = document.createElement('div');
        card.className = 'recent-equipment-card';
        card.onclick = () => {
            mostrarDetallesEquipo(equipo);
        };

        const fotoHTML = equipo.foto 
            ? `<div class="recent-equipment-image-container"><img src="${equipo.foto}" alt="${escapeHtml(equipo.marca)} ${escapeHtml(equipo.modelo)}"></div>`
            : '<div class="recent-equipment-no-photo">No Photo</div>';

        card.innerHTML = `
            ${fotoHTML}
            <div class="equipment-info">
                <div class="equipment-brand">${escapeHtml(equipo.marca)}</div>
                <div class="equipment-model">${escapeHtml(equipo.modelo)}</div>
                <div class="equipment-type">${escapeHtml(equipo.tipo)}</div>
                <div class="equipment-condition">
                    <span class="badge badge-${equipo.condicion.toLowerCase().replace(/\s+/g, '-')}">${escapeHtml(equipo.condicion)}</span>
                </div>
            </div>
        `;
        container.appendChild(card);
    });
}

// Escapar HTML para prevenir XSS
function escapeHtml(text) {
    if (text === null || text === undefined) return '';
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

// Obtener icono de fuente de energía
function obtenerIconoFuenteEnergia(fuenteEnergia) {
    if (!fuenteEnergia) return '';
    const iconos = {
        'Battery': '🔋',
        'Electric': '⚡',
        'Gasoline': '⛽',
        'Manual': '🔧'
    };
    return iconos[fuenteEnergia] || '';
}

// Mostrar diálogo para agregar nueva marca
function mostrarDialogoAgregarMarca() {
    const modal = document.getElementById('modalNuevaMarca');
    const overlay = document.getElementById('modalNuevaMarcaOverlay');
    if (modal && overlay) {
        document.getElementById('nuevaMarcaInput').value = '';
        modal.classList.add('show');
        overlay.classList.add('show');
        document.body.style.overflow = 'hidden';
        // Focus en el input
        setTimeout(() => {
            document.getElementById('nuevaMarcaInput').focus();
        }, 100);
    }
}

// Cerrar modal de nueva marca
function cerrarModalNuevaMarca() {
    const modal = document.getElementById('modalNuevaMarca');
    const overlay = document.getElementById('modalNuevaMarcaOverlay');
    if (modal && overlay) {
        modal.classList.remove('show');
        overlay.classList.remove('show');
        document.body.style.overflow = '';
    }
}

// Agregar nueva marca
function agregarNuevaMarca() {
    const input = document.getElementById('nuevaMarcaInput');
    const nuevaMarca = input.value.trim();
    
    if (!nuevaMarca) {
        Swal.fire({
            icon: 'warning',
            title: 'Brand Name Required',
            text: 'Please enter a brand name',
            confirmButtonColor: '#2563eb'
        });
        return;
    }
    
    // Verificar si ya existe
    const datalist = document.getElementById('marcas-lista');
    const existe = Array.from(datalist.options).some(opt => opt.value.toLowerCase() === nuevaMarca.toLowerCase());
    
    if (existe) {
        Swal.fire({
            icon: 'info',
            title: 'Brand Already Exists',
            text: 'This brand already exists in the list',
            confirmButtonColor: '#2563eb'
        });
        return;
    }
    
    // Agregar al datalist
    const option = document.createElement('option');
    option.value = nuevaMarca;
    datalist.appendChild(option);
    
    // Guardar en localStorage
    let marcasPersonalizadas = JSON.parse(localStorage.getItem('marcas_personalizadas') || '[]');
    if (!marcasPersonalizadas.includes(nuevaMarca)) {
        marcasPersonalizadas.push(nuevaMarca);
        localStorage.setItem('marcas_personalizadas', JSON.stringify(marcasPersonalizadas));
    }
    
    // Poner la marca en el input del formulario
    document.getElementById('marca').value = nuevaMarca;
    
    // Cerrar modal
    cerrarModalNuevaMarca();
    
    // Mostrar mensaje de éxito
    mostrarMensaje(`Brand "${nuevaMarca}" added successfully!`, 'success');
}

// Mostrar foto ampliada
function mostrarFotoAmpliada(src) {
    let modal = document.getElementById('fotoModal');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'fotoModal';
        modal.className = 'foto-modal';
        modal.innerHTML = '<img src="" alt="Enlarged photo">';
        modal.onclick = () => modal.style.display = 'none';
        document.body.appendChild(modal);
    }
    modal.querySelector('img').src = src;
    modal.style.display = 'block';
}

// Mostrar detalles del equipo
function mostrarDetallesEquipo(equipo) {
    if (!equipo) return;
    
    const modal = document.getElementById('modalDetalles');
    const overlay = document.getElementById('modalDetallesOverlay');
    
    if (!modal || !overlay) return;
    
    // Llenar información principal
    document.getElementById('detalleMarca').textContent = equipo.marca || '-';
    document.getElementById('detalleModelo').textContent = equipo.modelo || '-';
    document.getElementById('detalleTipo').textContent = equipo.tipo || '-';
    
    // Fuente de energía con icono
    const fuenteEnergiaElement = document.getElementById('detalleFuenteEnergia');
    const fuenteEnergiaIcon = document.getElementById('detalleFuenteEnergiaIcon');
    if (equipo.fuenteEnergia) {
        const icono = obtenerIconoFuenteEnergia(equipo.fuenteEnergia);
        if (fuenteEnergiaIcon) {
            fuenteEnergiaIcon.textContent = icono;
        }
        fuenteEnergiaElement.textContent = equipo.fuenteEnergia;
    } else {
        if (fuenteEnergiaIcon) {
            fuenteEnergiaIcon.textContent = '⚡';
        }
        fuenteEnergiaElement.textContent = 'Not specified';
    }
    
    // Condición con badge
    const condicionElement = document.getElementById('detalleCondicion');
    const condicion = equipo.condicion || 'Unknown';
    const condicionClass = condicion.toLowerCase().replace(/\s+/g, '-');
    condicionElement.innerHTML = `<span class="badge badge-${condicionClass}">${escapeHtml(condicion)}</span>`;
    
    // Foto
    const fotoImg = document.getElementById('detalleFoto');
    const sinFoto = document.getElementById('detalleSinFoto');
    
    if (equipo.foto) {
        fotoImg.src = equipo.foto;
        fotoImg.style.display = 'block';
        sinFoto.style.display = 'none';
    } else {
        fotoImg.style.display = 'none';
        sinFoto.style.display = 'flex';
    }
    
    // Guardar ID para editar
    if (equipo.id) {
        document.getElementById('btnEditarDesdeDetalles').dataset.equipoId = equipo.id;
    }
    
    // Mostrar modal
    modal.classList.add('show');
    overlay.classList.add('show');
    document.body.style.overflow = 'hidden';
}

// Cerrar modal de detalles
function cerrarModalDetalles() {
    const modal = document.getElementById('modalDetalles');
    const overlay = document.getElementById('modalDetallesOverlay');
    if (modal && overlay) {
        modal.classList.remove('show');
        overlay.classList.remove('show');
        document.body.style.overflow = '';
    }
}

// Editar desde modal de detalles
function editarDesdeDetalles() {
    const btnEditar = document.getElementById('btnEditarDesdeDetalles');
    const equipoId = btnEditar?.dataset.equipoId;
    
    if (equipoId) {
        cerrarModalDetalles();
        editarEquipo(equipoId); // Los IDs ahora son strings, no números
        abrirModal();
    }
}

// Editar equipo
async function editarEquipo(id) {
    try {
        // Asegurar que tenemos los datos más recientes desde IndexedDB
        if (db) {
            allEquipos = await cargarDesdeIndexedDB();
        }
        
        // Buscar el equipo por ID (ahora son strings)
        const equipo = allEquipos.find(e => String(e.id) === String(id));
        
        if (!equipo) {
            console.error('Equipment not found. ID:', id, 'Available IDs:', allEquipos.map(e => e.id));
            Swal.fire({
                icon: 'error',
                title: 'Equipment Not Found',
                text: 'The equipment you are trying to edit was not found.',
                confirmButtonColor: '#2563eb'
            });
            return;
        }

        document.getElementById('marca').value = equipo.marca || '';
        document.getElementById('modelo').value = equipo.modelo || '';
        document.getElementById('tipo').value = equipo.tipo || '';
        document.getElementById('condicion').value = equipo.condicion || 'New';
        
        // Cargar fuente de energía
        const fuenteEnergiaInputs = document.querySelectorAll('input[name="fuenteEnergia"]');
        fuenteEnergiaInputs.forEach(input => {
            input.checked = (input.value === equipo.fuenteEnergia);
        });
        
        // Mostrar preview de foto si existe
        if (equipo.foto) {
            const photoPreview = document.getElementById('photoPreview');
            const photoPreviewImg = document.getElementById('photoPreviewImg');
            const photoUploadContent = document.getElementById('photoUploadArea').querySelector('.photo-upload-content');
            
            if (photoPreview && photoPreviewImg) {
                photoPreviewImg.src = equipo.foto;
                photoPreview.style.display = 'block';
                if (photoUploadContent) {
                    photoUploadContent.style.display = 'none';
                }
            }
        } else {
            removerFoto();
        }
        
        editingId = id;

        // Update UI
        document.getElementById('btnGuardar').textContent = 'Update';
        document.getElementById('btnGuardarYContinuar').style.display = 'none'; // Hide "Save & Continue" when editing
        document.getElementById('btnCancelar').style.display = 'inline-block';
        document.getElementById('modalTitulo').textContent = 'Edit Equipment';
        
        // Open modal
        abrirModal();
    } catch (error) {
        console.error('Error editing equipment:', error);
        Swal.fire({
            icon: 'error',
            title: 'Error Loading Equipment',
            text: error.message,
            confirmButtonColor: '#2563eb'
        });
    }
}

// Eliminar equipo
async function eliminarEquipo(id) {
    const result = await Swal.fire({
        icon: 'warning',
        title: 'Delete Equipment?',
        text: 'Are you sure you want to delete this equipment? This action cannot be undone.',
        showCancelButton: true,
        confirmButtonColor: '#ef4444',
        cancelButtonColor: '#64748b',
        confirmButtonText: 'Yes, delete it!',
        cancelButtonText: 'Cancel'
    });

    if (!result.isConfirmed) {
        return;
    }

    try {
        // Asegurar que tenemos los datos más recientes
        if (db) {
            allEquipos = await cargarDesdeIndexedDB();
        }
        
        // Convertir ID a string para comparación
        const idString = String(id);
        
        // Eliminar de IndexedDB
        await eliminarDeIndexedDB(idString);
        
        // Eliminar del array local
        const index = allEquipos.findIndex(e => String(e.id) === idString);
        if (index !== -1) {
            allEquipos.splice(index, 1);
        }
        
        // Guardar respaldo en JSON
        await guardarAArchivo();
        
        await cargarInventario();
        mostrarMensaje('Equipment deleted successfully', 'success');
    } catch (error) {
        console.error('Error deleting equipment:', error);
        Swal.fire({
            icon: 'error',
            title: 'Error Deleting Equipment',
            text: error.message,
            confirmButtonColor: '#2563eb'
        });
    }
}

// Limpiar formulario
function limpiarFormulario() {
    document.getElementById('marca').value = '';
    document.getElementById('modelo').value = '';
    document.getElementById('tipo').value = '';
    document.getElementById('condicion').value = 'New';
    document.getElementById('foto').value = '';
    
    // Limpiar fuente de energía
    const fuenteEnergiaInputs = document.querySelectorAll('input[name="fuenteEnergia"]');
    fuenteEnergiaInputs.forEach(input => input.checked = false);
    
    // Limpiar preview de foto
    removerFoto();
    
    editingId = null;
    
    document.getElementById('btnGuardar').textContent = 'Save';
    document.getElementById('btnGuardarYContinuar').style.display = 'inline-block'; // Show "Save & Continue" for new entries
    document.getElementById('btnCancelar').style.display = 'inline-block';
    document.getElementById('modalTitulo').textContent = 'Register Equipment';
}

// Inicializar funcionalidad de carga de foto
function inicializarFotoUpload() {
    const fotoInput = document.getElementById('foto');
    const photoUploadArea = document.getElementById('photoUploadArea');
    const photoPreview = document.getElementById('photoPreview');
    const photoPreviewImg = document.getElementById('photoPreviewImg');
    const photoUploadContent = photoUploadArea.querySelector('.photo-upload-content');
    const btnTakePhoto = document.getElementById('btnTakePhoto');
    
    if (!fotoInput || !photoUploadArea) return;
    
    // Detectar si hay cámara disponible (solo en móviles)
    if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
        navigator.mediaDevices.enumerateDevices().then(devices => {
            const hasCamera = devices.some(device => device.kind === 'videoinput');
            if (hasCamera && /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent)) {
                if (btnTakePhoto) {
                    btnTakePhoto.style.display = 'block';
                }
                // Cambiar el input para usar la cámara
                fotoInput.setAttribute('capture', 'environment');
            }
        }).catch(() => {
            // Si falla la detección, no mostrar el botón
        });
    }
    
    // Click en el área de carga
    photoUploadArea.addEventListener('click', (e) => {
        if (e.target !== btnTakePhoto && e.target !== btnTakePhoto?.querySelector('*')) {
            fotoInput.click();
        }
    });
    
    // Botón de tomar foto
    if (btnTakePhoto) {
        btnTakePhoto.addEventListener('click', (e) => {
            e.stopPropagation();
            fotoInput.setAttribute('capture', 'environment');
            fotoInput.click();
        });
    }
    
    // Cambio de archivo
    fotoInput.addEventListener('change', (e) => {
        const file = e.target.files[0];
        if (file) {
            mostrarPreviewFoto(file);
        }
    });
    
    // Drag and Drop
    photoUploadArea.addEventListener('dragover', (e) => {
        e.preventDefault();
        photoUploadArea.classList.add('drag-over');
    });
    
    photoUploadArea.addEventListener('dragleave', () => {
        photoUploadArea.classList.remove('drag-over');
    });
    
    photoUploadArea.addEventListener('drop', (e) => {
        e.preventDefault();
        photoUploadArea.classList.remove('drag-over');
        
        const files = e.dataTransfer.files;
        if (files.length > 0) {
            const file = files[0];
            if (file.type.startsWith('image/')) {
                // Crear un FileList simulado
                const dataTransfer = new DataTransfer();
                dataTransfer.items.add(file);
                fotoInput.files = dataTransfer.files;
                mostrarPreviewFoto(file);
            } else {
                Swal.fire({
                    icon: 'error',
                    title: 'Invalid File',
                    text: 'Please drop an image file.',
                    confirmButtonColor: '#2563eb'
                });
            }
        }
    });
    
    // Función para mostrar preview
    function mostrarPreviewFoto(file) {
        if (file.size > 5 * 1024 * 1024) {
            Swal.fire({
                icon: 'error',
                title: 'File Too Large',
                text: 'Image must be less than 5MB.',
                confirmButtonColor: '#2563eb'
            });
            return;
        }
        
        const reader = new FileReader();
        reader.onload = (e) => {
            photoPreviewImg.src = e.target.result;
            photoPreview.style.display = 'block';
            photoUploadContent.style.display = 'none';
        };
        reader.readAsDataURL(file);
    }
}

// Remover foto
function removerFoto() {
    const fotoInput = document.getElementById('foto');
    const photoPreview = document.getElementById('photoPreview');
    const photoUploadContent = document.getElementById('photoUploadArea').querySelector('.photo-upload-content');
    
    if (fotoInput) fotoInput.value = '';
    if (photoPreview) photoPreview.style.display = 'none';
    if (photoUploadContent) photoUploadContent.style.display = 'flex';
}

// Mostrar mensaje con SweetAlert2
function mostrarMensaje(mensaje, tipo = 'info') {
    const iconMap = {
        'success': 'success',
        'error': 'error',
        'warning': 'warning',
        'info': 'info'
    };
    
    const icon = iconMap[tipo] || 'info';
    
    Swal.fire({
        icon: icon,
        title: tipo === 'success' ? 'Success!' : tipo === 'error' ? 'Error!' : tipo === 'warning' ? 'Warning!' : 'Info',
        text: mensaje,
        toast: true,
        position: 'top-end',
        showConfirmButton: false,
        timer: 3000,
        timerProgressBar: true,
        didOpen: (toast) => {
            toast.addEventListener('mouseenter', Swal.stopTimer);
            toast.addEventListener('mouseleave', Swal.resumeTimer);
        }
    });
}

// Exportar datos a PDF
function exportarDatos() {
    // Verify jsPDF is loaded
    if (typeof window.jspdf === 'undefined') {
        Swal.fire({
            icon: 'error',
            title: 'PDF Library Not Loaded',
            text: 'Please check your internet connection.',
            confirmButtonColor: '#2563eb'
        });
        return;
    }

    try {
        // Obtener equipos desde allEquipos
        const equipos = [...allEquipos];
        
        if (equipos.length === 0) {
            Swal.fire({
                icon: 'info',
                title: 'No Equipment',
                text: 'No equipment to export.',
                confirmButtonColor: '#2563eb'
            });
            return;
        }

        // Sort equipment by ID descending
        equipos.sort((a, b) => (b.id || 0) - (a.id || 0));

        // Create PDF using jsPDF - Letter size (11 x 8.5 inches) in landscape
        const { jsPDF } = window.jspdf;
        const doc = new jsPDF('landscape', 'mm', 'letter'); // Letter size: 279.4mm x 215.9mm (11" x 8.5")
        
        // Export date for header
        const fecha = new Date().toLocaleDateString('en-US', {
            year: 'numeric',
            month: 'long',
            day: 'numeric'
        }) + ' ' + new Date().toLocaleTimeString('en-US', {
            hour: '2-digit',
            minute: '2-digit'
        });

        // Helper function to detect image format from base64
        function getImageFormat(base64String) {
                if (!base64String) return 'JPEG';
                
                if (base64String.startsWith('data:image/')) {
                    // Extraer el formato del prefijo data:
                    const match = base64String.match(/data:image\/([^;]+)/);
                    if (match) {
                        const format = match[1].toUpperCase();
                        if (format === 'JPEG' || format === 'JPG') return 'JPEG';
                        if (format === 'PNG') return 'PNG';
                        if (format === 'GIF') return 'GIF';
                    }
                }
                
                // Si no tiene prefijo, intentar detectar por el contenido base64
                // Los PNG suelen empezar con iVBORw0KGgo
                if (base64String.includes('iVBORw0KGgo') || base64String.startsWith('iVBORw0KGgo')) {
                    return 'PNG';
                }
                
                // Por defecto JPEG
                return 'JPEG';
            }
            
        // Helper function to normalize base64 image data
        function normalizeImageData(base64String) {
                if (!base64String) return null;
                
                // Si ya tiene el prefijo data:, retornar tal cual
                if (base64String.startsWith('data:image/')) {
                    return base64String;
                }
                
                // Si es solo base64 sin prefijo, detectar formato desde el base64 decodificado
                let format = 'jpeg'; // default
                
                try {
                    // Decodificar una pequeña porción del base64 para detectar el formato
                    const base64Only = base64String.includes(',') ? base64String.split(',')[1] : base64String;
                    const binaryString = atob(base64Only.substring(0, 20)); // Primeros 20 caracteres decodificados
                    const bytes = new Uint8Array(binaryString.length);
                    for (let i = 0; i < binaryString.length; i++) {
                        bytes[i] = binaryString.charCodeAt(i);
                    }
                    
                    // Detectar formato por magic numbers
                    // PNG: 89 50 4E 47
                    if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4E && bytes[3] === 0x47) {
                        format = 'png';
                    }
                    // JPEG: FF D8 FF
                    else if (bytes[0] === 0xFF && bytes[1] === 0xD8 && bytes[2] === 0xFF) {
                        format = 'jpeg';
                    }
                    // GIF: 47 49 46 38
                    else if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38) {
                        format = 'gif';
                    }
                } catch (e) {
                    // Si falla la detección, usar JPEG por defecto
                    console.warn('Could not detect image format, using JPEG:', e);
                }
                
                // Remover cualquier prefijo existente que no sea data:
                let cleanBase64 = base64String;
                if (cleanBase64.includes(',')) {
                    cleanBase64 = cleanBase64.split(',')[1];
                }
                
                return `data:image/${format};base64,${cleanBase64}`;
            }

        // Function to draw header on each page
        function drawHeader(pageNumber, totalPages) {
                // Header background
                doc.setFillColor(37, 99, 235);
                doc.rect(0, 0, doc.internal.pageSize.getWidth(), 20, 'F');
                
                // Title
                doc.setTextColor(255, 255, 255);
                doc.setFontSize(16);
                doc.setFont('helvetica', 'bold');
                doc.text('EQUIPMENT INVENTORY', 10, 12);
                
                // Export date
                doc.setFontSize(9);
                doc.setFont('helvetica', 'normal');
                doc.text(`Export date: ${fecha}`, 10, 18);
                
                // Total equipment and page number (right aligned)
                doc.setFontSize(9);
                const pageText = `Page ${pageNumber} of ${totalPages}`;
                const totalText = `Total: ${equipos.length} items`;
                const pageWidth = doc.internal.pageSize.getWidth();
                doc.text(totalText, pageWidth - doc.getTextWidth(totalText) - 10, 12);
                doc.text(pageText, pageWidth - doc.getTextWidth(pageText) - 10, 18);
                
                // Reset text color
                doc.setTextColor(0, 0, 0);
            }

        // Prepare data for table (sin columna #)
        const tableData = equipos.map((equipo) => {
                // Power Source sin emoji (los emojis no se renderizan bien en PDF)
                const fuenteEnergia = equipo.fuenteEnergia || '-';
                return [
                    equipo.marca || '-',
                    equipo.modelo || '-',
                    equipo.tipo || '-',
                    fuenteEnergia,
                    equipo.condicion || '-',
                    equipo.foto ? ' ' : 'No photo' // Placeholder, will be replaced with image
                ];
            });

        // Statistics by condition
        const estadisticas = equipos.reduce((acc, equipo) => {
                const cond = equipo.condicion || 'Not specified';
                acc[cond] = (acc[cond] || 0) + 1;
                return acc;
            }, {});

        // Draw header on first page
        drawHeader(1, 1);

        // Calculate available width for table (Letter landscape: 279.4mm width)
            // Margins: 8mm left + 8mm right = 16mm
            // Available width: 279.4 - 16 = 263.4mm
            // Image size: 75px a 72 DPI = 26.46mm, usaremos 26.5mm
            const pageWidth = 279.4; // Letter landscape width in mm
            const letterHeight = 215.9; // Letter landscape height in mm
            const margins = { left: 8, right: 8, top: 25, bottom: 12 };
            const availableWidth = pageWidth - margins.left - margins.right; // 263.4mm
            const availableHeight = letterHeight - margins.top - margins.bottom; // ~178.9mm
            
            // Tamaño de imagen: 75px = 26.5mm (a 72 DPI)
            const imgSizeMM = 26.5; // 75px equivalente
            const imgColumnWidth = imgSizeMM + 6; // Image width + padding (32.5mm total)
            
            // Calcular altura de fila para que quepan 6-7 filas por página
            // Altura disponible: ~178.9mm, queremos 6-7 filas = ~25-30mm por fila
            // Aumentamos la altura de las filas para que las imágenes se vean mejor
            const targetRowsPerPage = 6.5; // Promedio entre 6 y 7
            const rowHeight = (availableHeight / targetRowsPerPage) + 3; // +3mm adicionales para más espacio (aprox. 8-9px más)
            
            const remainingWidth = availableWidth - imgColumnWidth; // ~231mm for other columns
            
            // Distribute remaining width: Brand (22%), Model (30%), Type (18%), Power Source (15%), Condition (15%)
            const colWidths = {
                brand: Math.floor(remainingWidth * 0.22),
                model: Math.floor(remainingWidth * 0.30),
                type: Math.floor(remainingWidth * 0.18),
                powerSource: Math.floor(remainingWidth * 0.15),
                condition: Math.floor(remainingWidth * 0.15),
                photo: imgColumnWidth
            };
            
            // Adjust for any rounding differences to ensure total equals availableWidth
            const totalCalculated = colWidths.brand + colWidths.model + 
                                   colWidths.type + colWidths.powerSource + colWidths.condition + colWidths.photo;
            const difference = availableWidth - totalCalculated;
            if (difference !== 0) {
                // Add difference to the largest column (model)
                colWidths.model += difference;
            }

        // Create main table with optimized spacing for Letter size
        doc.autoTable({
                startY: 25, // Start after header
                head: [['Brand', 'Model', 'Type', 'Power Source', 'Condition', 'Photo']],
                body: tableData,
                theme: 'striped',
                headStyles: {
                    fillColor: [37, 99, 235], // Blue color
                    textColor: 255,
                    fontStyle: 'bold',
                    fontSize: 10
                },
                bodyStyles: {
                    fontSize: 8.5,
                    textColor: [30, 41, 59],
                    cellPadding: 2
                },
                alternateRowStyles: {
                    fillColor: [248, 250, 252]
                },
                columnStyles: {
                    0: { cellWidth: colWidths.brand, valign: 'middle' }, // Brand
                    1: { cellWidth: colWidths.model, valign: 'middle' }, // Model
                    2: { cellWidth: colWidths.type, valign: 'middle' }, // Type
                    3: { cellWidth: colWidths.powerSource, halign: 'center', valign: 'middle' }, // Power Source
                    4: { cellWidth: colWidths.condition, halign: 'center', valign: 'middle' }, // Condition
                    5: { cellWidth: colWidths.photo, halign: 'center', valign: 'middle' } // Photo - ahora índice 5
                },
                margin: margins,
                styles: {
                    overflow: 'linebreak',
                    cellPadding: 3, // Aumentado de 2 a 3 para más espacio interno
                    lineWidth: 0.2,
                    minCellHeight: rowHeight // Altura calculada para 6-7 filas por página (con altura aumentada)
                },
                didParseCell: function (data) {
                    // Store equipment data for image rendering (only for body rows, not header)
                    // La columna de foto ahora es el índice 5 (eliminamos la columna #)
                    if (data.column.index === 5 && data.row.section === 'body') {
                        const rowIndex = data.row.index;
                        const equipo = equipos[rowIndex];
                        if (equipo && equipo.foto) {
                            // Guardar la imagen en el cell
                            data.cell.equipoFoto = equipo.foto;
                            // Limpiar el texto de la celda para que no interfiera
                            data.cell.text = '';
                            // Debug: verificar que la imagen se guardó
                            console.log(`Image stored for row ${rowIndex}, length: ${equipo.foto.length}, starts with: ${equipo.foto.substring(0, 30)}`);
                        } else {
                            console.log(`No image for row ${rowIndex}`);
                        }
                    }
                },
                didDrawCell: function (data) {
                    // Draw image thumbnail in photo column (only for body rows, not header)
                    // Check that it's the photo column (index 5, ya que eliminamos la columna #), has an image, and is NOT a header row
                    if (data.column.index === 5 && data.row.section === 'body') {
                        // Si no hay imagen, mostrar "No photo"
                        if (!data.cell.equipoFoto || data.cell.equipoFoto.trim() === '') {
                            doc.setFontSize(7);
                            doc.setTextColor(150, 150, 150);
                            doc.text('No photo', data.cell.x + data.cell.width / 2, data.cell.y + data.cell.height / 2, {
                                align: 'center',
                                baseline: 'middle'
                            });
                            doc.setTextColor(0, 0, 0);
                            return;
                        }
                        
                        try {
                            let imageData = data.cell.equipoFoto;
                            let format = 'JPEG'; // default
                            
                            console.log(`Processing image for row ${data.row.index}, original length: ${imageData.length}`);
                            
                            // Detectar y normalizar formato
                            if (imageData.startsWith('data:image/')) {
                                // Extraer formato del prefijo
                                const formatMatch = imageData.match(/data:image\/([^;]+)/);
                                if (formatMatch) {
                                    const imgFormat = formatMatch[1].toUpperCase();
                                    if (imgFormat === 'PNG' || imgFormat === 'png') format = 'PNG';
                                    else if (imgFormat === 'GIF' || imgFormat === 'gif') format = 'GIF';
                                    else format = 'JPEG';
                                }
                                
                                // Extraer solo el base64
                                if (imageData.includes(',')) {
                                    imageData = imageData.split(',')[1];
                                    console.log(`Extracted base64, new length: ${imageData.length}, format: ${format}`);
                                }
                            } else {
                                // Si no tiene prefijo, intentar detectar formato
                                format = getImageFormat(data.cell.equipoFoto);
                                console.log(`No data: prefix, detected format: ${format}`);
                                // Normalizar agregando prefijo si es necesario
                                const normalized = normalizeImageData(data.cell.equipoFoto);
                                if (normalized && normalized.includes(',')) {
                                    imageData = normalized.split(',')[1];
                                } else {
                                    imageData = data.cell.equipoFoto;
                                }
                            }
                            
                            // Verificar que tenemos datos válidos
                            if (!imageData || imageData.length < 100) {
                                throw new Error(`Invalid image data - too short: ${imageData?.length || 0} chars`);
                            }
                            
                            // Tamaño de imagen: 75px = 26.5mm
                            const targetImgSize = imgSizeMM; // 26.5mm (75px equivalente)
                            
                            // Obtener dimensiones de la celda - verificar que existan
                            const cellWidth = data.cell.width || imgColumnWidth;
                            const cellHeight = data.cell.height || rowHeight;
                            
                            console.log(`Cell dimensions: width=${cellWidth}, height=${cellHeight}, rowHeight=${rowHeight}, imgColumnWidth=${imgColumnWidth}`);
                            
                            // Calcular padding disponible (dejar 2mm de margen en cada lado)
                            const cellPadding = 2;
                            const availableWidth = Math.max(cellWidth - (cellPadding * 2), targetImgSize);
                            const availableHeight = Math.max(cellHeight - (cellPadding * 2), targetImgSize);
                            
                            // Usar el tamaño objetivo (26.5mm) como tamaño fijo
                            // Solo reducir si el espacio disponible es menor
                            let finalImgSize = targetImgSize;
                            
                            // Si el espacio disponible es menor que el objetivo, usar el 95% del menor lado
                            if (availableWidth < targetImgSize || availableHeight < targetImgSize) {
                                finalImgSize = Math.min(availableWidth, availableHeight) * 0.95;
                            }
                            
                            // Asegurar un tamaño mínimo razonable (al menos 20mm)
                            const minSize = 20;
                            if (finalImgSize < minSize) {
                                console.warn(`Image size too small (${finalImgSize.toFixed(2)}mm), using minimum ${minSize}mm`);
                                finalImgSize = minSize;
                            }
                            
                            // Center the image in the cell both horizontally and vertically
                            const x = data.cell.x + (cellWidth / 2) - (finalImgSize / 2);
                            const y = data.cell.y + (cellHeight / 2) - (finalImgSize / 2);
                            
                            console.log(`Adding image: format=${format}, targetSize=${targetImgSize}mm, finalSize=${finalImgSize.toFixed(2)}mm`);
                            console.log(`Cell: ${cellWidth.toFixed(2)}x${cellHeight.toFixed(2)}mm, available: ${availableWidth.toFixed(2)}x${availableHeight.toFixed(2)}mm`);
                            console.log(`Position: x=${x.toFixed(2)}, y=${y.toFixed(2)}mm`);
                            
                            // Add image to PDF - jsPDF usa mm por defecto
                            // Asegurar que el tamaño sea correcto (no 1px)
                            if (finalImgSize < 1) {
                                throw new Error(`Invalid image size: ${finalImgSize}mm`);
                            }
                            
                            doc.addImage(
                                imageData,
                                format,
                                x,
                                y,
                                finalImgSize,
                                finalImgSize
                            );
                            
                            console.log(`✓ Image added successfully: ${finalImgSize.toFixed(2)}mm x ${finalImgSize.toFixed(2)}mm`);
                            
                            console.log(`Image added successfully for row ${data.row.index}`);
                            
                        } catch (error) {
                            console.error('Error adding image to PDF:', error);
                            console.error('Row index:', data.row.index);
                            console.error('Image data type:', typeof data.cell.equipoFoto);
                            console.error('Image data length:', data.cell.equipoFoto?.length);
                            console.error('Image data preview:', data.cell.equipoFoto?.substring(0, 100));
                            
                            // Mostrar texto de error
                            doc.setFontSize(7);
                            doc.setTextColor(150, 150, 150);
                            doc.text('No photo', data.cell.x + data.cell.width / 2, data.cell.y + data.cell.height / 2, {
                                align: 'center',
                                baseline: 'middle'
                            });
                            doc.setTextColor(0, 0, 0);
                        }
                    }
                },
                willDrawPage: function (data) {
                    // Draw header before drawing page content
                    if (data.pageNumber > 1) {
                        drawHeader(data.pageNumber, data.pageCount);
                    }
                },
                didDrawPage: function (data) {
                    // Footer line
                    const pageHeight = doc.internal.pageSize.getHeight();
                    doc.setDrawColor(200, 200, 200);
                    doc.setLineWidth(0.5);
                    doc.line(10, pageHeight - 10, doc.internal.pageSize.getWidth() - 10, pageHeight - 10);
                }
            });

        // Add statistics at the end if there's space on last page
        const finalY = doc.lastAutoTable.finalY || 25;
        const pageHeight = doc.internal.pageSize.getHeight();
        if (finalY < pageHeight - 30) {
            doc.setFontSize(11);
            doc.setFont('helvetica', 'bold');
            doc.text('Summary by Condition', 10, finalY + 12);
            
            doc.setFontSize(9);
            doc.setFont('helvetica', 'normal');
            let yPos = finalY + 18;
            Object.entries(estadisticas).forEach(([condicion, cantidad]) => {
                doc.text(`${condicion}: ${cantidad} item(s)`, 15, yPos);
                yPos += 6;
            });
        }

        // Save PDF
        const nombreArchivo = `inventory-${new Date().toISOString().split('T')[0]}.pdf`;
        doc.save(nombreArchivo);
        
        mostrarMensaje('PDF exported successfully', 'success');
    } catch (error) {
        console.error('Error exporting data:', error);
        Swal.fire({
            icon: 'error',
            title: 'Error Exporting Data',
            text: error.message,
            confirmButtonColor: '#2563eb'
        });
    }
}

// Importar datos
function importarDatos(event) {
    const file = event.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (e) => {
        try {
            const datos = JSON.parse(e.target.result);
            
            // Aceptar tanto arrays como objetos con propiedad equipos
            let equiposArray = Array.isArray(datos) ? datos : (datos.equipos || []);
            
            if (!Array.isArray(equiposArray) || equiposArray.length === 0) {
                throw new Error('Invalid file format or empty data');
            }

            let importados = 0;
            let errores = 0;
            let duplicados = 0;

            for (const equipo of equiposArray) {
                try {
                    // Generar ID único si no existe o no es válido
                    let equipoId = equipo.id;
                    if (!equipoId || typeof equipoId !== 'string') {
                        equipoId = generarIdUnico();
                    }
                    
                    // Verificar si ya existe en IndexedDB
                    const existe = await existeEnIndexedDB(equipoId);
                    
                    if (existe) {
                        duplicados++;
                        continue; // Saltar duplicados
                    }
                    
                    const equipoData = {
                        id: equipoId,
                        marca: equipo.marca || '',
                        modelo: equipo.modelo || '',
                        tipo: equipo.tipo || '',
                        condicion: equipo.condicion || 'New',
                        fuenteEnergia: equipo.fuenteEnergia || null,
                        foto: equipo.foto || null,
                        fotoRuta: equipo.fotoRuta || null,
                        fechaCreacion: equipo.fechaCreacion || new Date().toISOString(),
                        fechaActualizacion: new Date().toISOString()
                    };

                    // Guardar en IndexedDB
                    await guardarEnIndexedDB(equipoData);
                    
                    // Agregar al array local
                    allEquipos.push(equipoData);
                    importados++;
                } catch (error) {
                    console.error('Error importing equipment:', error);
                    errores++;
                }
            }

            if (importados > 0) {
                // Guardar respaldo en JSON
                await guardarAArchivo();
                await cargarInventario();
            }

            let mensaje = '';
            if (duplicados > 0) {
                mensaje = `${importados} items imported, ${duplicados} duplicates skipped`;
                if (errores > 0) {
                    mensaje += `, ${errores} errors`;
                }
                mostrarMensaje(mensaje, 'warning');
            } else if (errores > 0) {
                mostrarMensaje(`${importados} items imported, ${errores} errors`, 'warning');
            } else {
                mostrarMensaje(`${importados} items imported successfully`, 'success');
            }
        } catch (error) {
            console.error('Error importing data:', error);
            Swal.fire({
                icon: 'error',
                title: 'Error Importing Data',
                text: error.message,
                confirmButtonColor: '#2563eb'
            });
        }
    };
    reader.readAsText(file);
    event.target.value = ''; // Reset input
}

// Mejorar autocompletado de marca
function inicializarAutocompletadoMarca() {
    const inputMarca = document.getElementById('marca');
    const datalistMarca = document.getElementById('marcas-lista');
    if (!inputMarca || !datalistMarca) return;

    // Lista de marcas populares
    const marcas = [
        'DeWalt', 'Milwaukee', 'Makita', 'Bosch', 'Ryobi', 'Craftsman',
        'Black+Decker', 'Stanley', 'Porter-Cable', 'Ridgid', 'Metabo',
        'Festool', 'Hilti', 'Snap-on', 'Matco', 'Mac Tools', 'Husky',
        'Kobalt', 'Harbor Freight Tools', 'Klein Tools', 'Fluke', 'Flir',
        'Ingersoll Rand', 'AEG', 'Hitachi', 'Metabo HPT', 'Skil', 'Dremel',
        'Worx', 'Greenworks', 'Ego', 'Caterpillar', 'John Deere',
        'Cornwell', 'Gearwrench', 'Tekton', 'Channellock', 'Crescent',
        'Irwin', 'Lenox', 'Diablo', 'Freud', 'Forstner', 'Starrett',
        'Mitutoyo', 'Brown & Sharpe'
    ];

    // Cargar marcas personalizadas desde localStorage
    let marcasPersonalizadas = JSON.parse(localStorage.getItem('marcas_personalizadas') || '[]');
    
    // Agregar marcas personalizadas al datalist si no están ya incluidas
    marcasPersonalizadas.forEach(marca => {
        if (!marcas.includes(marca)) {
            const option = document.createElement('option');
            option.value = marca;
            datalistMarca.appendChild(option);
        }
    });

    // Guardar marcas personalizadas cuando el usuario escribe una nueva
    inputMarca.addEventListener('blur', (e) => {
        const valor = e.target.value.trim();
        if (valor && valor.length > 0 && !marcas.includes(valor)) {
            // Verificar si ya existe en el datalist
            const existe = Array.from(datalistMarca.options).some(opt => opt.value === valor);
            if (!existe) {
                const option = document.createElement('option');
                option.value = valor;
                datalistMarca.appendChild(option);
                
                // Guardar en localStorage
                if (!marcasPersonalizadas.includes(valor)) {
                    marcasPersonalizadas.push(valor);
                    localStorage.setItem('marcas_personalizadas', JSON.stringify(marcasPersonalizadas));
                }
            }
        }
    });
}

// Inicializar cuando el DOM esté listo
document.addEventListener('DOMContentLoaded', async () => {
    try {
        await initJSONDB();
        actualizarEstadoArchivo();
    } catch (error) {
        console.error('Error al inicializar:', error);
        const tbody = document.querySelector('#tabla tbody');
        if (tbody) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="6" style="text-align: center; padding: 20px; color: var(--color-danger);">
                        <strong>Error initializing database</strong><br>
                        <small>${error.message}</small><br><br>
                        <small>Please reload the page</small>
                    </td>
                </tr>
            `;
        }
    }
    
    // Inicializar navegación - mostrar dashboard por defecto
    navegarA('dashboard');
    
    // Event listeners for buttons
    document.getElementById('btnGuardar').addEventListener('click', () => guardarEquipo(false));
    document.getElementById('btnGuardarYContinuar').addEventListener('click', () => guardarEquipo(true));
    
    // Close modal with Escape key
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            const modal = document.getElementById('modalFormulario');
            const modalDetalles = document.getElementById('modalDetalles');
            const modalNuevaMarca = document.getElementById('modalNuevaMarca');
            if (modal && modal.classList.contains('show')) {
                cerrarModal();
            }
            if (modalDetalles && modalDetalles.classList.contains('show')) {
                cerrarModalDetalles();
            }
            if (modalNuevaMarca && modalNuevaMarca.classList.contains('show')) {
                cerrarModalNuevaMarca();
            }
        }
    });
    
    // Inicializar autocompletado de marca
    inicializarAutocompletadoMarca();
    
    // Actualizar estado del directorio de imágenes
    actualizarEstadoDirectorio();
    
    // Event listener para el buscador (solo en página de inventario)
    const buscador = document.getElementById('buscador');
    const btnLimpiarBusqueda = document.getElementById('btnLimpiarBusqueda');
    if (buscador) {
        buscador.addEventListener('input', async (e) => {
            const termino = e.target.value.trim();
            if (termino) {
                if (btnLimpiarBusqueda) btnLimpiarBusqueda.style.display = 'inline-block';
                await cargarInventario(); // Esto aplicará el filtro
            } else {
                if (btnLimpiarBusqueda) btnLimpiarBusqueda.style.display = 'none';
                await cargarInventario();
            }
        });
    }
    
    // Enter en los campos del formulario
    ['marca', 'modelo', 'tipo'].forEach(id => {
        document.getElementById(id).addEventListener('keypress', (e) => {
            if (e.key === 'Enter') {
                guardarEquipo(false);
            }
        });
    });
    
    // Enter en el input de nueva marca
    const nuevaMarcaInput = document.getElementById('nuevaMarcaInput');
    if (nuevaMarcaInput) {
        nuevaMarcaInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') {
                agregarNuevaMarca();
            }
        });
    }
    
    // Inicializar funcionalidad de foto
    inicializarFotoUpload();
});

// Seleccionar directorio de imágenes (función explícita para el botón)
async function seleccionarDirectorioImagenes() {
    if (!('showDirectoryPicker' in window)) {
        Swal.fire({
            icon: 'info',
            title: 'File System Access Not Available',
            text: 'File System Access API is not available in this browser. Images will be stored in the database only.',
            confirmButtonColor: '#2563eb'
        });
        return;
    }

    try {
        const imagesDir = await obtenerDirectorioImagenes(true);
        if (imagesDir) {
            actualizarEstadoDirectorio();
            mostrarMensaje('Images directory selected successfully', 'success');
        }
    } catch (error) {
        if (error.name !== 'AbortError') {
            console.error('Error selecting directory:', error);
            Swal.fire({
                icon: 'error',
                title: 'Error Selecting Directory',
                text: error.message,
                confirmButtonColor: '#2563eb'
            });
        }
    }
}

// Calcular uso de almacenamiento
async function calcularUsoAlmacenamiento() {
    try {
        const equipos = allEquipos;
        let totalSize = 0;
        let totalImages = 0;
        let imagesSize = 0;

        equipos.forEach(equipo => {
            // Calcular tamaño de datos del equipo completo (incluyendo imagen si existe)
            const equipoCompleto = JSON.stringify(equipo);
            const equipoSize = new Blob([equipoCompleto]).size;
            totalSize += equipoSize;

            // Calcular tamaño de imágenes (base64)
            if (equipo.foto) {
                totalImages++;
                // El tamaño del string base64 en bytes (cada carácter = 1 byte en UTF-8)
                const base64Size = new Blob([equipo.foto]).size;
                // Base64 ocupa aproximadamente 33% más que el archivo original
                // Para obtener el tamaño original estimado: base64Size * 0.75
                const estimatedOriginalSize = Math.round(base64Size * 0.75);
                imagesSize += estimatedOriginalSize;
            }
        });

        // Obtener información de quota del navegador
        if ('storage' in navigator && 'estimate' in navigator.storage) {
            try {
                const estimate = await navigator.storage.estimate();
                return {
                    used: totalSize,
                    imagesUsed: imagesSize,
                    totalImages: totalImages,
                    quota: estimate.quota,
                    usage: estimate.usage,
                    available: estimate.quota - estimate.usage
                };
            } catch (error) {
                return {
                    used: totalSize,
                    imagesUsed: imagesSize,
                    totalImages: totalImages,
                    quota: null,
                    usage: null,
                    available: null
                };
            }
        } else {
            return {
                used: totalSize,
                imagesUsed: imagesSize,
                totalImages: totalImages,
                quota: null,
                usage: null,
                available: null
            };
        }
    } catch (error) {
        console.error('Error calculating storage:', error);
        return null;
    }
}

// Formatear bytes a formato legible
function formatearBytes(bytes) {
    if (bytes === 0) return '0 Bytes';
    if (bytes === null || bytes === undefined) return 'Unknown';
    
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return Math.round((bytes / Math.pow(k, i)) * 100) / 100 + ' ' + sizes[i];
}

// Mostrar información de almacenamiento
async function mostrarInfoAlmacenamiento() {
    const info = await calcularUsoAlmacenamiento();
    
    if (!info) {
        Swal.fire({
            icon: 'error',
            title: 'Storage Information Unavailable',
            text: 'Could not calculate storage information.',
            confirmButtonColor: '#2563eb'
        });
        return;
    }

    // Información sobre límites por navegador
    let browserLimits = '';
    const userAgent = navigator.userAgent.toLowerCase();
    if (userAgent.includes('chrome') || userAgent.includes('edge')) {
        browserLimits = 'Chrome/Edge: Up to 60% of available disk space (typically several GB)';
    } else if (userAgent.includes('firefox')) {
        browserLimits = 'Firefox: Up to 50% of available disk space (typically several GB)';
    } else if (userAgent.includes('safari')) {
        browserLimits = 'Safari: Typically 1GB limit';
    } else {
        browserLimits = 'Varies by browser (typically 1-10GB)';
    }

    // Calcular tamaño de imágenes en base64 (33% más grande que el original)
    const imagesInDbSize = Math.round(info.imagesUsed * 1.33);
    const otherDataSize = info.used - imagesInDbSize;
    
    let message = '📊 STORAGE INFORMATION\n\n';
    message += `Database Size: ${formatearBytes(info.used)}\n`;
    message += `  - Equipment Data: ${formatearBytes(otherDataSize)}\n`;
    message += `  - Images: ${info.totalImages} images\n`;
    message += `    • Original size (estimated): ${formatearBytes(info.imagesUsed)}\n`;
    message += `    • Stored as base64: ${formatearBytes(imagesInDbSize)}\n\n`;
    
    if (info.quota) {
        message += `Browser Storage:\n`;
        message += `  - Used: ${formatearBytes(info.usage)}\n`;
        message += `  - Available: ${formatearBytes(info.available)}\n`;
        message += `  - Quota: ${formatearBytes(info.quota)}\n`;
        message += `  - Usage: ${((info.usage / info.quota) * 100).toFixed(2)}%\n\n`;
    }
    
    message += `Browser Limits:\n${browserLimits}\n\n`;
    message += `💡 TIP: Images stored as base64 use ~33% more space.\n`;
    message += `Use "Select Folder" button to save images externally and save space.`;

    // Crear HTML formateado para SweetAlert2
    const htmlMessage = `
        <div style="text-align: left; font-family: monospace; font-size: 0.9rem; line-height: 1.6;">
            <div style="margin-bottom: 15px;">
                <strong>📊 STORAGE INFORMATION</strong>
            </div>
            <div style="margin-bottom: 10px;">
                <strong>Database Size:</strong> ${formatearBytes(info.used)}<br>
                &nbsp;&nbsp;- Equipment Data: ${formatearBytes(otherDataSize)}<br>
                &nbsp;&nbsp;- Images: ${info.totalImages} images<br>
                &nbsp;&nbsp;&nbsp;&nbsp;• Original size (estimated): ${formatearBytes(info.imagesUsed)}<br>
                &nbsp;&nbsp;&nbsp;&nbsp;• Stored as base64: ${formatearBytes(imagesInDbSize)}
            </div>
            ${info.quota ? `
            <div style="margin-bottom: 10px;">
                <strong>Browser Storage:</strong><br>
                &nbsp;&nbsp;- Used: ${formatearBytes(info.usage)}<br>
                &nbsp;&nbsp;- Available: ${formatearBytes(info.available)}<br>
                &nbsp;&nbsp;- Quota: ${formatearBytes(info.quota)}<br>
                &nbsp;&nbsp;- Usage: ${((info.usage / info.quota) * 100).toFixed(2)}%
            </div>
            ` : ''}
            <div style="margin-bottom: 10px;">
                <strong>Browser Limits:</strong><br>
                ${browserLimits}
            </div>
            <div style="margin-top: 15px; padding: 10px; background: #f0f9ff; border-radius: 5px; border-left: 4px solid #2563eb;">
                <strong>💡 TIP:</strong> Images stored as base64 use ~33% more space.<br>
                Use "Select Folder" button to save images externally and save space.
            </div>
        </div>
    `;

    Swal.fire({
        icon: 'info',
        title: 'Storage Information',
        html: htmlMessage,
        width: '600px',
        confirmButtonColor: '#2563eb',
        confirmButtonText: 'Got it!'
    });
}

// Actualizar estado del directorio de imágenes
async function actualizarEstadoDirectorio() {
    const statusElement = document.getElementById('imagesDirStatus');
    const pathElement = document.getElementById('imagesDirPath');
    const btnElement = document.getElementById('btnSeleccionarDirectorio');
    
    if (!statusElement || !pathElement) return;
    
    // Verificar si File System Access API está disponible
    if (!('showDirectoryPicker' in window)) {
        statusElement.innerHTML = '<span style="color: var(--color-warning);">File System Access API not available. Images will be stored in database only.</span>';
        if (btnElement) btnElement.style.display = 'none';
        return;
    }
    
    // Verificar si ya hay un directorio seleccionado
    if (imagesDirectoryHandle) {
        pathElement.textContent = 'equipment_images/ (selected)';
        statusElement.style.color = 'var(--color-success)';
        if (btnElement) btnElement.textContent = 'Change Folder';
    } else {
        pathElement.textContent = 'equipment_images/ (not selected - click button to select)';
        statusElement.style.color = 'var(--color-text-light)';
        if (btnElement) btnElement.textContent = 'Select Folder';
    }
}
