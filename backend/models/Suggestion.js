import mongoose from "mongoose";

const ticketReplySchema = new mongoose.Schema(
  {
    mensaje: {
      type: String,
      required: true,
      trim: true,
    },
    enviadoPor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    remitenteOficial: {
      type: String,
      default: "Scholaris Soporte <soporte@scholarishub.com>",
    },
    fecha: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: true }
);

const suggestionSchema = new mongoose.Schema(
  {
    author_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: false,
      default: null,
    },
    school_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "School",
      required: false,
      default: null,
    },
    nombre: {
      type: String,
      trim: true,
      default: "",
    },
    email: {
      type: String,
      trim: true,
      lowercase: true,
      default: "",
    },
    tipo: {
      type: String,
      enum: ["Soporte Técnico", "Sugerencia", "Mantenimiento"],
      default: "Sugerencia",
    },
    content: {
      type: String,
      required: [true, "El mensaje es obligatorio"],
      trim: true,
    },
    estado: {
      type: String,
      enum: ["Abierto", "En revisión", "Respondido"],
      default: "Abierto",
      index: true,
    },
    respuestas: {
      type: [ticketReplySchema],
      default: [],
    },
    isPinned: {
      type: Boolean,
      default: false,
    },
    isRead: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
  }
);

// Formatear para el frontend
suggestionSchema.set("toJSON", {
  transform: (doc, ret) => {
    ret.id = ret._id;
    delete ret._id;
    delete ret.__v;
    return ret;
  },
});

export default mongoose.model("Suggestion", suggestionSchema);
