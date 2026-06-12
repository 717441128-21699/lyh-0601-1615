import dayjs from 'dayjs';
import { db } from '../database';
import { Loan, CollectionTask, RepaymentStatus } from '../types';
import { getConfig } from '../utils/response';
import { notificationService } from './notification.service';

export class RepaymentService {
  private config = getConfig();

  async checkAndSendReminders(): Promise<{ loanId: string; personalId: string }[]> {
    const today = dayjs();
    const reminderDate = today.add(this.config.REPAYMENT_REMINDER_DAYS, 'day');
    const reminded: { loanId: string; personalId: string }[] = [];

    for (const loan of db.loans) {
      if (loan.status !== 'normal') continue;

      for (const item of loan.repaymentPlan) {
        if (item.status === 'pending' && dayjs(item.dueDate).isSame(reminderDate, 'day')) {
          await notificationService.pushRepaymentReminder(
            loan.personalId,
            loan.id,
            item.dueDate,
            item.totalPayment
          );
          reminded.push({ loanId: loan.id, personalId: loan.personalId });
          break;
        }
      }
    }

    return reminded;
  }

  calculateOverdueDays(dueDate: string): number {
    const today = dayjs();
    const due = dayjs(dueDate);
    if (today.isBefore(due, 'day')) return 0;
    return today.diff(due, 'day');
  }

  calculatePenalty(overdueAmount: number, overdueDays: number): number {
    return Math.round(overdueAmount * this.config.OVERDUE_PENALTY_RATE * overdueDays * 100) / 100;
  }

  async processOverdueLoans(): Promise<CollectionTask[]> {
    const today = dayjs();
    const newTasks: CollectionTask[] = [];

    for (const loan of db.loans) {
      if (loan.status === 'paid_off') continue;

      let hasOverdue = false;
      let totalOverdueAmount = 0;
      let maxOverdueDays = 0;
      let totalPenalty = 0;

      for (const item of loan.repaymentPlan) {
        if (item.status === 'pending' && today.isAfter(dayjs(item.dueDate), 'day')) {
          const overdueDays = this.calculateOverdueDays(item.dueDate);
          const penalty = this.calculatePenalty(item.totalPayment, overdueDays);

          item.status = 'overdue';
          item.penalty = penalty;

          hasOverdue = true;
          totalOverdueAmount += item.totalPayment;
          totalPenalty += penalty;
          if (overdueDays > maxOverdueDays) maxOverdueDays = overdueDays;
        }
      }

      if (hasOverdue) {
        loan.status = 'overdue';

        await notificationService.pushOverdueAlert(
          loan.personalId,
          loan.id,
          maxOverdueDays,
          totalOverdueAmount + totalPenalty
        );

        const personal = db.personals.find(p => p.id === loan.personalId);
        const branchOfficers = db.creditOfficers.filter(
          o => o.branchId === personal?.branchId
        );
        const assignee = branchOfficers.length > 0
          ? branchOfficers.reduce((min, o) => o.taskCount < min.taskCount ? o : min)
          : db.creditOfficers[0];

        const existingTask = db.collectionTasks.find(
          t => t.loanId === loan.id && t.status !== 'completed'
        );

        if (!existingTask && assignee) {
          const task: CollectionTask = {
            id: db.generateId('CT'),
            loanId: loan.id,
            personalId: loan.personalId,
            overdueAmount: totalOverdueAmount,
            overdueDays: maxOverdueDays,
            penalty: totalPenalty,
            assigneeId: assignee.id,
            assigneeName: assignee.name,
            status: 'pending',
            createTime: dayjs().format('YYYY-MM-DD HH:mm:ss')
          };
          db.collectionTasks.push(task);
          assignee.taskCount++;
          newTasks.push(task);

          await notificationService.push(
            'personal', assignee.id, 'system',
            '催收任务分配',
            `${assignee.name}您好，已为您分配新的催收任务：${loan.id}，逾期${maxOverdueDays}天，金额${(totalOverdueAmount + totalPenalty).toFixed(2)}元。`,
            ['app_push', 'sms']
          );
        } else if (existingTask) {
          existingTask.overdueAmount = totalOverdueAmount;
          existingTask.overdueDays = maxOverdueDays;
          existingTask.penalty = totalPenalty;
          existingTask.lastFollowTime = dayjs().format('YYYY-MM-DD HH:mm:ss');
        }
      }
    }

    return newTasks;
  }

