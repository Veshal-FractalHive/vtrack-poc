import mongoose from 'mongoose';
import logger from './logger.js';

const connectDB = async () => {
  const mongoURI = process.env.MONGO_URI as string;

  try {
    await mongoose.connect(mongoURI);
    logger.info('MongoDB connected successfully.');
  } catch (error) {
    logger.error('Error connecting to MongoDB', error);
    process.exit(1);
  }
};

export default connectDB;
