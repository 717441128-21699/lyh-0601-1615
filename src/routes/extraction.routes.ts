import { Router, Request, Response } from 'express';
import { success, error } from '../utils/response';
import { extractionService } from '../services/extraction.service';
import { validateBody } from '../middleware';

const router = Router();

router.post('/apply', validateBody({ personalId: 'string', extractionType: 'string', applyAmount: 'number', materials: 'object' }),
  async (req: Request, res: Response) => {
    try {
      const result = await extractionService.submitApplication(req.body);
      if (result.rejected) {
        res.json(success(result, `提取申请未通过：${result.rejectReason}`));
      } else {
        res.json(success(result, '提取申请提交成功，等待审批'));
      }
    } catch (e: any) {
      res.status(400).json(error(e.message));
    }
  });

router.post('/:id/approve', validateBody({ approverId: 'string' }),
  async (req: Request, res: Response) => {
    try {
      const app = await extractionService.approveApplication(req.params.id, req.body.approverId);
      res.json(success(app, '提取申请审批通过，资金已划转'));
    } catch (e: any) {
      res.status(400).json(error(e.message));
    }
  });

router.post('/:id/reject', validateBody({ approverId: 'string', reason: 'string' }),
  async (req: Request, res: Response) => {
    try {
      const app = await extractionService.rejectApplication(
        req.params.id,
        req.body.approverId,
        req.body.reason
      );
      res.json(success(app, '提取申请已退回'));
    } catch (e: any) {
      res.status(400).json(error(e.message));
    }
  });

router.get('/applications', async (req: Request, res: Response) => {
  const { personalId, status } = req.query;
  const list = extractionService.getApplications(
    personalId as string | undefined,
    status as string | undefined
  );
  res.json(success(list));
});

router.get('/applications/:id', async (req: Request, res: Response) => {
  const detail = extractionService.getApplicationDetail(req.params.id);
  if (!detail) {
    return res.status(404).json(error('提取申请不存在'));
  }
  res.json(success(detail));
});

router.get('/calculate/:personalId/:type', async (req: Request, res: Response) => {
  const result = extractionService.calculateEligibleAmount(
    req.params.personalId,
    req.params.type as any
  );
  res.json(success(result));
});

router.get('/rules', (_req: Request, res: Response) => {
  const rules = extractionService.getExtractionRules();
  res.json(success(rules));
});

export default router;
