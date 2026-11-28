import express from 'express';
import Memory from '../models/Memory.js';
import QuizAnswer from '../models/QuizAnswer.js';
import { withPatient } from '../middleware/patientAccess.js';
import { buildQuizStats } from '../lib/quiz.js';

// Mounted at /api/patients/:id/quiz
const router = express.Router({ mergeParams: true });
const DAY = 86400000;

router.get('/stats', withPatient(), async (req, res) => {
  try {
    const tz = Number.isFinite(Number(req.query.tz)) ? Number(req.query.tz) : 0;
    const now = new Date();
    const [answers, memories] = await Promise.all([
      QuizAnswer.find({ patient: req.patient._id, at: { $gte: new Date(now - 45 * DAY) } }).lean(),
      Memory.find({ patient: req.patient._id }).lean(),
    ]);
    res.json({ stats: buildQuizStats({ answers, memories, now, tzOffsetMinutes: tz }) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

export default router;