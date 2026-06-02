import mongoose from 'mongoose';

const subjectMappersSchema = new mongoose.Schema(
  {
    easyPlanSubject: {
      type: String,
      required: true,
    },

    curriculum: {
      type: String,
      required: true,
    },

    grade: {
      type: String,
      required: true,
    },
    division: {
      type: String,
      required: true,
    },
    subject: {
      type: String,
      required: true,
    },
    school: {
      type: String,
      required: true,
    },
  },
  { timestamps: true }
);

export default mongoose.model('SubjectMappers', subjectMappersSchema);
