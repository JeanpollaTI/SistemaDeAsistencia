import express from 'express';
import mongoose from 'mongoose';
import CustomTableTemplate from '../models/CustomTableTemplate.js';
import CustomTableRowData from '../models/CustomTableRowData.js';
import Grupo from '../models/Grupo.js';
import User from '../models/User.js';
import School from '../models/School.js';
import TablaMatematica from '../models/TablaMatematica.js';
import { authMiddleware, isAdmin } from '../middlewares/authMiddleware.js';

const router = express.Router();

const POPULATE_USER_FIELDS = '_id nombre apellidoPaterno apellidoMaterno email role';

const extractIdStr = (val) => {
    if (!val) return '';
    if (typeof val === 'object') return String(val._id || val.id || '');
    return String(val);
};

const populateTemplateQuery = (query) =>
    query
        .populate('assignedGroupId', 'nombre asesor')
        .populate('authorizedTeachers', POPULATE_USER_FIELDS)
        .populate('globalAuthorizedTeachers', POPULATE_USER_FIELDS)
        .populate('groupAssignments.groupId', 'nombre asesor')
        .populate('groupAssignments.teachers', POPULATE_USER_FIELDS)
        .populate('groupEvaluators.groupId', 'nombre asesor')
        .populate('groupEvaluators.teacherIds', POPULATE_USER_FIELDS);

// Normalize legacy & new permission fields on API responses
const normalizeExtensionPermissions = (ext) => {
    if (!ext) return ext;
    const obj = typeof ext.toObject === 'function' ? ext.toObject() : { ...ext };

    const rawGlobal =
        Array.isArray(obj.globalAuthorizedTeachers) && obj.globalAuthorizedTeachers.length > 0
            ? obj.globalAuthorizedTeachers
            : (Array.isArray(obj.authorizedTeachers) ? obj.authorizedTeachers : []);

    let rawGroupEval = [];
    if (Array.isArray(obj.groupEvaluators) && obj.groupEvaluators.length > 0) {
        rawGroupEval = obj.groupEvaluators
            .filter(ge => ge && ge.groupId)
            .map(ge => ({
                groupId: ge.groupId,
                teacherIds: Array.isArray(ge.teacherIds) ? ge.teacherIds.filter(Boolean) : []
            }))
            .filter(ge => ge.teacherIds.length > 0);
    } else if (Array.isArray(obj.groupAssignments) && obj.groupAssignments.length > 0) {
        rawGroupEval = obj.groupAssignments
            .filter(ga => ga && ga.groupId)
            .map(ga => ({
                groupId: ga.groupId,
                teacherIds: Array.isArray(ga.teachers) ? ga.teachers.filter(Boolean) : []
            }))
            .filter(ga => ga.teacherIds.length > 0);
    }

    obj.globalAuthorizedTeachers = rawGlobal;
    obj.authorizedTeachers = rawGlobal;
    obj.groupEvaluators = rawGroupEval;
    obj.groupAssignments = rawGroupEval.map(ge => ({
        groupId: ge.groupId,
        teachers: ge.teacherIds
    }));

    return obj;
};

// Sanitize incoming permission payloads from POST / PUT
const sanitizePermissionsPayload = ({
    globalAuthorizedTeachers,
    authorizedTeachers,
    groupEvaluators,
    groupAssignments
}) => {
    const rawGlobalSource = Array.isArray(globalAuthorizedTeachers)
        ? globalAuthorizedTeachers
        : (Array.isArray(authorizedTeachers) ? authorizedTeachers : null);

    const cleanGlobal = rawGlobalSource !== null
        ? Array.from(
            new Set(
                rawGlobalSource
                    .map(extractIdStr)
                    .filter(id => id && mongoose.Types.ObjectId.isValid(id))
            )
        )
        : null;

    const rawGroupSource = Array.isArray(groupEvaluators)
        ? groupEvaluators
        : (Array.isArray(groupAssignments) ? groupAssignments : null);

    let cleanGroupEvaluators = null;
    let cleanGroupAssignments = null;

    if (rawGroupSource !== null) {
        const mergedByGroup = new Map();
        rawGroupSource.forEach(entry => {
            if (!entry) return;
            const gId = extractIdStr(entry.groupId);
            if (!gId || !mongoose.Types.ObjectId.isValid(gId)) return;
            const rawTeachers = Array.isArray(entry.teacherIds)
                ? entry.teacherIds
                : (Array.isArray(entry.teachers) ? entry.teachers : []);
            const validTeacherIds = rawTeachers
                .map(extractIdStr)
                .filter(id => id && mongoose.Types.ObjectId.isValid(id));
            if (validTeacherIds.length === 0) return;

            if (!mergedByGroup.has(gId)) {
                mergedByGroup.set(gId, new Set());
            }
            validTeacherIds.forEach(tId => mergedByGroup.get(gId).add(tId));
        });

        cleanGroupEvaluators = [];
        cleanGroupAssignments = [];
        mergedByGroup.forEach((teacherSet, gId) => {
            const teacherIds = Array.from(teacherSet);
            cleanGroupEvaluators.push({ groupId: gId, teacherIds });
            cleanGroupAssignments.push({ groupId: gId, teachers: teacherIds });
        });
    }

    return { cleanGlobal, cleanGroupEvaluators, cleanGroupAssignments };
};

