import React, { useState, useEffect, useContext } from 'react';
import axios from 'axios';
import { FaHeadset, FaPaperPlane, FaTimes } from 'react-icons/fa';
import { AuthContext } from '../PAGINA/AuthContext';
import { useNotification } from './NotificationContext';
import './SuggestionModal.css';

const API_URL = process.env.REACT_APP_API_URL || 'http://localhost:5000';

const SuggestionModal = ({ isOpen, onClose }) => {
    const { user } = useContext(AuthContext);
    const { addNotification, showAlert } = useNotification();

    const [nombre, setNombre] = useState('');
    const [email, setEmail] = useState('');
    const [tipo, setTipo] = useState('Soporte Técnico');
    const [mensaje, setMensaje] = useState('');
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        if (isOpen) {
            setNombre(prev => prev || user?.nombre || '');
            setEmail(prev => prev || user?.email || '');
        }
    }, [isOpen, user]);

    const notify = (msg, type = 'info') => {
        if (showAlert) showAlert(msg, type === 'error' ? 'danger' : type);
        else if (addNotification) addNotification(msg, type);
    };

    const handleSend = async (e) => {
        e.preventDefault();
        if (!nombre.trim() || !email.trim() || !mensaje.trim()) {
            notify('Por favor completa todos los campos obligatorios.', 'warning');
            return;
        }
        if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
            notify('Ingresa un correo electrónico válido.', 'warning');
            return;
        }

        setLoading(true);
        try {
            const token = localStorage.getItem('token');
            const headers = token ? { Authorization: `Bearer ${token}` } : {};

            const res = await axios.post(
                `${API_URL}/api/suggestions`,
                {
                    nombre: nombre.trim(),
                    email: email.trim().toLowerCase(),
                    tipo,
                    mensaje: mensaje.trim(),
                    content: mensaje.trim(),
                },
                { headers }
            );

            notify(
                res.data?.msg || '¡Gracias! Recibimos tu mensaje y te enviamos confirmación por correo.',
                'success'
            );
            setMensaje('');
            if (!user) {
                setNombre('');
                setEmail('');
            }
            onClose();
        } catch (error) {
            console.error(error);
            notify(error.response?.data?.msg || 'Error al enviar tu mensaje. Intenta nuevamente.', 'error');
        } finally {
            setLoading(false);
        }
    };

    if (!isOpen) return null;

    return (
        <div className="suggestion-modal-overlay" onClick={(e) => { if (e.target === e.currentTarget && !loading) onClose(); }}>
            <div className="suggestion-modal">
                <div className="suggestion-modal-header">
                    <div className="suggestion-modal-title">
                        <FaHeadset className="suggestion-title-icon" />
                        <div>
                            <h2>Soporte Técnico y Sugerencias</h2>
                            <p>Escríbenos y te responderemos directamente a tu correo electrónico.</p>
                        </div>
                    </div>
                    <button type="button" className="suggestion-close-btn" onClick={onClose} disabled={loading} aria-label="Cerrar">
                        <FaTimes />
                    </button>
                </div>

                <form onSubmit={handleSend} className="suggestion-form">
                    <div className="suggestion-field-row">
                        <div className="suggestion-field">
                            <label htmlFor="support-nombre">Nombre</label>
                            <input
                                id="support-nombre"
                                type="text"
                                placeholder="Tu nombre completo"
                                value={nombre}
                                onChange={(e) => setNombre(e.target.value)}
                                disabled={loading}
                                required
                            />
                        </div>
                        <div className="suggestion-field">
                            <label htmlFor="support-email">Correo electrónico</label>
                            <input
                                id="support-email"
                                type="email"
                                placeholder="tu@correo.com"
                                value={email}
                                onChange={(e) => setEmail(e.target.value)}
                                disabled={loading}
                                required
                            />
                        </div>
                    </div>

                    <div className="suggestion-field">
                        <label htmlFor="support-tipo">Tipo de solicitud</label>
                        <div className="support-type-pills">
                            {['Soporte Técnico', 'Sugerencia', 'Mantenimiento'].map((option) => (
                                <button
                                    key={option}
                                    type="button"
                                    className={`support-type-pill ${tipo === option ? 'active' : ''}`}
                                    onClick={() => setTipo(option)}
                                    disabled={loading}
                                >
                                    {option}
                                </button>
                            ))}
                        </div>
                    </div>

                    <div className="suggestion-field">
                        <label htmlFor="support-mensaje">Mensaje</label>
                        <textarea
                            id="support-mensaje"
                            placeholder="Cuéntanos en qué podemos ayudarte, el error que encontraste o tu sugerencia..."
                            value={mensaje}
                            onChange={(e) => setMensaje(e.target.value)}
                            disabled={loading}
                            required
                        />
                    </div>

                    <div className="actions">
                        <button type="button" className="btn-cancel" onClick={onClose} disabled={loading}>
                            Cancelar
                        </button>
                        <button
                            type="submit"
                            className="btn-send"
                            disabled={loading || !nombre.trim() || !email.trim() || !mensaje.trim()}
                        >
                            <FaPaperPlane /> {loading ? 'Enviando...' : 'Enviar mensaje'}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
};

export default SuggestionModal;
