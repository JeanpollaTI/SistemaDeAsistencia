import express from "express";
import Grupo from "../models/Grupo.js";
import Calificacion from "../models/Calificacion.js";
import Asistencia from "../models/Asistencia.js";
import School from "../models/School.js";
import OtpCode from "../models/OtpCode.js";
import { sendOtpEmail, maskEmail } from "../utils/sendEmail.js";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";

const router = express.Router();

const OTP_EXPIRATION_MS = 10 * 60 * 1000; // 10 minutos
const OTP_RESEND_COOLDOWN_MS = 60 * 1000; // 60 segundos
const OTP_MAX_ATTEMPTS = 5;

const normalizePhone = (value = "") => String(value).replace(/\D/g, "");

const phonesMatch = (stored = "", input = "") => {
  const sDigits = normalizePhone(stored);
  const iDigits = normalizePhone(input);
  if (sDigits && iDigits) {
    return sDigits === iDigits;
  }
  return String(stored).trim().toLowerCase() === String(input).trim().toLowerCase();
};

const formatAlumnoSummary = (alumno, grupo, school) => ({
  id: alumno._id,
  nombre: `${alumno.nombre} ${alumno.apellidoPaterno || ""} ${alumno.apellidoMaterno || ""}`.trim(),
  matricula: alumno.matricula,
  grupo: grupo.nombre,
  escuela: school?.name || "Institución Educativa",
  emailMasked: alumno.emailPadre ? maskEmail(alumno.emailPadre) : "",
  emailVerificado: Boolean(alumno.emailPadreVerificado),
});

const findAlumnoByMatricula = async (rawMatricula) => {
  const cleanMatricula = String(rawMatricula || "").trim();
  if (!cleanMatricula) return { grupo: null, alumno: null };

  const grupo = await Grupo.findOne({ "alumnos.matricula": cleanMatricula });
  if (!grupo) return { grupo: null, alumno: null };

  const alumno = grupo.alumnos.find((a) => String(a.matricula || "").trim() === cleanMatricula);
  return { grupo, alumno: alumno || null };
};

const createAndSendParentOtp = async ({ email, purpose, grupo, alumno, telefono }) => {
  const cleanEmail = String(email).trim().toLowerCase();

  // Verificar cooldown de 60 segundos
  const recentOtp = await OtpCode.findOne({
    email: cleanEmail,
    purpose,
    alumnoId: alumno._id,
    createdAt: { $gt: new Date(Date.now() - OTP_RESEND_COOLDOWN_MS) },
  }).sort({ createdAt: -1 });

  if (recentOtp) {
    const elapsed = Date.now() - new Date(recentOtp.createdAt).getTime();
    const retryAfter = Math.max(1, Math.ceil((OTP_RESEND_COOLDOWN_MS - elapsed) / 1000));
    return { throttled: true, retryAfter };
  }

  // Invalidar códigos previos sin usar para este alumno y propósito
  await OtpCode.updateMany(
    { alumnoId: alumno._id, purpose, used: false },
    { $set: { used: true, usedAt: new Date() } }
  );

  const code = OtpCode.generateSixDigitCode();
  const otpDoc = await OtpCode.create({
    email: cleanEmail,
    codeHash: OtpCode.hashValue(code),
    purpose,
    grupoId: grupo._id,
    alumnoId: alumno._id,
    matricula: alumno.matricula,
    telefonoPadre: telefono || alumno.telefonoPadre || "",
    used: false,
    expiresAt: new Date(Date.now() + OTP_EXPIRATION_MS),
  });

  const isLinking = purpose === "parent_link_email";
  const alumnoNombre = `${alumno.nombre} ${alumno.apellidoPaterno || ""}`.trim();

  try {
    await sendOtpEmail({
      to: cleanEmail,
      code,
      title: isLinking ? "Vincula tu correo al Portal de Padres" : "Acceso al Portal de Padres",
      subtitle: isLinking
        ? `Estás vinculando este correo al expediente de ${alumnoNombre} (Matrícula: ${alumno.matricula}). Ingresa el código de 6 dígitos para confirmar:`
        : `Ingresa este código de 6 dígitos para consultar las calificaciones y asistencias de ${alumnoNombre}:`,
      expirationMinutes: 10,
    });
  } catch (emailErr) {
    await OtpCode.findByIdAndDelete(otpDoc._id);
    throw emailErr;
  }

  return { throttled: false, cooldown: 60 };
};

