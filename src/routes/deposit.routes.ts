import { Router, Request, Response } from 'express';
import { success, error } from '../utils/response';
import { depositService } from '../services/deposit.service';
import { validateBody } from '../middleware';

const router = Router();

router.post('/declare', validateBody({ unitId: 'string', period: 'string', items: 'array' }),
  async (req: Request, res: Response) => {
    try {
      const result = await depositService.submitDeclaration(req.body);
      if (result.errors && result.errors.length > 0) {
        res.json(success(result, `缴存申报提交完成，存在${result.errors.length}条校验问题`));
      } else {
        res.json(success(result, '缴存申报提交成功，等待审批'));
      }
    } catch (e: any) {
      res.status(400).json(error(e.message));
    }
  });

router.post('/:id/confirm', async (req: Request, res: Response) => {
  try {
    const declaration = await depositService.confirmDeclaration(req.params.id);
    res.json(success(declaration, '缴存确认成功，账户已同步更新'));
  } catch (e: any) {
    res.status(400).json(error(e.message));
  }
});

router.get('/declarations', async (req: Request, res: Response) => {
  const { unitId, status } = req.query;
  const list = depositService.getDeclarations(
    unitId as string | undefined,
    status as string | undefined
  );
  res.json(success(list));
});

router.get('/declarations/:id', async (req: Request, res: Response) => {
  const detail = depositService.getDeclarationDetail(req.params.id);
  if (!detail) {
    return res.status(404).json(error('缴存申报不存在'));
  }
  res.json(success(detail));
});

router.get('/records/:personalId', async (req: Request, res: Response) => {
  const limit = parseInt(req.query.limit as string) || 12;
  const records = depositService.getDepositRecords(req.params.personalId, limit);
  res.json(success(records));
});

router.post('/validate', validateBody({ baseAmount: 'number', personalRatio: 'number', unitRatio: 'number' }),
  (req: Request, res: Response) => {
    const { baseAmount, personalRatio, unitRatio } = req.body;
    const baseCheck = depositService.validateBaseAmount(baseAmount);
    const personalCheck = depositService.validateRatio(personalRatio, 'personal');
    const unitCheck = depositService.validateRatio(unitRatio, 'unit');
    const amounts = depositService.calculateAmount(baseAmount, personalRatio, unitRatio);
    const errors = [baseCheck, personalCheck, unitCheck].filter(c => !c.valid).map(c => c.message!);

    res.json(success({
      valid: errors.length === 0,
      errors,
      calculated: amounts
    }));
  });

export default router;
