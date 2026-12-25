import React from 'react';
import './LandingPage.css';
import { useNavigate } from 'react-router-dom';
import { FaGraduationCap, FaSchool, FaUsers, FaArrowRight, FaHeadset } from 'react-icons/fa';
import DynamicBackground from '../COMPONENTE/DynamicBackground';
import ScholarisShowcase from '../COMPONENTE/ScholarisShowcase';

const LandingPage = ({ onOpenSupport }) => {
    const navigate = useNavigate();

    return (
        <div className="landing-container dark-theme">
            <DynamicBackground />
            
            {/* Hero Section */}
            <section className="hero-section" id="home">
                <div className="hero-content">
                    <h1>Gestión Escolar Inteligente</h1>
                    <p className="hero-description">
                        Controla asistencias, calificaciones y mantén una comunicación fluida
                        con padres de familia en una sola plataforma segura y en tiempo real.
                    </p>

                    <div className="cta-group">
                        <button className="cta-button secondary glass" onClick={() => navigate('/login')}>
                            <span className="cta-label">
                                <FaGraduationCap /> Portal de Mi Escuela
                            </span>
                            <span className="cta-arrow">ACCESO <FaArrowRight /></span>
                        </button>

                        <button className="cta-button secondary teal-dark" onClick={() => navigate('/portal-padres')}>
                            <span className="cta-label">
                                <FaUsers /> Portal de Padres
                            </span>
                            <span className="cta-arrow">ALUMNOS <FaArrowRight /></span>
                        </button>

                        <button className="cta-button primary" onClick={() => navigate('/register-school')}>
                            <span className="cta-label">
                                <FaSchool /> Registrar mi Escuela
                            </span>
                            <span className="cta-arrow">NUEVA ESCUELA <FaArrowRight /></span>
                        </button>
                    </div>
                </div>
            </section>

            {/* Interactive Animated Showcase Section */}
            <ScholarisShowcase />

            {/* Footer */}
            <footer className="landing-footer">
                <div className="footer-logo">
                    <FaGraduationCap />
                    <strong className="brand-name">SCHOLARIS</strong>
                </div>
                {onOpenSupport && (
                    <div className="footer-support-wrap">
                        <button type="button" className="footer-support-btn" onClick={onOpenSupport}>
                            <FaHeadset /> Soporte Técnico y Sugerencias
                        </button>
                    </div>
                )}
                <p className="footer-copy">© 2026 Scholaris. Todos los derechos reservados.</p>
            </footer>
        </div>
    );
};

export default LandingPage;
