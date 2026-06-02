import './config/env.js';
import connectDB from './config/db.js';
import app from './config/app.js';
import logger from './config/logger.js';
import { checkAndResumeJobs, startAgenda } from './agenda/index.js';

const startServer = async () => {
  try {
    await connectDB();
    await startAgenda();

    setTimeout(async () => {
      await checkAndResumeJobs();
    }, 2000);

    const PORT = Number(process.env.PORT) || 3001;
    app.listen(PORT, () => {
      logger.info(`Server is running on port ${PORT}`);
    });
  } catch (error) {
    if (error instanceof Error) {
      logger.error(`Error in startServer: ${error.message}`);
    }
    process.exit(1);
  }
};

startServer();
