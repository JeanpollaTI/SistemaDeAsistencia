import React, { useState, useContext, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { AuthContext } from "./AuthContext";
import { useNotification } from "../COMPONENTE/NotificationContext";
import DynamicBackground from "../COMPONENTE/DynamicBackground";
import LoadingOverlay from "../COMPONENTE/LoadingOverlay";
import "./Login.css";

// La URL de la API se obtiene de las variables de entorno para flexibilidad
const API_URL = process.env.REACT_APP_API_URL || "http://localhost:5000";

function Login() {
    const { login } = useContext(AuthContext);
    const { showAlert } = useNotification();

    const [identifier, setIdentifier] = useState("");
    const [password, setPassword] = useState("");
    const [loading, setLoading] = useState(false);
    const navigate = useNavigate();
    const queryParams = new URLSearchParams(window.location.search);
    const registered = queryParams.get("registered");

    useEffect(() => {
        if (registered === "trial") {
            showAlert("¡Registro exitoso! Tu prueba gratuita de 3 días ha comenzado. Inicia sesión para empezar.", "success");
        }
        if (queryParams.get("expired") === "true") {
            showAlert("Su sesión ha expirado por seguridad. Por favor, ingrese de nuevo.", "warning");
        }
        if (queryParams.get("reset") === "success") {
            showAlert("¡Contraseña actualizada correctamente! Ahora puedes iniciar sesión con tu nueva contraseña.", "success");
        }
    }, [registered, showAlert]);

    const handleLogin = async (e) => {
        e.preventDefault();
        setLoading(true);

        if (!identifier || !password) {
            showAlert("Por favor, ingresa tu correo/teléfono y contraseña.", "warning");
            setLoading(false);
            return;
        }

        try {
            const res = await fetch(`${API_URL}/auth/login`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    identifier: identifier.toLowerCase(),
                    password,
                }),
            });

            const data = await res.json();

            if (!res.ok) {
                showAlert(data.msg || data.error || "Credenciales incorrectas. Por favor, verifica tus datos.", "danger");
                setLoading(false);
                return;
            }

            if (!data.token || !data.user) {
                showAlert("Login fallido: no se recibió una respuesta válida del servidor.", "danger");
                setLoading(false);
                return;
            }

            login(data.user, data.token);
            showAlert(`¡Bienvenido de nuevo, ${data.user.nombre.split(' ')[0]}!`, "success");

            switch (data.user.role) {
                case "admin":
                case "profesor":
                    navigate("/");
                    break;
                default:
                    navigate("/perfil");
                    break;
            }
        } catch (err) {
            console.error("Error en la petición de login:", err);
            showAlert("No se pudo conectar con el servidor. Inténtalo más tarde.", "danger");
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="login-wrapper dark-theme">
            {loading && <LoadingOverlay message="Iniciando Sesión..." />}
            <DynamicBackground />
            <div className="login-container glass">
                <h2>Iniciar Sesión</h2>
                <form onSubmit={handleLogin} noValidate>
                    <div className="form-group">
                        <label htmlFor="identifier">Correo o Teléfono</label>
                        <input
                            id="identifier"
                            type="text"
                            value={identifier}
                            onChange={(e) => setIdentifier(e.target.value)}
                            placeholder="Ingresa tu correo o teléfono"
                            required
                            autoComplete="username"
                        />
                    </div>
                    <div className="form-group">
                        <label htmlFor="password">Contraseña</label>
                        <input
                            id="password"
                            type="password"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            placeholder="Ingresa tu contraseña"
                            required
                            autoComplete="current-password"
                        />
                    </div>
                    <button type="submit" className="login-btn" disabled={loading}>
                        {loading ? "Ingresando..." : "Iniciar Sesión"}
                    </button>

                    <div className="login-aux-links">
                        <button
                            type="button"
                            className="forgot-password-link"
                            onClick={() => navigate("/forgot-password")}
                        >
                            ¿Olvidaste tu contraseña?
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}

export default Login;
