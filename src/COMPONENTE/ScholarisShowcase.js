import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
    LuChartColumn,
    LuClipboardCheck,
    LuCloud,
    LuSmartphone,
    LuCircleCheck,
    LuBell,
    LuShieldCheck,
    LuClock,
    LuFileCheck,
    LuUsers,
    LuLock,
    LuTrendingUp,
    LuCheck
} from 'react-icons/lu';
import './ScholarisShowcase.css';

const AUTO_ROTATE_MS = 4800;

const PILLARS = [
    {
        id: 'calificaciones',
        title: 'Control de Calificaciones',
        description:
            'Genera boletas y sábanas de resultados automáticamente con el periodo de evaluación que tu escuela elija.',
        badge: 'Evaluación automatizada',
        Icon: LuChartColumn,
    },
    {
        id: 'asistencia',
        title: 'Listas de Asistencia',
        description:
            'Pase de lista ágil por grupo y asignatura para monitorear puntualidad, faltas y retardos en tiempo real.',
        badge: 'Registro en vivo',
        Icon: LuClipboardCheck,
    },
    {
        id: 'cloud',
        title: 'Infraestructura Cloud y Portal de Papás',
        description:
            'Información cifrada en la nube y sincronizada al instante para que directivos, docentes y padres consulten desde cualquier celular.',
        badge: 'Acceso seguro 24/7',
        Icon: LuCloud,
    },
];

const GRADE_ROWS = [
    { subject: 'Matemáticas', score: '9.6', scale: 0.96 },
    { subject: 'Español', score: '9.2', scale: 0.92 },
    { subject: 'Ciencias', score: '9.8', scale: 0.98 },
    { subject: 'Historia', score: '9.0', scale: 0.90 },
];

const ATTENDANCE_STUDENTS = [
    { name: 'Sofía Ramírez', finalStatus: 'presente', time: '07:58' },
    { name: 'Mateo Hernández', finalStatus: 'presente', time: '07:59' },
    { name: 'Valentina Cruz', finalStatus: 'retardo', time: '08:06' },
    { name: 'Diego Morales', finalStatus: 'presente', time: '07:57' },
];

