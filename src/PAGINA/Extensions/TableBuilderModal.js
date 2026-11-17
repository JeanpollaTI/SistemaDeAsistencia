import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
    FaTimes,
    FaRocket,
    FaUserGraduate,
    FaUsers,
    FaSearch,
    FaTrashAlt,
    FaCheck,
    FaUserPlus,
    FaSave
} from 'react-icons/fa';

const normalizeText = (str = '') =>
    String(str)
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim();

const formatGroupDisplay = (raw = '') => {
    const clean = String(raw).trim();
    const match = clean.match(/^([1-3])\s*[°º]?\s*([A-Za-z])$/);
    if (match) {
        return `${match[1]}°${match[2].toUpperCase()}`;
    }
    return clean;
};

const cleanAsesorDisplay = (asesor = '') => {
    if (!asesor) return 'Sin asesor registrado';
    return String(asesor)
        .replace(/^[1-3]\s*[°º]?\s*[A-Za-z]\s*\t+\s*/i, '')
        .replace(/\s+/g, ' ')
        .trim() || 'Sin asesor registrado';
};

const formatRoleLabel = (role = '') => {
    const r = String(role || '').toLowerCase();
    if (r === 'admin') return 'Directivo / Admin';
    if (r === 'directivo') return 'Directivo';
    if (r === 'subdireccion' || r === 'subdirector') return 'Subdirección';
    if (r === 'coordinacion' || r === 'coordinador') return 'Coordinación';
    if (r === 'profesor') return 'Docente';
    return role || 'Personal';
};

const extractId = (val) => {
    if (!val) return '';
    if (typeof val === 'object') return String(val._id || val.id || '');
    return String(val);
};