// [POST] /api/portal-padres/login
// Paso 1: Identificación con Matrícula + Número de Teléfono (sin eliminar teléfonos)
router.post("/login", async (req, res) => {
  try {
    const rawPhone = req.body.telefono || req.body.phone || req.body.identifier || req.body.email || "";
    const cleanPhoneInput = String(rawPhone).trim();
    const cleanMatricula = String(req.body.matricula || "").trim();
    const confirmLink = Boolean(req.body.confirmLink);

    if (!cleanPhoneInput || !cleanMatricula) {
      return res.status(400).json({ msg: "El número de teléfono y la matrícula del alumno son obligatorios." });
    }

    const { grupo, alumno } = await findAlumnoByMatricula(cleanMatricula);
    if (!grupo || !alumno) {
      return res.status(404).json({ msg: "No se encontró ningún alumno registrado con la matrícula ingresada." });
    }

    // Verificar estado de suscripción de la escuela
    const school = await School.findById(grupo.school_id).select("name subscription");
    if (school?.subscription?.status === "suspended") {
      return res.status(403).json({
        msg: "El acceso a la plataforma para esta institución se encuentra temporalmente suspendido por falta de pago. Por favor, contacte a la administración de la escuela.",
      });
    }

    const storedPhone = String(alumno.telefonoPadre || "").trim();
    const storedEmail = String(alumno.emailPadre || "").trim().toLowerCase();
    const isInputEmail = cleanPhoneInput.includes("@");

    // Validar coincidencia con correo o teléfono registrado (sin borrar teléfonos)
    if (storedPhone || storedEmail) {
      const matchesStoredPhone = storedPhone ? phonesMatch(storedPhone, cleanPhoneInput) : false;
      const matchesStoredEmail = isInputEmail && storedEmail ? storedEmail === cleanPhoneInput.toLowerCase() : false;

      if (!matchesStoredPhone && !matchesStoredEmail) {
        return res.status(400).json({
          msg: "El correo o número de teléfono ingresado no coincide con el registrado para esta matrícula. Verifica tus datos o contacta a la administración de la escuela.",
        });
      }
    } else {
      // El alumno todavía no tiene teléfono ni correo vinculado en BD
      if (isInputEmail) {
        if (!/^\S+@\S+\.\S+$/.test(cleanPhoneInput.toLowerCase())) {
          return res.status(400).json({ msg: "Por favor ingresa un correo electrónico válido." });
        }
        return res.json({
          requiresEmailLink: true,
          suggestedEmail: cleanPhoneInput.toLowerCase(),
          phone: cleanPhoneInput.toLowerCase(),
          alumno: formatAlumnoSummary(alumno, grupo, school),
          msg: "Por temas de seguridad y protección de datos del alumno, hemos agregado la verificación por correo electrónico. Confirma tu correo para recibir un código de verificación.",
        });
      }

      const phoneDigits = normalizePhone(cleanPhoneInput);
      if (phoneDigits.length < 7) {
        return res.status(400).json({ msg: "Ingresa un número de teléfono válido (al menos 7 dígitos) o un correo electrónico." });
      }

      if (!confirmLink) {
        return res.json({
          requiresLinking: true,
          identifier: cleanPhoneInput,
          identifierType: "número de teléfono",
          alumno: formatAlumnoSummary(alumno, grupo, school),
        });
      }

      // Guardar el teléfono del tutor sin borrar ningún dato existente
      alumno.telefonoPadre = cleanPhoneInput;
      await grupo.save();
    }

    const alumnoSummary = formatAlumnoSummary(alumno, grupo, school);
    const verifiedIdentifier = alumno.telefonoPadre || alumno.emailPadre || cleanPhoneInput;

    // CASO 1: Ese teléfono/alumno AÚN NO tiene un correo vinculado y verificado
    if (!alumno.emailPadre || !alumno.emailPadreVerificado) {
      return res.json({
        requiresEmailLink: true,
        suggestedEmail: alumno.emailPadre || (isInputEmail ? cleanPhoneInput.toLowerCase() : ""),
        phone: verifiedIdentifier,
        alumno: alumnoSummary,
        msg: "Por temas de seguridad y protección de datos del alumno, hemos agregado la verificación por correo electrónico. Vincula tu correo para recibir un código de confirmación.",
      });
    }

    // CASO 2: Ese teléfono/correo YA está verificado -> enviar OTP automáticamente
    try {
      const sendResult = await createAndSendParentOtp({
        email: alumno.emailPadre,
        purpose: "parent_login",
        grupo,
        alumno,
        telefono: alumno.telefonoPadre || "",
      });

      return res.json({
        requiresOtp: true,
        mode: "login",
        maskedEmail: maskEmail(alumno.emailPadre),
        phone: verifiedIdentifier,
        cooldown: sendResult.throttled ? sendResult.retryAfter : sendResult.cooldown,
        alumno: alumnoSummary,
        msg: sendResult.throttled
          ? `Ya enviamos un código a ${maskEmail(alumno.emailPadre)}. Revisa tu bandeja o espera ${sendResult.retryAfter}s para reenviar.`
          : `Enviamos un código de 6 dígitos a tu correo vinculado (${maskEmail(alumno.emailPadre)}).`,
      });
    } catch (emailErr) {
      console.error("Error enviando OTP de acceso a padres:", emailErr);
      return res.status(502).json({
        msg: "No pudimos enviar el código de verificación a tu correo. Intenta nuevamente en unos momentos.",
      });
    }
  } catch (err) {
    console.error("Error en login de padres:", err);
    return res.status(500).json({ msg: "Error en el servidor al iniciar sesión." });
  }
});

