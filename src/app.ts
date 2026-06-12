import express from 'express';
import cors from 'cors';
import { requestLogger, errorHandler, notFoundHandler } from './middleware';
import { success } from './utils/response';

import depositRoutes from './routes/deposit.routes';
import extractionRoutes from './routes/extraction.routes';
import loanRoutes from './routes/loan.routes';
import approvalRoutes from './routes/approval.routes';
import repaymentRoutes from './routes/repayment.routes';
import reportRoutes from './routes/report.routes';
import commonRoutes from './routes/common.routes';

const app = express();

app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(requestLogger);

app.get('/api/health', (_req, res) => {
  res.json(success({
    service: '智慧公积金综合管理系统',
    version: '1.0.0',
    status: 'running',
    timestamp: new Date().toISOString()
  }, '服务运行正常'));
});

app.use('/api/deposit', depositRoutes);
app.use('/api/extraction', extractionRoutes);
app.use('/api/loan', loanRoutes);
app.use('/api/approval', approvalRoutes);
app.use('/api/repayment', repaymentRoutes);
app.use('/api/report', reportRoutes);
app.use('/api', commonRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
