import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { FaPlus, FaTable, FaUsers, FaUserGraduate, FaEdit, FaTrash, FaSpinner, FaEye, FaLock, FaCheck, FaFileExcel } from 'react-icons/fa';
import apiClient from '../../api/apiClient';
import TableBuilderModal from './TableBuilderModal';
import ExcelImportModal from './ExcelImportModal';
import ConfirmacionModal from '../ConfirmacionModal';
import Notificacion from '../Notificacion';
import './Extensions.css';

const ExtensionsDashboard = ({ user }) => {
    const navigate = useNavigate();

    const [extensions, setExtensions] = useState([]);
    const [profesores, setProfesores] = useState([]);
    const [grupos, setGrupos] = useState([]);
    const [loading, setLoading] = useState(true);

    const [isModalOpen, setIsModalOpen] = useState(false);
    const [isImportModalOpen, setIsImportModalOpen] = useState(false);
    const [editingTemplate, setEditingTemplate] = useState(null);

    // Modal & Toast States
    const [deleteConfirm, setDeleteConfirm] = useState({ isOpen: false, extId: null, extTitle: '' });
    const [notificacion, setNotificacion] = useState({ mensaje: '', tipo: '' });

    const mostrarNotificacion = (mensaje, tipo = 'success') => {
        setNotificacion({ mensaje, tipo });
    };

    const isAdmin = user?.role === 'admin' || user?.role === 'superadmin';

    const fetchExtensions = useCallback(async () => {
        try {
            setLoading(true);
            const res = await apiClient.get('/api/extensions');
            setExtensions(res.data.extensions || []);
            setProfesores(res.data.profesores || []);
            setGrupos(res.data.grupos || []);
        } catch (err) {
            console.error('Error al cargar extensiones:', err);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        fetchExtensions();
    }, [fetchExtensions]);

    const handleCreateNew = () => {
        setEditingTemplate(null);
        setIsModalOpen(true);
    };

    const handleEdit = (ext) => {
        setEditingTemplate(ext);
        setIsModalOpen(true);
    };

    const handleDeleteClick = (extId, extTitle) => {
        setDeleteConfirm({ isOpen: true, extId, extTitle });
    };

    const confirmarEliminacion = async () => {
        const { extId, extTitle } = deleteConfirm;
        setDeleteConfirm({ isOpen: false, extId: null, extTitle: '' });
        if (!extId) return;

        try {
            setExtensions(prev => prev.filter(e => e._id !== extId));
            await apiClient.delete(`/api/extensions/${extId}`);
            mostrarNotificacion(`La extensión "${extTitle}" ha sido eliminada exitosamente.`, 'success');
            fetchExtensions();
        } catch (err) {
            console.error('Error al eliminar extensión:', err);
            mostrarNotificacion('Error al eliminar la extensión: ' + (err.response?.data?.msg || err.message), 'error');
            fetchExtensions();
        }
    };

    const handleSaveTemplate = async (templateData) => {
        try {
            let res;
            if (templateData._id) {
                res = await apiClient.put(`/api/extensions/${templateData._id}`, templateData);
                setExtensions(prev => prev.map(item => item._id === templateData._id ? res.data : item));
                mostrarNotificacion(`Extensión "${templateData.title}" actualizada correctamente.`, 'success');
            } else {
                res = await apiClient.post('/api/extensions', templateData);
                setExtensions(prev => [res.data, ...prev]);
                mostrarNotificacion(`Extensión "${templateData.title}" creada exitosamente.`, 'success');
            }
            setIsModalOpen(false);
            fetchExtensions();
        } catch (err) {
            console.error('Error al guardar plantilla:', err);
            mostrarNotificacion('Error al guardar la extensión: ' + (err.response?.data?.msg || err.message), 'error');
            fetchExtensions();
        }
    };

    return (
        <div className="ext-dashboard-container">
            {/* Top Hero Banner */}
            <div className="ext-hero-banner">
                <div className="ext-hero-content">
                    <h1>🧩 Extensiones y Tablas de Seguimiento</h1>
                    <p>
                        Módulos y actividades de seguimiento del plantel.
                    </p>
                </div>
                {isAdmin && (
                    <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                        <button className="ext-btn ext-btn-secondary ext-btn-lg" onClick={() => setIsImportModalOpen(true)} style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                            <FaFileExcel style={{ color: '#22c55e' }} /> Importar Excel / Nueva Tabla
                        </button>
                        <button className="ext-btn ext-btn-primary ext-btn-lg" onClick={handleCreateNew}>
                            <FaPlus /> + Nueva Tabla / Extensión
                        </button>
                    </div>
                )}
            </div>

            {loading ? (
                <div className="ext-loading-container">
                    <FaSpinner className="ext-spinner" />
                    <p>Cargando extensiones...</p>
                </div>
            ) : extensions.length === 0 ? (
                <div className="ext-empty-state">
                    <FaTable className="ext-empty-icon" />
                    <h3>No hay extensiones o tablas personalizadas registradas</h3>
                    <p>Crea la primera tabla de seguimiento para evaluar alumnos o grupos del plantel.</p>
                    {isAdmin && (
                        <div style={{ display: 'flex', gap: '10px', justifyContent: 'center', marginTop: '15px' }}>
                            <button className="ext-btn ext-btn-secondary" onClick={() => setIsImportModalOpen(true)}>
                                <FaFileExcel style={{ color: '#22c55e' }} /> Importar Excel / Nueva Tabla
                            </button>
                            <button className="ext-btn ext-btn-primary" onClick={handleCreateNew}>
                                <FaPlus /> Crear Tabla
                            </button>
                        </div>
                    )}
                </div>
            ) : (
                <div className="ext-cards-grid">
                    {!extensions.some(e => /reflexi[oó]n\s*serena/i.test(e.title || '')) && (
                        <div className="ext-card" style={{ border: '1px solid rgba(0, 203, 203, 0.45)' }}>
                            <div className="ext-card-header">
                                <div className="ext-card-title-row">
                                    <FaTable className="ext-card-icon" />
                                    <h3 className="ext-card-title">Reflexión Serena</h3>
                                </div>
                                <span className="ext-type-badge badge-group">
                                    <FaUsers /> 15 Grupos (1° A - 3° E)
                                </span>
                            </div>
                            <div className="ext-card-body">
                                <p className="ext-card-desc">
                                    Registro semanal por grupo (Semanas 1 a 40, iniciando en septiembre) de porcentaje de cumplimiento (0-100%) y reportes mensuales automáticos.
                                </p>
                            </div>
                            <div className="ext-card-footer">
                                <button
                                    className="ext-btn ext-btn-primary ext-flex-1"
                                    onClick={() => navigate('/reflexion-serena')}
                                >
                                    <FaEye /> Abrir Módulo Reflexión Serena
                                </button>
                            </div>
                        </div>
                    )}
                    {extensions.map((ext) => {
                        const isReflexionSerena = /reflexi[oó]n\s*serena/i.test(ext.title || '');
                        const currentUserId = String(user?._id || user?.id || '');
                        const globalTeachersList = (ext.globalAuthorizedTeachers && ext.globalAuthorizedTeachers.length > 0)
                            ? ext.globalAuthorizedTeachers
                            : (ext.authorizedTeachers || []);
                        const groupEvaluatorsList = (ext.groupEvaluators && ext.groupEvaluators.length > 0)
                            ? ext.groupEvaluators
                            : (ext.groupAssignments || []).map(ga => ({ groupId: ga.groupId, teacherIds: ga.teachers || [] }));

                        const isGlobalTeacher = globalTeachersList.some(
                            t => String(typeof t === 'object' ? (t?._id || t?.id) : t) === currentUserId
                        );
                        const assignedGroupsForUser = groupEvaluatorsList.filter(ge =>
                            (ge.teacherIds || []).some(
                                t => String(typeof t === 'object' ? (t?._id || t?.id) : t) === currentUserId
                            )
                        );
                        const isUserAuthorized = isAdmin || (isReflexionSerena && user?.esCapturistaReflexion) || isGlobalTeacher || assignedGroupsForUser.length > 0;
                        const totalAssignedGroups = groupEvaluatorsList.filter(ge => Array.isArray(ge.teacherIds) && ge.teacherIds.length > 0).length;

                        return (
                            <div key={ext._id} className="ext-card" style={isReflexionSerena ? { border: '1px solid rgba(0, 203, 203, 0.45)' } : undefined}>
                                <div className="ext-card-header">
                                    <div className="ext-card-title-row">
                                        <FaTable className="ext-card-icon" />
                                        <h3 className="ext-card-title">{ext.title}</h3>
                                    </div>
                                    <span className={`ext-type-badge ${(ext.rowType === 'STUDENTS' && !isReflexionSerena) ? 'badge-student' : 'badge-group'}`}>
                                        {(ext.rowType === 'STUDENTS' && !isReflexionSerena) ? <><FaUserGraduate /> Por Alumnos</> : <><FaUsers /> {isReflexionSerena ? '15 Grupos (40 Semanas)' : 'Por Grupos'}</>}
                                    </span>
                                </div>

                                <div className="ext-card-body">
                                    {isReflexionSerena ? (
                                        <p className="ext-card-desc">
                                            Registro exclusivo por grupo (1° A a 3° E) durante las 40 semanas del ciclo escolar (0 a 100%) con cálculo automático de promedios mensuales.
                                        </p>
                                    ) : (
                                        ext.description && <p className="ext-card-desc">{ext.description}</p>
                                    )}

                                    <div className="ext-card-meta">
                                        {ext.rowType === 'STUDENTS' && !isReflexionSerena && (
                                            <div className="ext-meta-item">
                                                <strong>Comisión por Grupo:</strong>{' '}
                                                {totalAssignedGroups > 0 ? (
                                                    <span style={{ color: '#00cbcb', fontWeight: '700' }}>
                                                        {totalAssignedGroups} {totalAssignedGroups === 1 ? 'grupo asignado' : 'grupos asignados'}
                                                    </span>
                                                ) : (
                                                    <span>{ext.assignedGroupId?.nombre || 'Todos los grupos (sin comisión por grupo)'}</span>
                                                )}
                                            </div>
                                        )}

                                        {isReflexionSerena ? (
                                            <div className="ext-meta-item">
                                                <strong>Estructura:</strong>
                                                <div className="ext-cols-preview">
                                                    <span className="ext-col-chip">15 Grupos (1°A - 3°E)</span>
                                                    <span className="ext-col-chip">Semanas 1 a 40</span>
                                                    <span className="ext-col-chip">Promedios Mensuales</span>
                                                </div>
                                            </div>
                                        ) : (
                                            <div className="ext-meta-item">
                                                <strong>Columnas ({ext.columns?.length || 0}):</strong>
                                                <div className="ext-cols-preview">
                                                    {(ext.columns || []).slice(0, 4).map((c) => (
                                                        <span key={c.key} className="ext-col-chip">{c.label}</span>
                                                    ))}
                                                    {(ext.columns || []).length > 4 && (
                                                        <span className="ext-col-chip ext-more">+{ext.columns.length - 4} más</span>
                                                    )}
                                                </div>
                                            </div>
                                        )}

                                        <div className="ext-meta-item">
                                            <strong>Permiso Global:</strong>
                                            {globalTeachersList.length > 0 ? (
                                                <span className="ext-teachers-list">
                                                    {globalTeachersList.map(t => {
                                                        if (!t) return '';
                                                        if (typeof t === 'string') return t;
                                                        const full = `${t.nombre || ''} ${t.apellidoPaterno || ''} ${t.apellidoMaterno || ''}`.replace(/\s+/g, ' ').trim();
                                                        return full || t.email || 'Profesor';
                                                    }).join(', ')}
                                                </span>
                                            ) : (
                                                <span className="ext-text-muted">Solo Administradores</span>
                                            )}
                                        </div>
                                    </div>
                                </div>

                                <div className="ext-card-footer">
                                    <button
                                        className="ext-btn ext-btn-primary ext-flex-1"
                                        onClick={() => navigate(`/extensiones/${ext._id}`)}
                                    >
                                        {isUserAuthorized ? <><FaEye /> Abrir Matriz (Edición)</> : <><FaLock /> Abrir Extensión</>}
                                    </button>

                                    {isAdmin && (
                                        <div className="ext-admin-card-actions">
                                            <button
                                                className="ext-btn-icon-bg edit"
                                                onClick={() => handleEdit(ext)}
                                                title="Editar Configuración de Tabla"
                                            >
                                                <FaEdit />
                                            </button>
                                            <button
                                                className="ext-btn-icon-bg delete"
                                                onClick={() => handleDeleteClick(ext._id, ext.title)}
                                                title="Eliminar Extensión"
                                            >
                                                <FaTrash />
                                            </button>
                                        </div>
                                    )}
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}

            <TableBuilderModal
                isOpen={isModalOpen}
                onClose={() => setIsModalOpen(false)}
                onSave={handleSaveTemplate}
                initialData={editingTemplate}
                profesores={profesores}
                grupos={grupos}
            />

            <ExcelImportModal
                isOpen={isImportModalOpen}
                onClose={() => setIsImportModalOpen(false)}
                onImportSuccess={(newTemplate) => {
                    setIsImportModalOpen(false);
                    fetchExtensions();
                    mostrarNotificacion(`Tabla "${newTemplate.title}" creada e importada exitosamente.`, 'success');
                    if (newTemplate && newTemplate._id) {
                        navigate(`/extensions/${newTemplate._id}`);
                    }
                }}
                profesores={profesores}
                grupos={grupos}
            />

            <ConfirmacionModal
                isOpen={deleteConfirm.isOpen}
                onClose={() => setDeleteConfirm({ isOpen: false, extId: null, extTitle: '' })}
                onConfirm={confirmarEliminacion}
                title="⚠️ Eliminar Tabla / Extensión"
                mensaje={`¿Estás seguro de eliminar la extensión "${deleteConfirm.extTitle}"? Esta acción borrará permanentemente todos los datos de seguimiento y celdas capturadas.`}
                confirmText="Sí, Eliminar"
                cancelText="Cancelar"
                tipo="danger"
            />

            <Notificacion
                mensaje={notificacion.mensaje}
                tipo={notificacion.tipo}
                onClose={() => setNotificacion({ mensaje: '', tipo: '' })}
            />
        </div>
    );
};

export default ExtensionsDashboard;
