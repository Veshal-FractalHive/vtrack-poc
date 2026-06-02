import mongoose from 'mongoose';

const accademicYearSchema = new mongoose.Schema(
  {
    from: { type: String, required: true },
    to: { type: String, required: true },
    id: { type: String },
  },
  { _id: false }
);

export default accademicYearSchema;