// [POST] /api/portal-padres/send-email-otp
// Envía OTP para vincular correo nuevo o reenviar el código de verificación
router.post("/send-email-otp", async (req, res) => {
  try {
    const cleanMatricula = String(req.body.matricula || "").trim();
    const rawPhone = String(req.body.telefono || req.body.phone || "").trim();
    const rawEmail = String(req.body.email || "").trim().toLowerCase();
    const mode = req.body.mode === "login" ? "login" : "link";

    if (!cleanMatricula || !rawPhone) {
      return res.status(400).json({ msg: "Faltan la matrícula o el número de teléfono." });
    }

    const { grupo, alumno } = await findAlumnoByMatricula(cleanMatricula);
    if (!grupo || !alumno) {
      return res.status(404).json({ msg: "Alumno no encontrado." });
    }

    const storedPhone = String(alumno.telefonoPadre || "").trim();
    const storedEmail = String(alumno.emailPadre || "").trim().toLowerCase();
    const rawIdentifierLower = rawPhone.toLowerCase();
    const matchesPhone = storedPhone ? phonesMatch(storedPhone, rawPhone) : false;
    const matchesEmail = storedEmail ? storedEmail === rawIdentifierLower : false;
    const isFreshEmailLink = !storedPhone && !storedEmail && rawIdentifierLower.includes("@");

    if (!matchesPhone && !matchesEmail && !isFreshEmailLink) {
      return res.status(403).json({ msg: "El correo o teléfono no coincide con el registrado para este alumno." });
    }

    const targetEmail =
      mode === "login" && alumno.emailPadreVerificado && alumno.emailPadre
        ? alumno.emailPadre
        : rawEmail;

    if (!targetEmail || !/^\S+@\S+\.\S+$/.test(targetEmail)) {
      return res.status(400).json({ msg: "Por favor ingresa un correo electrónico válido." });
    }

    const purpose = mode === "login" && alumno.emailPadreVerificado ? "parent_login" : "parent_link_email";

    try {
      const sendResult = await createAndSendParentOtp({
        email: targetEmail,
        purpose,
        grupo,
        alumno,
        telefono: storedPhone,
      });

      if (sendResult.throttled) {
        return res.status(429).json({
          msg: `Por favor espera ${sendResult.retryAfter} segundos antes de solicitar un nuevo código.`,
          retryAfter: sendResult.retryAfter,
        });
      }

      return res.json({
        msg: `Código de 6 dígitos enviado a ${maskEmail(targetEmail)}. Expira en 10 minutos.`,
        maskedEmail: maskEmail(targetEmail),
        cooldown: 60,
        mode: purpose === "parent_login" ? "login" : "link",
      });
    } catch (emailErr) {
      console.error("Error enviando OTP vía Resend (portal padres):", emailErr);
      return res.status(502).json({
        msg: "No pudimos enviar el correo con el código. Verifica que el correo sea correcto e intenta de nuevo.",
      });
    }
  } catch (err) {
    console.error("Error en /portal-padres/send-email-otp:", err);
    return res.status(500).json({ msg: "Error en el servidor al enviar el código." });
  }
});

