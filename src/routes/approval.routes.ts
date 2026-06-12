import { Router, Request, Response } from 'express';
import { success, error } from '../utils/response';
import { approvalService } from '../services/approval.service';
import { validateBody } from '../middleware';

const router = Router();

router.post('/create', validateBody({ businessType: 'string', businessId: 'string', approverChain: 'array' }),
  async (req: Request, res: Response) => {
    try {
      const flow = await approvalService.createFlow(req.body);
      res.json(success(flow, '审批流程已创建'));
    } catch (e: any) {
      res.status(400).json(error(e.message));
    }
  });

router.post('/:id/approve', validateBody({ approverId: 'string' }),
  async (req: Request, res: Response) => {
    try {
      const flow = await approvalService.approve(
        req.params.id,
        req.body.approverId,
        req.body.comment
      );
      const msg = flow.status === 'approved' ? '全部审批通过' : `第${flow.currentLevel - 1}级审批通过，转交下一级`;
      res.json(success(flow, msg));
    } catch (e: any) {
      res.status(400).json(error(e.message));
    }
  });

router.post('/:id/reject', validateBody({ approverId: 'string', reason: 'string' }),
  async (req: Request, res: Response) => {
    try {
      const flow = await approvalService.reject(
        req.params.id,
        req.body.approverId,
        req.body.reason
      );
      res.json(success(flow, '审批已驳回'));
    } catch (e: any) {
      res.status(400).json(error(e.message));
    }
  });

router.post('/:id/urge', async (req: Request, res: Response) => {
  try {
    const flow = await approvalService.urge(req.params.id);
    res.json(success(flow, '已发送催办通知'));
  } catch (e: any) {
    res.status(400).json(error(e.message));
  }
});

router.post('/check-timeout', async (_req: Request, res: Response) => {
  const timeouts = await approvalService.checkAndHandleTimeout();
  res.json(success({ handled: timeouts.length, flows: timeouts }));
});

router.get('/flows', async (req: Request, res: Response) => {
  const { businessType, status, approverId } = req.query;
  const list = approvalService.getFlows(
    businessType as string | undefined,
    status as any,
    approverId as string | undefined
  );
  res.json(success(list));
});

router.get('/flows/:id', async (req: Request, res: Response) => {
  const detail = approvalService.getFlowDetail(req.params.id);
  if (!detail) {
    return res.status(404).json(error('审批流程不存在'));
  }
  res.json(success(detail));
});

export default router;