  async makePayment(loanId: string, period?: number): Promise<{
    loan: Loan;
    paidItems: { period: number; amount: number; penalty?: number }[];
  }> {
    const loan = db.loans.find(l => l.id === loanId);
    if (!loan) {
      throw new Error('贷款不存在');
    }

    const paidItems: { period: number; amount: number; penalty?: number }[] = [];
    const today = dayjs().format('YYYY-MM-DD');

    if (period) {
      const item = loan.repaymentPlan.find(p => p.period === period);
      if (!item) {
        throw new Error('该期还款计划不存在');
      }
      if (item.status === 'paid') {
        throw new Error('该期已还款');
      }

      let penalty = 0;
      if (item.status === 'overdue') {
        const overdueDays = this.calculateOverdueDays(item.dueDate);
        penalty = item.penalty || this.calculatePenalty(item.totalPayment, overdueDays);
      }

      item.status = 'paid';
      item.actualPayDate = today;
      item.penalty = penalty || undefined;

      loan.remainingPrincipal = Math.round((loan.remainingPrincipal - item.principalPayment) * 100) / 100;
      if (loan.remainingPrincipal < 0) loan.remainingPrincipal = 0;

      paidItems.push({ period: item.period, amount: item.totalPayment, penalty: penalty || undefined });
    } else {
      for (const item of loan.repaymentPlan) {
        if (item.status === 'pending' || item.status === 'overdue') {
          let penalty = 0;
          if (item.status === 'overdue') {
            const overdueDays = this.calculateOverdueDays(item.dueDate);
            penalty = item.penalty || this.calculatePenalty(item.totalPayment, overdueDays);
          }

          item.status = 'paid';
          item.actualPayDate = today;
          item.penalty = penalty || undefined;

          loan.remainingPrincipal = Math.round((loan.remainingPrincipal - item.principalPayment) * 100) / 100;
          if (loan.remainingPrincipal < 0) loan.remainingPrincipal = 0;

          paidItems.push({ period: item.period, amount: item.totalPayment, penalty: penalty || undefined });
          break;
        }
      }
    }

    const allPaid = loan.repaymentPlan.every(p => p.status === 'paid');
    if (allPaid) {
      loan.status = 'paid_off';
    } else if (loan.status === 'overdue') {
      const stillOverdue = loan.repaymentPlan.some(p => p.status === 'overdue');
      if (!stillOverdue) {
        loan.status = 'normal';
      }
    }

    return { loan, paidItems };
  }

  async updateCollectionTask(
    taskId: string,
    updates: Partial<Pick<CollectionTask, 'status' | 'remark'>>
  ): Promise<CollectionTask> {
    const task = db.collectionTasks.find(t => t.id === taskId);
    if (!task) {
      throw new Error('催收任务不存在');
    }

    Object.assign(task, updates);
    task.lastFollowTime = dayjs().format('YYYY-MM-DD HH:mm:ss');

    if (updates.status === 'completed') {
      const officer = db.creditOfficers.find(o => o.id === task.assigneeId);
      if (officer && officer.taskCount > 0) {
        officer.taskCount--;
      }
    }

    return task;
  }

  getLoans(personalId?: string, status?: RepaymentStatus) {
    return db.loans.filter(l =>
      (!personalId || l.personalId === personalId) &&
      (!status || l.status === status)
    );
  }

  getLoanDetail(loanId: string) {
    return db.loans.find(l => l.id === loanId);
  }

  getCollectionTasks(assigneeId?: string, status?: string) {
    return db.collectionTasks.filter(t =>
      (!assigneeId || t.assigneeId === assigneeId) &&
      (!status || t.status === status)
    ).sort((a, b) => a.createTime.localeCompare(b.createTime));
  }

  getCollectionTaskDetail(taskId: string) {
    return db.collectionTasks.find(t => t.id === taskId);
  }
}

export const repaymentService = new RepaymentService();