// [POST] /api/portal-padres/verify-email-otp
// Valida OTP de 6 dígitos, vincula permanentemente el correo (si era nuevo) y genera sesión de 30 días
router.post("/verify-email-otp", async (req, res) => {
  try {
    const cleanMatricula = String(req.body.matricula || "").trim();
    const rawPhone = String(req.body.telefono || req.body.phone || "").trim();
    const rawEmail = String(req.body.email || "").trim().toLowerCase();
    const code = String(req.body.code || "").trim();
    const mode = req.body.mode === "login" ? "login" : "link";

    if (!cleanMatricula || !rawPhone || !/^\d{6}$/.test(code)) {
      return res.status(400).json({ msg: "Ingresa un código válido de 6 dígitos." });
    }

    const { grupo, alumno } = await findAlumnoByMatricula(cleanMatricula);
    if (!grupo || !alumno) {
      return res.status(404).json({ msg: "Alumno no encontrado." });
    }

    const storedPhone = String(alumno.telefonoPadre || "").trim();
    const storedEmail = String(alumno.emailPadre || "").trim().toLowerCase();
    const rawIdentifierLower = rawPhone.toLowerCase();
    const matchesPhone = storedPhone ? phonesMatch(storedPhone, rawPhone) : false;
    const matchesEmail = storedEmail ? storedEmail === rawIdentifierLower : false;
    const isFreshEmailLink = !storedPhone && !storedEmail && rawIdentifierLower.includes("@");

    if (!matchesPhone && !matchesEmail && !isFreshEmailLink) {
      return res.status(403).json({ msg: "El correo o teléfono no coincide con el registrado para este alumno." });
    }

    const school = await School.findById(grupo.school_id).select("name subscription");
    if (school?.subscription?.status === "suspended") {
      return res.status(403).json({
        msg: "El acceso a la plataforma para esta institución se encuentra temporalmente suspendido por falta de pago.",
      });
    }

    const isAlreadyVerified = Boolean(alumno.emailPadreVerificado && alumno.emailPadre);
    const targetEmail = isAlreadyVerified && mode === "login" ? alumno.emailPadre : rawEmail;
    const purpose = isAlreadyVerified && mode === "login" ? "parent_login" : "parent_link_email";

    if (!targetEmail) {
      return res.status(400).json({ msg: "Falta el correo electrónico a verificar." });
    }

    const otpDoc = await OtpCode.findOne({
      email: targetEmail,
      alumnoId: alumno._id,
      purpose,
      used: false,
    }).sort({ createdAt: -1 });

    if (!otpDoc) {
      return res.status(400).json({ msg: "No hay un código activo o ya fue utilizado. Solicita un nuevo código." });
    }

    if (new Date() > otpDoc.expiresAt) {
      otpDoc.used = true;
      otpDoc.usedAt = new Date();
      await otpDoc.save();
      return res.status(400).json({ msg: "El código ha expirado (10 minutos). Por favor solicita uno nuevo." });
    }

    if (otpDoc.attempts >= OTP_MAX_ATTEMPTS) {
      otpDoc.used = true;
      otpDoc.usedAt = new Date();
      await otpDoc.save();
      return res.status(429).json({ msg: "Superaste el máximo de intentos permitidos. Solicita un código nuevo." });
    }

    if (otpDoc.codeHash !== OtpCode.hashValue(code)) {
      otpDoc.attempts += 1;
      await otpDoc.save();
      const remaining = Math.max(0, OTP_MAX_ATTEMPTS - otpDoc.attempts);
      return res.status(400).json({
        msg:
          remaining > 0
            ? `Código incorrecto. Te quedan ${remaining} intento(s).`
            : "Código incorrecto. Por seguridad solicita un código nuevo.",
      });
    }

    // Invalidar OTP
    otpDoc.used = true;
    otpDoc.usedAt = new Date();
    await otpDoc.save();

    // Si el correo aún no estaba vinculado/verificado, vincular permanentemente conservando el teléfono
    let wasNewlyLinked = false;
    if (!alumno.emailPadreVerificado || alumno.emailPadre !== targetEmail) {
      alumno.emailPadre = targetEmail;
      alumno.emailPadreVerificado = true;
      alumno.emailPadreVerificadoEn = new Date();
      await grupo.save();
      wasNewlyLinked = true;
    }

    // Generar token de sesión persistente por 30 días
    const token = jwt.sign(
      {
        id: alumno._id,
        role: "padre",
        school_id: grupo.school_id,
        grupo_id: grupo._id,
        matricula: alumno.matricula,
        email: alumno.emailPadre,
      },
      process.env.JWT_SECRET,
      { expiresIn: "30d" }
    );

    return res.json({
      token,
      expiresInDays: 30,
      msg: wasNewlyLinked
        ? "¡Correo verificado y vinculado permanentemente! Tu sesión quedará activa en este dispositivo por 30 días."
        : "¡Acceso verificado! Tu sesión quedará activa en este dispositivo por 30 días.",
      alumno: formatAlumnoSummary(alumno, grupo, school),
    });
  } catch (err) {
    console.error("Error en /portal-padres/verify-email-otp:", err);
    return res.status(500).json({ msg: "Error al verificar el código." });
  }
});

