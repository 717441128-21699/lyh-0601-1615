import dayjs from 'dayjs';
import { db } from '../database';
import { Notification, NotificationType, NotificationChannel } from '../types';

class NotificationService {
  async push(
    targetType: 'unit' | 'personal',
    targetId: string,
    type: NotificationType,
    title: string,
    content: string,
    channels: NotificationChannel[] = ['app_push', 'sms']
  ): Promise<Notification> {
    const notification: Notification = {
      id: db.generateId('N'),
      targetType,
      targetId,
      type,
      title,
      content,
      channel: channels,
      isRead: false,
      createTime: dayjs().format('YYYY-MM-DD HH:mm:ss')
    };
    db.notifications.push(notification);

    console.log(`[通知推送] ${targetType}:${targetId} | ${title}`);
    channels.forEach(ch => {
      console.log(`  - 渠道[${ch}]: ${content}`);
    });

    return notification;
  }

  async pushDepositSuccess(targetType: 'unit' | 'personal', targetId: string, amount: number, period: string) {
    const targetName = targetType === 'unit'
      ? db.units.find(u => u.id === targetId)?.name
      : db.personals.find(p => p.id === targetId)?.name;
    await this.push(
      targetType, targetId, 'deposit',
      '公积金缴存成功',
      `${targetName}您好，${period}月公积金缴存成功，金额${amount.toFixed(2)}元已到账。`,
      ['app_push', 'sms']
    );
  }

  async pushExtractionResult(personalId: string, approved: boolean, amount?: number, reason?: string) {
    const personal = db.personals.find(p => p.id === personalId);
    if (approved) {
      await this.push(
        'personal', personalId, 'extraction',
        '提取申请已通过',
        `${personal?.name}您好，您的公积金提取申请已审批通过，${amount?.toFixed(2)}元将于近期到账。`,
        ['app_push', 'sms', 'email']
      );
    } else {
      await this.push(
        'personal', personalId, 'extraction',
        '提取申请被退回',
        `${personal?.name}您好，您的公积金提取申请未通过，原因：${reason}。`,
        ['app_push', 'sms', 'email']
      );
    }
  }

  async pushLoanResult(personalId: string, approved: boolean, amount?: number, reason?: string) {
    const personal = db.personals.find(p => p.id === personalId);
    if (approved) {
      await this.push(
        'personal', personalId, 'loan',
        '贷款审批通过',
        `${personal?.name}您好，您的公积金贷款${amount?.toFixed(2)}元已审批通过，请注意查收还款计划。`,
        ['app_push', 'sms', 'email']
      );
    } else {
      await this.push(
        'personal', personalId, 'loan',
        '贷款审批未通过',
        `${personal?.name}您好，您的公积金贷款申请未通过，原因：${reason}。`,
        ['app_push', 'sms', 'email']
      );
    }
  }

  async pushApprovalReminder(approverId: string, businessType: string, businessId: string, isUrgent: boolean = false) {
    const prefix = isUrgent ? '【催办】' : '';
    await this.push(
      'personal', approverId, 'approval',
      `${prefix}待审批事项提醒`,
      `您有新的${businessType}审批事项待处理（业务号：${businessId}），请及时处理。`,
      ['app_push', 'sms']
    );
  }

  async pushRepaymentReminder(personalId: string, loanId: string, dueDate: string, amount: number) {
    const personal = db.personals.find(p => p.id === personalId);
    await this.push(
      'personal', personalId, 'repayment',
      '还款提醒',
      `${personal?.name}您好，您的贷款（${loanId}）将于${dueDate}到期，应还金额${amount.toFixed(2)}元，请确保账户余额充足。`,
      ['app_push', 'sms']
    );
  }

  async pushOverdueAlert(personalId: string, loanId: string, overdueDays: number, totalOverdue: number) {
    const personal = db.personals.find(p => p.id === personalId);
    await this.push(
      'personal', personalId, 'repayment',
      '贷款逾期警告',
      `${personal?.name}您好，您的贷款（${loanId}）已逾期${overdueDays}天，逾期金额${totalOverdue.toFixed(2)}元，请尽快还款。`,
      ['app_push', 'sms', 'email']
    );
  }

  async getNotifications(targetId: string, isRead?: boolean) {
    return db.notifications
      .filter(n => n.targetId === targetId && (isRead === undefined || n.isRead === isRead))
      .sort((a, b) => b.createTime.localeCompare(a.createTime));
  }

  async markAsRead(notificationId: string) {
    const notification = db.notifications.find(n => n.id === notificationId);
    if (notification) {
      notification.isRead = true;
      notification.readTime = dayjs().format('YYYY-MM-DD HH:mm:ss');
    }
    return notification;
  }
}

export const notificationService = new NotificationService();
