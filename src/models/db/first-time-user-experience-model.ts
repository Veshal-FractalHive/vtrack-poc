import mongoose from 'mongoose';
import { FIRST_TIME_USER_EXPERIENCE_SCREENS } from '../../utils/constants/first-time-user-experience.js';

const ftueSchema = new mongoose.Schema(
  {
    etherId: { type: String, required: true, index: true, unique: true },
    firstTimeShownAt: { type: Date, required: true, default: Date.now },
    screens: [
      {
        screen: {
          type: String,
          required: true,
          enum: Object.values(FIRST_TIME_USER_EXPERIENCE_SCREENS),
        },
        noOfTimesShown: { type: Number, required: true, default: 0 },
        lastShownAt: { type: Date, required: true, default: Date.now },
      },
    ],
    lastScreenShownAt: { type: Date, required: true, default: Date.now },
  },
  {
    timestamps: true,
  }
);

const FirstTimeUserExperience = mongoose.model(
  'FirstTimeUserExperience',
  ftueSchema
);

export default FirstTimeUserExperience;
