import dayjs from 'dayjs';
import { approvalService } from './approval.service';
import { repaymentService } from './repayment.service';
import { reportService } from './report.service';
import { getConfig } from '../utils/response';

export class SchedulerService {
  private config = getConfig();
  private timers: NodeJS.Timeout[] = [];

  start() {
    console.log('[调度服务] 启动定时任务...');

    const approvalTimer = setInterval(async () => {
      try {
        const timeouts = await approvalService.checkAndHandleTimeout();
        if (timeouts.length > 0) {
          console.log(`[审批超时处理] 处理了 ${timeouts.length} 个超时审批`);
        }
      } catch (e) {
        console.error('[审批超时处理] 出错:', e);
      }
    }, 60 * 1000);
    this.timers.push(approvalTimer);

    const reminderTimer = setInterval(async () => {
      try {
        const reminded = await repaymentService.checkAndSendReminders();
        if (reminded.length > 0) {
          console.log(`[还款提醒] 发送了 ${reminded.length} 条还款提醒`);
        }
      } catch (e) {
        console.error('[还款提醒] 出错:', e);
      }
    }, 60 * 60 * 1000);
    this.timers.push(reminderTimer);

    const overdueTimer = setInterval(async () => {
      try {
        const tasks = await repaymentService.processOverdueLoans();
        if (tasks.length > 0) {
          console.log(`[逾期处理] 生成了 ${tasks.length} 个催收任务`);
        }
      } catch (e) {
        console.error('[逾期处理] 出错:', e);
      }
    }, 60 * 60 * 1000);
    this.timers.push(overdueTimer);

    const checkDailyReport = async () => {
      const now = dayjs();
      if (now.hour() === this.config.DAILY_REPORT_HOUR) {
        const today = now.format('YYYY-MM-DD');
        const existing = reportService.getReports(today);
        if (existing.length === 0) {
          try {
            await reportService.generateDailyReport(today);
            for (const branch of reportService.getAllBranches()) {
              await reportService.generateDailyReport(today, branch.id);
            }
            console.log(`[日报生成] ${today} 资金运行报表已生成`);
          } catch (e) {
            console.error('[日报生成] 出错:', e);
          }
        }
      }
    };
    const reportTimer = setInterval(checkDailyReport, 60 * 60 * 1000);
    this.timers.push(reportTimer);
    checkDailyReport();

    console.log('[调度服务] 定时任务已启动');
  }

  stop() {
    this.timers.forEach(t => clearInterval(t));
    this.timers = [];
    console.log('[调度服务] 定时任务已停止');
  }

  async runAllTasksNow() {
    console.log('[调度服务] 手动执行全部任务...');
    const timeouts = await approvalService.checkAndHandleTimeout();
    const reminded = await repaymentService.checkAndSendReminders();
    const tasks = await repaymentService.processOverdueLoans();
    const today = dayjs().format('YYYY-MM-DD');
    await reportService.generateDailyReport(today);

    return {
      approvalTimeouts: timeouts.length,
      repaymentReminders: reminded.length,
      collectionTasks: tasks.length,
      reportGenerated: true
    };
  }
}

export const scheduler = new SchedulerService();
