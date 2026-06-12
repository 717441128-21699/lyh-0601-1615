import { Router, Request, Response } from 'express';
import { success, error } from '../utils/response';
import { repaymentService } from '../services/repayment.service';
import { validateBody } from '../middleware';

const router = Router();

router.post('/payment/:loanId', async (req: Request, res: Response) => {
  try {
    const result = await repaymentService.makePayment(
      req.params.loanId,
      req.body.period
    );
    res.json(success(result, `还款成功，共${result.paidItems.length}期`));
  } catch (e: any) {
    res.status(400).json(error(e.message));
  }
});

router.post('/check-reminders', async (_req: Request, res: Response) => {
  const reminded = await repaymentService.checkAndSendReminders();
  res.json(success({ remindedCount: reminded.length, items: reminded }));
});

router.post('/process-overdue', async (_req: Request, res: Response) => {
  const tasks = await repaymentService.processOverdueLoans();
  res.json(success({ newTasks: tasks.length, tasks }));
});

router.get('/loans', async (req: Request, res: Response) => {
  const { personalId, status } = req.query;
  const list = repaymentService.getLoans(
    personalId as string | undefined,
    status as any
  );
  res.json(success(list));
});

router.get('/loans/:id', async (req: Request, res: Response) => {
  const detail = repaymentService.getLoanDetail(req.params.id);
  if (!detail) {
    return res.status(404).json(error('贷款不存在'));
  }
  res.json(success(detail));
});

router.get('/collections', async (req: Request, res: Response) => {
  const { assigneeId, status } = req.query;
  const list = repaymentService.getCollectionTasks(
    assigneeId as string | undefined,
    status as string | undefined
  );
  res.json(success(list));
});

router.get('/collections/:id', async (req: Request, res: Response) => {
  const detail = repaymentService.getCollectionTaskDetail(req.params.id);
  if (!detail) {
    return res.status(404).json(error('催收任务不存在'));
  }
  res.json(success(detail));
});

router.put('/collections/:id', validateBody({}), async (req: Request, res: Response) => {
  try {
    const task = await repaymentService.updateCollectionTask(req.params.id, req.body);
    res.json(success(task, '催收任务已更新'));
  } catch (e: any) {
    res.status(400).json(error(e.message));
  }
});

router.get('/penalty/calculate', (req: Request, res: Response) => {
  const { amount, days } = req.query;
  if (!amount || !days) {
    return res.status(400).json(error('缺少必要参数'));
  }
  const penalty = repaymentService.calculatePenalty(
    parseFloat(amount as string),
    parseInt(days as string)
  );
  const overdueDays = repaymentService.calculateOverdueDays(
    new Date(Date.now() - parseInt(days as string) * 86400000).toISOString().split('T')[0]
  );
  res.json(success({ penalty, overdueDays }));
});

export default router;
