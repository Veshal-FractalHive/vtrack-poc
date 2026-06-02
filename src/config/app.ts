import express from 'express';
import morgan from 'morgan';
import cors from 'cors';
import helmet from 'helmet';

import router from '../routes/index.js';
import { errorHandler } from '../middlewares/error-handler.js';
import { AppError } from '../utils/AppError.js';

const app = express();

app.use(
  cors({
    origin: function (
      origin: string | undefined,
      callback: (err: Error | null, allow?: boolean) => void
    ) {
      const allowedOrigins = process.env.ALLOWED_ORIGINS?.split(',') || [
        'http://localhost:5173',
      ];

      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true);
      } else {
        callback(new AppError('Not allowed by CORS', 403));
      }
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  })
);
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(morgan('dev'));
app.use(helmet());

app.use('/api', router);

app.use(errorHandler);

export default app;
