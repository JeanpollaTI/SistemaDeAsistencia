import express from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import crypto from "crypto";
import multer from "multer";
import OtpCode from "../models/OtpCode.js";
import { sendOtpEmail } from "../utils/sendEmail.js";

// Importaciones
import User from "../models/User.js";
import School from "../models/School.js";
import cloudinary from '../config/cloudinary.js';

const router = express.Router();

// ----------------- MULTER CONFIG PARA CLOUDINARY -----------------
// Usamos memoryStorage para manejar la subida 'manual' a Cloudinary usando el buffer
const storage = multer.memoryStorage();
const upload = multer({ storage });
// Renombramos para compatibilidad con el código existente
const uploadFotos = upload;

// Helpers
const formatDate = (date) => {
  if (!date) return "N/A";
  const d = new Date(date);
  return `${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()}`;
};

const getCloudinaryPublicId = (url) => {
  if (!url || url.includes("default.png") || !url.includes("cloudinary")) return null;
  const parts = url.split('/');
  const publicIdWithExt = parts[parts.length - 1];
  const publicId = publicIdWithExt.split('.')[0];
  // Ajusta la carpeta según tu estructura en Cloudinary:
  return `perfiles/${publicId}`;
};


import { authMiddleware, isAdmin } from "../middlewares/authMiddleware.js";

// ----------------- RUTAS DE AUTENTICACIÓN ------------------

// Register
router.post("/register", authMiddleware, isAdmin, uploadFotos.single("foto"), async (req, res) => {
  try {
    let { nombre, edad, sexo, email, celular, password, role, school_id } = req.body;

    // Si el que registra es un admin de escuela, heredamos su school_id si no se provee
    if (!school_id && req.user && req.user.school_id) {
      school_id = req.user.school_id;
    }

    if (!school_id) return res.status(400).json({ msg: "El ID de la escuela es obligatorio" });

    email = email.toLowerCase();
    let fotoUrl = "/uploads/fotos/default.png"; // Valor por defecto

    const emailExists = await User.findOne({ email });
    if (emailExists) return res.status(400).json({ msg: "El correo electrónico ya está en uso" });

    const celularExists = await User.findOne({ celular, school_id });
    if (celularExists) return res.status(400).json({ msg: "El número de celular ya está registrado en su escuela." });

    // Lógica de subida a Cloudinary
    if (req.file) {
      const publicId = `perfiles/profesor-${Date.now()}`;
      const b64 = Buffer.from(req.file.buffer).toString("base64");
      let dataURI = "data:" + req.file.mimetype + ";base64," + b64;

      const result = await cloudinary.uploader.upload(dataURI, {
        folder: "perfiles",
        public_id: publicId,
        overwrite: true
      });

      fotoUrl = result.secure_url;
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const newUser = new User({ nombre, edad, sexo, email, celular, password: hashedPassword, role: role || "profesor", foto: fotoUrl, school_id });
    await newUser.save();

    res.status(201).json({ msg: "Usuario registrado correctamente", user: newUser });
  } catch (err) {
    console.error(err);
    res.status(500).json({ msg: "Error en el servidor", error: err.message });
  }
});

// Login
router.post("/login", async (req, res) => {
  try {
    const { identifier, password } = req.body;
    const user = await User.findOne({ $or: [{ email: identifier }, { celular: identifier }] }).select('+password').populate('school_id');
    if (!user) return res.status(400).json({ msg: "Usuario no encontrado" });

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) return res.status(400).json({ msg: "Contraseña incorrecta" });

    // Verificar dinámicamente si la escuela está expirada al hacer login
    let subStatus = user.school_id?.subscription?.status || "active";
    if (user.school_id?.subscription?.nextBilling) {
        const nextBillingDate = new Date(user.school_id.subscription.nextBilling);
        if (new Date() > nextBillingDate && subStatus !== "suspended") {
            subStatus = "suspended";
            user.school_id.subscription.status = "suspended";
            await user.school_id.save();
        }
    }

    const token = jwt.sign(
      { id: user._id, role: user.role, school_id: user.school_id?._id || user.school_id },
      process.env.JWT_SECRET,
      { expiresIn: "7d" }
    );

    // Devolvemos el usuario formateado explícitamente para asegurar compatibilidad
    res.json({
      token,
      user: {
        id: user._id,
        nombre: user.nombre,
        edad: user.edad,
        sexo: user.sexo,
        email: user.email,
        celular: user.celular,
        role: user.role,
        foto: user.foto,
        school_id: user.school_id?._id || user.school_id,
        school_name: user.school_id?.name || "",
        subscriptionStatus: subStatus,
        asignaturas: user.asignaturas || [],
        esCapturistaReflexion: !!user.esCapturistaReflexion,
        fechaRegistro: formatDate(user.createdAt)
      }
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ msg: "Error en el servidor", error: err.message });
  }
});

