import { Router, Request, Response } from 'express';
import { success, error } from '../utils/response';
import { loanService } from '../services/loan.service';
import { validateBody } from '../middleware';

const router = Router();

router.post('/apply', validateBody({
  personalId: 'string', loanType: 'string', applyAmount: 'number',
  applyTerm: 'number', houseAssessmentPrice: 'number', houseAddress: 'string'
}), async (req: Request, res: Response) => {
  try {
    const result = await loanService.submitApplication(req.body);
    if (result.application.status === 'rejected') {
      res.json(success(result, `贷款预审未通过：${result.application.rejectReason}`));
    } else {
      res.json(success(result, '贷款申请提交成功，预审报告已生成，等待审批'));
    }
  } catch (e: any) {
    res.status(400).json(error(e.message));
  }
});

router.post('/:id/approve', validateBody({ approverId: 'string' }),
  async (req: Request, res: Response) => {
    try {
      const result = await loanService.approveApplication(
        req.params.id,
        req.body.approverId,
        req.body.approvedAmount
      );
      res.json(success(result, '贷款审批通过，还款计划已生成'));
    } catch (e: any) {
      res.status(400).json(error(e.message));
    }
  });

router.post('/:id/reject', validateBody({ approverId: 'string', reason: 'string' }),
  async (req: Request, res: Response) => {
    try {
      const app = await loanService.rejectApplication(
        req.params.id,
        req.body.approverId,
        req.body.reason
      );
      res.json(success(app, '贷款申请已退回'));
    } catch (e: any) {
      res.status(400).json(error(e.message));
    }
  });

router.get('/applications', async (req: Request, res: Response) => {
  const { personalId, status } = req.query;
  const list = loanService.getApplications(
    personalId as string | undefined,
    status as string | undefined
  );
  res.json(success(list));
});

router.get('/applications/:id', async (req: Request, res: Response) => {
  const detail = loanService.getApplicationDetail(req.params.id);
  if (!detail) {
    return res.status(404).json(error('贷款申请不存在'));
  }
  res.json(success(detail));
});

router.get('/calculate', async (req: Request, res: Response) => {
  const { personalId, loanType, houseAssessmentPrice } = req.query;
  if (!personalId || !loanType || !houseAssessmentPrice) {
    return res.status(400).json(error('缺少必要参数'));
  }
  const result = loanService.calculateMaxLoanAmount(
    personalId as string,
    loanType as any,
    parseFloat(houseAssessmentPrice as string)
  );
  res.json(success(result));
});

router.get('/loans', async (req: Request, res: Response) => {
  const { personalId, status } = req.query;
  const list = loanService.getLoans(
    personalId as string | undefined,
    status as string | undefined
  );
  res.json(success(list));
});

router.get('/loans/:id', async (req: Request, res: Response) => {
  const detail = loanService.getLoanDetail(req.params.id);
  if (!detail) {
    return res.status(404).json(error('贷款不存在'));
  }
  res.json(success(detail));
});

export default router;
