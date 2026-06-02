import FirstTimeUserExperience from '../../../models/db/first-time-user-experience-model.js';
import moment from 'moment';

export const getFirstTimeUserExperience = async (etherId: string) =>
  await FirstTimeUserExperience.findOne({ etherId }).lean();

export const upsertFirstTimeUserExperience = async (
  etherId: string,
  screen: string
) => {
  const now = moment().toDate();

  // Try updating existing screen
  const updated = await FirstTimeUserExperience.findOneAndUpdate(
    {
      etherId,
      'screens.screen': screen,
    },
    {
      $inc: { 'screens.$.noOfTimesShown': 1 },
      $set: {
        'screens.$.lastShownAt': now,
        lastScreenShownAt: now,
      },
    },
    { new: true }
  );

  if (updated) return updated;

  // Try pushing new screen to existing FTUE
  const pushed = await FirstTimeUserExperience.findOneAndUpdate(
    { etherId },
    {
      $push: {
        screens: {
          screen,
          noOfTimesShown: 1,
          lastShownAt: now,
        },
      },
      $set: { lastScreenShownAt: now },
    },
    { new: true }
  );

  if (pushed) return pushed;

  // Create FTUE for first-time user
  return FirstTimeUserExperience.create({
    etherId,
    firstTimeShownAt: now,
    screens: [
      {
        screen,
        noOfTimesShown: 1,
        lastShownAt: now,
      },
    ],
    lastScreenShownAt: now,
  });
};