// CAMBIAR CONTRASEÑA (Usuario autenticado cambia su propia contraseña)
router.put("/change-password", authMiddleware, async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;
    const userId = req.user.id;

    const user = await User.findById(userId).select('+password');
    if (!user) return res.status(404).json({ msg: "Usuario no encontrado" });

    const isMatch = await bcrypt.compare(currentPassword, user.password);
    if (!isMatch) return res.status(400).json({ msg: "La contraseña actual es incorrecta" });

    user.password = await bcrypt.hash(newPassword, 10);
    await user.save();

    res.json({ msg: "Contraseña actualizada exitosamente" });

  } catch (err) {
    console.error(err);
    res.status(500).json({ msg: "Error al cambiar contraseña", error: err.message });
  }
});

// ADMIN: CAMBIAR CONTRASEÑA DE OTRO USUARIO
// Se requiere que el admin envíe SU propia contraseña para confirmar la acción
router.put("/admin/change-user-password", authMiddleware, isAdmin, async (req, res) => {
  try {
    const { targetUserId, newPassword, adminPassword } = req.body;
    const adminId = req.user.id;

    // 1. Verificar credenciales del Admin
    const adminUser = await User.findById(adminId).select('+password');
    if (!adminUser) return res.status(404).json({ msg: "Admin no encontrado" });

    const isAdminMatch = await bcrypt.compare(adminPassword, adminUser.password);
    if (!isAdminMatch) return res.status(403).json({ msg: "Contraseña de administrador incorrecta" });

    // 2. Buscar al usuario objetivo y cambiar su contraseña
    const targetUser = await User.findById(targetUserId);
    if (!targetUser) return res.status(404).json({ msg: "Usuario objetivo no encontrado" });

    targetUser.password = await bcrypt.hash(newPassword, 10);
    await targetUser.save();

    res.json({ msg: `Contraseña para ${targetUser.nombre} actualizada exitosamente` });

  } catch (err) {
    console.error(err);
    res.status(500).json({ msg: "Error en server al cambiar contraseña de usuario", error: err.message });
  }
});




// ----------------- MI PERFIL -----------------

// GET: Obtener perfil propio
router.get("/mi-perfil", authMiddleware, async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select("-password").populate('school_id');
    if (!user) {
      return res.status(404).json({ msg: "Usuario no encontrado" });
    }
    const userObj = user.toObject();
    userObj.school_name = user.school_id?.name || "";
    userObj.school_id = user.school_id?._id || user.school_id;
    userObj.subscriptionStatus = user.school_id?.subscription?.status || "active";
    res.json(userObj);
  } catch (err) {
    console.error(err);
    res.status(500).json({ msg: "Error al obtener el perfil", error: err.message });
  }
});