const ScholarisShowcase = () => {
    const [activeIndex, setActiveIndex] = useState(0);
    const [isVisible, setIsVisible] = useState(false);
    const [isHoverPaused, setIsHoverPaused] = useState(false);
    const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
    const [attendanceStep, setAttendanceStep] = useState(ATTENDANCE_STUDENTS.length);

    const sectionRef = useRef(null);
    const stageRef = useRef(null);
    const rafIdRef = useRef(null);
    const canHoverRef = useRef(false);

    // Detectar prefers-reduced-motion y si el dispositivo soporta puntero fino (no táctil)
    useEffect(() => {
        if (typeof window === 'undefined' || !window.matchMedia) return;

        const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
        const hoverQuery = window.matchMedia('(hover: hover) and (pointer: fine)');

        setPrefersReducedMotion(motionQuery.matches);
        canHoverRef.current = hoverQuery.matches;

        const handleMotionChange = (e) => setPrefersReducedMotion(e.matches);
        const handleHoverChange = (e) => {
            canHoverRef.current = e.matches;
            if (!e.matches && stageRef.current) {
                stageRef.current.style.setProperty('--tilt-x', '0deg');
                stageRef.current.style.setProperty('--tilt-y', '0deg');
            }
        };

        if (motionQuery.addEventListener) {
            motionQuery.addEventListener('change', handleMotionChange);
            hoverQuery.addEventListener('change', handleHoverChange);
        } else {
            motionQuery.addListener(handleMotionChange);
            hoverQuery.addListener(handleHoverChange);
        }

        return () => {
            if (motionQuery.removeEventListener) {
                motionQuery.removeEventListener('change', handleMotionChange);
                hoverQuery.removeEventListener('change', handleHoverChange);
            } else {
                motionQuery.removeListener(handleMotionChange);
                hoverQuery.removeListener(handleHoverChange);
            }
        };
    }, []);

    // IntersectionObserver: solo animar / rotar cuando la sección esté en pantalla
    useEffect(() => {
        const node = sectionRef.current;
        if (!node || typeof IntersectionObserver === 'undefined') {
            setIsVisible(true);
            return;
        }

        const observer = new IntersectionObserver(
            ([entry]) => {
                setIsVisible(entry.isIntersecting);
            },
            { threshold: 0.2 }
        );

        observer.observe(node);
        return () => observer.disconnect();
    }, []);

    // Rotación automática cada 4.8s (pausada fuera de vista, en hover o con reduced-motion)
    useEffect(() => {
        if (!isVisible || isHoverPaused || prefersReducedMotion) return;

        const interval = setInterval(() => {
            setActiveIndex((prev) => (prev + 1) % PILLARS.length);
        }, AUTO_ROTATE_MS);

        return () => clearInterval(interval);
    }, [isVisible, isHoverPaused, prefersReducedMotion, activeIndex]);

    // Secuencia en vivo para la escena de Listas de Asistencia
    useEffect(() => {
        if (activeIndex !== 1) return;

        if (prefersReducedMotion || !isVisible) {
            setAttendanceStep(ATTENDANCE_STUDENTS.length);
            return;
        }

        setAttendanceStep(0);
        const timers = ATTENDANCE_STUDENTS.map((_, idx) =>
            setTimeout(() => {
                setAttendanceStep(idx + 1);
            }, 320 + idx * 520)
        );

        return () => timers.forEach(clearTimeout);
    }, [activeIndex, isVisible, prefersReducedMotion]);

    // Tilt 3D suave SOLO en escritorio (actualiza CSS vars vía rAF sin re-renders de React)
    const handleStageMouseMove = useCallback(
        (e) => {
            if (!canHoverRef.current || prefersReducedMotion || !stageRef.current) return;
            const rect = stageRef.current.getBoundingClientRect();
            const relX = (e.clientX - rect.left) / rect.width - 0.5;
            const relY = (e.clientY - rect.top) / rect.height - 0.5;

            if (rafIdRef.current) cancelAnimationFrame(rafIdRef.current);
            rafIdRef.current = requestAnimationFrame(() => {
                if (!stageRef.current) return;
                const tiltY = (relX * 9).toFixed(2);
                const tiltX = (-relY * 7).toFixed(2);
                stageRef.current.style.setProperty('--tilt-x', `${tiltX}deg`);
                stageRef.current.style.setProperty('--tilt-y', `${tiltY}deg`);
            });
        },
        [prefersReducedMotion]
    );

    const handleStageMouseLeave = useCallback(() => {
        if (rafIdRef.current) cancelAnimationFrame(rafIdRef.current);
        if (stageRef.current) {
            stageRef.current.style.setProperty('--tilt-x', '0deg');
            stageRef.current.style.setProperty('--tilt-y', '0deg');
        }
    }, []);

    useEffect(() => {
        return () => {
            if (rafIdRef.current) cancelAnimationFrame(rafIdRef.current);
        };
    }, []);

    const handleSelectPillar = (idx) => {
        setActiveIndex(idx);
    };

    const handleCardMouseEnter = (idx) => {
        if (!canHoverRef.current) return;
        setIsHoverPaused(true);
        setActiveIndex(idx);
    };

    const handleCardMouseLeave = () => {
        if (!canHoverRef.current) return;
        setIsHoverPaused(false);
    };

    // Contadores dinámicos para escena de asistencia
    const checkedStudents = ATTENDANCE_STUDENTS.slice(0, attendanceStep);
    const presentesCount = checkedStudents.filter((s) => s.finalStatus === 'presente').length;
    const retardosCount = checkedStudents.filter((s) => s.finalStatus === 'retardo').length;

    const shouldAnimate = isVisible && !prefersReducedMotion;
    const activePillar = PILLARS[activeIndex];

    return (
        <section
            className={`scholaris-showcase ${shouldAnimate ? 'is-animating' : 'is-static'}`}
            id="gestion"
            ref={sectionRef}
        >
            <div className="showcase-inner">
                {/* Encabezado */}
                <header className="showcase-header">
                    <span className="showcase-eyebrow">
                        <LuShieldCheck className="eyebrow-icon" />
                        ECOSISTEMA SCHOLARIS
                    </span>
                    <h2 className="showcase-title">TODO LO QUE TU INSTITUCIÓN NECESITA</h2>
                    <p className="showcase-subtitle">
                        La plataforma todo-en-uno para gestionar calificaciones, asistencia y
                        comunicación escolar desde cualquier lugar.
                    </p>
                </header>

                {/* Grid interactivo: Mockup 2D/3D + 3 pilares conectados */}
                <div className="showcase-layout">
                    {/* Escena central animada */}
                    <div
                        className="showcase-stage-column"
                        onMouseEnter={() => {
                            if (canHoverRef.current) setIsHoverPaused(true);
                        }}
                        onMouseLeave={() => {
                            handleStageMouseLeave();
                            if (canHoverRef.current) setIsHoverPaused(false);
                        }}
                        onMouseMove={handleStageMouseMove}
                    >
                        <div className="showcase-stage-3d" ref={stageRef}>
                            {/* Fondo decorativo sutil con gradiente estático (sin blur animado) */}
                            <div className="stage-ambient-glow" aria-hidden="true" />

                            {/* Ventana principal del dashboard flotante */}
                            <div className="mockup-window">
                                <div className="mockup-topbar">
                                    <div className="mockup-dots" aria-hidden="true">
                                        <span />
                                        <span />
                                        <span />
                                    </div>
                                    <div className="mockup-breadcrumb">
                                        <span>Scholaris</span>
                                        <span className="breadcrumb-sep">/</span>
                                        <strong className="breadcrumb-active">{activePillar.title}</strong>
                                    </div>
                                    <div className="mockup-live-pill">
                                        <span className="live-dot" />
                                        <span>En línea</span>
                                    </div>
                                </div>

                                {/* Contenedor de escenas con transición por transform + opacity */}
                                <div className="mockup-scene-viewport">
                                    {/* ESCENA 1: CONTROL DE CALIFICACIONES */}
                                    <div
                                        key={activeIndex === 0 ? 'grades-active' : 'grades-idle'}
                                        className={`mockup-scene scene-grades ${activeIndex === 0 ? 'active' : ''}`}
                                        aria-hidden={activeIndex !== 0}
                                    >
                                        <div className="scene-header-bar">
                                            <div>
                                                <span className="scene-tag">Grupo 3°A · Trimestre 2</span>
                                                <h3>Boleta de Evaluación</h3>
                                            </div>
                                            <div className="avg-metric-chip">
                                                <LuTrendingUp />
                                                <span>Promedio 9.4</span>
                                            </div>
                                        </div>

                                        <div className="grades-list">
                                            {GRADE_ROWS.map((row, i) => (
                                                <div
                                                    key={row.subject}
                                                    className="grade-row"
                                                    style={{ '--row-delay': `${i * 110}ms` }}
                                                >
                                                    <div className="grade-row-meta">
                                                        <span className="grade-subject">{row.subject}</span>
                                                        <span className="grade-value">{row.score}</span>
                                                    </div>
                                                    <div className="grade-track">
                                                        <div
                                                            className="grade-fill"
                                                            style={{ '--bar-scale': row.scale }}
                                                        />
                                                    </div>
                                                </div>
                                            ))}
                                        </div>

                                        <div className="boleta-stamp">
                                            <LuFileCheck className="stamp-icon" />
                                            <div>
                                                <strong>Boleta lista</strong>
                                                <span>Cálculo y corte oficial completado</span>
                                            </div>
                                        </div>
                                    </div>

                                    {/* ESCENA 2: LISTAS DE ASISTENCIA */}
                                    <div
                                        className={`mockup-scene scene-attendance ${activeIndex === 1 ? 'active' : ''}`}
                                        aria-hidden={activeIndex !== 1}
                                    >
                                        <div className="scene-header-bar">
                                            <div>
                                                <span className="scene-tag">Grupo 2°B · Hoy 08:00</span>
                                                <h3>Pase de Lista Rápido</h3>
                                            </div>
                                            <div className="attendance-counters">
                                                <span className="counter-chip present">
                                                    <LuCircleCheck /> {presentesCount}
                                                </span>
                                                <span className="counter-chip late">
                                                    <LuClock /> {retardosCount}
                                                </span>
                                            </div>
                                        </div>

                                        <div className="attendance-list">
                                            {ATTENDANCE_STUDENTS.map((student, idx) => {
                                                const isMarked = idx < attendanceStep;
                                                const statusClass = !isMarked
                                                    ? 'pending'
                                                    : student.finalStatus === 'retardo'
                                                    ? 'late'
                                                    : 'present';

                                                return (
                                                    <div key={student.name} className={`attendance-row ${statusClass}`}>
                                                        <div className="student-identity">
                                                            <span className="student-avatar">
                                                                {student.name.charAt(0)}
                                                            </span>
                                                            <div>
                                                                <span className="student-name">{student.name}</span>
                                                                <span className="student-time">
                                                                    {isMarked ? `Registrado ${student.time}` : 'Esperando registro...'}
                                                                </span>
                                                            </div>
                                                        </div>
                                                        <span className={`attendance-pill ${statusClass}`}>
                                                            {!isMarked && 'Pendiente'}
                                                            {isMarked && student.finalStatus === 'presente' && (
                                                                <>
                                                                    <LuCheck /> Presente
                                                                </>
                                                            )}
                                                            {isMarked && student.finalStatus === 'retardo' && (
                                                                <>
                                                                    <LuClock /> Retardo
                                                                </>
                                                            )}
                                                        </span>
                                                    </div>
                                                );
                                            })}
                                        </div>

                                        <div className="attendance-summary-bar">
                                            <LuUsers />
                                            <span>
                                                {attendanceStep}/{ATTENDANCE_STUDENTS.length} alumnos capturados
                                            </span>
                                        </div>
                                    </div>

                                    {/* ESCENA 3: INFRAESTRUCTURA CLOUD Y PORTAL DE PAPÁS */}
                                    <div
                                        key={activeIndex === 2 ? 'cloud-active' : 'cloud-idle'}
                                        className={`mockup-scene scene-cloud ${activeIndex === 2 ? 'active' : ''}`}
                                        aria-hidden={activeIndex !== 2}
                                    >
                                        <div className="cloud-flow-grid">
                                            {/* Nodo Cloud */}
                                            <div className="cloud-hub-card">
                                                <div className="cloud-icon-ring">
                                                    <LuCloud className="cloud-main-icon" />
                                                </div>
                                                <div className="cloud-hub-copy">
                                                    <strong>Scholaris Cloud</strong>
                                                    <span>Respaldo cifrado en tiempo real</span>
                                                </div>
                                                <div className="cloud-security-tag">
                                                    <LuLock /> Verificación OTP
                                                </div>
                                            </div>

                                            {/* Canal de sincronización animado (transform + opacity) */}
                                            <div className="cloud-sync-link" aria-hidden="true">
                                                <span className="sync-line" />
                                                <span className="sync-packet packet-1" />
                                                <span className="sync-packet packet-2" />
                                            </div>

                                            {/* Vista de celular (Portal de Papás) */}
                                            <div className="parent-phone-card">
                                                <div className="phone-header">
                                                    <LuSmartphone />
                                                    <span>Portal de Papás</span>
                                                </div>
                                                <div className="phone-notif-card">
                                                    <div className="phone-notif-icon">
                                                        <LuBell />
                                                    </div>
                                                    <div>
                                                        <strong>Actualización escolar</strong>
                                                        <span>Boleta y asistencia disponibles</span>
                                                    </div>
                                                </div>
                                                <div className="phone-metrics">
                                                    <div className="phone-metric">
                                                        <span>Promedio</span>
                                                        <strong>9.5</strong>
                                                    </div>
                                                    <div className="phone-metric">
                                                        <span>Asistencia</span>
                                                        <strong>98%</strong>
                                                    </div>
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            {/* Tarjeta flotante secundaria en capa 3D (solo escritorio) */}
                            <div className="stage-floating-badge" aria-hidden="true">
                                <LuShieldCheck className="floating-badge-icon" />
                                <div>
                                    <strong>Acceso multiplataforma</strong>
                                    <span>Web y celular sincronizados</span>
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* 3 Tarjetas interactivas conectadas */}
                    <div className="showcase-cards-column" role="tablist" aria-label="Funciones principales de Scholaris">
                        {PILLARS.map((pillar, idx) => {
                            const Icon = pillar.Icon;
                            const isActive = activeIndex === idx;

                            return (
                                <button
                                    key={pillar.id}
                                    type="button"
                                    role="tab"
                                    aria-selected={isActive}
                                    className={`pillar-card ${isActive ? 'active' : ''}`}
                                    onClick={() => handleSelectPillar(idx)}
                                    onMouseEnter={() => handleCardMouseEnter(idx)}
                                    onMouseLeave={handleCardMouseLeave}
                                >
                                    <div className="pillar-card-head">
                                        <span className="pillar-icon-box">
                                            <Icon />
                                        </span>
                                        <span className="pillar-badge">{pillar.badge}</span>
                                    </div>
                                    <h3 className="pillar-title">{pillar.title}</h3>
                                    <p className="pillar-desc">{pillar.description}</p>

                                    {/* Barra de progreso GPU-only (scaleX) */}
                                    <div className="pillar-progress-track" aria-hidden="true">
                                        {isActive && (
                                            <span
                                                key={`prog-${activeIndex}`}
                                                className={`pillar-progress-bar ${
                                                    !shouldAnimate || isHoverPaused ? 'paused' : ''
                                                }`}
                                                style={{ '--duration': `${AUTO_ROTATE_MS}ms` }}
                                            />
                                        )}
                                    </div>
                                </button>
                            );
                        })}
                    </div>
                </div>
            </div>
        </section>
    );
};

export default ScholarisShowcase;