const standardStatusOptions = [
    { key: 'I', label: 'I', color: '#ef4444' }, // I = Incompleta
    { key: 'O', label: 'O', color: '#22c55e' }, // O = En orden
    { key: 'S', label: 'S', color: '#f59e0b' }  // S = Salteadas
];

const buildDefaultTablasMatematicasColumns = () => {
    const cols = [];
    const periodNames = [
        'Primer periodo',
        'Segundo Periodo',
        'Tercer Periodo',
        'Cuarto Periodo',
        'Quinto Periodo',
        'Sexto Periodo',
        'Séptimo Periodo'
    ];

    periodNames.forEach((pName, pIdx) => {
        const periodNum = pIdx + 1;
        for (let i = 1; i <= 5; i++) {
            cols.push({
                key: `p${periodNum}_t${i}`,
                label: `${i}`,
                groupHeader: pName,
                type: 'BOOLEAN_STATUS',
                statusOptions: standardStatusOptions
            });
        }
    });

    // Observaciones
    cols.push({
        key: 'observaciones',
        label: 'Observaciones',
        groupHeader: 'Notas',
        type: 'TEXT',
        statusOptions: []
    });
    return cols;
};

// Helper to seed or upgrade default "Tablas Matemáticas"
const ensureDefaultTemplates = async (schoolId) => {
    try {
        const school = await School.findById(schoolId);
        if (!school) return;

        // Si la escuela ya fue inicializada con plantillas por defecto, no volver a crearlas si fueron eliminadas
        if (school.features && school.features.defaultExtensionsSeeded) {
            return;
        }

        const totalTemplatesCount = await CustomTableTemplate.countDocuments({ school_id: schoolId });
        if (totalTemplatesCount === 0) {
            const defaultCols = buildDefaultTablasMatematicasColumns();
            await CustomTableTemplate.create({
                school_id: schoolId,
                title: 'Tablas Matemáticas',
                description: 'Seguimiento continuo por periodos (1° al 7°) del dominio de tablas de multiplicar.',
                rowType: 'STUDENTS',
                assignedGroupId: null,
                authorizedTeachers: [],
                columns: defaultCols,
                isBuiltIn: true
            });

            const reflexionCols = [];
            const periodos = ['Primer Periodo', 'Segundo Periodo', 'Tercer Periodo'];
            periodos.forEach((pName, idx) => {
                const pNum = idx + 1;
                for (let w = 1; w <= 5; w++) {
                    reflexionCols.push({
                        key: `p${pNum}_s${w}`,
                        label: `Sem. ${w}`,
                        groupHeader: pName,
                        type: 'BOOLEAN_STATUS',
                        statusOptions: standardStatusOptions
                    });
                }
            });
            reflexionCols.push({
                key: 'observaciones',
                label: 'Observaciones',
                groupHeader: 'Notas',
                type: 'TEXT',
                statusOptions: []
            });

            await CustomTableTemplate.create({
                school_id: schoolId,
                title: 'Reflexión Serena',
                description: 'Evaluación general por grupo (a nivel de aula por periodos y semanas).',
                rowType: 'GROUPS',
                assignedGroupId: null,
                authorizedTeachers: [],
                columns: reflexionCols,
                isBuiltIn: true
            });
        }

        // Marcar como inicializado para evitar recreación automática al eliminar
        await School.findByIdAndUpdate(schoolId, { $set: { 'features.defaultExtensionsSeeded': true } });
    } catch (err) {
        console.error('Error en ensureDefaultTemplates:', err);
    }

    // Migrate old TablaMatematica if exists
    try {
        const builtIn = await CustomTableTemplate.findOne({ school_id: schoolId, title: 'Tablas Matemáticas' });
        if (builtIn) {
            const oldRecords = await TablaMatematica.find({ school_id: schoolId });
            for (const oldRec of oldRecords) {
                if (oldRec.evaluaciones && oldRec.evaluaciones.length > 0) {
                    for (const ev of oldRec.evaluaciones) {
                        if (ev.alumno_id && ev.registros) {
                            const dataObj = {};
                            const rawMap = ev.registros instanceof Map ? Object.fromEntries(ev.registros) : ev.registros;
                            for (const [k, val] of Object.entries(rawMap || {})) {
                                let mappedVal = val;
                                if (val === 'En orden') mappedVal = 'O';
                                else if (val === 'Incompleta') mappedVal = 'I';
                                else if (val === 'Salteadas') mappedVal = 'S';

                                // Map legacy p1..p5 to p1_t1..p1_t5, p6..p7 to p2_t1..p2_t2
                                if (k.startsWith('p')) {
                                    const num = parseInt(k.replace('p', ''), 10);
                                    if (!isNaN(num)) {
                                        if (num <= 5) dataObj[`p1_t${num}`] = mappedVal;
                                        else dataObj[`p2_t${num - 5}`] = mappedVal;
                                    } else {
                                        dataObj[k] = mappedVal;
                                    }
                                } else {
                                    dataObj[k] = mappedVal;
                                }
                            }
                            await CustomTableRowData.updateOne(
                                { tableId: builtIn._id, rowEntityId: ev.alumno_id },
                                {
                                    $set: {
                                        tableId: builtIn._id,
                                        school_id: schoolId,
                                        rowEntityId: ev.alumno_id,
                                        rowEntityName: ev.alumnoNombre || '',
                                        data: dataObj
                                    }
                                },
                                { upsert: true }
                            );
                        }
                    }
                }
            }
        }
    } catch (err) {
        console.error('Error migrando TablaMatematica antigua:', err);
    }
};