// ----------------- EDITAR PERFIL (usuarios logueados) CON CLOUDINARY -----------------
router.put("/editar-perfil", authMiddleware, uploadFotos.single("foto"), async (req, res) => {
  try {
    const userId = req.user.id;
    const { nombre, edad, email, sexo, celular } = req.body;
    let fotoUrl = null;

    // 1. Obtener usuario para validaciones
    const user = await User.findById(userId);
    if (!user) return res.status(404).json({ msg: "Usuario no encontrado" });

    // Validar unicidad de email y celular (dentado por escuela para celular)
    if (email && email !== user.email) {
      const emailExists = await User.findOne({ email });
      if (emailExists) return res.status(400).json({ msg: "El correo ya está en uso" });
    }
    if (celular && celular !== user.celular) {
      // El celular debe ser único dentro de la misma institución (school_id)
      const celularExists = await User.findOne({ celular, school_id: user.school_id });
      if (celularExists) return res.status(400).json({ msg: "El número de celular ya está registrado en su escuela." });
    }

    // 2. Lógica de Subida a Cloudinary
    if (req.file) {
      // Usa el ID del usuario como public_id para que Cloudinary reemplace el archivo anterior
      const publicId = `perfiles/user-${userId}`;

      const b64 = Buffer.from(req.file.buffer).toString("base64");
      let dataURI = "data:" + req.file.mimetype + ";base64," + b64;

      const result = await cloudinary.uploader.upload(dataURI, {
        folder: "perfiles",
        public_id: publicId,
        overwrite: true
      });

      fotoUrl = result.secure_url;
    }

    // 3. Preparar datos de actualización
    const updateData = {
      nombre: nombre || user.nombre,
      edad: edad || user.edad,
      email: email || user.email,
      sexo: sexo || user.sexo,
      celular: celular || user.celular,
    };
    if (fotoUrl) updateData.foto = fotoUrl;

    // 4. Actualizar en la base de datos
    // Usamos findByIdAndUpdate y luego poblamos school_id para que el frontend no pierda school_name
    let updatedUser = await User.findByIdAndUpdate(
      userId,
      updateData,
      { new: true, runValidators: true }
    ).select("-password").populate('school_id');

    if (!updatedUser) return res.status(404).json({ msg: "Usuario no encontrado" });

    // Formatear para compatibilidad con el frontend (similar al login)
    const userResponse = updatedUser.toObject();
    userResponse.school_name = updatedUser.school_id?.name || "";
    userResponse.subscriptionStatus = updatedUser.school_id?.subscription?.status || "active";

    console.log(`✅ Perfil de ${updatedUser.email} actualizado correctamente.`);

    res.json({ msg: "Perfil actualizado correctamente", user: userResponse });
  } catch (err) {
    console.error(err);
    res.status(500).json({ msg: "Error al editar perfil o subir foto", error: err.message });
  }
});

// ----------------- RECUPERACIÓN DE CONTRASEÑA CON OTP (RESEND) -----------------

const OTP_EXPIRATION_MS = 10 * 60 * 1000; // 10 minutos
const OTP_RESEND_COOLDOWN_MS = 60 * 1000; // 60 segundos
const OTP_MAX_ATTEMPTS = 5;

// 1. Solicitar código OTP de 6 dígitos
router.post("/forgot-password", async (req, res) => {
  try {
    const email = String(req.body.email || "").trim().toLowerCase();
    if (!email || !/^\S+@\S+\.\S+$/.test(email)) {
      return res.status(400).json({ msg: "Por favor ingresa un correo electrónico válido." });
    }

    const user = await User.findOne({ email });
    if (!user) {
      return res.status(404).json({ msg: "No encontramos ninguna cuenta registrada con ese correo electrónico." });
    }

    // Evitar spam: temporizador de 60 segundos entre reenvíos
    const recentOtp = await OtpCode.findOne({
      email,
      purpose: "password_reset",
      createdAt: { $gt: new Date(Date.now() - OTP_RESEND_COOLDOWN_MS) },
    }).sort({ createdAt: -1 });

    if (recentOtp) {
      const elapsed = Date.now() - new Date(recentOtp.createdAt).getTime();
      const retryAfter = Math.max(1, Math.ceil((OTP_RESEND_COOLDOWN_MS - elapsed) / 1000));
      return res.status(429).json({
        msg: `Ya enviamos un código recientemente. Espera ${retryAfter} segundos para reenviar.`,
        retryAfter,
      });
    }

    // Invalidar códigos anteriores sin usar
    await OtpCode.updateMany(
      { email, purpose: "password_reset", used: false },
      { $set: { used: true, usedAt: new Date() } }
    );

    const code = OtpCode.generateSixDigitCode();
    const otpDoc = await OtpCode.create({
      email,
      codeHash: OtpCode.hashValue(code),
      purpose: "password_reset",
      userId: user._id,
      used: false,
      expiresAt: new Date(Date.now() + OTP_EXPIRATION_MS),
    });

    try {
      await sendOtpEmail({
        to: email,
        code,
        title: "Recuperación de contraseña",
        subtitle: "Recibimos una solicitud para restablecer la contraseña de tu cuenta en Scholaris. Ingresa este código de 6 dígitos para continuar:",
        recipientName: user.nombre,
        expirationMinutes: 10,
      });
    } catch (emailErr) {
      await OtpCode.findByIdAndDelete(otpDoc._id);
      console.error("Error enviando OTP de recuperación vía Resend:", emailErr);
      return res.status(502).json({
        msg: "No pudimos enviar el correo con el código de verificación. Verifica tu conexión o inténtalo de nuevo en unos minutos.",
      });
    }

    return res.json({
      msg: "Te enviamos un código de 6 dígitos a tu correo electrónico. Tiene una vigencia de 10 minutos.",
      cooldown: 60,
    });
  } catch (err) {
    console.error("Error en /auth/forgot-password:", err);
    return res.status(500).json({ msg: "Ocurrió un error al procesar tu solicitud." });
  }
});

