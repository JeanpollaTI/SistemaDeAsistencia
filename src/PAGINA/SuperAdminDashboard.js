// src/PAGINA/SuperAdminDashboard.js
import React, { useState, useEffect } from 'react';
import apiClient from '../api/apiClient';
import { useNotification } from '../COMPONENTE/NotificationContext';
import { FaTrash, FaCheckCircle, FaExclamationTriangle, FaClock, FaSyncAlt, FaThList, FaBullhorn, FaThumbtack, FaMagic, FaInfoCircle, FaCogs, FaPowerOff, FaReply, FaHeadset, FaEnvelope } from 'react-icons/fa';
import './SuperAdminDashboard.css';

const SuperAdminDashboard = ({ user }) => {
    const [schools, setSchools] = useState([]);
    const [loading, setLoading] = useState(true);
    const [stats, setStats] = useState({ total: 0, active: 0, trial: 0, suspended: 0 });
    const { addNotification, showConfirm } = useNotification();
    const [selectedSchool, setSelectedSchool] = useState(null);
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [statusForm, setStatusForm] = useState({ status: 'active', days: 30 });

    // New state for Suggestions/Support Tickets and Broadcasts
    const [activeTab, setActiveTab] = useState('schools');
    const [suggestions, setSuggestions] = useState([]);
    const [ticketFilter, setTicketFilter] = useState('Todos');
    const [replyDrafts, setReplyDrafts] = useState({});
    const [replyingTicketId, setReplyingTicketId] = useState(null);
    const [broadcasts, setBroadcasts] = useState([]);
    const [broadcastForm, setBroadcastForm] = useState({ message: '', type: 'update', days: 7 });
    const [isBroadcasting, setIsBroadcasting] = useState(false);

    // Maintenance Mode State
    const [maintenanceMode, setMaintenanceMode] = useState(false);
    const [isUpdatingMode, setIsUpdatingMode] = useState(false);

    const fetchSchools = async () => {
        setLoading(true);
        try {
            const res = await apiClient.get('/api/superadmin/schools');
            setSchools(res.data);
            calculateStats(res.data);
        } catch (error) {
            console.error('Error fetching schools:', error);
            addNotification('Error al cargar las escuelas', 'error');
        } finally {
            setLoading(false);
        }
    };

    const calculateStats = (data) => {
        const statsObj = data.reduce((acc, school) => {
            acc.total++;
            acc[school.subscription.status]++;
            return acc;
        }, { total: 0, active: 0, trial: 0, suspended: 0 });
        setStats(statsObj);
    };

    const fetchSuggestions = async () => {
        try {
            const res = await apiClient.get('/api/superadmin/suggestions');
            setSuggestions(res.data);
        } catch (e) { console.error(e); }
    };

    const fetchBroadcasts = async () => {
        try {
            const res = await apiClient.get('/api/superadmin/broadcasts/active');
            setBroadcasts(res.data);
        } catch (e) { console.error(e); }
    };

    const fetchMaintenanceStatus = async () => {
        try {
            const res = await apiClient.get('/api/superadmin/settings/status');
            setMaintenanceMode(res.data.maintenanceMode);
        } catch (e) {
            console.error('Error fetching maintenance status:', e);
        }
    };

    const refreshData = () => {
        if (activeTab === 'schools') fetchSchools();
        if (activeTab === 'suggestions') fetchSuggestions();
        if (activeTab === 'broadcasts') fetchBroadcasts();
        if (activeTab === 'settings') fetchMaintenanceStatus();
    };

    useEffect(() => {
        refreshData();
    }, [activeTab]);

    const openStatusModal = (school) => {
        setSelectedSchool(school);
        setStatusForm({ 
            status: school.subscription.status, 
            days: school.subscription.status === 'suspended' ? 30 : 0 
        });
        setIsModalOpen(true);
    };

    const handleUpdateStatus = async (e) => {
        e.preventDefault();
        try {
            await apiClient.put(`/api/superadmin/schools/${selectedSchool._id}/status`, statusForm);
            addNotification(`Estado de ${selectedSchool.name} actualizado`, 'success');
            setIsModalOpen(false);
            fetchSchools();
        } catch (error) {
            addNotification('Error al actualizar estado', 'error');
        }
    };

    const handleToggleFeature = async (schoolId, featureKey, currentVal) => {
        const school = schools.find(s => s._id === schoolId);
        const currentFeatures = school?.features || { tablasMatematicas: true, roundingConfig: true };
        const updatedFeatures = {
            ...currentFeatures,
            [featureKey]: !currentVal
        };

        try {
            await apiClient.put(`/api/superadmin/schools/${schoolId}/features`, { features: updatedFeatures });
            addNotification(`Módulo ${featureKey} ${!currentVal ? 'activado' : 'desactivado'} para ${school.name}`, 'success');
            fetchSchools();
        } catch (error) {
            console.error(error);
            addNotification('Error al actualizar funciones de la escuela', 'error');
        }
    };

    const handleDeleteSchool = async (id, name) => {
        showConfirm(
            'ELIMINAR INSTITUCIÓN',
            `¿ESTÁS TOTALMENTE SEGURO? Esta acción eliminará permanentemente la escuela "${name}" y TODOS sus profesores, grupos, alumnos y calificaciones. Esta acción NO se puede deshacer.`,
            async () => {
                try {
                    await apiClient.delete(`/api/superadmin/schools/${id}`);
                    addNotification('Escuela eliminada correctamente', 'success');
                    fetchSchools();
                } catch (error) {
                    addNotification('Error al eliminar escuela', 'error');
                }
            }
        );
    };

    const handlePinSuggestion = async (id) => {
        try {
            await apiClient.put(`/api/superadmin/suggestions/${id}/pin`);
            fetchSuggestions();
        } catch (e) { addNotification('Error al anclar ticket', 'error'); }
    };

    const handleUpdateTicketStatus = async (id, estado) => {
        try {
            await apiClient.put(`/api/superadmin/suggestions/${id}/status`, { estado });
            addNotification(`Estado actualizado a "${estado}"`, 'success');
            fetchSuggestions();
        } catch (e) {
            addNotification(e.response?.data?.msg || 'Error al actualizar estado del ticket', 'error');
        }
    };

    const handleReplyTicket = async (id) => {
        const respuesta = (replyDrafts[id] || '').trim();
        if (!respuesta) {
            addNotification('Escribe una respuesta antes de enviar.', 'warning');
            return;
        }
        setReplyingTicketId(id);
        try {
            const res = await apiClient.post(`/api/superadmin/suggestions/${id}/reply`, { respuesta });
            addNotification(res.data?.msg || 'Respuesta enviada correctamente desde soporte@scholarishub.com', 'success');
            setReplyDrafts(prev => ({ ...prev, [id]: '' }));
            fetchSuggestions();
        } catch (e) {
            addNotification(e.response?.data?.msg || 'Error al enviar la respuesta por correo', 'error');
        } finally {
            setReplyingTicketId(null);
        }
    };

    const handleDeleteSuggestion = async (id) => {
        showConfirm(
            'Eliminar Ticket',
            '¿Deseas eliminar este ticket o sugerencia? Esta acción es permanente.',
            async () => {
                try {
                    await apiClient.delete(`/api/superadmin/suggestions/${id}`);
                    addNotification('Ticket eliminado', 'info');
                    fetchSuggestions();
                } catch (e) { addNotification('Error al eliminar', 'error'); }
            }
        );
    };

    const handleSendBroadcast = async (e) => {
        e.preventDefault();
        setIsBroadcasting(true);
        try {
            await apiClient.post('/api/superadmin/broadcast', broadcastForm);
            addNotification('Comunicado enviado a todas las escuelas', 'success');
            setBroadcastForm({ message: '', type: 'update', days: 7 });
            fetchBroadcasts();
        } catch (e) { addNotification('Error al enviar comunicado', 'error'); }
        finally { setIsBroadcasting(false); }
    };

    const handleToggleMaintenance = async () => {
        const newStatus = !maintenanceMode;
        const confirmMsg = newStatus 
            ? '¿ACTIVAR MODO MANTENIMIENTO? Esto bloqueará el acceso a todos los directores y profesores. Solo tú podrás entrar.'
            : '¿DESACTIVAR MODO MANTENIMIENTO? El acceso se restaurará inmediatamente para todos los usuarios.';

        showConfirm(
            newStatus ? 'MODO MANTENIMIENTO' : 'RESTAURAR ACCESO',
            confirmMsg,
            async () => {
                setIsUpdatingMode(true);
                try {
                    await apiClient.post('/api/superadmin/settings/maintenance', { active: newStatus });
                    setMaintenanceMode(newStatus);
                    addNotification(
                        `Modo mantenimiento ${newStatus ? 'activado' : 'desactivado'} correctamente`, 
                        newStatus ? 'warning' : 'success'
                    );
                } catch (e) {
                    addNotification('Error al cambiar el modo de mantenimiento', 'error');
                } finally {
                    setIsUpdatingMode(false);
                }
            }
        );
    };

    if (loading && schools.length === 0) {
        return <div className="superadmin-dashboard">Cargando datos globales...</div>;
    }

    return (
        <div className="superadmin-dashboard">
            <div className="dashboard-header">
                <div>
                    <h1>Panel de Gestión Global</h1>
                    <p className="subtitle">Bienvenido, Manager. Control total de la plataforma.</p>
                </div>
                <button className="btn-refresh" onClick={fetchSchools}>
                    <FaSyncAlt /> Refrescar
                </button>
            </div>

            <div className="dashboard-tabs">
                <button className={`tab-btn ${activeTab === 'schools' ? 'active' : ''}`} onClick={() => setActiveTab('schools')}>
                    <FaThList /> Escuelas
                </button>
                <button className={`tab-btn ${activeTab === 'suggestions' ? 'active' : ''}`} onClick={() => setActiveTab('suggestions')}>
                    <FaHeadset /> Buzón Soporte {suggestions.length > 0 && `(${suggestions.length})`}
                </button>
                <button className={`tab-btn ${activeTab === 'broadcasts' ? 'active' : ''}`} onClick={() => setActiveTab('broadcasts')}>
                    <FaBullhorn /> Comunicados
                </button>
                <button className={`tab-btn ${activeTab === 'settings' ? 'active' : ''}`} onClick={() => setActiveTab('settings')}>
                    <FaCogs /> Sistema
                </button>
            </div>

            {activeTab === 'schools' && (
                <>
                    <div className="stats-grid">
                        <div className="stat-card">
                            <span className="stat-value">{stats.total}</span>
                            <span className="stat-label">Instituciones</span>
                        </div>
                        <div className="stat-card">
                            <span className="stat-value" style={{ color: '#22c55e' }}>{stats.active}</span>
                            <span className="stat-label">Activas</span>
                        </div>
                        <div className="stat-card">
                            <span className="stat-value" style={{ color: '#eab308' }}>{stats.trial}</span>
                            <span className="stat-label">En Prueba</span>
                        </div>
                        <div className="stat-card">
                            <span className="stat-value" style={{ color: '#ef4444' }}>{stats.suspended}</span>
                            <span className="stat-label">Suspendidas</span>
                        </div>
                    </div>

                    <div className="schools-table-container">
                        <table className="schools-table">
                            <thead>
                                <tr>
                                    <th>Institución</th>
                                    <th>Admin / Contacto</th>
                                    <th>Usuarios</th>
                                    <th>Estado</th>
                                    <th>Módulos Activos</th>
                                    <th>Próximo Pago</th>
                                    <th>Acciones</th>
                                </tr>
                            </thead>
                            <tbody>
                                {schools.map(school => {
                                    const featTablas = school.features?.tablasMatematicas !== false;
                                    const featRound = school.features?.roundingConfig !== false;
                                    return (
                                    <tr key={school._id}>
                                        <td>
                                            <strong>{school.name}</strong>
                                            <br />
                                            <span className="admin-info">{school.type}</span>
                                        </td>
                                        <td>
                                            {school.adminContact ? (
                                                <div className="admin-info">
                                                    <span className="admin-name">{school.adminContact.nombre}</span>
                                                    <span>{school.adminContact.email}</span>
                                                    <br />
                                                    <span>{school.adminContact.celular}</span>
                                                </div>
                                            ) : <span className="admin-info">Sin admin registrado</span>}
                                        </td>
                                        <td>
                                            <div className="admin-info">
                                                <span>👥 {school.stats.userCount} usuarios</span>
                                                <br />
                                                <span>📚 {school.stats.groupCount} grupos</span>
                                            </div>
                                        </td>
                                        <td>
                                            <span className={`status-badge status-${school.subscription.status}`}>
                                                {school.subscription.status === 'active' && <FaCheckCircle />}
                                                {school.subscription.status === 'suspended' && <FaExclamationTriangle />}
                                                {school.subscription.status === 'trial' && <FaClock />}
                                                {' '} {school.subscription.status}
                                            </span>
                                        </td>
                                        <td>
                                            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                                                <button
                                                    type="button"
                                                    style={{
                                                        background: featTablas ? 'rgba(0, 203, 203, 0.2)' : 'rgba(255, 255, 255, 0.05)',
                                                        color: featTablas ? '#00cbcb' : '#666',
                                                        border: `1px solid ${featTablas ? '#00cbcb' : '#444'}`,
                                                        borderRadius: '4px',
                                                        padding: '4px 8px',
                                                        fontSize: '0.75rem',
                                                        cursor: 'pointer',
                                                        fontWeight: 'bold',
                                                        textAlign: 'left'
                                                    }}
                                                    onClick={() => handleToggleFeature(school._id, 'tablasMatematicas', featTablas)}
                                                    title="Alternar módulo Extensiones"
                                                >
                                                    {featTablas ? '✓' : '✗'} Extensiones
                                                </button>
                                                <button
                                                    type="button"
                                                    style={{
                                                        background: featRound ? 'rgba(0, 203, 203, 0.2)' : 'rgba(255, 255, 255, 0.05)',
                                                        color: featRound ? '#00cbcb' : '#666',
                                                        border: `1px solid ${featRound ? '#00cbcb' : '#444'}`,
                                                        borderRadius: '4px',
                                                        padding: '4px 8px',
                                                        fontSize: '0.75rem',
                                                        cursor: 'pointer',
                                                        fontWeight: 'bold',
                                                        textAlign: 'left'
                                                    }}
                                                    onClick={() => handleToggleFeature(school._id, 'roundingConfig', featRound)}
                                                    title="Alternar módulo Redondeo"
                                                >
                                                    {featRound ? '✓' : '✗'} Config. Redondeo
                                                </button>
                                            </div>
                                        </td>
                                        <td>
                                            <span className="admin-info">
                                                {school.subscription.nextBilling ? 
                                                    new Date(school.subscription.nextBilling).toLocaleDateString() : 
                                                    'N/A'}
                                            </span>
                                        </td>
                                        <td className="actions-cell">
                                            <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                                                <button 
                                                    className="btn btn-primary btn-sm"
                                                    onClick={() => openStatusModal(school)}
                                                >
                                                    Gestionar
                                                </button>
                                                <button 
                                                    className="btn btn-danger btn-sm"
                                                    onClick={() => handleDeleteSchool(school._id, school.name)}
                                                    style={{ padding: '0.4rem', minWidth: '38px' }}
                                                >
                                                    <FaTrash />
                                                </button>
                                            </div>
                                        </td>
                                     </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                </>
            )}

            {activeTab === 'suggestions' && user?.role === 'superadmin' && (() => {
                const counts = {
                    Todos: suggestions.length,
                    Abierto: suggestions.filter(s => (s.estado || 'Abierto') === 'Abierto').length,
                    'En revisión': suggestions.filter(s => s.estado === 'En revisión').length,
                    Respondido: suggestions.filter(s => s.estado === 'Respondido').length,
                };
                const filteredTickets = ticketFilter === 'Todos'
                    ? suggestions
                    : suggestions.filter(s => (s.estado || 'Abierto') === ticketFilter);

                return (
                <div className="suggestions-section">
                    <div className="tickets-header-bar">
                        <div>
                            <h2>Buzón de Soporte Técnico y Sugerencias</h2>
                            <p className="tickets-subtitle">
                                Exclusivo Super Admin · Las respuestas salen oficialmente desde <strong>soporte@scholarishub.com</strong>.
                            </p>
                        </div>
                        <button className="btn-refresh" onClick={fetchSuggestions} style={{ padding: '0.6rem 1.1rem', fontSize: '0.88rem' }}>
                            <FaSyncAlt /> Actualizar
                        </button>
                    </div>

                    <div className="ticket-filters-bar">
                        {['Todos', 'Abierto', 'En revisión', 'Respondido'].map(statusOpt => (
                            <button
                                key={statusOpt}
                                type="button"
                                className={`ticket-filter-pill ${ticketFilter === statusOpt ? 'active' : ''}`}
                                onClick={() => setTicketFilter(statusOpt)}
                            >
                                {statusOpt} <span className="filter-count">{counts[statusOpt]}</span>
                            </button>
                        ))}
                    </div>
                    
                    {filteredTickets.length === 0 ? (
                        <div className="management-card">No hay tickets en el estado "{ticketFilter}".</div>
                    ) : (
                        filteredTickets.map(s => {
                            const ticketStatus = s.estado || 'Abierto';
                            const senderName = s.nombre || s.author_id?.nombre || 'Visitante';
                            const senderEmail = s.email || s.author_id?.email || '';
                            const ticketTipo = s.tipo || 'Sugerencia';
                            const folio = String(s.id || s._id || '').slice(-6).toUpperCase();
                            const isSendingReply = replyingTicketId === s.id;

                            return (
                            <div key={s.id} className={`suggestion-item ticket-card ${s.isPinned ? 'pinned' : ''} status-border-${ticketStatus.replace(/\s+/g, '-').toLowerCase()}`}>
                                <div className="suggestion-content">
                                    <div className="ticket-top-row">
                                        <div className="ticket-badges">
                                            <span className="ticket-folio">#{folio}</span>
                                            <span className={`ticket-type-badge type-${ticketTipo.toLowerCase().includes('soporte') ? 'soporte' : ticketTipo.toLowerCase().includes('mantenimiento') ? 'mantenimiento' : 'sugerencia'}`}>
                                                {ticketTipo}
                                            </span>
                                            <span className={`ticket-status-badge estado-${ticketStatus.replace(/\s+/g, '-').toLowerCase()}`}>
                                                {ticketStatus}
                                            </span>
                                        </div>

                                        <div className="ticket-actions-inline">
                                            <select
                                                className="ticket-status-select"
                                                value={ticketStatus}
                                                onChange={(e) => handleUpdateTicketStatus(s.id, e.target.value)}
                                                title="Cambiar estado del ticket"
                                            >
                                                <option value="Abierto">Abierto</option>
                                                <option value="En revisión">En revisión</option>
                                                <option value="Respondido">Respondido</option>
                                            </select>
                                            <button 
                                                onClick={() => handlePinSuggestion(s.id)}
                                                style={{ background: s.isPinned ? '#f1c40f' : 'transparent', color: s.isPinned ? '#000' : '#888', border: '1px solid #444', padding: '7px 9px', borderRadius: '6px', cursor: 'pointer' }}
                                                title={s.isPinned ? 'Desanclar' : 'Anclar / Destacar'}
                                            >
                                                <FaThumbtack />
                                            </button>
                                            <button 
                                                onClick={() => handleDeleteSuggestion(s.id)}
                                                style={{ background: 'transparent', color: '#ff4d4d', border: '1px solid #444', padding: '7px 9px', borderRadius: '6px', cursor: 'pointer' }}
                                                title="Eliminar"
                                            >
                                                <FaTrash />
                                            </button>
                                        </div>
                                    </div>

                                    <div className="suggestion-meta">
                                        <strong>{senderName}</strong>
                                        {senderEmail && (
                                            <span className="ticket-sender-email">
                                                {' · '}<FaEnvelope style={{ fontSize: '0.75rem' }} /> {senderEmail}
                                            </span>
                                        )}
                                        {s.school_id?.name && <> · <strong>{s.school_id.name}</strong></>}
                                        {s.author_id?.role && <> ({s.author_id.role})</>}
                                        {' · '} {new Date(s.createdAt).toLocaleString()}
                                    </div>

                                    <p className="ticket-message-body">{s.content}</p>

                                    {Array.isArray(s.respuestas) && s.respuestas.length > 0 && (
                                        <div className="ticket-replies-history">
                                            <span className="replies-history-label">Historial de respuestas enviadas:</span>
                                            {s.respuestas.map((rep, idx) => (
                                                <div key={rep._id || idx} className="ticket-reply-bubble">
                                                    <div className="ticket-reply-meta">
                                                        <strong>Scholaris Soporte</strong> ({rep.remitenteOficial || 'soporte@scholarishub.com'}) · {new Date(rep.fecha).toLocaleString()}
                                                    </div>
                                                    <p>{rep.mensaje}</p>
                                                </div>
                                            ))}
                                        </div>
                                    )}

                                    <div className="ticket-reply-box">
                                        <textarea
                                            className="ticket-reply-textarea"
                                            placeholder={senderEmail ? `Escribe tu respuesta oficial para ${senderEmail}...` : 'Este ticket no tiene correo asociado'}
                                            value={replyDrafts[s.id] || ''}
                                            onChange={(e) => setReplyDrafts(prev => ({ ...prev, [s.id]: e.target.value }))}
                                            disabled={!senderEmail || isSendingReply}
                                            rows={3}
                                        />
                                        <div className="ticket-reply-footer">
                                            <small className="reply-sender-note">
                                                Se enviará desde <code>Scholaris Soporte &lt;soporte@scholarishub.com&gt;</code>
                                            </small>
                                            <button
                                                type="button"
                                                className="btn-reply-ticket"
                                                disabled={!senderEmail || isSendingReply || !(replyDrafts[s.id] || '').trim()}
                                                onClick={() => handleReplyTicket(s.id)}
                                            >
                                                <FaReply /> {isSendingReply ? 'Enviando...' : 'Responder'}
                                            </button>
                                        </div>
                                    </div>
                                </div>
                            </div>
                            );
                        })
                    )}
                </div>
                );
            })()}

            {activeTab === 'broadcasts' && (
                <div className="broadcasts-section">
                    <div className="management-card">
                        <h2>Nuevo Comunicado Global</h2>
                        <p>Este mensaje aparecerá en el inicio de todas las escuelas.</p>
                        
                        <form onSubmit={handleSendBroadcast} className="broadcast-form">
                            <div className="form-group">
                                <label>Mensaje del Comunicado:</label>
                                <textarea 
                                    className="form-control" 
                                    style={{ background: '#1a1a1a', border: '1px solid #333', color: '#fff', padding: '12px', minHeight: '100px' }}
                                    value={broadcastForm.message}
                                    onChange={(e) => setBroadcastForm({...broadcastForm, message: e.target.value})}
                                    placeholder="Ej: La plataforma se actualizará este fin de semana para incluir nuevas funciones..."
                                    required
                                />
                            </div>
                            <div className="form-group">
                                <label style={{ marginBottom: '1rem', display: 'block', textTransform: 'uppercase', fontSize: '0.8rem', letterSpacing: '1px' }}>
                                    Tipo de Comunicado:
                                </label>
                                <div className="alert-selection-grid">
                                    <div 
                                        className={`alert-card-input type-update ${broadcastForm.type === 'update' ? 'selected' : ''}`}
                                        onClick={() => setBroadcastForm({...broadcastForm, type: 'update'})}
                                    >
                                        <FaMagic /> <span>Mejora</span>
                                    </div>
                                    <div 
                                        className={`alert-card-input type-success ${broadcastForm.type === 'success' ? 'selected' : ''}`}
                                        onClick={() => setBroadcastForm({...broadcastForm, type: 'success'})}
                                    >
                                        <FaCheckCircle /> <span>Novedad</span>
                                    </div>
                                    <div 
                                        className={`alert-card-input type-warning ${broadcastForm.type === 'warning' ? 'selected' : ''}`}
                                        onClick={() => setBroadcastForm({...broadcastForm, type: 'warning'})}
                                    >
                                        <FaExclamationTriangle /> <span>Aviso</span>
                                    </div>
                                    <div 
                                        className={`alert-card-input type-info ${broadcastForm.type === 'info' ? 'selected' : ''}`}
                                        onClick={() => setBroadcastForm({...broadcastForm, type: 'info'})}
                                    >
                                        <FaInfoCircle /> <span>Info</span>
                                    </div>
                                </div>
                            </div>
                            <div className="form-group">
                                <label>Duración (días):</label>
                                <input 
                                    type="number" 
                                    className="form-control"
                                    value={broadcastForm.days}
                                    onChange={(e) => setBroadcastForm({...broadcastForm, days: parseInt(e.target.value)})}
                                />
                            </div>
                            <button type="submit" className="btn btn-primary" disabled={isBroadcasting} style={{ width: '100%', marginTop: '1rem', padding: '12px', fontWeight: 'bold' }}>
                                {isBroadcasting ? 'REMITIENDO...' : 'PUBLICAR COMUNICADO GLOBAL'}
                            </button>
                        </form>
                    </div>

                    <div className="management-card">
                        <h3>Historia de Comunicados Recientes</h3>
                        {broadcasts.length === 0 ? <p>No hay comunicados activos.</p> : (
                            broadcasts.map(b => (
                                <div key={b.id} className="broadcast-history-item" style={{ borderLeft: `4px solid var(--status-${b.type || 'info'})` }}>
                                    <div>
                                        <p style={{ margin: 0, fontWeight: 'bold' }}>{b.message}</p>
                                        <small style={{ color: '#888' }}>Publicado el {new Date(b.createdAt).toLocaleDateString()}</small>
                                    </div>
                                    <span className={`status-badge status-${b.type}`}>{b.type}</span>
                                </div>
                            ))
                        )}
                    </div>
                </div>
            )}

            {activeTab === 'settings' && (
                <div className="system-settings-section">
                    <div className="management-card settings-card">
                        <div className="settings-header">
                            <FaCogs className="header-icon" />
                            <div>
                                <h2>Configuración del Sistema</h2>
                                <p>Control de acceso global y mantenimiento</p>
                            </div>
                        </div>

                        <div className="setting-item maintenance-toggle">
                            <div className="setting-info">
                                <div className="setting-title">
                                    <FaPowerOff style={{ color: maintenanceMode ? '#ff4757' : '#22c55e' }} />
                                    <span>Modo Mantenimiento</span>
                                </div>
                                <p className="setting-description">
                                    Al activar este modo, todos los usuarios (Directores y Profesores) verán una pantalla de mantenimiento y no podrán realizar ninguna acción. 
                                    <strong> El SuperAdmin mantiene acceso total.</strong>
                                </p>
                            </div>
                            
                            <div className="switch-wrapper">
                                <label className="maintenance-switch">
                                    <input 
                                        type="checkbox" 
                                        checked={maintenanceMode} 
                                        onChange={handleToggleMaintenance}
                                        disabled={isUpdatingMode}
                                    />
                                    <span className="slider round"></span>
                                </label>
                                <span className="switch-label">
                                    {maintenanceMode ? 'ACTIVO' : 'INACTIVO'}
                                </span>
                            </div>
                        </div>

                        {maintenanceMode && (
                            <div className="maintenance-active-alert">
                                <FaExclamationTriangle />
                                <span>El sistema se encuentra actualmente en mantenimiento. Solo tú puedes navegar.</span>
                            </div>
                        )}
                    </div>

                    <div className="management-card info-card">
                        <h3><FaInfoCircle /> Información del Servidor</h3>
                        <div className="info-content">
                            <p><strong>Estado:</strong> Operativo</p>
                            <p><strong>Entorno:</strong> Producción</p>
                            <p><strong>Última actualización:</strong> {new Date().toLocaleDateString()}</p>
                        </div>
                    </div>
                </div>
            )}

            {isModalOpen && (
                <div className="status-modal-overlay">
                    <div className="status-modal">
                        <h3>Gestionar Suscripción</h3>
                        <p><strong>Escuela:</strong> {selectedSchool?.name}</p>
                        
                        <form onSubmit={handleUpdateStatus}>
                            <div className="form-group">
                                <label style={{ textAlign: 'center', display: 'block', textTransform: 'uppercase', letterSpacing: '1px', marginBottom: '1.5rem', fontSize: '0.9rem' }}>
                                    Selecciona el Nuevo Estado
                                </label>
                                <div className="status-selection-grid">
                                    <div 
                                        className={`status-card-input active-state ${statusForm.status === 'active' ? 'selected' : ''}`}
                                        onClick={() => setStatusForm({...statusForm, status: 'active'})}
                                    >
                                        <FaCheckCircle />
                                        <span>Activa</span>
                                    </div>
                                    <div 
                                        className={`status-card-input trial-state ${statusForm.status === 'trial' ? 'selected' : ''}`}
                                        onClick={() => setStatusForm({...statusForm, status: 'trial'})}
                                    >
                                        <FaClock />
                                        <span>Prueba</span>
                                    </div>
                                    <div 
                                        className={`status-card-input suspended-state ${statusForm.status === 'suspended' ? 'selected' : ''}`}
                                        onClick={() => setStatusForm({...statusForm, status: 'suspended'})}
                                    >
                                        <FaExclamationTriangle />
                                        <span>Suspended</span>
                                    </div>
                                </div>
                            </div>

                            <div className="form-group">
                                <label>Extender tiempo (días desde hoy):</label>
                                <input 
                                    type="number"
                                    className="form-control"
                                    value={statusForm.days}
                                    onChange={(e) => setStatusForm({...statusForm, days: parseInt(e.target.value)})}
                                    placeholder="0 para no cambiar fecha"
                                />
                                <small style={{ color: '#aaa' }}>Ej: 30 para un mes, 3 para prueba.</small>
                            </div>

                            <div className="modal-footer-actions">
                                <button type="button" className="btn-modal-cancel" onClick={() => setIsModalOpen(false)}>Cancelar</button>
                                <button type="submit" className="btn-modal-save">Guardar Cambios</button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
};

export default SuperAdminDashboard;
