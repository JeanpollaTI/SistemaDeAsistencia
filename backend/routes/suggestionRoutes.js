import express from "express";
import jwt from "jsonwebtoken";
import Suggestion from "../models/Suggestion.js";
import User from "../models/User.js";
import School from "../models/School.js";
import {
  sendSupportConfirmationEmail,
  sendAdminNewTicketEmail,
} from "../utils/sendEmail.js";

const router = express.Router();

const ALLOWED_TYPES = ["Soporte Técnico", "Sugerencia", "Mantenimiento"];

// Middleware opcional: si viene un JWT válido, adjunta req.user sin bloquear visitantes públicos
const optionalAuth = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith("Bearer ")) {
      const token = authHeader.split(" ")[1];
      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      if (decoded?.id && decoded.role !== "padre") {
        const user = await User.findById(decoded.id).select("nombre email school_id role");
        if (user) {
          req.user = user;
        }
      }
    }
  } catch {
    // Si el token está vencido o inválido, permitir envío como visitante público
  }
  next();
};

// POST /api/suggestions - Formulario público y de usuarios autenticados (Soporte y Sugerencias)
router.post("/", optionalAuth, async (req, res) => {
  try {
    const rawNombre = req.body.nombre || req.user?.nombre || "";
    const rawEmail = req.body.email || req.user?.email || "";
    const rawTipo = req.body.tipo || "Sugerencia";
    const rawMensaje = req.body.mensaje || req.body.content || "";

    const nombre = String(rawNombre).trim();
    const email = String(rawEmail).trim().toLowerCase();
    const tipo = ALLOWED_TYPES.includes(rawTipo) ? rawTipo : "Sugerencia";
    const content = String(rawMensaje).trim();

    if (!nombre) {
      return res.status(400).json({ msg: "Por favor ingresa tu nombre." });
    }
    if (!email || !/^\S+@\S+\.\S+$/.test(email)) {
      return res.status(400).json({ msg: "Por favor ingresa un correo electrónico válido." });
    }
    if (!content) {
      return res.status(400).json({ msg: "Por favor escribe tu mensaje o detalle del problema." });
    }

    const newTicket = new Suggestion({
      author_id: req.user?._id || null,
      school_id: req.user?.school_id || null,
      nombre,
      email,
      tipo,
      content,
      estado: "Abierto",
    });

    await newTicket.save();

    let schoolName = "";
    if (req.user?.school_id) {
      const school = await School.findById(req.user.school_id).select("name");
      schoolName = school?.name || "";
    }

    // Determinar correo personal del Super Admin para la notificación interna
    let adminEmail = (process.env.ADMIN_NOTIFICATION_EMAIL || "").trim();
    if (!adminEmail) {
      const superAdmin = await User.findOne({ role: "superadmin" }).select("email");
      adminEmail = superAdmin?.email || "";
    }

    // Enviar ambos correos en paralelo (confirmación al usuario + notificación al Super Admin)
    const emailWarnings = [];
    const emailJobs = [
      sendSupportConfirmationEmail({
        to: email,
        nombre,
        tipo,
        mensaje: content,
        ticketId: newTicket._id,
      }).catch((err) => {
        console.error("Error enviando confirmación al usuario (Resend):", err);
        emailWarnings.push("No se pudo enviar el correo de confirmación al usuario.");
      }),
    ];

    if (adminEmail) {
      emailJobs.push(
        sendAdminNewTicketEmail({
          to: adminEmail,
          nombre,
          emailUsuario: email,
          tipo,
          mensaje: content,
          schoolName,
          ticketId: newTicket._id,
        }).catch((err) => {
          console.error("Error enviando notificación al Super Admin (Resend):", err);
          emailWarnings.push("No se pudo notificar al administrador por correo.");
        })
      );
    }

    await Promise.all(emailJobs);

    return res.status(201).json({
      msg: "¡Gracias! Recibimos tu mensaje en Soporte de Scholaris y te enviamos un correo de confirmación.",
      ticket: newTicket,
      emailWarnings: emailWarnings.length > 0 ? emailWarnings : undefined,
    });
  } catch (err) {
    console.error("Error al crear ticket de soporte/sugerencia:", err);
    return res.status(500).json({ msg: "Error al enviar tu mensaje. Intenta nuevamente." });
  }
});

export default router;