// 2. Verificar el código OTP de 6 dígitos antes de mostrar el formulario de nueva contraseña
router.post("/verify-reset-otp", async (req, res) => {
  try {
    const email = String(req.body.email || "").trim().toLowerCase();
    const code = String(req.body.code || "").trim();

    if (!email || !/^\d{6}$/.test(code)) {
      return res.status(400).json({ msg: "Ingresa el correo y un código válido de 6 dígitos." });
    }

    const otpDoc = await OtpCode.findOne({
      email,
      purpose: "password_reset",
      used: false,
    }).sort({ createdAt: -1 });

    if (!otpDoc) {
      return res.status(400).json({ msg: "No hay un código activo o ya fue utilizado. Solicita un código nuevo." });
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
      return res.status(429).json({ msg: "Superaste el máximo de intentos. Por favor solicita un nuevo código." });
    }

    if (otpDoc.codeHash !== OtpCode.hashValue(code)) {
      otpDoc.attempts += 1;
      await otpDoc.save();
      const remaining = Math.max(0, OTP_MAX_ATTEMPTS - otpDoc.attempts);
      return res.status(400).json({
        msg: remaining > 0
          ? `Código incorrecto. Te quedan ${remaining} intento(s).`
          : "Código incorrecto. Por seguridad solicita un código nuevo.",
      });
    }

    const resetToken = crypto.randomBytes(24).toString("hex");
    otpDoc.verificationTokenHash = OtpCode.hashValue(resetToken);
    otpDoc.verifiedAt = new Date();
    const minWindow = new Date(Date.now() + 5 * 60 * 1000);
    if (otpDoc.expiresAt < minWindow) {
      otpDoc.expiresAt = minWindow;
    }
    await otpDoc.save();

    return res.json({
      msg: "Código verificado correctamente. Ahora puedes establecer tu nueva contraseña.",
      resetToken,
    });
  } catch (err) {
    console.error("Error en /auth/verify-reset-otp:", err);
    return res.status(500).json({ msg: "Error al verificar el código." });
  }
});

// 3. Guardar nueva contraseña e invalidar el código OTP
router.post("/reset-password", async (req, res) => {
  try {
    const email = String(req.body.email || "").trim().toLowerCase();
    const code = String(req.body.code || req.body.token || "").trim();
    const resetToken = String(req.body.resetToken || "").trim();
    const { newPassword, confirmPassword } = req.body;

    if (!email || !newPassword) {
      return res.status(400).json({ msg: "Faltan datos obligatorios para restablecer la contraseña." });
    }

    if (newPassword.length < 6) {
      return res.status(400).json({ msg: "La nueva contraseña debe tener al menos 6 caracteres." });
    }

    if (confirmPassword !== undefined && newPassword !== confirmPassword) {
      return res.status(400).json({ msg: "Las contraseñas no coinciden." });
    }

    const otpDoc = await OtpCode.findOne({
      email,
      purpose: "password_reset",
      used: false,
    }).sort({ createdAt: -1 });

    if (!otpDoc) {
      return res.status(400).json({ msg: "El código de verificación no es válido o ya fue utilizado." });
    }

    if (new Date() > otpDoc.expiresAt) {
      otpDoc.used = true;
      otpDoc.usedAt = new Date();
      await otpDoc.save();
      return res.status(400).json({ msg: "La verificación expiró. Solicita un nuevo código." });
    }

    const tokenMatches = resetToken && otpDoc.verificationTokenHash && otpDoc.verificationTokenHash === OtpCode.hashValue(resetToken);
    const codeMatches = code && otpDoc.codeHash === OtpCode.hashValue(code);

    if (!tokenMatches && !codeMatches) {
      return res.status(400).json({ msg: "Código de verificación incorrecto o sesión de recuperación inválida." });
    }

    const user = await User.findOne({ email }).select("+password");
    if (!user) {
      return res.status(404).json({ msg: "Usuario no encontrado." });
    }

    user.password = await bcrypt.hash(newPassword, 10);
    await user.save();

    // Invalidar OTP definitivamente
    otpDoc.used = true;
    otpDoc.usedAt = new Date();
    await otpDoc.save();

    return res.json({ msg: "¡Tu contraseña ha sido actualizada correctamente! Ya puedes iniciar sesión." });
  } catch (err) {
    console.error("Error en /auth/reset-password:", err);
    return res.status(500).json({ msg: "Error al restablecer la contraseña." });
  }
});

