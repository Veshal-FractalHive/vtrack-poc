import { Request, Response } from 'express';
import logger from '../config/logger.js';
import * as nodeCache from '../utils/cache/node-cache.js';
import * as firstTimeUserExperienceService from '../services/db/first-time-user-experience/first-time-user-experience-service.js';
import { asyncHandler } from '../utils/async-handler.js';

const getCacheKey = (etherId: string) =>
  nodeCache.generateKey(`ftue:${etherId}`);

export const getFirstTimeUserExperience = asyncHandler(
  async (req: Request, res: Response) => {
    const { etherId } = req.user;
    const cacheKey = getCacheKey(etherId);

    const cachedData = nodeCache.getCache(cacheKey);
    if (cachedData) {
      logger.info(`Returning cached FTUE data for user ${etherId}`);
      return res.status(200).json({
        success: true,
        message: 'First time user experience fetched successfully!',
        data: cachedData,
        cached: true,
      });
    }

    const firstTimeUserExperience =
      await firstTimeUserExperienceService.getFirstTimeUserExperience(etherId);

    // Cache the result (TTL: 1 hour = 3600 seconds)
    if (firstTimeUserExperience) {
      nodeCache.setCache(cacheKey, firstTimeUserExperience, 3600);
      logger.info(`Cached FTUE data for user ${etherId}`);
    }

    res.status(200).json({
      success: true,
      message: 'First time user experience fetched successfully!',
      data: firstTimeUserExperience,
    });
  },
  'first-time-user-experience-controller.getFirstTimeUserExperience'
);

/**
 * UPSERT FTUE (create if first time, otherwise update)
 */
export const upsertFirstTimeUserExperience = asyncHandler(
  async (req: Request, res: Response) => {
    const { etherId } = req.user;
    const { screen } = req.body;

    const ftue =
      await firstTimeUserExperienceService.upsertFirstTimeUserExperience(
        etherId,
        screen
      );

    // Invalidate cache
    const cacheKey = getCacheKey(etherId);
    nodeCache.deleteCache(cacheKey);

    res.status(200).json({
      success: true,
      message: 'First time user experience upserted successfully!',
      data: ftue,
    });
  },
  'first-time-user-experience-controller.upsertFirstTimeUserExperience'
);
