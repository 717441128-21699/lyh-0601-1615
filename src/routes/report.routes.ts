import { Router, Request, Response } from 'express';
import { success, error } from '../utils/response';
import { reportService } from '../services/report.service';

const router = Router();

router.post('/generate/daily', async (req: Request, res: Response) => {
  const { reportDate, branchId } = req.body;
  const report = await reportService.generateDailyReport(reportDate, branchId);
  res.json(success(report, '日报已生成'));
});

router.post('/generate/range', async (req: Request, res: Response) => {
  const { startDate, endDate, branchId } = req.body;
  if (!startDate || !endDate) {
    return res.status(400).json(error('缺少起止日期'));
  }
  const reports = await reportService.generateRangeReport(startDate, endDate, branchId);
  res.json(success({ count: reports.length, reports }, '区间报表已生成'));
});

router.get('/reports', async (req: Request, res: Response) => {
  const { reportDate, branchId } = req.query;
  const list = reportService.getReports(
    reportDate as string | undefined,
    branchId as string | undefined
  );
  res.json(success(list));
});

router.get('/summary', async (req: Request, res: Response) => {
  const { startDate, endDate, branchId } = req.query;
  if (!startDate || !endDate) {
    return res.status(400).json(error('缺少起止日期'));
  }
  const summary = reportService.getReportSummary(
    startDate as string,
    endDate as string,
    branchId as string | undefined
  );
  res.json(success(summary));
});

router.get('/export/csv', async (req: Request, res: Response) => {
  const { startDate, endDate, branchId } = req.query;
  let reports = reportService.getReports();

  if (startDate && endDate) {
    reports = reports.filter(r => r.reportDate >= (startDate as string) && r.reportDate <= (endDate as string));
  }
  if (branchId) {
    reports = reports.filter(r => r.branchId === branchId);
  }

  const csv = reportService.exportToCSV(reports);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename=fund_report_${Date.now()}.csv`);
  res.send('\uFEFF' + csv);
});

router.get('/branches', (_req: Request, res: Response) => {
  const branches = reportService.getAllBranches();
  res.json(success(branches));
});

router.get('/branches/:id/stats', async (req: Request, res: Response) => {
  const stats = reportService.getBranchStats(req.params.id);
  if (!stats) {
    return res.status(404).json(error('分支机构不存在'));
  }
  res.json(success(stats));
});

export default router;