// 4. Saltar cambio de contraseña tras validar OTP e iniciar sesión directamente
router.post("/verify-otp-login", async (req, res) => {
  try {
    const email = String(req.body.email || "").trim().toLowerCase();
    const code = String(req.body.code || req.body.token || "").trim();
    const resetToken = String(req.body.resetToken || "").trim();

    if (!email || (!resetToken && !code)) {
      return res.status(400).json({ msg: "Faltan datos de verificación para iniciar sesión." });
    }

    const otpDoc = await OtpCode.findOne({
      email,
      purpose: "password_reset",
      used: false,
    }).sort({ createdAt: -1 });

    if (!otpDoc) {
      return res.status(400).json({ msg: "El código de verificación no es válido o ya fue utilizado." });
    }

    if (new Date() > otpDoc.expiresAt) {
      otpDoc.used = true;
      otpDoc.usedAt = new Date();
      await otpDoc.save();
      return res.status(400).json({ msg: "La verificación expiró. Solicita un nuevo código." });
    }

    const tokenMatches =
      resetToken &&
      otpDoc.verificationTokenHash &&
      otpDoc.verificationTokenHash === OtpCode.hashValue(resetToken);
    const codeMatches = code && otpDoc.codeHash === OtpCode.hashValue(code);

    if (!tokenMatches && !codeMatches) {
      return res.status(400).json({ msg: "Código de verificación incorrecto o sesión inválida." });
    }

    const user = await User.findOne({ email }).populate("school_id");
    if (!user) {
      return res.status(404).json({ msg: "Usuario no encontrado." });
    }

    // Invalidar OTP definitivamente para evitar reutilización
    otpDoc.used = true;
    otpDoc.usedAt = new Date();
    await otpDoc.save();

    // Verificar dinámicamente si la escuela está expirada (igual que en /auth/login)
    let subStatus = user.school_id?.subscription?.status || "active";
    if (user.school_id?.subscription?.nextBilling) {
      const nextBillingDate = new Date(user.school_id.subscription.nextBilling);
      if (new Date() > nextBillingDate && subStatus !== "suspended") {
        subStatus = "suspended";
        user.school_id.subscription.status = "suspended";
        await user.school_id.save();
      }
    }

    const jwtToken = jwt.sign(
      { id: user._id, role: user.role, school_id: user.school_id?._id || user.school_id },
      process.env.JWT_SECRET,
      { expiresIn: "7d" }
    );

    return res.json({
      token: jwtToken,
      msg: `¡Identidad verificada! Bienvenido de nuevo, ${user.nombre.split(" ")[0]}.`,
      user: {
        id: user._id,
        nombre: user.nombre,
        edad: user.edad,
        sexo: user.sexo,
        email: user.email,
        celular: user.celular,
        role: user.role,
        foto: user.foto,
        school_id: user.school_id?._id || user.school_id,
        school_name: user.school_id?.name || "",
        subscriptionStatus: subStatus,
        asignaturas: user.asignaturas || [],
        esCapturistaReflexion: !!user.esCapturistaReflexion,
        fechaRegistro: formatDate(user.createdAt),
      },
    });
  } catch (err) {
    console.error("Error en /auth/verify-otp-login:", err);
    return res.status(500).json({ msg: "Error en el servidor al iniciar sesión con código OTP." });
  }
});

export { router as authRouter };
