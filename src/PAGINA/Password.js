import React, { useState, useEffect, useContext } from "react";
import { useNavigate } from "react-router-dom";
import axios from "axios";
import { FaEnvelope, FaKey, FaLock, FaCheckCircle, FaArrowLeft, FaRedo } from "react-icons/fa";
import { AuthContext } from "./AuthContext";
import { useNotification } from "../COMPONENTE/NotificationContext";
import DynamicBackground from "../COMPONENTE/DynamicBackground";
import LoadingOverlay from "../COMPONENTE/LoadingOverlay";
import "./Password.css";

const API_URL = process.env.REACT_APP_API_URL || "http://localhost:5000";

function Password() {
  const { login } = useContext(AuthContext);
  const { showAlert } = useNotification();
  const navigate = useNavigate();

  // Paso 1: Correo | Paso 2: Código OTP 6 dígitos | Paso 3: Nueva contraseña
  const [step, setStep] = useState(1);
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [resetToken, setResetToken] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [message, setMessage] = useState("");
  const [isError, setIsError] = useState(false);
  const [loading, setLoading] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);

  // Temporizador para reenvío de código
  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setInterval(() => {
      setResendCooldown((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [resendCooldown]);

  const requestOtp = async (isResend = false) => {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !/^\S+@\S+\.\S+$/.test(cleanEmail)) {
      setIsError(true);
      setMessage("Por favor ingresa un correo electrónico válido.");
      return;
    }

    setLoading(true);
    setMessage("");
    setIsError(false);

    try {
      const res = await axios.post(`${API_URL}/auth/forgot-password`, { email: cleanEmail });
      setEmail(cleanEmail);
      setResendCooldown(res.data.cooldown || 60);
      setMessage(res.data.msg);
      if (isResend) {
        setCode("");
        showAlert("Se envió un nuevo código de 6 dígitos a tu correo.", "success");
      } else {
        setStep(2);
      }
    } catch (err) {
      const retryAfter = err.response?.data?.retryAfter;
      if (retryAfter) {
        setResendCooldown(retryAfter);
      }
      setIsError(true);
      setMessage(err.response?.data?.msg || "No se pudo enviar el correo. Intenta nuevamente.");
    } finally {
      setLoading(false);
    }
  };

  const handleSendOtp = async (e) => {
    e.preventDefault();
    await requestOtp(false);
  };

  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    const cleanCode = code.replace(/\D/g, "").trim();
    if (cleanCode.length !== 6) {
      setIsError(true);
      setMessage("El código debe tener exactamente 6 dígitos.");
      return;
    }

    setLoading(true);
    setMessage("");
    setIsError(false);

    try {
      const res = await axios.post(`${API_URL}/auth/verify-reset-otp`, {
        email,
        code: cleanCode,
      });
      setCode(cleanCode);
      setResetToken(res.data.resetToken);
      setMessage(res.data.msg);
      setStep(3);
    } catch (err) {
      setIsError(true);
      setMessage(err.response?.data?.msg || "Código incorrecto o expirado.");
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    setMessage("");
    setIsError(false);

    if (newPassword.length < 6) {
      setIsError(true);
      setMessage("La nueva contraseña debe tener al menos 6 caracteres.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setIsError(true);
      setMessage("Las contraseñas no coinciden. Verifica ambos campos.");
      return;
    }

    setLoading(true);
    try {
      const res = await axios.post(`${API_URL}/auth/reset-password`, {
        email,
        code,
        resetToken,
        newPassword,
        confirmPassword,
      });
      showAlert(res.data.msg || "¡Contraseña actualizada correctamente!", "success");
      navigate("/login?reset=success");
    } catch (err) {
      setIsError(true);
      setMessage(err.response?.data?.msg || "Error al restablecer la contraseña.");
    } finally {
      setLoading(false);
    }
  };

  const handleSkipAndEnter = async () => {
    setLoading(true);
    setMessage("");
    setIsError(false);

    try {
      const res = await axios.post(`${API_URL}/auth/verify-otp-login`, {
        email,
        code,
        resetToken,
      });

      if (!res.data?.token || !res.data?.user) {
        setIsError(true);
        setMessage("No se recibió una sesión válida del servidor. Inténtalo de nuevo.");
        return;
      }

      login(res.data.user, res.data.token);
      showAlert(
        res.data.msg || `¡Bienvenido de nuevo, ${res.data.user.nombre.split(" ")[0]}!`,
        "success"
      );

      switch (res.data.user.role) {
        case "superadmin":
          navigate("/manager-dashboard", { replace: true });
          break;
        case "admin":
        case "profesor":
          navigate("/", { replace: true });
          break;
        default:
          navigate("/perfil", { replace: true });
          break;
      }
    } catch (err) {
      setIsError(true);
      setMessage(
        err.response?.data?.msg ||
          "No pudimos iniciar tu sesión automáticamente. Solicita un nuevo código."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="password-wrapper dark-theme">
      {loading && <LoadingOverlay message="Procesando solicitud..." />}
      <DynamicBackground />

      <div className="password-container glass">
        <div className="otp-step-indicator">
          <span className={`step-dot ${step >= 1 ? "active" : ""}`}>1</span>
          <span className={`step-line ${step >= 2 ? "active" : ""}`} />
          <span className={`step-dot ${step >= 2 ? "active" : ""}`}>2</span>
          <span className={`step-line ${step >= 3 ? "active" : ""}`} />
          <span className={`step-dot ${step >= 3 ? "active" : ""}`}>3</span>
        </div>

        {step === 1 && (
          <>
            <div className="password-icon-badge">
              <FaEnvelope />
            </div>
            <h2>Recuperar Contraseña</h2>
            <p className="password-subtitle">
              Ingresa tu correo electrónico registrado y te enviaremos un código de 6 dígitos para verificar tu identidad.
            </p>
            <form onSubmit={handleSendOtp}>
              <div className="form-group">
                <label htmlFor="reset-email">Correo electrónico</label>
                <input
                  id="reset-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="ejemplo@correo.com"
                  required
                  autoComplete="email"
                />
              </div>
              <button type="submit" className="password-primary-btn" disabled={loading}>
                {loading ? "Enviando código..." : "Enviar código"}
              </button>
            </form>
          </>
        )}

        {step === 2 && (
          <>
            <div className="password-icon-badge">
              <FaKey />
            </div>
            <h2>Verificar Código</h2>
            <p className="password-subtitle">
              Ingresa el código de 6 dígitos que enviamos a <strong>{email}</strong>. Expira en 10 minutos.
            </p>
            <form onSubmit={handleVerifyOtp}>
              <div className="form-group">
                <label htmlFor="reset-otp">Código de 6 dígitos</label>
                <input
                  id="reset-otp"
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  className="otp-code-input"
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  placeholder="000000"
                  required
                  autoComplete="one-time-code"
                />
              </div>
              <button type="submit" className="password-primary-btn" disabled={loading || code.length !== 6}>
                {loading ? "Verificando..." : "Validar código"}
              </button>
            </form>

            <div className="resend-row">
              <button
                type="button"
                className="resend-btn"
                disabled={loading || resendCooldown > 0}
                onClick={() => requestOtp(true)}
              >
                <FaRedo />{" "}
                {resendCooldown > 0
                  ? `Reenviar código en ${resendCooldown}s`
                  : "Reenviar código"}
              </button>
              <button
                type="button"
                className="change-email-btn"
                onClick={() => {
                  setStep(1);
                  setCode("");
                  setMessage("");
                  setIsError(false);
                }}
              >
                Cambiar correo
              </button>
            </div>
          </>
        )}

        {step === 3 && (
          <>
            <div className="password-icon-badge verified">
              <FaCheckCircle />
            </div>
            <h2>Nueva Contraseña</h2>
            <p className="password-subtitle">
              ¡Código verificado! Establece una nueva contraseña segura para <strong>{email}</strong>.
            </p>
            <form onSubmit={handleResetPassword}>
              <div className="form-group">
                <label htmlFor="new-password">
                  <FaLock style={{ marginRight: 6 }} />
                  Nueva contraseña
                </label>
                <input
                  id="new-password"
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Mínimo 6 caracteres"
                  minLength={6}
                  required
                  autoComplete="new-password"
                />
              </div>
              <div className="form-group">
                <label htmlFor="confirm-password">
                  <FaLock style={{ marginRight: 6 }} />
                  Confirmar contraseña
                </label>
                <input
                  id="confirm-password"
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Repite tu nueva contraseña"
                  minLength={6}
                  required
                  autoComplete="new-password"
                />
              </div>
              <button type="submit" className="password-primary-btn" disabled={loading}>
                {loading ? "Guardando..." : "Guardar nueva contraseña"}
              </button>
              <button
                type="button"
                className="password-secondary-btn"
                onClick={handleSkipAndEnter}
                disabled={loading}
              >
                {loading ? "Ingresando..." : "Saltar y entrar a mi cuenta"}
              </button>
            </form>
          </>
        )}

        {message && (
          <p className={`message ${isError ? "error" : "success"}`}>{message}</p>
        )}

        <div className="back-link-wrapper">
          <a
            href="/login"
            onClick={(e) => {
              e.preventDefault();
              navigate("/login");
            }}
            className="back-to-login"
          >
            <FaArrowLeft /> Regresar al Login
          </a>
        </div>
      </div>
    </div>
  );
}

export default Password;
