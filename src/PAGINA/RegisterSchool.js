import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import './RegisterSchool.css';
import {
    FaSchool,
    FaEnvelope,
    FaLock,
    FaGraduationCap,
    FaCalendarAlt,
    FaCheckCircle,
    FaArrowRight,
    FaArrowLeft,
    FaExclamationCircle
} from 'react-icons/fa';
import DynamicBackground from '../COMPONENTE/DynamicBackground';

const STEP_LABELS = ['Cuenta', 'Institución', 'Configuración'];

const RegisterSchool = () => {
    const navigate = useNavigate();
    const [step, setStep] = useState(1);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");

    const [formData, setFormData] = useState({
        email: "",
        password: "",
        schoolName: "",
        schoolType: "Secundaria",
        evaluationPeriod: "Trimestre"
    });

    const handleChange = (e) => {
        setFormData({ ...formData, [e.target.name]: e.target.value });
        if (error) setError("");
    };

    const nextStep = () => {
        if (step === 1) {
            if (!formData.email.trim() || !formData.password) {
                setError("Por favor completa el correo y la contraseña.");
                return;
            }
            const domain = formData.email.trim().toLowerCase().split('@')[1];
            if (domain !== 'gmail.com' && domain !== 'iea.edu.mx') {
                setError("Solo se permiten correos @gmail.com o @iea.edu.mx");
                return;
            }
            if (formData.password.length < 6) {
                setError("La contraseña debe tener al menos 6 caracteres.");
                return;
            }
        }
        if (step === 2 && !formData.schoolName.trim()) {
            setError("El nombre oficial de la escuela es obligatorio.");
            return;
        }
        if (step === 3) {
            handleSubmit();
            return;
        }
        setStep(step + 1);
        setError("");
    };

    const prevStep = () => {
        setStep(step - 1);
        setError("");
    };

    const handleSubmit = async () => {
        setLoading(true);
        setError("");
        try {
            const response = await fetch(`${process.env.REACT_APP_API_URL || 'http://localhost:5000'}/api/register-school/register-institutional`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    ...formData,
                    email: formData.email.trim().toLowerCase(),
                    schoolName: formData.schoolName.trim(),
                })
            });

            const data = await response.json();
            if (!response.ok) {
                const detailedError = data.details ? `${data.msg || data.error}: ${data.details}` : (data.msg || data.error || "Error al registrar");
                throw new Error(detailedError);
            }

            if (data.url) {
                window.location.href = data.url;
            } else {
                navigate('/login?registered=trial');
            }
        } catch (err) {
            setError(err.message);
            setLoading(false);
        }
    };

    const handleKeyDown = (e) => {
        if (e.key === 'Enter' && !loading) {
            e.preventDefault();
            nextStep();
        }
    };

    const renderStep = () => {
        switch (step) {
            case 1:
                return (
                    <div className="reg-step fade-in">
                        <div className="reg-step-head">
                            <span className="reg-step-icon"><FaLock /></span>
                            <div>
                                <h3>Cuenta del Administrador</h3>
                                <p className="reg-step-desc">
                                    Usa un correo institucional o personal para administrar tu escuela.
                                </p>
                            </div>
                        </div>

                        <div className="reg-field-card">
                            <label htmlFor="reg-email">
                                <FaEnvelope className="reg-label-icon" /> Correo electrónico (Gmail o IEA.EDU.MX)
                            </label>
                            <input
                                id="reg-email"
                                type="email"
                                name="email"
                                value={formData.email}
                                onChange={handleChange}
                                onKeyDown={handleKeyDown}
                                placeholder="ejemplo@gmail.com o nombre@iea.edu.mx"
                                autoComplete="email"
                            />
                        </div>

                        <div className="reg-field-card">
                            <label htmlFor="reg-password">
                                <FaLock className="reg-label-icon" /> Contraseña Maestra
                            </label>
                            <input
                                id="reg-password"
                                type="password"
                                name="password"
                                value={formData.password}
                                onChange={handleChange}
                                onKeyDown={handleKeyDown}
                                placeholder="Crea una contraseña segura (mínimo 8 caracteres)"
                                autoComplete="new-password"
                            />
                        </div>
                    </div>
                );
            case 2:
                return (
                    <div className="reg-step fade-in">
                        <div className="reg-step-head">
                            <span className="reg-step-icon"><FaSchool /></span>
                            <div>
                                <h3>Datos de la Institución</h3>
                                <p className="reg-step-desc">
                                    Ingresa el nombre oficial de tu escuela para configurar tu espacio de trabajo.
                                </p>
                            </div>
                        </div>

                        <div className="reg-field-card">
                            <label htmlFor="reg-school-name">
                                <FaSchool className="reg-label-icon" /> Nombre Oficial de la Escuela
                            </label>
                            <input
                                id="reg-school-name"
                                type="text"
                                name="schoolName"
                                value={formData.schoolName}
                                onChange={handleChange}
                                onKeyDown={handleKeyDown}
                                placeholder="Ej: Escuela Secundaria General No. 9"
                            />
                        </div>
                    </div>
                );
            case 3:
                return (
                    <div className="reg-step fade-in">
                        <div className="reg-step-head">
                            <span className="reg-step-icon"><FaGraduationCap /></span>
                            <div>
                                <h3>Configuración Académica</h3>
                                <p className="reg-step-desc">
                                    Selecciona el nivel educativo y los periodos de evaluación iniciales.
                                </p>
                            </div>
                        </div>

                        <div className="reg-input-grid">
                            <div className="reg-field-card">
                                <label htmlFor="reg-school-type">
                                    <FaGraduationCap className="reg-label-icon" /> Nivel Educativo
                                </label>
                                <select
                                    id="reg-school-type"
                                    name="schoolType"
                                    value={formData.schoolType}
                                    onChange={handleChange}
                                >
                                    <option value="Primaria">Primaria</option>
                                    <option value="Secundaria">Secundaria</option>
                                    <option value="Preparatoria">Preparatoria</option>
                                    <option value="Universidad">Universidad</option>
                                </select>
                            </div>

                            <div className="reg-field-card">
                                <label htmlFor="reg-eval-period">
                                    <FaCalendarAlt className="reg-label-icon" /> Periodo de Evaluación
                                </label>
                                <select
                                    id="reg-eval-period"
                                    name="evaluationPeriod"
                                    value={formData.evaluationPeriod}
                                    onChange={handleChange}
                                >
                                    <option value="Parcial">Parciales / Periodos</option>
                                    <option value="Bimestre">Bimestral</option>
                                    <option value="Trimestre">Trimestral</option>
                                    <option value="Cuatrimestre">Cuatrimestral</option>
                                    <option value="Semestre">Semestral</option>
                                </select>
                            </div>
                        </div>

                        <div className="reg-trial-box fade-in">
                            <div className="reg-trial-title">
                                <FaCheckCircle />
                                <span>¡Acceso Inmediato Garantizado!</span>
                            </div>
                            <p className="reg-trial-text">
                                Al registrarte, tu institución obtendrá{' '}
                                <strong>3 días de PRUEBA GRATUITA</strong> con todas las funciones premium activas.
                            </p>
                            <div className="reg-trial-note">
                                Después del periodo de prueba, contacta a soporte para activar tu licencia.
                            </div>
                        </div>
                    </div>
                );
            default:
                return null;
        }
    };

    return (
        <div className="register-school-wrapper dark-theme">
            <DynamicBackground />
            <div className="register-card">
                <div className="wizard-header">
                    <div className="wizard-logo">
                        <FaGraduationCap className="wizard-logo-icon" />
                        <span>SCHOLARIS</span>
                    </div>
                    <p className="wizard-header-sub">Registro de Nueva Institución</p>

                    <div className="reg-stepper">
                        {STEP_LABELS.map((label, idx) => {
                            const num = idx + 1;
                            const isActive = step === num;
                            const isDone = step > num;
                            return (
                                <React.Fragment key={label}>
                                    <div className={`reg-stepper-item ${isActive ? 'active' : ''} ${isDone ? 'done' : ''}`}>
                                        <span className="reg-dot">{isDone ? '✓' : num}</span>
                                        <span className="reg-dot-label">{label}</span>
                                    </div>
                                    {num < STEP_LABELS.length && (
                                        <div className={`reg-line ${step > num ? 'active' : ''}`} />
                                    )}
                                </React.Fragment>
                            );
                        })}
                    </div>
                </div>

                <div className="wizard-body">
                    {error && (
                        <div className="reg-error-message">
                            <FaExclamationCircle />
                            <span>{error}</span>
                        </div>
                    )}
                    {renderStep()}
                </div>

                <div className="wizard-footer">
                    {step > 1 ? (
                        <button type="button" className="reg-nav-btn prev" onClick={prevStep} disabled={loading}>
                            <FaArrowLeft /> Atrás
                        </button>
                    ) : (
                        <span />
                    )}
                    <button
                        type="button"
                        className="reg-nav-btn next"
                        onClick={nextStep}
                        disabled={loading}
                    >
                        {step === 3
                            ? (loading ? "Iniciando Prueba..." : "Registrar e Iniciar Prueba (3 Días Gratis)")
                            : "Siguiente"}
                        {step !== 3 && <FaArrowRight />}
                    </button>
                </div>
            </div>
        </div>
    );
};

export default RegisterSchool;