// Middleware para verificar token de padre (sesión persistente 30 días)
const verifyParentToken = (req, res, next) => {
  const token = req.headers.authorization?.split(" ")[1];
  if (!token) return res.status(401).json({ msg: "No autorizado" });
  try {
    req.user = jwt.verify(token, process.env.JWT_SECRET);
    if (req.user.role !== "padre") return res.status(403).json({ msg: "Acceso denegado" });
    next();
  } catch (err) {
    res.status(401).json({ msg: "Tu sesión ha expirado. Vuelve a ingresar con tu matrícula y teléfono." });
  }
};

// [GET] /api/portal-padres/mis-datos
router.get("/mis-datos", verifyParentToken, async (req, res) => {
  try {
    const { id, grupo_id, school_id } = req.user;

    const gId = new mongoose.Types.ObjectId(grupo_id);
    const sId = new mongoose.Types.ObjectId(school_id);

    const [school, grupo] = await Promise.all([
      School.findById(sId).select("name subscription"),
      Grupo.findById(gId).select("nombre alumnos"),
    ]);

    if (school?.subscription?.status === "suspended") {
      return res.status(403).json({
        msg: "El acceso a la plataforma para esta institución se encuentra temporalmente suspendido por falta de pago.",
      });
    }

    const alumnoDoc = grupo?.alumnos?.find((a) => String(a._id) === String(id));
    if (!grupo || !alumnoDoc) {
      return res.status(401).json({ msg: "No se encontró el expediente del alumno. Inicia sesión nuevamente." });
    }

    // 1. Obtener calificaciones
    const calificacionesRaw = await Calificacion.find({
      grupo: gId,
      school_id: sId,
    });

    const redondearCalificacion = (val) => {
      if (typeof val !== "number" || val <= 0) return 0;
      const valUnaDecimal = Math.round(val * 10) / 10;
      if (valUnaDecimal >= 5 && valUnaDecimal < 6) return 5;
      return Math.max(5, Math.round(valUnaDecimal));
    };

    const calificaciones = calificacionesRaw.map((reg) => {
      const bimestres = {};
      const cortes = {};
      const {
        criterios: criteriosPorBimestre,
        calificaciones: calificacionesMateria,
        numTareas: numTareasConfig,
        cortes: cortesMateria,
      } = reg;

      [1, 2, 3].forEach((bimestre) => {
        const bimestreKey = String(bimestre);
        const criteriosActivos = criteriosPorBimestre?.[bimestreKey] || [];
        const calificacionesAlumnoEnBimestre = calificacionesMateria?.[id]?.[bimestreKey];

        if (cortesMateria && cortesMateria[bimestreKey] && cortesMateria[bimestreKey].promedios) {
          const frozenGrade = cortesMateria[bimestreKey].promedios[id];
          cortes[bimestre] = frozenGrade !== undefined && frozenGrade !== null ? frozenGrade : null;
        } else {
          cortes[bimestre] = null;
        }

        if (!calificacionesAlumnoEnBimestre || Object.keys(calificacionesAlumnoEnBimestre).length === 0) {
          bimestres[bimestre] = null;
          return;
        }

        if (!criteriosActivos || criteriosActivos.length === 0) {
          let sumaTotal = 0;
          let numNotas = 0;
          Object.values(calificacionesAlumnoEnBimestre).forEach((criterioGrades) => {
            Object.values(criterioGrades).forEach((entrada) => {
              if (entrada && typeof entrada.nota === "number") {
                sumaTotal += entrada.nota;
                numNotas++;
              }
            });
          });
          bimestres[bimestre] = numNotas === 0 ? null : redondearCalificacion(sumaTotal / numNotas);
          return;
        }

        let promedioPonderado = 0;
        let pesoTotalAplicable = 0;

        criteriosActivos.forEach((criterio) => {
          const calificacionesCriterio = calificacionesAlumnoEnBimestre[criterio.nombre] || {};
          const maxTareas = numTareasConfig?.[criterio.nombre] || 999;
          const notasValidas = Object.keys(calificacionesCriterio)
            .filter(
              (index) =>
                parseInt(index, 10) < maxTareas &&
                calificacionesCriterio[index] &&
                typeof calificacionesCriterio[index].nota === "number"
            )
            .map((index) => calificacionesCriterio[index].nota);

          if (notasValidas.length > 0) {
            const promedioCriterio = notasValidas.reduce((a, b) => a + b, 0) / notasValidas.length;
            promedioPonderado += promedioCriterio * (criterio.porcentaje / 100);
            pesoTotalAplicable += criterio.porcentaje / 100;
          }
        });

        bimestres[bimestre] =
          pesoTotalAplicable === 0 ? null : redondearCalificacion(promedioPonderado / pesoTotalAplicable);
      });

      return { asignatura: reg.asignatura, bimestres, cortes };
    });

    // 2. Obtener asistencias detalladas
    const asistenciasRaw = await Asistencia.find({
      grupo: gId,
      school_id: sId,
    });

    const asistenciasDetalle = asistenciasRaw.map((asis) => {
      let presentes = 0;
      let faltas = 0;
      let retardos = 0;
      let justificados = 0;
      let totales = 0;

      if (asis.registros) {
        asis.registros.forEach((valor, clave) => {
          if (clave.startsWith(String(id))) {
            totales++;
            if (valor.estado === "P") presentes++;
            if (valor.estado === "F") faltas++;
            if (valor.estado === "R") retardos++;
            if (valor.estado === "J") justificados++;
          }
        });
      }

      return {
        asignatura: asis.asignatura,
        presentes,
        faltas,
        retardos,
        justificados,
        totales,
      };
    });

    return res.json({
      escuela: school?.name || "Institución",
      alumno: formatAlumnoSummary(alumnoDoc, grupo, school),
      calificaciones,
      asistencias: asistenciasDetalle,
    });
  } catch (err) {
    console.error("Error al obtener datos del portal de padres:", err);
    return res.status(500).json({ msg: "Error al obtener la información." });
  }
});

export default router;