// GET /api/extensions/active-status - Check if extensions are active for user's school
router.get('/active-status', authMiddleware, async (req, res) => {
    try {
        const schoolId = req.user.school_id;
        if (!schoolId) return res.json({ hasExtensions: false });

        const school = await School.findById(schoolId);
        if (school && school.features && school.features.tablasMatematicas === false) {
            return res.json({ hasExtensions: false, count: 0 });
        }

        const count = await CustomTableTemplate.countDocuments({ school_id: schoolId, isActive: true });
        res.json({ hasExtensions: count > 0, count });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// GET /api/extensions - List all extension templates & metadata
router.get('/', authMiddleware, async (req, res) => {
    try {
        const schoolId = req.user.school_id;
        if (!schoolId) return res.status(400).json({ msg: 'Usuario no tiene escuela asignada' });

        await ensureDefaultTemplates(schoolId);

        // Asegurar que cualquier extensión "Reflexión Serena" sea a nivel de GRUPOS (15 grupos, 40 semanas)
        await CustomTableTemplate.updateMany(
            { school_id: schoolId, title: { $regex: /reflexi[oó]n\s*serena/i }, rowType: { $ne: 'GROUPS' } },
            { $set: { rowType: 'GROUPS' } }
        );

        const rawExtensions = await populateTemplateQuery(
            CustomTableTemplate.find({ school_id: schoolId, isActive: true }).sort({ createdAt: -1 })
        ).lean();

        // Evitar duplicados visuales de "Reflexión Serena" si existieran múltiples plantillas
        let seenReflexion = false;
        const extensions = rawExtensions
            .filter(ext => {
                if (/reflexi[oó]n\s*serena/i.test(ext.title || '')) {
                    if (seenReflexion) return false;
                    seenReflexion = true;
                }
                return true;
            })
            .map(normalizeExtensionPermissions);

        // Incluir docentes, directivos, administradores, subdirección y coordinación (excluyendo padres y superadmin)
        const profesores = await User.find({
            school_id: schoolId,
            role: { $nin: ['padre', 'superadmin'] }
        }).select(POPULATE_USER_FIELDS).sort({ nombre: 1 }).lean();

        const grupos = await Grupo.find({ school_id: schoolId })
            .select('_id nombre asesor')
            .lean();
        grupos.sort((a, b) => (a.nombre || '').localeCompare(b.nombre || '', undefined, { numeric: true, sensitivity: 'base' }));

        res.json({ extensions, profesores, grupos });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// GET /api/extensions/:id - Get detailed view and spreadsheet data (supports ?groupId=...)
router.get('/:id', authMiddleware, async (req, res) => {
    try {
        const schoolId = req.user.school_id;
        const requestedGroupId = req.query.groupId;

        const rawTemplate = await populateTemplateQuery(
            CustomTableTemplate.findOne({ _id: req.params.id, school_id: schoolId })
        ).lean();

        if (!rawTemplate) {
            return res.status(404).json({ msg: 'Tabla o extensión no encontrada' });
        }

        const template = normalizeExtensionPermissions(rawTemplate);

        // Fetch all active groups for school
        const allSchoolGroups = await Grupo.find({ school_id: schoolId })
            .populate({ path: 'profesoresAsignados.profesor', select: POPULATE_USER_FIELDS })
            .lean();
        allSchoolGroups.sort((a, b) => (a.nombre || '').localeCompare(b.nombre || '', undefined, { numeric: true, sensitivity: 'base' }));

        const userIdStr = req.user._id.toString();
        const isUserAdmin = req.user.role === 'admin' || req.user.role === 'superadmin';

        // 1. Verificar permiso global (Administrador o en globalAuthorizedTeachers)
        const isGloballyAuthorized = (template.globalAuthorizedTeachers || []).some(
            t => extractIdStr(t) === userIdStr
        );

        const authorizedGroupIds = new Set();

        if (isUserAdmin || isGloballyAuthorized) {
            allSchoolGroups.forEach(g => authorizedGroupIds.add(g._id.toString()));
        } else {
            // 2. Verificar asignaciones específicas por grupo en groupEvaluators
            if (Array.isArray(template.groupEvaluators)) {
                template.groupEvaluators.forEach(ge => {
                    const gId = extractIdStr(ge.groupId);
                    const teacherIds = ge.teacherIds || [];
                    const isAssigned = teacherIds.some(t => extractIdStr(t) === userIdStr);
                    if (gId && isAssigned) {
                        authorizedGroupIds.add(gId);
                    }
                });
            }

            // 3. Compatibilidad para tablas creadas explícitamente para un único grupo (assignedGroupId)
            if (authorizedGroupIds.size === 0 && template.assignedGroupId) {
                const assignedId = extractIdStr(template.assignedGroupId);
                const groupObj = allSchoolGroups.find(g => g._id.toString() === assignedId);
                if (groupObj && Array.isArray(groupObj.profesoresAsignados)) {
                    const isProf = groupObj.profesoresAsignados.some(pa =>
                        pa.profesor && extractIdStr(pa.profesor) === userIdStr
                    );
                    if (isProf) authorizedGroupIds.add(assignedId);
                }
            }
        }

        // Filter groups strictly according to visibility rule
        const visibleGroups = (isUserAdmin || isGloballyAuthorized)
            ? allSchoolGroups
            : allSchoolGroups.filter(g => authorizedGroupIds.has(g._id.toString()));

        const hasNoAssignedGroups = !isUserAdmin && !isGloballyAuthorized && visibleGroups.length === 0;

        let selectedGroup = null;
        if (template.rowType === 'STUDENTS' && visibleGroups.length > 0) {
            if (requestedGroupId === 'ALL' && (isUserAdmin || isGloballyAuthorized)) {
                selectedGroup = { _id: 'ALL', nombre: 'Todos los Grupos' };
            } else if (requestedGroupId) {
                selectedGroup = visibleGroups.find(g => g._id.toString() === requestedGroupId.toString()) || null;
            }

            if (!selectedGroup && template.assignedGroupId) {
                const assignedId = extractIdStr(template.assignedGroupId);
                selectedGroup = visibleGroups.find(g => g._id.toString() === assignedId) || null;
            }

            if (!selectedGroup) {
                selectedGroup = visibleGroups[0];
            }
        }

        // Fetch row data captured
        const rowDataRecords = await CustomTableRowData.find({
            tableId: template._id,
            school_id: schoolId
        }).lean();

        const dataMap = {};
        const colorMap = {};
        rowDataRecords.forEach(r => {
            const dataObj = {};
            if (r.data instanceof Map) {
                r.data.forEach((val, key) => { dataObj[key] = val; });
            } else if (r.data && typeof r.data === 'object') {
                for (const [k, v] of Object.entries(r.data)) {
                    if (v === 'En orden') dataObj[k] = 'O';
                    else if (v === 'Incompleta') dataObj[k] = 'I';
                    else if (v === 'Salteadas') dataObj[k] = 'S';
                    else dataObj[k] = v;
                }
            }
            dataMap[r.rowEntityId] = dataObj;
            if (r.rowColorTag) colorMap[r.rowEntityId] = r.rowColorTag;
        });

        let rows = [];
        if (template.rowType === 'STUDENTS') {
            if (selectedGroup && selectedGroup._id === 'ALL') {
                visibleGroups.forEach(g => {
                    (g.alumnos || []).forEach(al => {
                        rows.push({
                            entityId: al._id.toString(),
                            name: `${al.apellidoPaterno} ${al.apellidoMaterno || ''} ${al.nombre}`.replace(/\s+/g, ' ').trim() + ` (${g.nombre})`,
                            nombre: al.nombre,
                            apellidoPaterno: al.apellidoPaterno,
                            apellidoMaterno: al.apellidoMaterno || '',
                            groupName: g.nombre,
                            groupId: g._id.toString(),
                            esNuevoIngreso: !!al.esNuevoIngreso,
                            fechaIngreso: al.fechaIngreso || '',
                            esBaja: !!al.esBaja,
                            fechaBaja: al.fechaBaja || '',
                            data: dataMap[al._id.toString()] || {},
                            rowColorTag: colorMap[al._id.toString()] || ''
                        });
                    });
                });
            } else if (selectedGroup && selectedGroup.alumnos) {
                rows = selectedGroup.alumnos.map(al => ({
                    entityId: al._id.toString(),
                    name: `${al.apellidoPaterno} ${al.apellidoMaterno || ''} ${al.nombre}`.replace(/\s+/g, ' ').trim(),
                    nombre: al.nombre,
                    apellidoPaterno: al.apellidoPaterno,
                    apellidoMaterno: al.apellidoMaterno || '',
                    groupName: selectedGroup.nombre,
                    groupId: selectedGroup._id.toString(),
                    esNuevoIngreso: !!al.esNuevoIngreso,
                    fechaIngreso: al.fechaIngreso || '',
                    esBaja: !!al.esBaja,
                    fechaBaja: al.fechaBaja || '',
                    data: dataMap[al._id.toString()] || {},
                    rowColorTag: colorMap[al._id.toString()] || ''
                }));
            }
        } else if (template.rowType === 'GROUPS') {
            rows = visibleGroups.map(g => ({
                entityId: g._id.toString(),
                groupId: g._id.toString(),
                name: g.nombre,
                asesor: g.asesor || '',
                aula: g.aula || '',
                data: dataMap[g._id.toString()] || {},
                rowColorTag: colorMap[g._id.toString()] || ''
            }));
        }

        const canEdit = isUserAdmin || isGloballyAuthorized || (
            template.rowType === 'GROUPS'
                ? visibleGroups.length > 0
                : Boolean(selectedGroup && authorizedGroupIds.has(selectedGroup._id.toString()))
        );

        res.json({
            template,
            rows,
            groups: visibleGroups,
            selectedGroup: selectedGroup ? { _id: selectedGroup._id, nombre: selectedGroup.nombre, asesor: selectedGroup.asesor, profesoresAsignados: selectedGroup.profesoresAsignados || [] } : null,
            canEdit,
            isGloballyAuthorized,
            hasNoAssignedGroups
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// POST /api/extensions - Create new extension template (Admin only)
router.post('/', authMiddleware, isAdmin, async (req, res) => {
    try {
        const schoolId = req.user.school_id;
        const {
            title,
            description,
            rowType,
            assignedGroupId,
            authorizedTeachers,
            globalAuthorizedTeachers,
            groupAssignments,
            groupEvaluators,
            columns
        } = req.body;

        if (!title || !columns || !Array.isArray(columns) || columns.length === 0) {
            return res.status(400).json({ msg: 'El título y al menos una columna son obligatorios' });
        }

        const { cleanGlobal, cleanGroupEvaluators, cleanGroupAssignments } = sanitizePermissionsPayload({
            globalAuthorizedTeachers,
            authorizedTeachers,
            groupEvaluators,
            groupAssignments
        });

        const template = new CustomTableTemplate({
            school_id: schoolId,
            title,
            description: description || '',
            rowType: rowType || 'STUDENTS',
            assignedGroupId: assignedGroupId || null,
            authorizedTeachers: cleanGlobal || [],
            globalAuthorizedTeachers: cleanGlobal || [],
            groupAssignments: cleanGroupAssignments || [],
            groupEvaluators: cleanGroupEvaluators || [],
            columns
        });

        await template.save();

        const populated = await populateTemplateQuery(
            CustomTableTemplate.findById(template._id)
        ).lean();

        res.status(201).json(normalizeExtensionPermissions(populated));
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// PUT /api/extensions/:id - Update extension template (Admin only)
router.put('/:id', authMiddleware, isAdmin, async (req, res) => {
    try {
        const schoolId = req.user.school_id;
        const {
            title,
            description,
            rowType,
            assignedGroupId,
            authorizedTeachers,
            globalAuthorizedTeachers,
            groupAssignments,
            groupEvaluators,
            columns
        } = req.body;

        const template = await CustomTableTemplate.findOne({ _id: req.params.id, school_id: schoolId });
        if (!template) {
            return res.status(404).json({ msg: 'Extensión no encontrada' });
        }

        const { cleanGlobal, cleanGroupEvaluators, cleanGroupAssignments } = sanitizePermissionsPayload({
            globalAuthorizedTeachers,
            authorizedTeachers,
            groupEvaluators,
            groupAssignments
        });

        if (title) template.title = title;
        if (description !== undefined) template.description = description;
        if (rowType) template.rowType = rowType;
        if (assignedGroupId !== undefined) template.assignedGroupId = assignedGroupId || null;
        if (cleanGlobal !== null) {
            template.authorizedTeachers = cleanGlobal;
            template.globalAuthorizedTeachers = cleanGlobal;
        }
        if (cleanGroupEvaluators !== null) {
            template.groupEvaluators = cleanGroupEvaluators;
            template.groupAssignments = cleanGroupAssignments;
        }
        if (Array.isArray(columns)) template.columns = columns;

        await template.save();

        const populated = await populateTemplateQuery(
            CustomTableTemplate.findById(template._id)
        ).lean();

        res.json(normalizeExtensionPermissions(populated));
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// PATCH /api/extensions/:id/column-label - Rename a column label dynamically
router.patch('/:id/column-label', authMiddleware, async (req, res) => {
    try {
        const schoolId = req.user.school_id;
        const { colKey, newLabel } = req.body;

        if (!colKey || !newLabel) {
            return res.status(400).json({ msg: 'Clave y nuevo nombre de columna son obligatorios' });
        }

        const template = await CustomTableTemplate.findOne({ _id: req.params.id, school_id: schoolId });
        if (!template) {
            return res.status(404).json({ msg: 'Tabla no encontrada' });
        }

        const colIndex = template.columns.findIndex(c => c.key === colKey);
        if (colIndex === -1) {
            return res.status(404).json({ msg: 'Columna no encontrada' });
        }

        template.columns[colIndex].label = newLabel.trim();
        await template.save();

        res.json({ msg: 'Nombre de columna actualizado', columns: template.columns });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// POST /api/extensions/:id/add-column - Dynamically add a column to a specific period or end
router.post('/:id/add-column', authMiddleware, async (req, res) => {
    try {
        const schoolId = req.user.school_id;
        const { label, groupHeader, type } = req.body;

        const template = await CustomTableTemplate.findOne({ _id: req.params.id, school_id: schoolId });
        if (!template) {
            return res.status(404).json({ msg: 'Tabla no encontrada' });
        }

        const targetGroupHeader = groupHeader ? groupHeader.trim() : 'Primer periodo';

        // Count existing columns in this groupHeader
        const colsInPeriod = template.columns.filter(c => c.groupHeader === targetGroupHeader);
        const defaultNum = colsInPeriod.length + 1;
        const colLabel = label && label.trim() !== '' ? label.trim() : `${defaultNum}`;

        const newKey = `col_${Date.now()}`;
        const newCol = {
            key: newKey,
            label: colLabel,
            groupHeader: targetGroupHeader,
            type: type || 'BOOLEAN_STATUS',
            statusOptions: standardStatusOptions
        };

        // Find last index of this groupHeader in template.columns
        let lastIdx = -1;
        for (let i = template.columns.length - 1; i >= 0; i--) {
            if (template.columns[i].groupHeader === targetGroupHeader) {
                lastIdx = i;
                break;
            }
        }

        if (lastIdx !== -1) {
            template.columns.splice(lastIdx + 1, 0, newCol);
        } else {
            template.columns.push(newCol);
        }

        await template.save();

        res.status(201).json({ msg: 'Columna agregada', columns: template.columns });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// DELETE /api/extensions/:id - Delete extension template and cell data (Admin only)
router.delete('/:id', authMiddleware, isAdmin, async (req, res) => {
    try {
        const schoolId = req.user.school_id;
        const template = await CustomTableTemplate.findOneAndDelete({ _id: req.params.id, school_id: schoolId });

        if (!template) {
            return res.status(404).json({ msg: 'Extensión no encontrada' });
        }

        await CustomTableRowData.deleteMany({ tableId: req.params.id, school_id: schoolId });

        res.json({ msg: 'Extensión eliminada exitosamente' });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// PATCH /api/extensions/:id/cell - Update cell or row color tag
router.patch('/:id/cell', authMiddleware, async (req, res) => {
    try {
        const schoolId = req.user.school_id;
        const { rowEntityId, groupId, colKey, value, rowColorTag, rowEntityName } = req.body;

        if (!rowEntityId) {
            return res.status(400).json({ msg: 'Identificador de fila obligatorio' });
        }

        const template = await CustomTableTemplate.findOne({ _id: req.params.id, school_id: schoolId });
        if (!template) {
            return res.status(404).json({ msg: 'Tabla o extensión no encontrada' });
        }

        // Authorization check (strictly aligned with globalAuthorizedTeachers + groupEvaluators)
        const normalizedTpl = normalizeExtensionPermissions(template);
        const userIdStr = req.user._id.toString();
        const isUserAdmin = req.user.role === 'admin' || req.user.role === 'superadmin';
        let isAuthorizedTeacher = (normalizedTpl.globalAuthorizedTeachers || []).some(
            t => extractIdStr(t) === userIdStr
        );

        let targetGroupIdStr = groupId && groupId !== 'ALL' ? String(groupId) : '';
        if (!targetGroupIdStr && template.rowType === 'GROUPS' && rowEntityId) {
            targetGroupIdStr = String(rowEntityId);
        }
        if (!targetGroupIdStr && rowEntityId && rowEntityId !== 'ALL') {
            const ownerGroup = await Grupo.findOne({ school_id: schoolId, 'alumnos._id': rowEntityId }).select('_id').lean();
            if (ownerGroup) targetGroupIdStr = ownerGroup._id.toString();
        }

        if (!isAuthorizedTeacher && targetGroupIdStr && Array.isArray(normalizedTpl.groupEvaluators)) {
            const groupAssign = normalizedTpl.groupEvaluators.find(
                ge => extractIdStr(ge.groupId) === targetGroupIdStr
            );
            if (groupAssign && Array.isArray(groupAssign.teacherIds)) {
                isAuthorizedTeacher = groupAssign.teacherIds.some(
                    t => extractIdStr(t) === userIdStr
                );
            }
        }

        // Check assignedGroupId if explicitly set on template
        if (!isAuthorizedTeacher && template.assignedGroupId) {
            const assignedId = extractIdStr(template.assignedGroupId);
            const groupObj = await Grupo.findOne({ _id: assignedId, school_id: schoolId }).select('profesoresAsignados').lean();
            if (groupObj && Array.isArray(groupObj.profesoresAsignados)) {
                isAuthorizedTeacher = groupObj.profesoresAsignados.some(
                    pa => pa.profesor && extractIdStr(pa.profesor) === userIdStr
                );
            }
        }

        if (!isUserAdmin && !isAuthorizedTeacher) {
            return res.status(403).json({ msg: 'No tienes permiso para modificar esta tabla o grupo' });
        }

        let record = await CustomTableRowData.findOne({
            tableId: template._id,
            rowEntityId
        });

        if (!record) {
            record = new CustomTableRowData({
                tableId: template._id,
                school_id: schoolId,
                groupId: groupId || null,
                rowEntityId,
                rowEntityName: rowEntityName || '',
                data: new Map(),
                rowColorTag: rowColorTag || ''
            });
        }

        if (colKey !== undefined) {
            if (!(record.data instanceof Map)) {
                record.data = new Map(Object.entries(record.data || {}));
            }
            if (value === null || value === undefined || value === '') {
                record.data.delete(colKey);
            } else {
                record.data.set(colKey, value);
            }
        }

        if (rowColorTag !== undefined) {
            record.rowColorTag = rowColorTag;
        }

        record.updatedBy = req.user._id;
        await record.save();

        res.json({ msg: 'Celda actualizada', record });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// POST /api/extensions/:id/batch-cells - Bulk import cell data from Excel
router.post('/:id/batch-cells', authMiddleware, isAdmin, async (req, res) => {
    try {
        const schoolId = req.user.school_id;
        const { rows } = req.body;

        if (!Array.isArray(rows) || rows.length === 0) {
            return res.json({ msg: 'No se enviaron datos para guardar', count: 0 });
        }

        const template = await CustomTableTemplate.findOne({ _id: req.params.id, school_id: schoolId });
        if (!template) {
            return res.status(404).json({ msg: 'Tabla no encontrada' });
        }

        let savedCount = 0;
        for (const r of rows) {
            if (!r.rowEntityId) continue;
            await CustomTableRowData.updateOne(
                { tableId: template._id, school_id: schoolId, rowEntityId: r.rowEntityId },
                {
                    $set: {
                        tableId: template._id,
                        school_id: schoolId,
                        rowEntityId: r.rowEntityId,
                        rowEntityName: r.rowEntityName || '',
                        data: r.data || {},
                        updatedBy: req.user._id
                    }
                },
                { upsert: true }
            );
            savedCount++;
        }

        res.json({ msg: 'Datos de celdas importados exitosamente', count: savedCount });
    } catch (err) {
        console.error('Error en batch-cells:', err);
        res.status(500).json({ error: err.message });
    }
});

// POST /api/extensions/:id/attach-file - Attach a reference file (Excel, Word, PDF)
router.post('/:id/attach-file', authMiddleware, async (req, res) => {
    try {
        const schoolId = req.user.school_id;
        const { name, url, fileType, base64 } = req.body;

        const template = await CustomTableTemplate.findOne({ _id: req.params.id, school_id: schoolId });
        if (!template) {
            return res.status(404).json({ msg: 'Tabla no encontrada' });
        }

        let finalUrl = url;

        if (base64) {
            try {
                const cloudinaryModule = await import('../config/cloudinary.js');
                const cloudinary = cloudinaryModule.default;
                const uploadRes = await cloudinary.uploader.upload(base64, {
                    folder: 'secn9/extensions_attachments',
                    resource_type: 'auto'
                });
                finalUrl = uploadRes.secure_url;
            } catch (cErr) {
                console.warn('Cloudinary upload failed, falling back to base64 Data URI:', cErr.message);
                finalUrl = base64;
            }
        }

        if (!finalUrl) {
            return res.status(400).json({ msg: 'URL o contenido de archivo es requerido' });
        }

        if (!template.attachedFiles) template.attachedFiles = [];
        template.attachedFiles.push({
            name: name || 'Archivo_Adjunto',
            url: finalUrl,
            fileType: fileType || 'FILE',
            uploadedAt: new Date()
        });

        await template.save();
        res.json({ msg: 'Archivo adjuntado con éxito', attachedFiles: template.attachedFiles });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// DELETE /api/extensions/:id/attach-file/:fileIndex - Delete an attached reference file
router.delete('/:id/attach-file/:fileIndex', authMiddleware, async (req, res) => {
    try {
        const schoolId = req.user.school_id;
        const fileIndex = parseInt(req.params.fileIndex, 10);

        const template = await CustomTableTemplate.findOne({ _id: req.params.id, school_id: schoolId });
        if (!template) {
            return res.status(404).json({ msg: 'Tabla no encontrada' });
        }

        if (Array.isArray(template.attachedFiles) && fileIndex >= 0 && fileIndex < template.attachedFiles.length) {
            template.attachedFiles.splice(fileIndex, 1);
            await template.save();
        }

        res.json({ msg: 'Archivo eliminado', attachedFiles: template.attachedFiles });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

export default router;