const TableBuilderModal = ({ isOpen, onClose, onSave, initialData, profesores = [], grupos = [] }) => {
    const [title, setTitle] = useState('');
    const [description, setDescription] = useState('');
    const [rowType, setRowType] = useState('STUDENTS');
    const [globalAuthorizedTeachers, setGlobalAuthorizedTeachers] = useState([]);
    // Map structure in state: [{ groupId: string, teacherIds: string[] }]
    const [groupEvaluators, setGroupEvaluators] = useState([]);

    // Searchable multi-select UI state per group
    const [openDropdownGroupId, setOpenDropdownGroupId] = useState(null);
    const [groupSearchTerms, setGroupSearchTerms] = useState({});
    const [isSaving, setIsSaving] = useState(false);

    const dropdownContainerRef = useRef(null);

    const sortedGrupos = useMemo(() => {
        return [...grupos].sort((a, b) =>
            (a.nombre || '').localeCompare(b.nombre || '', undefined, { numeric: true, sensitivity: 'base' })
        );
    }, [grupos]);

    const formatProfesorName = (p) => {
        if (!p) return '';
        if (typeof p === 'string') return p;
        const pat = p.apellidoPaterno ? p.apellidoPaterno.trim() : '';
        const mat = p.apellidoMaterno ? p.apellidoMaterno.trim() : '';
        const nom = p.nombre ? p.nombre.trim() : '';
        if (pat || mat) return `${nom} ${pat} ${mat}`.replace(/\s+/g, ' ').trim();
        return nom || p.email || '';
    };

    const sortedProfesores = useMemo(() => {
        return [...profesores].sort((a, b) =>
            formatProfesorName(a).localeCompare(formatProfesorName(b), 'es', { sensitivity: 'base' })
        );
    }, [profesores]);

    const profesoresById = useMemo(() => {
        const map = new Map();
        profesores.forEach(p => {
            if (p && p._id) map.set(String(p._id), p);
        });
        return map;
    }, [profesores]);

    useEffect(() => {
        if (initialData) {
            setTitle(initialData.title || '');
            setDescription(initialData.description || '');
            setRowType(initialData.rowType || 'STUDENTS');

            const initialGlobalSource =
                Array.isArray(initialData.globalAuthorizedTeachers) && initialData.globalAuthorizedTeachers.length > 0
                    ? initialData.globalAuthorizedTeachers
                    : (initialData.authorizedTeachers || []);
            setGlobalAuthorizedTeachers(
                Array.from(new Set(initialGlobalSource.map(extractId).filter(Boolean)))
            );

            const initialGroupSource =
                Array.isArray(initialData.groupEvaluators) && initialData.groupEvaluators.length > 0
                    ? initialData.groupEvaluators.map(ge => ({
                        groupId: extractId(ge.groupId),
                        teacherIds: Array.from(new Set((ge.teacherIds || []).map(extractId).filter(Boolean)))
                    }))
                    : (initialData.groupAssignments || []).map(ga => ({
                        groupId: extractId(ga.groupId),
                        teacherIds: Array.from(new Set((ga.teachers || []).map(extractId).filter(Boolean)))
                    }));

            setGroupEvaluators(initialGroupSource.filter(item => item.groupId && item.teacherIds.length > 0));
        } else {
            setTitle('');
            setDescription('');
            setRowType('STUDENTS');
            setGlobalAuthorizedTeachers([]);
            setGroupEvaluators([]);
        }
        setOpenDropdownGroupId(null);
        setGroupSearchTerms({});
        setIsSaving(false);
    }, [initialData, isOpen]);

    useEffect(() => {
        const handleClickOutside = (e) => {
            if (dropdownContainerRef.current && !dropdownContainerRef.current.contains(e.target)) {
                setOpenDropdownGroupId(null);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    if (!isOpen) return null;

    const toggleGlobalTeacher = (teacherId) => {
        const idStr = String(teacherId);
        setGlobalAuthorizedTeachers(prev =>
            prev.includes(idStr) ? prev.filter(id => id !== idStr) : [...prev, idStr]
        );
    };

    const getGroupTeacherIds = (groupId) => {
        const gId = String(groupId);
        const found = groupEvaluators.find(ge => String(ge.groupId) === gId);
        return found ? found.teacherIds : [];
    };

    const toggleGroupEvaluator = (groupId, teacherId) => {
        const gId = String(groupId);
        const tId = String(teacherId);

        setGroupEvaluators(prev => {
            const existing = prev.find(ge => String(ge.groupId) === gId);
            if (!existing) {
                return [...prev, { groupId: gId, teacherIds: [tId] }];
            }
            const hasTeacher = existing.teacherIds.includes(tId);
            const nextTeachers = hasTeacher
                ? existing.teacherIds.filter(id => id !== tId)
                : [...existing.teacherIds, tId];

            if (nextTeachers.length === 0) {
                return prev.filter(ge => String(ge.groupId) !== gId);
            }
            return prev.map(ge =>
                String(ge.groupId) === gId ? { ...ge, teacherIds: nextTeachers } : ge
            );
        });
    };

    const removeGroupEvaluator = (groupId, teacherId) => {
        const gId = String(groupId);
        const tId = String(teacherId);
        setGroupEvaluators(prev =>
            prev
                .map(ge =>
                    String(ge.groupId) === gId
                        ? { ...ge, teacherIds: ge.teacherIds.filter(id => id !== tId) }
                        : ge
                )
                .filter(ge => ge.teacherIds.length > 0)
        );
    };

    const selectAllGlobalTeachers = () => {
        setGlobalAuthorizedTeachers(profesores.map(p => String(p._id)));
    };

    const deselectAllGlobalTeachers = () => {
        setGlobalAuthorizedTeachers([]);
    };

    const clearAllGroupEvaluators = () => {
        setGroupEvaluators([]);
        setOpenDropdownGroupId(null);
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (!title.trim() || isSaving) {
            return;
        }

        const initialCols = initialData?.columns || [
            {
                key: 'p1_t1',
                label: '1',
                groupHeader: 'Primer periodo',
                type: 'BOOLEAN_STATUS',
                statusOptions: [
                    { key: 'I', label: 'I', color: '#ef4444' },
                    { key: 'O', label: 'O', color: '#22c55e' },
                    { key: 'S', label: 'S', color: '#f59e0b' }
                ]
            },
            {
                key: 'p1_t2',
                label: '2',
                groupHeader: 'Primer periodo',
                type: 'BOOLEAN_STATUS',
                statusOptions: [
                    { key: 'I', label: 'I', color: '#ef4444' },
                    { key: 'O', label: 'O', color: '#22c55e' },
                    { key: 'S', label: 'S', color: '#f59e0b' }
                ]
            },
            {
                key: 'observaciones',
                label: 'Observaciones',
                groupHeader: 'Notas',
                type: 'TEXT',
                statusOptions: []
            }
        ];

        const cleanGroupEvaluators = groupEvaluators
            .filter(ge => ge.groupId && Array.isArray(ge.teacherIds) && ge.teacherIds.length > 0)
            .map(ge => ({
                groupId: ge.groupId,
                teacherIds: ge.teacherIds
            }));

        const payload = {
            _id: initialData?._id,
            title: title.trim(),
            description: description.trim(),
            rowType,
            globalAuthorizedTeachers,
            authorizedTeachers: globalAuthorizedTeachers,
            groupEvaluators: cleanGroupEvaluators,
            groupAssignments: cleanGroupEvaluators.map(ge => ({
                groupId: ge.groupId,
                teachers: ge.teacherIds
            })),
            columns: initialCols
        };

        try {
            setIsSaving(true);
            await onSave(payload);
        } finally {
            setIsSaving(false);
        }
    };

    const assignedGroupsCount = groupEvaluators.filter(ge => ge.teacherIds.length > 0).length;

    return (
        <div className="ext-modal-overlay" onClick={onClose}>
            <div className="ext-modal-content ext-modal-config-wide" onClick={(e) => e.stopPropagation()}>
                <div className="ext-modal-header">
                    <h2>
                        {initialData ? '⚙️ Configuración de Extensión' : '🚀 Nueva Tabla / Extensión'}
                    </h2>
                    <button type="button" className="ext-modal-close" onClick={onClose} title="Cerrar">
                        <FaTimes />
                    </button>
                </div>

                <form onSubmit={handleSubmit} className="ext-modal-form-wrapper">
                    <div className="ext-modal-body">
                        <div className="ext-form-group">
                            <label>Nombre de la Extensión *</label>
                            <input
                                type="text"
                                value={title}
                                onChange={(e) => setTitle(e.target.value)}
                                placeholder="Ej. Tablas Matemáticas, Caligrafía, Lectura..."
                                autoFocus
                                required
                            />
                        </div>

                        <div className="ext-form-group">
                            <label>Descripción / Instrucciones (Opcional)</label>
                            <textarea
                                rows="2"
                                value={description}
                                onChange={(e) => setDescription(e.target.value)}
                                placeholder="Breve propósito u objetivo de esta actividad..."
                            />
                        </div>

                        <div className="ext-form-group">
                            <label>¿Cómo se evaluará esta tabla?</label>
                            <div className="ext-type-selector-cards">
                                <div
                                    className={`ext-type-card ${rowType === 'STUDENTS' ? 'active' : ''}`}
                                    onClick={() => setRowType('STUDENTS')}
                                >
                                    <FaUserGraduate className="ext-type-icon" />
                                    <div>
                                        <strong>Por Alumnos</strong>
                                        <p>Evaluación individual por alumno en los grupos del plantel.</p>
                                    </div>
                                </div>

                                <div
                                    className={`ext-type-card ${rowType === 'GROUPS' ? 'active' : ''}`}
                                    onClick={() => setRowType('GROUPS')}
                                >
                                    <FaUsers className="ext-type-icon" />
                                    <div>
                                        <strong>Por Grupos</strong>
                                        <p>Evaluación general por cada grupo del plantel.</p>
                                    </div>
                                </div>
                            </div>
                        </div>

                        {/* SECCIÓN SUPERIOR: PROFESORES AUTORIZADOS (PERMISO GLOBAL) */}
                        <div className="ext-form-group">
                            <div className="ext-section-header-flex">
                                <label>Profesores Autorizados (Permiso Global)</label>
                                <div className="ext-quick-select-btns">
                                    <button type="button" className="ext-btn-link-sm" onClick={selectAllGlobalTeachers}>
                                        ✓ Seleccionar Todos
                                    </button>
                                    <button type="button" className="ext-btn-link-sm text-red" onClick={deselectAllGlobalTeachers}>
                                        ✕ Desmarcar Todos
                                    </button>
                                </div>
                            </div>
                            <p className="ext-help-text">
                                Los administradores siempre tienen acceso completo. Quienes estén marcados aquí podrán ver y evaluar <strong>todos los grupos</strong> del plantel:
                            </p>
                            <div className="ext-teachers-grid">
                                {sortedProfesores.map(p => {
                                    const pId = String(p._id);
                                    const isSelected = globalAuthorizedTeachers.includes(pId);
                                    return (
                                        <label key={pId} className={`ext-teacher-chip ${isSelected ? 'selected' : ''}`}>
                                            <input
                                                type="checkbox"
                                                checked={isSelected}
                                                onChange={() => toggleGlobalTeacher(pId)}
                                            />
                                            <span className="ext-teacher-chip-name">{formatProfesorName(p)}</span>
                                        </label>
                                    );
                                })}
                            </div>
                        </div>

                        {/* SECCIÓN INFERIOR: DOCENTES EVALUADORES POR GRUPO (1°A - 3°E) */}
                        {sortedGrupos.length > 0 && (
                            <div className="ext-form-group" ref={dropdownContainerRef}>
                                <div className="ext-section-header-flex" style={{ flexWrap: 'wrap', gap: '8px' }}>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                                        <label style={{ margin: 0 }}>Docentes Evaluadores por Grupo</label>
                                        <span className="ext-eval-count-badge">
                                            {assignedGroupsCount} / {sortedGrupos.length} grupos asignados
                                        </span>
                                    </div>
                                    <div className="ext-quick-select-btns">
                                        <button
                                            type="button"
                                            className="ext-btn-link-sm text-red"
                                            onClick={clearAllGroupEvaluators}
                                            style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}
                                        >
                                            <FaTrashAlt /> Limpiar asignaciones
                                        </button>
                                    </div>
                                </div>
                                <p className="ext-help-text">
                                    Asigna uno o varios docentes, directivos o coordinadores a cada grupo específico. Los usuarios asignados aquí solo verán y evaluarán los grupos correspondientes a su comisión.
                                </p>

                                <div className="ext-group-evaluators-table">
                                    <div className="ext-group-eval-head">
                                        <span>Grupo / Asesor</span>
                                        <span>Evaluadores Asignados (Comisión)</span>
                                    </div>

                                    <div className="ext-group-eval-body">
                                        {sortedGrupos.map(g => {
                                            const gId = String(g._id);
                                            const assignedIds = getGroupTeacherIds(gId);
                                            const isOpenDropdown = openDropdownGroupId === gId;
                                            const searchVal = groupSearchTerms[gId] || '';
                                            const normSearch = normalizeText(searchVal);

                                            const filteredUsers = sortedProfesores.filter(u => {
                                                if (!normSearch) return true;
                                                const fullName = normalizeText(formatProfesorName(u));
                                                const email = normalizeText(u.email || '');
                                                const roleLbl = normalizeText(formatRoleLabel(u.role));
                                                return (
                                                    fullName.includes(normSearch) ||
                                                    email.includes(normSearch) ||
                                                    roleLbl.includes(normSearch)
                                                );
                                            });

                                            return (
                                                <div
                                                    key={gId}
                                                    className={`ext-group-eval-row ${isOpenDropdown ? 'dropdown-open' : ''}`}
                                                >
                                                    {/* Columna 1: Identificador del Grupo y Asesor */}
                                                    <div className="ext-group-eval-info">
                                                        <span className="ext-group-badge-pill">
                                                            {formatGroupDisplay(g.nombre)}
                                                        </span>
                                                        <span
                                                            className="ext-group-asesor-text"
                                                            title={`Asesor actual: ${cleanAsesorDisplay(g.asesor)}`}
                                                        >
                                                            Asesor: {cleanAsesorDisplay(g.asesor)}
                                                        </span>
                                                    </div>

                                                    {/* Columna 2: Chips removibles + Multi-Select buscable */}
                                                    <div className="ext-group-eval-selector-col">
                                                        {assignedIds.length > 0 && (
                                                            <div className="ext-eval-chips-wrap">
                                                                {assignedIds.map(tId => {
                                                                    const userObj = profesoresById.get(String(tId));
                                                                    const displayName = userObj
                                                                        ? formatProfesorName(userObj)
                                                                        : 'Usuario asignado';
                                                                    const isDirectivo = userObj && userObj.role !== 'profesor';

                                                                    return (
                                                                        <span key={tId} className="ext-eval-chip">
                                                                            <span className="ext-eval-chip-label">
                                                                                {displayName}
                                                                                {isDirectivo && (
                                                                                    <em className="ext-eval-role-tag">
                                                                                        ({formatRoleLabel(userObj.role)})
                                                                                    </em>
                                                                                )}
                                                                            </span>
                                                                            <button
                                                                                type="button"
                                                                                className="ext-eval-chip-remove"
                                                                                onClick={() => removeGroupEvaluator(gId, tId)}
                                                                                title={`Quitar a ${displayName} de ${formatGroupDisplay(g.nombre)}`}
                                                                                aria-label={`Quitar a ${displayName}`}
                                                                            >
                                                                                ×
                                                                            </button>
                                                                        </span>
                                                                    );
                                                                })}
                                                            </div>
                                                        )}

                                                        <div className="ext-eval-combobox">
                                                            <div
                                                                className={`ext-eval-search-box ${isOpenDropdown ? 'focused' : ''}`}
                                                                onClick={() => setOpenDropdownGroupId(gId)}
                                                            >
                                                                <FaSearch className="ext-eval-search-icon" />
                                                                <input
                                                                    type="text"
                                                                    value={searchVal}
                                                                    onFocus={() => setOpenDropdownGroupId(gId)}
                                                                    onChange={(e) => {
                                                                        setGroupSearchTerms(prev => ({
                                                                            ...prev,
                                                                            [gId]: e.target.value
                                                                        }));
                                                                        if (!isOpenDropdown) setOpenDropdownGroupId(gId);
                                                                    }}
                                                                    onKeyDown={(e) => {
                                                                        if (e.key === 'Escape') {
                                                                            setOpenDropdownGroupId(null);
                                                                        }
                                                                    }}
                                                                    placeholder={
                                                                        assignedIds.length > 0
                                                                            ? 'Agregar otro docente o directivo...'
                                                                            : 'Buscar docente o directivo para asignar...'
                                                                    }
                                                                />
                                                                {isOpenDropdown && (
                                                                    <button
                                                                        type="button"
                                                                        className="ext-eval-close-dd-btn"
                                                                        onClick={(e) => {
                                                                            e.stopPropagation();
                                                                            setOpenDropdownGroupId(null);
                                                                        }}
                                                                        title="Cerrar lista"
                                                                    >
                                                                        <FaTimes />
                                                                    </button>
                                                                )}
                                                            </div>

                                                            {isOpenDropdown && (
                                                                <div className="ext-eval-dropdown-menu">
                                                                    {filteredUsers.length === 0 ? (
                                                                        <div className="ext-eval-dropdown-empty">
                                                                            No se encontraron docentes o directivos con "{searchVal}"
                                                                        </div>
                                                                    ) : (
                                                                        filteredUsers.map(u => {
                                                                            const uId = String(u._id);
                                                                            const selected = assignedIds.includes(uId);
                                                                            return (
                                                                                <button
                                                                                    key={uId}
                                                                                    type="button"
                                                                                    className={`ext-eval-dropdown-item ${selected ? 'selected' : ''}`}
                                                                                    onClick={() => toggleGroupEvaluator(gId, uId)}
                                                                                >
                                                                                    <div className="ext-eval-dd-user-info">
                                                                                        <span className="ext-eval-dd-name">
                                                                                            {formatProfesorName(u)}
                                                                                        </span>
                                                                                        <span className="ext-eval-dd-meta">
                                                                                            {formatRoleLabel(u.role)}
                                                                                            {u.email ? ` • ${u.email}` : ''}
                                                                                        </span>
                                                                                    </div>
                                                                                    <span className="ext-eval-dd-status">
                                                                                        {selected ? <FaCheck /> : <FaUserPlus />}
                                                                                    </span>
                                                                                </button>
                                                                            );
                                                                        })
                                                                    )}
                                                                </div>
                                                            )}
                                                        </div>
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>

                    <div className="ext-modal-footer">
                        <button type="button" className="ext-btn ext-btn-secondary" onClick={onClose} disabled={isSaving}>
                            Cancelar
                        </button>
                        <button type="submit" className="ext-btn ext-btn-primary" disabled={isSaving}>
                            {initialData ? (
                                <>
                                    <FaSave /> {isSaving ? 'Guardando...' : 'Guardar Configuración'}
                                </>
                            ) : (
                                <>
                                    <FaRocket /> {isSaving ? 'Creando...' : 'Comenzar a Diseñar 🚀'}
                                </>
                            )}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
};

export default TableBuilderModal;
