import React, { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import {
    FaGraduationCap, FaUser, FaIdCard, FaCalendarAlt, FaStar,
    FaSchool, FaSignOutAlt, FaLink, FaPhone, FaEnvelope,
    FaShieldAlt, FaKey, FaRedo, FaArrowLeft
} from 'react-icons/fa';
import { useNotification } from '../COMPONENTE/NotificationContext';
import DynamicBackground from '../COMPONENTE/DynamicBackground';
import LoadingOverlay from '../COMPONENTE/LoadingOverlay';
import './ParentPortal.css';

const API_URL = process.env.REACT_APP_API_URL || 'http://localhost:5000';
const STORAGE_TOKEN_KEY = 'scholaris_parent_token';
const STORAGE_ALUMNO_KEY = 'scholaris_parent_alumno';

function ParentPortal() {
    const { showAlert } = useNotification();

    // Pasos de autenticación: 'credentials' | 'link_email' | 'verify_otp'
    const [authStep, setAuthStep] = useState('credentials');
    const [loginData, setLoginData] = useState({ telefono: '', matricula: '' });
    const [verifiedPhone, setVerifiedPhone] = useState('');
    const [pendingAlumno, setPendingAlumno] = useState(null);
    const [emailToLink, setEmailToLink] = useState('');
    const [maskedEmail, setMaskedEmail] = useState('');
    const [otpMode, setOtpMode] = useState('login'); // 'link' | 'login'
    const [otpCode, setOtpCode] = useState('');
    const [securityNotice, setSecurityNotice] = useState('');
    const [resendCooldown, setResendCooldown] = useState(0);

    // Sesión persistente de 30 días
    const [token, setToken] = useState(() => localStorage.getItem(STORAGE_TOKEN_KEY));
    const [alumno, setAlumno] = useState(() => {
        try {
            const raw = localStorage.getItem(STORAGE_ALUMNO_KEY);
            return raw ? JSON.parse(raw) : null;
        } catch {
            return null;
        }
    });
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(false);
    const [linkingInfo, setLinkingInfo] = useState(null);

    // Temporizador de 60 segundos para reenviar código
    useEffect(() => {
        if (resendCooldown <= 0) return;
        const timer = setInterval(() => {
            setResendCooldown(prev => (prev > 1 ? prev - 1 : 0));
        }, 1000);
        return () => clearInterval(timer);
    }, [resendCooldown]);

    const clearSession = useCallback((silent = false) => {
        localStorage.removeItem(STORAGE_TOKEN_KEY);
        localStorage.removeItem(STORAGE_ALUMNO_KEY);
        setToken(null);
        setAlumno(null);
        setData(null);
        setLinkingInfo(null);
        setAuthStep('credentials');
        setOtpCode('');
        if (!silent) {
            showAlert("Sesión de consulta cerrada.", "info");
        }
    }, [showAlert]);

    const fetchData = useCallback(async (tokenOverride, showSuccessToast = false) => {
        const activeToken = tokenOverride || token;
        if (!activeToken) return;

        setLoading(true);
        try {
            const res = await axios.get(`${API_URL}/api/portal-padres/mis-datos`, {
                headers: { Authorization: `Bearer ${activeToken}` }
            });
            setData(res.data);
            if (res.data.alumno) {
                setAlumno(res.data.alumno);
                localStorage.setItem(STORAGE_ALUMNO_KEY, JSON.stringify(res.data.alumno));
            }
            if (showSuccessToast) {
                showAlert("Datos académicos actualizados.", "success");
            }
        } catch (err) {
            console.error("Error al obtener datos:", err);
            if (err.response?.status === 401 || err.response?.status === 403) {
                showAlert(err.response?.data?.msg || "Tu sesión expiró. Ingresa nuevamente.", "warning");
                clearSession(true);
            } else {
                showAlert("Error al cargar los datos académicos.", "danger");
            }
        } finally {
            setLoading(false);
        }
    }, [token, showAlert, clearSession]);

    useEffect(() => {
        if (token) {
            fetchData(token, false);
        }
    }, [token, fetchData]);

    const handleLoginResponse = (resData) => {
        if (resData.requiresLinking) {
            setLinkingInfo(resData);
            return;
        }

        if (resData.requiresEmailLink) {
            setPendingAlumno(resData.alumno);
            setVerifiedPhone(resData.phone || loginData.telefono);
            setEmailToLink(resData.suggestedEmail || '');
            setSecurityNotice(
                resData.msg ||
                "Por temas de seguridad y protección de datos del alumno, hemos agregado la verificación por correo electrónico. Vincula tu correo para recibir un código de confirmación."
            );
            setOtpMode('link');
            setAuthStep('link_email');
            return;
        }

        if (resData.requiresOtp) {
            setPendingAlumno(resData.alumno);
            setVerifiedPhone(resData.phone || loginData.telefono);
            setMaskedEmail(resData.maskedEmail || '');
            setOtpMode(resData.mode || 'login');
            setResendCooldown(resData.cooldown || 60);
            setOtpCode('');
            setAuthStep('verify_otp');
            showAlert(resData.msg || `Enviamos un código a ${resData.maskedEmail}`, "success");
        }
    };

    const handleLogin = async (e) => {
        e.preventDefault();
        setLoading(true);
        try {
            const res = await axios.post(`${API_URL}/api/portal-padres/login`, {
                telefono: loginData.telefono,
                matricula: loginData.matricula,
            });
            handleLoginResponse(res.data);
        } catch (err) {
            showAlert(err.response?.data?.msg || "Error al verificar los datos.", "danger");
        } finally {
            setLoading(false);
        }
    };

    const handleConfirmLinkPhone = async () => {
        setLoading(true);
        try {
            const res = await axios.post(`${API_URL}/api/portal-padres/login`, {
                telefono: loginData.telefono,
                matricula: loginData.matricula,
                confirmLink: true,
            });
            setLinkingInfo(null);
            handleLoginResponse(res.data);
        } catch (err) {
            showAlert(err.response?.data?.msg || "Error al vincular el teléfono.", "danger");
        } finally {
            setLoading(false);
        }
    };

    const handleSendEmailOtp = async (e, isResend = false) => {
        if (e) e.preventDefault();

        if (otpMode === 'link') {
            const cleanEmail = emailToLink.trim().toLowerCase();
            if (!cleanEmail || !/^\S+@\S+\.\S+$/.test(cleanEmail)) {
                showAlert("Por favor ingresa un correo electrónico válido.", "warning");
                return;
            }
        }

        setLoading(true);
        try {
            const res = await axios.post(`${API_URL}/api/portal-padres/send-email-otp`, {
                matricula: pendingAlumno?.matricula || loginData.matricula,
                telefono: verifiedPhone || loginData.telefono,
                email: otpMode === 'link' ? emailToLink.trim().toLowerCase() : undefined,
                mode: otpMode,
            });

            setMaskedEmail(res.data.maskedEmail || emailToLink);
            setResendCooldown(res.data.cooldown || 60);
            if (isResend) {
                setOtpCode('');
            }
            setAuthStep('verify_otp');
            showAlert(res.data.msg || "Código enviado correctamente.", "success");
        } catch (err) {
            const retryAfter = err.response?.data?.retryAfter;
            if (retryAfter) {
                setResendCooldown(retryAfter);
            }
            showAlert(err.response?.data?.msg || "No se pudo enviar el código de verificación.", "danger");
        } finally {
            setLoading(false);
        }
    };

    const handleVerifyOtp = async (e) => {
        e.preventDefault();
        const cleanCode = otpCode.replace(/\D/g, '').trim();
        if (cleanCode.length !== 6) {
            showAlert("Ingresa el código completo de 6 dígitos.", "warning");
            return;
        }

        setLoading(true);
        try {
            const res = await axios.post(`${API_URL}/api/portal-padres/verify-email-otp`, {
                matricula: pendingAlumno?.matricula || loginData.matricula,
                telefono: verifiedPhone || loginData.telefono,
                email: otpMode === 'link' ? emailToLink.trim().toLowerCase() : undefined,
                code: cleanCode,
                mode: otpMode,
            });

            // Guardar sesión persistente por 30 días en este dispositivo
            localStorage.setItem(STORAGE_TOKEN_KEY, res.data.token);
            localStorage.setItem(STORAGE_ALUMNO_KEY, JSON.stringify(res.data.alumno));

            setToken(res.data.token);
            setAlumno(res.data.alumno);
            setAuthStep('credentials');
            setOtpCode('');
            showAlert(res.data.msg || `Bienvenido, tutor de ${res.data.alumno.nombre}`, "success");
            fetchData(res.data.token, false);
        } catch (err) {
            showAlert(err.response?.data?.msg || "Código incorrecto o expirado.", "danger");
        } finally {
            setLoading(false);
        }
    };

    const handleBackToCredentials = () => {
        setAuthStep('credentials');
        setOtpCode('');
        setPendingAlumno(null);
        setResendCooldown(0);
    };

    if (!token) {
        return (
            <div className="portal-login-container dark-theme">
                {loading && <LoadingOverlay message="Procesando datos..." />}
                <DynamicBackground />

                <div className="portal-login-card glass">
                    {authStep === 'credentials' && (
                        <>
                            <FaGraduationCap className="portal-logo-icon" />
                            <h2>Portal de Padres y Alumnos</h2>
                            <p>Ingresa la matrícula del alumno y tu correo o número de teléfono registrado.</p>

                            <form onSubmit={handleLogin}>
                                <div className="portal-input-group">
                                    <FaIdCard className="input-icon" />
                                    <input
                                        type="text"
                                        placeholder="Matrícula / ID del alumno"
                                        value={loginData.matricula}
                                        onChange={(e) => setLoginData({ ...loginData, matricula: e.target.value })}
                                        required
                                    />
                                </div>
                                <div className="portal-input-group">
                                    <FaPhone className="input-icon" />
                                    <input
                                        type="text"
                                        placeholder="Correo o número de teléfono registrado"
                                        value={loginData.telefono}
                                        onChange={(e) => setLoginData({ ...loginData, telefono: e.target.value })}
                                        required
                                    />
                                </div>
                                <button type="submit" className="portal-btn" disabled={loading}>
                                    {loading ? "Verificando..." : "Continuar"}
                                </button>
                            </form>
                        </>
                    )}

                    {authStep === 'link_email' && (
                        <>
                            <div className="security-badge-icon">
                                <FaShieldAlt />
                            </div>
                            <h2>Verificación por Correo</h2>

                            <div className="security-notice-box">
                                <p>{securityNotice}</p>
                            </div>

                            {pendingAlumno && (
                                <div className="portal-student-pill">
                                    <strong>{pendingAlumno.nombre}</strong>
                                    <span>Matrícula: {pendingAlumno.matricula} · Grupo: {pendingAlumno.grupo}</span>
                                </div>
                            )}

                            <form onSubmit={(e) => handleSendEmailOtp(e, false)}>
                                <div className="portal-input-group">
                                    <FaEnvelope className="input-icon" />
                                    <input
                                        type="email"
                                        placeholder="Tu correo electrónico (ej. nombre@gmail.com)"
                                        value={emailToLink}
                                        onChange={(e) => setEmailToLink(e.target.value)}
                                        required
                                        autoComplete="email"
                                    />
                                </div>
                                <button type="submit" className="portal-btn" disabled={loading}>
                                    {loading ? "Enviando código..." : "Enviar código de confirmación"}
                                </button>
                            </form>

                            <button
                                type="button"
                                className="portal-link-back"
                                onClick={handleBackToCredentials}
                            >
                                <FaArrowLeft /> Volver a matrícula y teléfono
                            </button>
                        </>
                    )}

                    {authStep === 'verify_otp' && (
                        <>
                            <div className="security-badge-icon">
                                <FaKey />
                            </div>
                            <h2>Código de Seguridad</h2>
                            <p className="otp-hint-text">
                                Ingresa el código de 6 dígitos que enviamos a{' '}
                                <strong className="masked-email-highlight">{maskedEmail}</strong>.
                                <br />
                                <small>Una vez verificado, mantendremos tu sesión activa 30 días en este dispositivo.</small>
                            </p>

                            <form onSubmit={handleVerifyOtp}>
                                <div className="portal-input-group">
                                    <input
                                        type="text"
                                        inputMode="numeric"
                                        maxLength={6}
                                        className="portal-otp-input"
                                        placeholder="000000"
                                        value={otpCode}
                                        onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                                        required
                                        autoComplete="one-time-code"
                                    />
                                </div>
                                <button
                                    type="submit"
                                    className="portal-btn"
                                    disabled={loading || otpCode.length !== 6}
                                >
                                    {loading ? "Validando..." : "Verificar y Entrar"}
                                </button>
                            </form>

                            <div className="portal-otp-actions">
                                <button
                                    type="button"
                                    className="portal-resend-btn"
                                    disabled={loading || resendCooldown > 0}
                                    onClick={() => handleSendEmailOtp(null, true)}
                                >
                                    <FaRedo />{' '}
                                    {resendCooldown > 0
                                        ? `Reenviar código en ${resendCooldown}s`
                                        : "Reenviar código"}
                                </button>

                                {otpMode === 'link' && (
                                    <button
                                        type="button"
                                        className="portal-link-back"
                                        onClick={() => {
                                            setAuthStep('link_email');
                                            setOtpCode('');
                                        }}
                                    >
                                        Cambiar correo electrónico
                                    </button>
                                )}

                                <button
                                    type="button"
                                    className="portal-link-back"
                                    onClick={handleBackToCredentials}
                                >
                                    <FaArrowLeft /> Usar otra matrícula
                                </button>
                            </div>
                        </>
                    )}
                </div>

                {/* MODAL DE CONFIRMACIÓN DE VINCULACIÓN DE TELÉFONO EN PRIMERA VEZ */}
                {linkingInfo && (
                    <div className="linking-modal-overlay">
                        <div className="linking-modal-card glass">
                            <div className="linking-icon-wrapper">
                                <FaLink className="linking-icon" />
                            </div>
                            <h3>🔗 Vincular Teléfono de Tutor</h3>
                            <p className="linking-subtitle">
                                Es la primera vez que ingresas con esta matrícula. ¿Deseas vincular tu <strong>{linkingInfo.identifierType}</strong> y continuar con la verificación por correo?
                            </p>

                            <div className="linking-details-box">
                                <div className="detail-item">
                                    <span className="detail-label">Alumno:</span>
                                    <span className="detail-value highlight">{linkingInfo.alumno.nombre}</span>
                                </div>
                                <div className="detail-item">
                                    <span className="detail-label">Matrícula:</span>
                                    <span className="detail-value">{linkingInfo.alumno.matricula}</span>
                                </div>
                                <div className="detail-item">
                                    <span className="detail-label">Grupo:</span>
                                    <span className="detail-value">{linkingInfo.alumno.grupo}</span>
                                </div>
                                <div className="detail-item">
                                    <span className="detail-label">Escuela:</span>
                                    <span className="detail-value">{linkingInfo.alumno.escuela}</span>
                                </div>
                                <div className="detail-item">
                                    <span className="detail-label">Teléfono a vincular:</span>
                                    <span className="detail-value link-target">{linkingInfo.identifier}</span>
                                </div>
                            </div>

                            <div className="linking-actions">
                                <button
                                    type="button"
                                    className="portal-btn btn-confirm-link"
                                    onClick={handleConfirmLinkPhone}
                                    disabled={loading}
                                >
                                    {loading ? "Vinculando..." : "✅ Sí, vincular teléfono y continuar"}
                                </button>
                                <button
                                    type="button"
                                    className="btn-cancel-link"
                                    onClick={() => setLinkingInfo(null)}
                                    disabled={loading}
                                >
                                    Cancelar
                                </button>
                            </div>
                        </div>
                    </div>
                )}
            </div>
        );
    }

    return (
        <div className="portal-dashboard">
            <header className="portal-header">
                <div className="portal-logo-section">
                    <FaSchool className="portal-logo" />
                    <div className="portal-brand">
                        <h1>Portal de Padres y Alumnos</h1>
                        <span>Sistema de Gestión Escolar | {data?.escuela || alumno?.escuela || "Institución"}</span>
                    </div>
                </div>
                <button onClick={() => clearSession(false)} className="logout-btn">
                    <FaSignOutAlt /> Cerrar Consulta
                </button>
            </header>

            <main className="portal-content">
                <section className="portal-section">
                    <div className="section-header">
                        <FaStar className="section-icon" />
                        <h2>Calificaciones</h2>
                    </div>

                    {loading && <LoadingOverlay message="Cargando tus datos..." />}

                    <div className="portal-student-name-display">
                        <FaUser className="student-icon" />
                        <div className="student-details">
                            <span className="student-name portal-student-name">{alumno?.nombre}</span>
                            <span className="student-group">
                                {alumno?.grupo} | Matrícula: {alumno?.matricula}
                                {alumno?.emailMasked ? ` | Correo verificado: ${alumno.emailMasked}` : ''}
                            </span>
                        </div>
                    </div>

                    <div className="portal-table-container">
                        <table className="portal-table">
                            <thead>
                                <tr>
                                    <th>Asignatura</th>
                                    <th>Trim 1</th>
                                    <th>Trim 2</th>
                                    <th>Trim 3</th>
                                    <th>Promedio</th>
                                </tr>
                            </thead>
                            <tbody>
                                {data?.calificaciones?.map((cal, idx) => {
                                    const grades = Object.values(cal.bimestres || {}).filter(v => v !== null);
                                    const avg = grades.length > 0 ? (grades.reduce((a, b) => a + b, 0) / grades.length).toFixed(1) : "---";

                                    return (
                                        <tr key={idx}>
                                            <td>{cal.asignatura}</td>
                                            <td>{cal.bimestres[1] || "---"}</td>
                                            <td>{cal.bimestres[2] || "---"}</td>
                                            <td>{cal.bimestres[3] || "---"}</td>
                                            <td className="final-grade">{avg}</td>
                                        </tr>
                                    );
                                })}
                                {(!data?.calificaciones || data.calificaciones.length === 0) && (
                                    <tr><td colSpan="5">No hay calificaciones registradas aún.</td></tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                </section>

                <section className="portal-section">
                    <div className="section-header">
                        <FaCalendarAlt className="section-icon" />
                        <h2>Asistencia Detallada</h2>
                    </div>
                    <div className="portal-table-container">
                        <table className="portal-table">
                            <thead>
                                <tr>
                                    <th>Asignatura</th>
                                    <th style={{ textAlign: 'center' }}>Presentes</th>
                                    <th style={{ textAlign: 'center' }}>Faltas</th>
                                    <th style={{ textAlign: 'center' }}>Retardos</th>
                                    <th style={{ textAlign: 'center' }}>Justificados</th>
                                    <th style={{ textAlign: 'center' }}>Total Reg.</th>
                                </tr>
                            </thead>
                            <tbody>
                                {data?.asistencias?.map((asis, idx) => (
                                    <tr key={idx}>
                                        <td>{asis.asignatura}</td>
                                        <td style={{ textAlign: 'center', color: '#27ae60', fontWeight: 'bold' }}>{asis.presentes}</td>
                                        <td style={{ textAlign: 'center', color: '#e74c3c', fontWeight: 'bold' }}>{asis.faltas}</td>
                                        <td style={{ textAlign: 'center', color: '#00CBCB', fontWeight: 'bold' }}>{asis.retardos}</td>
                                        <td style={{ textAlign: 'center', color: '#3498db', fontWeight: 'bold' }}>{asis.justificados}</td>
                                        <td style={{ textAlign: 'center' }}>{asis.totales}</td>
                                    </tr>
                                ))}
                                {(!data?.asistencias || data.asistencias.length === 0) && (
                                    <tr><td colSpan="6" className="placeholder-text">No hay registros de asistencia aún.</td></tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                </section>

                <div className="portal-footer-actions">
                    <button onClick={() => clearSession(false)} className="logout-btn-large">
                        Cerrar Consulta
                    </button>
                    <p className="footer-note">
                        Tu sesión permanece activa por 30 días en este dispositivo. Cierra la consulta si estás en un equipo compartido.
                    </p>
                </div>
            </main>
        </div>
    );
}

export default ParentPortal;
