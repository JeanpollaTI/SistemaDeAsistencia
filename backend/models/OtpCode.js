import mongoose from "mongoose";
import crypto from "crypto";

const otpCodeSchema = new mongoose.Schema(
  {
    email: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    codeHash: {
      type: String,
      required: true,
    },
    purpose: {
      type: String,
      enum: ["password_reset", "parent_link_email", "parent_login"],
      required: true,
      index: true,
    },
    // Referencias opcionales según el flujo
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    grupoId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Grupo",
      default: null,
    },
    alumnoId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
    },
    matricula: {
      type: String,
      trim: true,
      default: "",
    },
    telefonoPadre: {
      type: String,
      trim: true,
      default: "",
    },
    used: {
      type: Boolean,
      default: false,
    },
    usedAt: {
      type: Date,
      default: null,
    },
    verifiedAt: {
      type: Date,
      default: null,
    },
    verificationTokenHash: {
      type: String,
      default: null,
    },
    attempts: {
      type: Number,
      default: 0,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
  },
  {
    timestamps: true,
  }
);

// Índice TTL para limpiar códigos vencidos automáticamente después de 1 hora de expiración
otpCodeSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 3600 });
otpCodeSchema.index({ email: 1, purpose: 1, used: 1, createdAt: -1 });

otpCodeSchema.statics.hashValue = function (value) {
  return crypto.createHash("sha256").update(String(value).trim()).digest("hex");
};

otpCodeSchema.statics.generateSixDigitCode = function () {
  return String(crypto.randomInt(100000, 1000000));
};

export default mongoose.model("OtpCode", otpCodeSchema);
