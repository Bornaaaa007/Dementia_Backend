import mongoose from 'mongoose';

// One answered quiz question. The family's progress charts are built from these.
const quizAnswerSchema = new mongoose.Schema({
  patient: { type: mongoose.Schema.Types.ObjectId, ref: 'Patient', required: true, index: true },
  memory:  { type: mongoose.Schema.Types.ObjectId, ref: 'Memory', required: true },
  kind:    { type: String, enum: ['name', 'relationship'], required: true },
  correct: { type: Boolean, required: true },
  dateKey: { type: String, required: true }, // the patient's local day, e.g. "2026-11-29"
  at:      { type: Date, default: Date.now, index: true },
});
quizAnswerSchema.index({ patient: 1, dateKey: 1 });

export default mongoose.model('QuizAnswer', quizAnswerSchema);