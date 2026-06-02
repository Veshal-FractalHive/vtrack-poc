import mongoose from 'mongoose';

const generatedReportSchema = new mongoose.Schema(
  {
    school: { type: String, required: true },
    curriculum: { type: String, required: true },
    grade: { type: String, required: true },
    division: { type: [String], required: true },
    etherId: { type: String, required: true },
    studentName: { type: String, required: true },
    s3Key: { type: String, required: true },
    week: { type: String, required: false },
    generatedAt: { type: Date, required: true, default: () => new Date() },
  },
  { timestamps: true }
);

generatedReportSchema.index({
  school: 1,
  curriculum: 1,
  grade: 1,
  division: 1,
});
generatedReportSchema.index({ etherId: 1 });
generatedReportSchema.index({ generatedAt: 1 });

export default mongoose.model('GeneratedReport', generatedReportSchema);
