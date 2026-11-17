import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
    FaArrowLeft, FaSearch, FaLock, FaCheckCircle, FaSpinner, FaUserClock,
    FaUserTimes, FaSync, FaExclamationTriangle, FaInfoCircle, FaThList,
    FaPlus, FaEllipsisV, FaCopy, FaTrash, FaPalette, FaEdit, FaTimes, FaFont, FaHashtag, FaPercent, FaToggleOn,
    FaPaperclip, FaDownload, FaFileUpload, FaFileWord, FaFileExcel, FaFilePdf
} from 'react-icons/fa';
import apiClient from '../../api/apiClient';
import html2canvas from 'html2canvas';
import jsPDF from 'jspdf';
import './Extensions.css';

import ColumnHeaderCell from './ColumnHeaderCell';
import ReflexionSerenaView from './ReflexionSerenaView';

const DynamicSpreadsheetView = ({ user }) => {
    const { id } = useParams();
    const navigate = useNavigate();

    const [template, setTemplate] = useState(null);
    const [rows, setRows] = useState([]);
    const [groups, setGroups] = useState([]);
    const [selectedGroup, setSelectedGroup] = useState(null);
    const [canEdit, setCanEdit] = useState(false);
    const [hasNoAssignedGroups, setHasNoAssignedGroups] = useState(false);
    const [loading, setLoading] = useState(true);
    const [searchTerm, setSearchTerm] = useState('');
    const [savingCellKey, setSavingCellKey] = useState(null);
    const [lastSavedTime, setLastSavedTime] = useState(null);
    const [filterStatus, setFilterStatus] = useState('ALL');

    // UI Interactive States
    const [editingColKey, setEditingColKey] = useState(null);
    const [editingLabelValue, setEditingLabelValue] = useState('');
    const [inAppToast, setInAppToast] = useState(null);
    const [confirmDeleteColKey, setConfirmDeleteColKey] = useState(null);

    const fileInputRef = useRef(null);
    const selectedGroupRef = useRef(selectedGroup);
    selectedGroupRef.current = selectedGroup;

    const [isExporting, setIsExporting] = useState(false);

    const showToast = (message, type = 'success') => {
        setInAppToast({ message, type });
        setTimeout(() => setInAppToast(null), 3000);
    };

    const handleExportPNG = async () => {
        try {
            setIsExporting(true);
            const container = document.querySelector('.ext-table-container');
            if (!container) return;
            const canvas = await html2canvas(container, {
                scale: 2,
                useCORS: true,
                backgroundColor: '#191d28'
            });
            const image = canvas.toDataURL('image/png');
            const link = document.createElement('a');
            const filename = `${template?.title || 'Tabla'}_${selectedGroup?.nombre || 'General'}.png`.replace(/\s+/g, '_');
            link.download = filename;
            link.href = image;
            link.click();
            showToast('Exportado a PNG exitosamente');
        } catch (err) {
            console.error('Error al exportar PNG:', err);
            showToast('Error al exportar a PNG', 'error');
        } finally {
            setIsExporting(false);
        }
    };

    const handleExportPDF = async () => {
        try {
            setIsExporting(true);
            const container = document.querySelector('.ext-table-container');
            if (!container) return;
            const canvas = await html2canvas(container, {
                scale: 2,
                useCORS: true,
                backgroundColor: '#ffffff'
            });
            const imgData = canvas.toDataURL('image/png');
            
            const doc = new jsPDF({
                orientation: 'landscape',
                unit: 'mm',
                format: 'a4'
            });

            const imgWidth = 277;
            const pageHeight = 190;
            const imgHeight = (canvas.height * imgWidth) / canvas.width;

            doc.setFontSize(14);
            doc.text(`${template?.title || 'Tabla de Seguimiento'} - ${selectedGroup?.nombre || ''}`, 10, 10);
            
            doc.addImage(imgData, 'PNG', 10, 15, imgWidth, Math.min(imgHeight, pageHeight));

            const filename = `${template?.title || 'Tabla'}_${selectedGroup?.nombre || 'General'}.pdf`.replace(/\s+/g, '_');
            doc.save(filename);
            showToast('Exportado a PDF exitosamente');
        } catch (err) {
            console.error('Error al exportar PDF:', err);
            showToast('Error al exportar a PDF', 'error');
        } finally {
            setIsExporting(false);
        }
    };

    const handleFileUpload = async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = async (event) => {
            const base64 = event.target.result;
            try {
                const res = await apiClient.post(`/api/extensions/${id}/attach-file`, {
                    name: file.name,
                    base64,
                    fileType: file.name.split('.').pop().toUpperCase()
                });
                setTemplate(prev => ({ ...prev, attachedFiles: res.data.attachedFiles }));
                showToast(`Archivo "${file.name}" adjuntado con éxito`);
            } catch (err) {
                console.error('Error al adjuntar archivo:', err);
                showToast('Error al adjuntar archivo', 'error');
            }
        };
        reader.readAsDataURL(file);
    };

    const handleRemoveAttachment = async (fileIndex) => {
        try {
            const res = await apiClient.delete(`/api/extensions/${id}/attach-file/${fileIndex}`);
            setTemplate(prev => ({ ...prev, attachedFiles: res.data.attachedFiles }));
            showToast('Archivo adjunto eliminado');
        } catch (err) {
            console.error('Error al eliminar archivo adjunto:', err);
            showToast('Error al eliminar archivo adjunto', 'error');
        }
    };

    const fetchExtensionData = useCallback(async (targetGroupId = null, isSilent = false) => {
        try {
            if (!isSilent) setLoading(true);
            const activeGroupId = targetGroupId || (selectedGroupRef.current ? selectedGroupRef.current._id : null);
            const url = activeGroupId ? `/api/extensions/${id}?groupId=${activeGroupId}` : `/api/extensions/${id}`;

            const res = await apiClient.get(url);
            setTemplate(res.data.template);
            setRows(res.data.rows || []);
            setGroups(res.data.groups || []);
            setSelectedGroup(res.data.selectedGroup || null);
            setCanEdit(res.data.canEdit);
            setHasNoAssignedGroups(!!res.data.hasNoAssignedGroups);
        } catch (err) {
            console.error('Error al cargar extensión:', err);
        } finally {
            if (!isSilent) setLoading(false);
        }
    }, [id]);

    useEffect(() => {
        fetchExtensionData();
    }, [fetchExtensionData]);

    // Background auto-sync polling every 12 seconds for multi-user consistency
    useEffect(() => {
        const interval = setInterval(() => {
            if (!savingCellKey) {
                fetchExtensionData(null, true);
            }
        }, 12000);
        return () => clearInterval(interval);
    }, [fetchExtensionData, savingCellKey]);

    const handleSelectGroupTab = (groupId) => {
        if (selectedGroup && selectedGroup._id === groupId) return;
        fetchExtensionData(groupId);
    };

    const handleCellChange = async (rowEntityId, colKey, newValue, rowEntityName) => {
        if (!canEdit) return;

        // Fast optimistic update
        setRows(prevRows => prevRows.map(row => {
            if (row.entityId === rowEntityId) {
                return {
                    ...row,
                    data: {
                        ...row.data,
                        [colKey]: newValue
                    }
                };
            }
            return row;
        }));

        const targetRow = rows.find(r => r.entityId === rowEntityId);
        const resolvedGroupId = targetRow?.groupId || (selectedGroup?._id !== 'ALL' ? selectedGroup?._id : null);

        const cellKey = `${rowEntityId}_${colKey}`;
        setSavingCellKey(cellKey);

        try {
            await apiClient.patch(`/api/extensions/${id}/cell`, {
                rowEntityId,
                groupId: resolvedGroupId,
                colKey,
                value: newValue,
                rowEntityName
            });
            const now = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
            setLastSavedTime(now);
        } catch (err) {
            console.error('Error al guardar celda:', err);
            showToast('Error al guardar celda', 'error');
            fetchExtensionData(selectedGroup?._id, true);
        } finally {
            setSavingCellKey(null);
        }
    };

    const handleCycleStatus = (rowEntityId, column, currentValue, rowEntityName) => {
        if (!canEdit) return;
        const options = column.statusOptions || [];
        if (options.length === 0) return;

        let nextValue = '';
        const currentIdx = options.findIndex(opt => opt.key === currentValue || opt.label === currentValue);

        if (currentIdx === -1) {
            nextValue = options[0].key;
        } else if (currentIdx === options.length - 1) {
            nextValue = ''; // Reset to empty
        } else {
            nextValue = options[currentIdx + 1].key;
        }

        handleCellChange(rowEntityId, column.key, nextValue, rowEntityName);
    };

    const handleRowColorTagChange = async (rowEntityId, colorTag, rowEntityName) => {
        if (!canEdit) return;

        const targetRow = rows.find(r => r.entityId === rowEntityId);
        const resolvedGroupId = targetRow?.groupId || (selectedGroup?._id !== 'ALL' ? selectedGroup?._id : null);

        setRows(prevRows => prevRows.map(row => {
            if (row.entityId === rowEntityId) {
                return { ...row, rowColorTag: colorTag };
            }
            return row;
        }));

        try {
            await apiClient.patch(`/api/extensions/${id}/cell`, {
                rowEntityId,
                groupId: resolvedGroupId,
                rowColorTag: colorTag,
                rowEntityName
            });
            const now = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
            setLastSavedTime(now);
        } catch (err) {
            console.error('Error al actualizar color de fila:', err);
        }
    };

    // --- INLINE COLUMN LABEL RENAMING ---
    const startRenameColumn = (colKey, currentLabel) => {
        if (!canEdit) return;
        setEditingColKey(colKey);
        setEditingLabelValue(currentLabel);
    };

    const saveRenameColumn = async (colKeyParam = null, newLabelParam = null) => {
        const colKey = colKeyParam || editingColKey;
        const newLabel = (newLabelParam || editingLabelValue).trim();

        if (!colKey || !newLabel) {
            setEditingColKey(null);
            return;
        }

        setEditingColKey(null);

        // Optimistic update template columns
        setTemplate(prev => ({
            ...prev,
            columns: prev.columns.map(c => c.key === colKey ? { ...c, label: newLabel } : c)
        }));

        try {
            await apiClient.patch(`/api/extensions/${id}/column-label`, {
                colKey,
                newLabel
            });
            showToast(`Columna renombrada a "${newLabel}"`);
        } catch (err) {
            console.error('Error al renombrar columna:', err);
            showToast('Error al renombrar columna', 'error');
            fetchExtensionData(selectedGroup?._id, true);
        }
    };

    // --- ADD COLUMN ---
    const handleAddNewColumn = async (targetGroupHeader = 'Primer periodo') => {
        if (!canEdit) return;

        const colsInPeriod = template.columns.filter(c => c.groupHeader === targetGroupHeader);
        const newNum = colsInPeriod.length + 1;
        const defaultLabel = `${newNum}`;

        try {
            const res = await apiClient.post(`/api/extensions/${id}/add-column`, {
                label: defaultLabel,
                groupHeader: targetGroupHeader,
                type: 'BOOLEAN_STATUS'
            });
            setTemplate(prev => ({ ...prev, columns: res.data.columns }));
            showToast(`Columna "${defaultLabel}" agregada a ${targetGroupHeader}`);
        } catch (err) {
            console.error('Error al agregar columna:', err);
            showToast('Error al agregar columna', 'error');
        }
    };

    // --- DUPLICATE COLUMN ---
    const handleDuplicateColumn = async (colKey) => {
        if (!canEdit) return;
        const colToDup = template.columns.find(c => c.key === colKey);
        if (!colToDup) return;

        try {
            const res = await apiClient.post(`/api/extensions/${id}/add-column`, {
                label: `${colToDup.label} (Copia)`,
                groupHeader: colToDup.groupHeader || 'Primer periodo',
                type: colToDup.type || 'BOOLEAN_STATUS'
            });
            setTemplate(prev => ({ ...prev, columns: res.data.columns }));
            showToast(`Columna "${colToDup.label}" duplicada`);
        } catch (err) {
            console.error('Error al duplicar columna:', err);
            showToast('Error al duplicar columna', 'error');
        }
    };

    // --- CHANGE COLUMN TYPE ---
    const handleChangeColumnType = async (colKey, newType) => {
        if (!canEdit) return;

        const updatedCols = template.columns.map(c => {
            if (c.key === colKey) {
                return { ...c, type: newType };
            }
            return c;
        });

        setTemplate(prev => ({ ...prev, columns: updatedCols }));

        try {
            await apiClient.put(`/api/extensions/${id}`, {
                ...template,
                columns: updatedCols
            });
            showToast('Tipo de columna actualizado');
        } catch (err) {
            console.error('Error al cambiar tipo de columna:', err);
            showToast('Error al actualizar tipo de columna', 'error');
            fetchExtensionData(selectedGroup?._id, true);
        }
    };

    // --- UPDATE STATUS OPTIONS OF CYCLIC BUTTON ---
    const handleUpdateColumnStatusOptions = async (colKey, newStatusOptions) => {
        if (!canEdit) return;

        const updatedCols = template.columns.map(c => c.key === colKey ? { ...c, statusOptions: newStatusOptions } : c);
        setTemplate(prev => ({ ...prev, columns: updatedCols }));

        try {
            await apiClient.put(`/api/extensions/${id}`, {
                ...template,
                columns: updatedCols
            });
            showToast('Simbología de columna actualizada');
        } catch (err) {
            console.error('Error al actualizar simbología:', err);
            showToast('Error al actualizar simbología', 'error');
            fetchExtensionData(selectedGroup?._id, true);
        }
    };

    // --- DELETE COLUMN ---
    const confirmDeleteColumn = async (colKey) => {
        if (!canEdit) return;
        setConfirmDeleteColKey(null);

        const updatedCols = template.columns.filter(c => c.key !== colKey);
        setTemplate(prev => ({ ...prev, columns: updatedCols }));

        try {
            await apiClient.put(`/api/extensions/${id}`, {
                ...template,
                columns: updatedCols
            });
            showToast('Columna eliminada');
        } catch (err) {
            console.error('Error al eliminar columna:', err);
            showToast('Error al eliminar columna', 'error');
            fetchExtensionData(selectedGroup?._id, true);
        }
    };

    if (loading) {
        return (
            <div className="ext-loading-container">
                <FaSpinner className="ext-spinner" />
                <p>Cargando matriz de datos...</p>
            </div>
        );
    }

    if (!template) {
        return (
            <div className="ext-container">
                <h2>Tabla o Extensión no encontrada</h2>
                <button className="ext-btn ext-btn-primary" onClick={() => navigate('/extensiones')}>
                    Volver a Extensiones
                </button>
            </div>
        );
    }

    // Si la extensión es "Reflexión Serena", renderizar el módulo refactorizado por grupo (15 grupos, 40 semanas, 0-100%)
    if (/reflexi[oó]n\s*serena/i.test(template.title || '')) {
        return <ReflexionSerenaView user={user} embeddedTemplateId={template._id} />;
    }

    // Regla de visibilidad en frontend (respaldo a la validación del backend):
    // 1. Admin o incluido en globalAuthorizedTeachers -> ve todos los grupos.
    // 2. Incluido en groupEvaluators -> ve únicamente los grupos asignados en la comisión.
    // 3. Sin permiso global ni grupos asignados -> muestra aviso claro.
    const currentUserId = String(user?._id || user?.id || '');
    const isUserAdmin = user?.role === 'admin' || user?.role === 'superadmin';
    const globalAuthList = (template.globalAuthorizedTeachers && template.globalAuthorizedTeachers.length > 0)
        ? template.globalAuthorizedTeachers
        : (template.authorizedTeachers || []);
    const isGloballyAuthorized = globalAuthList.some(
        t => String(typeof t === 'object' ? (t?._id || t?.id) : t) === currentUserId
    );
    const groupEvalList = (template.groupEvaluators && template.groupEvaluators.length > 0)
        ? template.groupEvaluators
        : (template.groupAssignments || []).map(ga => ({ groupId: ga.groupId, teacherIds: ga.teachers || [] }));

    const assignedGroupIdsSet = new Set();
    groupEvalList.forEach(ge => {
        const gId = String(typeof ge.groupId === 'object' ? (ge.groupId?._id || ge.groupId?.id) : ge.groupId || '');
        const hasUser = (ge.teacherIds || []).some(
            t => String(typeof t === 'object' ? (t?._id || t?.id) : t) === currentUserId
        );
        if (gId && hasUser) assignedGroupIdsSet.add(gId);
    });

    const visibleGroups = (isUserAdmin || isGloballyAuthorized)
        ? groups
        : groups.filter(g => assignedGroupIdsSet.has(String(g._id)));

    const noGroupsAssignedForUser = hasNoAssignedGroups || (!isUserAdmin && !isGloballyAuthorized && visibleGroups.length === 0);

    // Filter rows based on search & status pill
    const filteredRows = rows.filter(row => {
        const matchesSearch = row.name.toLowerCase().includes(searchTerm.toLowerCase());
        if (filterStatus === 'NUEVO_INGRESO') return matchesSearch && row.esNuevoIngreso;
        if (filterStatus === 'BAJA') return matchesSearch && row.esBaja;
        if (filterStatus === 'REZAGO') return matchesSearch && (row.rowColorTag === '#fca5a5' || row.rowColorTag === '#fef08a');
        return matchesSearch;
    });

    const booleanCols = template.columns.filter(c => c.type === 'BOOLEAN_STATUS');
    const legendOptions = booleanCols.length > 0 ? booleanCols[0].statusOptions || [] : [];

    // Calculate grouped headers for two-tier header row (Periodos)
    const hasGroupHeaders = template.columns.some(c => c.groupHeader && c.groupHeader.trim() !== '');
    const groupedHeaders = [];
    if (hasGroupHeaders) {
        let currentHeader = null;
        let currentSpan = 0;
        template.columns.forEach(col => {
            const gh = col.groupHeader || '';
            if (gh === currentHeader) {
                currentSpan++;
            } else {
                if (currentHeader !== null) {
                    groupedHeaders.push({ title: currentHeader, colSpan: currentSpan });
                }
                currentHeader = gh;
                currentSpan = 1;
            }
        });
        if (currentHeader !== null) {
            groupedHeaders.push({ title: currentHeader, colSpan: currentSpan });
        }
    }

    const getAssignedTeachersList = () => {
        if (!template) return [];
        const teacherNames = new Set();

        const formatName = (t) => {
            if (!t) return null;
            if (typeof t === 'string') return t;
            const full = `${t.nombre || ''} ${t.apellidoPaterno || ''} ${t.apellidoMaterno || ''}`.replace(/\s+/g, ' ').trim();
            return full || t.email || null;
        };

        if (template.rowType === 'STUDENTS' && selectedGroup) {
            const groupEvalSource = (Array.isArray(template.groupEvaluators) && template.groupEvaluators.length > 0)
                ? template.groupEvaluators.map(ge => ({ groupId: ge.groupId, teachers: ge.teacherIds || [] }))
                : (template.groupAssignments || []);

            const groupAssign = groupEvalSource.find(ga => {
                const gId = typeof ga.groupId === 'object' ? (ga.groupId?._id || ga.groupId?.id) : ga.groupId;
                return gId && selectedGroup._id && gId.toString() === selectedGroup._id.toString();
            });
            if (groupAssign && Array.isArray(groupAssign.teachers)) {
                groupAssign.teachers.forEach(t => {
                    const formatted = formatName(t);
                    if (formatted) teacherNames.add(formatted);
                });
            }
        }

        if (teacherNames.size === 0 && Array.isArray(globalAuthList) && globalAuthList.length > 0) {
            globalAuthList.forEach(t => {
                const formatted = formatName(t);
                if (formatted) teacherNames.add(formatted);
            });
        }

        if (teacherNames.size === 0 && selectedGroup && Array.isArray(selectedGroup.profesoresAsignados)) {
            selectedGroup.profesoresAsignados.forEach(pa => {
                const pObj = pa.profesor;
                const formatted = formatName(pObj);
                if (formatted) teacherNames.add(formatted);
            });
        }

        if (teacherNames.size === 0 && selectedGroup?.asesor) {
            teacherNames.add(selectedGroup.asesor);
        }

        return Array.from(teacherNames);
    };

    const assignedTeachersList = getAssignedTeachersList();

    return (
        <div className="ext-spreadsheet-page">
            {/* IN-APP TOAST NOTIFICATION SYSTEM */}
            {inAppToast && (
                <div className={`ext-inapp-toast toast-${inAppToast.type}`}>
                    <FaCheckCircle /> <span>{inAppToast.message}</span>
                </div>
            )}

            {/* IN-APP DELETE CONFIRM MODAL */}
            {confirmDeleteColKey && (
                <div className="ext-modal-overlay">
                    <div className="ext-modal-content ext-modal-compact">
                        <div className="ext-modal-header">
                            <h2>⚠️ Confirmar Eliminación</h2>
                            <button className="ext-modal-close" onClick={() => setConfirmDeleteColKey(null)}><FaTimes /></button>
                        </div>
                        <div className="ext-modal-body text-center">
                            <p>¿Estás seguro de eliminar esta columna y todos sus datos capturados?</p>
                            <div className="ext-modal-footer">
                                <button className="ext-btn ext-btn-secondary" onClick={() => setConfirmDeleteColKey(null)}>Cancelar</button>
                                <button className="ext-btn ext-btn-danger" onClick={() => confirmDeleteColumn(confirmDeleteColKey)}>
                                    <FaTrash /> Eliminar Columna
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* Top Toolbar Header */}
            <div className="ext-sheet-header">
                <div className="ext-sheet-header-left">
                    <button className="ext-btn-back" onClick={() => navigate('/extensiones')}>
                        <FaArrowLeft /> Extensiones
                    </button>
                    <div>
                        <h1 className="ext-sheet-title">{template.title}</h1>
                        <p className="ext-sheet-subtitle">
                            {template.rowType === 'STUDENTS' ? (
                                <span>Grupo Seleccionado: <strong>{selectedGroup ? selectedGroup.nombre : 'General'}</strong></span>
                            ) : (
                                <span>Matriz General por Grupos del Plantel</span>
                            )}
                            {assignedTeachersList.length > 0 && (
                                <span> • Docente(s) Asignado(s): <strong>{assignedTeachersList.join(', ')}</strong></span>
                            )}
                            {selectedGroup?.asesor && !assignedTeachersList.includes(selectedGroup.asesor) && (
                                <span> • Asesor: <strong>{selectedGroup.asesor}</strong></span>
                            )}
                            {template.description && <span> • {template.description}</span>}
                        </p>
                    </div>
                </div>

                <div className="ext-sheet-header-right" style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <button
                        type="button"
                        className="ext-btn ext-btn-sm ext-btn-secondary"
                        onClick={handleExportPNG}
                        disabled={isExporting}
                        title="Exportar como Imagen PNG"
                        style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}
                    >
                        📸 Exportar PNG
                    </button>
                    <button
                        type="button"
                        className="ext-btn ext-btn-sm ext-btn-secondary"
                        onClick={handleExportPDF}
                        disabled={isExporting}
                        title="Exportar como Documento PDF"
                        style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}
                    >
                        <FaFilePdf className="text-red" /> Exportar PDF
                    </button>

                    {canEdit ? (
                        <div className="ext-badge-status status-editable">
                            <FaSync className="ext-pulse-icon" /> Modo Edición
                        </div>
                    ) : (
                        <div className="ext-badge-status status-readonly">
                            <FaLock /> Solo Lectura (Preview)
                        </div>
                    )}

                    {lastSavedTime && (
                        <span className="ext-last-saved">
                            <FaCheckCircle className="text-green" /> Guardado {lastSavedTime}
                        </span>
                    )}
                </div>
            </div>

            {noGroupsAssignedForUser ? (
                <div className="ext-no-assigned-groups-card">
                    <div className="ext-no-assigned-icon">
                        <FaLock />
                    </div>
                    <h3>Sin grupos asignados en esta comisión</h3>
                    <p>
                        Actualmente no tienes permiso global ni grupos asignados para evaluar en la comisión de <strong>{template.title}</strong>.
                        Solicita al administrador o directivo que te asigne tus grupos en la <em>Configuración de Extensión</em>.
                    </p>
                    <button
                        type="button"
                        className="ext-btn ext-btn-primary"
                        onClick={() => navigate('/extensiones')}
                        style={{ marginTop: '8px' }}
                    >
                        <FaArrowLeft /> Volver a Extensiones
                    </button>
                </div>
            ) : (
                <>
            {/* GROUP SELECTION TABS BAR (1A, 1B, 1C... 3E) */}
            {template.rowType === 'STUDENTS' && visibleGroups.length > 0 && (
                <div className="ext-groups-tab-bar">
                    <div className="ext-groups-tab-header">
                        <FaThList /> <span>Seleccionar Grupo:</span>
                    </div>
                    <div className="ext-groups-tabs-scroll">
                        {visibleGroups.map(g => {
                            const isSelected = selectedGroup && selectedGroup._id === g._id;
                            return (
                                <button
                                    key={g._id}
                                    type="button"
                                    className={`ext-group-tab-btn ${isSelected ? 'active' : ''}`}
                                    onClick={() => handleSelectGroupTab(g._id)}
                                >
                                    {g.nombre}
                                </button>
                            );
                        })}
                    </div>
                </div>
            )}

            {/* SYMBOL LEGEND BAR (I: Incompleta, O: En orden, S: Salteadas) */}
            {legendOptions.length > 0 && (
                <div className="ext-legend-bar">
                    <div className="ext-legend-title">
                        <FaInfoCircle /> <span>Simbología de Evaluación:</span>
                    </div>
                    <div className="ext-legend-items">
                        {legendOptions.map(opt => (
                            <div key={opt.key} className="ext-legend-item">
                                <span className="ext-legend-pill" style={{ backgroundColor: opt.color }}>
                                    {opt.label}
                                </span>
                                <span className="ext-legend-desc">
                                    {opt.key === 'I' || opt.label === 'I' ? 'Incompleta 🔴' :
                                     opt.key === 'O' || opt.label === 'O' ? 'En orden 🟢' :
                                     opt.key === 'S' || opt.label === 'S' ? 'Salteadas 🟡' : opt.key}
                                </span>
                            </div>
                        ))}
                    </div>
                </div>
            )}

            {/* ATTACHED REFERENCE FILES BAR (PDF, Word, Excel) */}
            <div className="ext-attachments-bar">
                <div className="ext-attachments-header">
                    <div className="ext-attachments-title">
                        <FaPaperclip /> <span>Formatos y Diseños Adjuntos (PDF, Word, Excel):</span>
                    </div>
                    {canEdit && (
                        <div>
                            <input
                                type="file"
                                ref={fileInputRef}
                                style={{ display: 'none' }}
                                accept=".pdf,.doc,.docx,.xls,.xlsx,.csv,image/*"
                                onChange={handleFileUpload}
                            />
                            <button
                                type="button"
                                className="ext-btn ext-btn-sm ext-btn-secondary"
                                onClick={() => fileInputRef.current && fileInputRef.current.click()}
                            >
                                <FaFileUpload /> + Adjuntar Archivo/Diseño
                            </button>
                        </div>
                    )}
                </div>

                {Array.isArray(template?.attachedFiles) && template.attachedFiles.length > 0 ? (
                    <div className="ext-attachments-list">
                        {template.attachedFiles.map((att, attIdx) => {
                            const ext = (att.fileType || '').toLowerCase();
                            const isExcel = ext.includes('xls') || ext.includes('csv');
                            const isWord = ext.includes('doc');
                            const isPdf = ext.includes('pdf');

                            return (
                                <div key={attIdx} className="ext-attachment-chip">
                                    {isExcel ? <FaFileExcel className="text-green" /> :
                                     isWord ? <FaFileWord className="text-blue" /> :
                                     isPdf ? <FaFilePdf className="text-red" /> : <FaPaperclip />}
                                    <a
                                        href={att.url}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="ext-attachment-name"
                                        download={att.name}
                                    >
                                        {att.name} <FaDownload className="ext-icon-xs" />
                                    </a>
                                    {canEdit && (
                                        <button
                                            type="button"
                                            className="ext-btn-remove-att"
                                            onClick={() => handleRemoveAttachment(attIdx)}
                                            title="Eliminar archivo adjunto"
                                        >
                                            <FaTimes />
                                        </button>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                ) : (
                    <p className="ext-text-muted text-xs margin-top-xs" style={{ margin: '8px 0 0 0', fontSize: '0.82rem', color: '#94a3b8' }}>
                        No hay archivos de diseño o formatos adjuntos. Puedes subir plantillas de Excel, Word o PDF para consulta directa.
                    </p>
                )}
            </div>

            {!canEdit && (
                <div className="ext-notice-banner">
                    <FaLock />
                    <span>
                        <strong>Vista Previa en Solo Lectura:</strong> No estás asignado como profesor evaluador de este grupo ({selectedGroup?.nombre || ''}). Puedes consultar los avances pero no modificar celdas.
                    </span>
                </div>
            )}

            {/* Filter and Search Bar */}
            <div className="ext-controls-bar">
                <div className="ext-search-box">
                    <FaSearch className="ext-search-icon" />
                    <input
                        type="text"
                        placeholder={template.rowType === 'STUDENTS' ? `Buscar en ${selectedGroup?.nombre || 'grupo'}...` : 'Buscar grupo...'}
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                    />
                </div>

                {template.rowType === 'STUDENTS' && (
                    <div className="ext-filter-pills">
                        <button
                            className={`ext-filter-pill ${filterStatus === 'ALL' ? 'active' : ''}`}
                            onClick={() => setFilterStatus('ALL')}
                        >
                            Todos ({rows.length})
                        </button>
                        <button
                            className={`ext-filter-pill yellow ${filterStatus === 'NUEVO_INGRESO' ? 'active' : ''}`}
                            onClick={() => setFilterStatus('NUEVO_INGRESO')}
                        >
                            <FaUserClock /> Nuevos ({rows.filter(r => r.esNuevoIngreso).length})
                        </button>
                        <button
                            className={`ext-filter-pill red ${filterStatus === 'BAJA' ? 'active' : ''}`}
                            onClick={() => setFilterStatus('BAJA')}
                        >
                            <FaUserTimes /> Bajas ({rows.filter(r => r.esBaja).length})
                        </button>
                        <button
                            className={`ext-filter-pill warning ${filterStatus === 'REZAGO' ? 'active' : ''}`}
                            onClick={() => setFilterStatus('REZAGO')}
                        >
                            <FaExclamationTriangle /> Con Rezago ({rows.filter(r => r.rowColorTag === '#fca5a5' || r.rowColorTag === '#fef08a').length})
                        </button>
                    </div>
                )}
            </div>

            {/* Spreadsheet Matrix Table (WYSIWYG Interactive Notion/Excel Style) */}
            <div className="ext-table-container">
                <table className="ext-spreadsheet-table">
                    <thead>
                        {hasGroupHeaders ? (
                            <>
                                <tr>
                                    <th rowSpan={2} style={{ width: '45px' }}>#</th>
                                    <th rowSpan={2} className="ext-sticky-name-header" style={{ minWidth: '240px' }}>
                                        {template.rowType === 'STUDENTS' ? `NOMBRE DEL ALUMNO (${selectedGroup?.nombre || ''})` : 'GRUPO / PLANTEL'}
                                    </th>
                                    {groupedHeaders.map((gh, gIdx) => (
                                        <th key={gIdx} colSpan={gh.colSpan} className="ext-period-header-cell">
                                            <div className="ext-period-header-inner">
                                                <span>{gh.title || 'General'}</span>
                                                {canEdit && (
                                                    <button
                                                        type="button"
                                                        className="ext-btn-add-period-col"
                                                        onClick={() => handleAddNewColumn(gh.title)}
                                                        title={`Agregar nueva columna a ${gh.title}`}
                                                    >
                                                        <FaPlus /> +
                                                    </button>
                                                )}
                                            </div>
                                        </th>
                                    ))}
                                    {canEdit && <th rowSpan={2} style={{ width: '130px' }}>MARCADOR</th>}
                                </tr>
                                <tr>
                                    {template.columns.map((col) => (
                                        <ColumnHeaderCell
                                            key={col.key}
                                            col={col}
                                            canEdit={canEdit}
                                            onRename={(colKey, newLabel) => saveRenameColumn(colKey, newLabel)}
                                            onChangeType={handleChangeColumnType}
                                            onDuplicate={handleDuplicateColumn}
                                            onDelete={(colKey) => setConfirmDeleteColKey(colKey)}
                                            onUpdateStatusOptions={handleUpdateColumnStatusOptions}
                                        />
                                    ))}
                                </tr>
                            </>
                        ) : (
                            <tr>
                                <th style={{ width: '45px' }}>#</th>
                                <th className="ext-sticky-name-header" style={{ minWidth: '240px' }}>
                                    {template.rowType === 'STUDENTS' ? `NOMBRE DEL ALUMNO (${selectedGroup?.nombre || ''})` : 'GRUPO / PLANTEL'}
                                </th>
                                {template.columns.map((col) => (
                                    <ColumnHeaderCell
                                        key={col.key}
                                        col={col}
                                        canEdit={canEdit}
                                        onRename={(colKey, newLabel) => saveRenameColumn(colKey, newLabel)}
                                        onChangeType={handleChangeColumnType}
                                        onDuplicate={handleDuplicateColumn}
                                        onDelete={(colKey) => setConfirmDeleteColKey(colKey)}
                                        onUpdateStatusOptions={handleUpdateColumnStatusOptions}
                                    />
                                ))}
                                {canEdit && (
                                    <th
                                        className="ext-add-col-header-btn"
                                        onClick={() => handleAddNewColumn('General')}
                                        title="Agregar nueva columna"
                                    >
                                        <FaPlus />
                                    </th>
                                )}
                                {canEdit && <th style={{ width: '130px' }}>MARCADOR</th>}
                            </tr>
                        )}
                    </thead>
                    <tbody>
                        {filteredRows.length === 0 ? (
                            <tr>
                                <td colSpan={template.columns.length + (canEdit ? 3 : 2)} className="ext-empty-td">
                                    {template.rowType === 'STUDENTS' 
                                        ? `No hay alumnos en el grupo ${selectedGroup?.nombre || ''} que coincidan con la búsqueda.` 
                                        : 'No hay grupos registrados o asignados que coincidan con la búsqueda.'}
                                </td>
                            </tr>
                        ) : (
                            filteredRows.map((row, idx) => {
                                const rowBg = row.rowColorTag || (row.esBaja ? '#fee2e2' : row.esNuevoIngreso ? '#fef9c3' : 'transparent');
                                return (
                                    <tr
                                        key={row.entityId}
                                        style={{ backgroundColor: rowBg }}
                                        className={`${row.esBaja ? 'row-baja' : ''} ${row.esNuevoIngreso ? 'row-nuevo-ingreso' : ''}`}
                                    >
                                        <td className="ext-cell-idx">{idx + 1}</td>
                                        <td className="ext-cell-name ext-sticky-name-cell">
                                            <div className="ext-student-name-box">
                                                <span className={`ext-name-text ${row.esBaja ? 'line-through' : ''}`}>
                                                    {row.name}
                                                </span>

                                                {row.esNuevoIngreso && (
                                                    <span className="ext-tag tag-yellow" title={row.fechaIngreso ? `Ingresó: ${row.fechaIngreso}` : 'Nuevo Ingreso'}>
                                                        <FaUserClock /> Nuevo {row.fechaIngreso && `(${row.fechaIngreso})`}
                                                    </span>
                                                )}

                                                {row.esBaja && (
                                                    <span className="ext-tag tag-red" title={row.fechaBaja ? `Baja: ${row.fechaBaja}` : 'Dado de baja'}>
                                                        <FaUserTimes /> Baja {row.fechaBaja && `(${row.fechaBaja})`}
                                                    </span>
                                                )}
                                            </div>
                                        </td>

                                        {template.columns.map((col) => {
                                            const cellVal = row.data[col.key] || '';
                                            const isSavingThis = savingCellKey === `${row.entityId}_${col.key}`;

                                            return (
                                                <td key={col.key} className="ext-cell-interactive">
                                                    {col.type === 'BOOLEAN_STATUS' && (
                                                        <button
                                                            type="button"
                                                            disabled={!canEdit}
                                                            className="ext-status-pill-btn active:scale-95 transition-transform duration-100 shadow-sm font-extrabold"
                                                            onClick={() => handleCycleStatus(row.entityId, col, cellVal, row.name)}
                                                            style={getStatusPillStyle(col, cellVal)}
                                                        >
                                                            {isSavingThis ? (
                                                                <FaSpinner className="ext-spinner-sm" />
                                                            ) : (
                                                                getStatusLabel(col, cellVal)
                                                            )}
                                                        </button>
                                                    )}

                                                    {col.type === 'TEXT' && (
                                                        <input
                                                            type="text"
                                                            disabled={!canEdit}
                                                            className="ext-cell-input"
                                                            defaultValue={cellVal}
                                                            placeholder="—"
                                                            onBlur={(e) => {
                                                                if (e.target.value !== cellVal) {
                                                                    handleCellChange(row.entityId, col.key, e.target.value, row.name);
                                                                }
                                                            }}
                                                        />
                                                    )}

                                                    {col.type === 'NUMBER' && (
                                                        <input
                                                            type="number"
                                                            disabled={!canEdit}
                                                            className="ext-cell-input number"
                                                            defaultValue={cellVal}
                                                            placeholder="0"
                                                            onBlur={(e) => {
                                                                if (e.target.value !== cellVal) {
                                                                    handleCellChange(row.entityId, col.key, e.target.value, row.name);
                                                                }
                                                            }}
                                                        />
                                                    )}

                                                    {col.type === 'PERCENTAGE' && (
                                                        <div className="ext-percentage-input-wrap">
                                                            <input
                                                                type="number"
                                                                min="0"
                                                                max="100"
                                                                disabled={!canEdit}
                                                                className="ext-cell-input number"
                                                                defaultValue={cellVal}
                                                                placeholder="0"
                                                                onBlur={(e) => {
                                                                    if (e.target.value !== cellVal) {
                                                                        handleCellChange(row.entityId, col.key, e.target.value, row.name);
                                                                    }
                                                                }}
                                                            />
                                                            <span className="ext-pct-symbol">%</span>
                                                        </div>
                                                    )}
                                                </td>
                                            );
                                        })}

                                        {canEdit && (
                                            <td className="ext-cell-actions">
                                                <div className="ext-color-tag-picker">
                                                    <button
                                                        type="button"
                                                        className={`ext-color-dot ${row.rowColorTag === '' ? 'active' : ''}`}
                                                        style={{ backgroundColor: '#e5e7eb' }}
                                                        title="Sin Resaltar"
                                                        onClick={() => handleRowColorTagChange(row.entityId, '', row.name)}
                                                    />
                                                    <button
                                                        type="button"
                                                        className={`ext-color-dot ${row.rowColorTag === '#fef08a' ? 'active' : ''}`}
                                                        style={{ backgroundColor: '#fef08a' }}
                                                        title="Resaltar Amarillo (Atención)"
                                                        onClick={() => handleRowColorTagChange(row.entityId, '#fef08a', row.name)}
                                                    />
                                                    <button
                                                        type="button"
                                                        className={`ext-color-dot ${row.rowColorTag === '#fca5a5' ? 'active' : ''}`}
                                                        style={{ backgroundColor: '#fca5a5' }}
                                                        title="Resaltar Rojo (Urgente / Rezago)"
                                                        onClick={() => handleRowColorTagChange(row.entityId, '#fca5a5', row.name)}
                                                    />
                                                </div>
                                            </td>
                                        )}
                                    </tr>
                                );
                            })
                        )}
                    </tbody>
                </table>
            </div>
                </>
            )}
        </div>
    );
};

// Helper for status pill style
const getStatusPillStyle = (column, value) => {
    if (!value) return { backgroundColor: 'transparent', color: '#9ca3af', border: '1px dashed #cbd5e1' };
    const options = column.statusOptions || [];
    const opt = options.find(o => o.key === value || o.label === value);
    const color = opt ? opt.color : (value === 'I' ? '#ef4444' : value === 'O' ? '#22c55e' : value === 'S' ? '#f59e0b' : '#3b82f6');
    return {
        backgroundColor: color,
        color: '#ffffff',
        border: `1px solid ${color}`,
        fontWeight: 'bold',
        fontSize: '0.9rem'
    };
};

// Helper for status pill label
const getStatusLabel = (column, value) => {
    if (!value) return '—';
    const options = column.statusOptions || [];
    const opt = options.find(o => o.key === value || o.label === value);
    if (opt) return opt.label;
    if (value === 'En orden') return 'O';
    if (value === 'Incompleta') return 'I';
    if (value === 'Salteadas') return 'S';
    return value;
};

export default DynamicSpreadsheetView;
